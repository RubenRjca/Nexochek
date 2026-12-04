import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { COUNTRIES, DEFAULT_SETTINGS, emptyFinanceData, makeSampleMovements, platformsForCountry } from '../data/defaults';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';
import { getReferenceRate } from '../lib/format';
import { playConfirmationSound } from '../lib/confirmationSound';
import type { CurrencyCode, FinanceData, Movement, MovementType, PaymentMethod, ThemeMode, ThemeSkin, UserSettings } from '../types';

const STORAGE_PREFIX = 'nexochek.finance.';
const PUBLIC_THEME_KEY = 'nexochek.public-theme.v1';

function isCurrencyCode(value: unknown): value is CurrencyCode {
  return value === 'VES' || value === 'COP' || value === 'PEN' || value === 'USD';
}

function isThemeSkin(value: unknown): value is ThemeSkin {
  return value === 'default' || value === 'emerald-carbon' || value === 'night-cobalt' || value === 'urban-ivory';
}

function readLegacySoundPreference(userId: string, fallback: boolean) {
  try {
    const value = localStorage.getItem(`nexochek.confirmation-sound.${userId}`);
    if (value === 'enabled') return true;
    if (value === 'muted') return false;
  } catch {
    // The preference can still be changed in the current session.
  }
  return fallback;
}

function readPublicTheme(): ThemeMode {
  try {
    return localStorage.getItem(PUBLIC_THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

interface MovementInput {
  type: MovementType;
  amount: number;
  tip?: number;
  platformId: string;
  paymentMethod: PaymentMethod;
  category?: string;
  km?: number;
  note?: string;
  createdAt?: string;
}

interface FinanceContextValue {
  data: FinanceData;
  updateSettings: (patch: Partial<UserSettings>) => void;
  setTheme: (theme: ThemeMode) => void;
  setSkin: (skin: ThemeSkin) => void;
  toggleTheme: () => void;
  movementRegistrationPulse: number;
  addMovement: (input: MovementInput) => Movement;
  updateMovement: (id: string, input: MovementInput) => void;
  removeMovement: (id: string) => void;
  exportBackup: () => void;
  resetDemo: () => void;
}

const FinanceContext = createContext<FinanceContextValue | undefined>(undefined);

function storageKey(userId?: string) {
  return `${STORAGE_PREFIX}${userId || 'anonymous'}`;
}

function loadLocal(userId: string, country: 'VE' | 'CO' | 'PE', demo: boolean): FinanceData {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FinanceData>;
      const savedCountry = parsed.settings?.country === 'CO' || parsed.settings?.country === 'PE' || parsed.settings?.country === 'VE' ? parsed.settings.country : country;
      const fallback = emptyFinanceData(savedCountry, demo);
      const legacySoundPreference = readLegacySoundPreference(userId, fallback.settings.soundOnRegister);
      const savedCurrency = isCurrencyCode(parsed.settings?.currency) ? parsed.settings.currency : fallback.settings.currency;
      const savedPlatforms = Array.isArray(parsed.settings?.platforms) ? parsed.settings.platforms : fallback.settings.platforms;
      const savedMovements = Array.isArray(parsed.movements) ? parsed.movements as Movement[] : fallback.movements;
      const movements = savedMovements.map((movement) => {
        const legacyCurrency = savedCurrency === 'USD'
          ? Number(movement.exchangeRate) === 1 ? 'USD' : COUNTRIES[savedCountry].currency
          : savedCurrency;
        const movementCurrency = isCurrencyCode(movement.currency) ? movement.currency : legacyCurrency;
        const exchangeRate = Number(movement.exchangeRate);
        return {
          ...movement,
          currency: movementCurrency,
          exchangeRate: Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : getReferenceRate(movementCurrency),
        };
      });
      return {
        ...fallback,
        ...parsed,
        settings: {
          ...fallback.settings,
          ...(parsed.settings || {}),
          country: savedCountry,
          currency: savedCurrency,
          platforms: platformsForCountry(savedCountry, savedPlatforms),
          soundOnRegister: typeof parsed.settings?.soundOnRegister === 'boolean' ? parsed.settings.soundOnRegister : legacySoundPreference,
          dailyPhrasesEnabled: typeof parsed.settings?.dailyPhrasesEnabled === 'boolean' ? parsed.settings.dailyPhrasesEnabled : fallback.settings.dailyPhrasesEnabled,
        },
        movements,
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        skin: isThemeSkin(parsed.skin) ? parsed.skin : 'default',
        pendingSyncIds: Array.isArray(parsed.pendingSyncIds) ? parsed.pendingSyncIds : [],
        pendingDeleteIds: Array.isArray(parsed.pendingDeleteIds) ? parsed.pendingDeleteIds : [],
      };
    }
  } catch {
    // Start with a fresh local workspace when cached data cannot be read.
  }
  const fresh = emptyFinanceData(country, demo);
  fresh.settings.soundOnRegister = readLegacySoundPreference(userId, fresh.settings.soundOnRegister);
  return fresh;
}

async function fetchAllMovements(client: NonNullable<typeof supabase>, userId: string) {
  const pageSize = 500;
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from('movements').select('*').eq('user_id', userId).order('created_at', { ascending: false }).range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    const page = (data || []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < pageSize) return { data: rows, error: null };
  }
}

function mapRemoteMovement(row: Record<string, unknown>, fallbackCurrency: CurrencyCode): Movement {
  const currency = isCurrencyCode(row.currency) ? row.currency : fallbackCurrency;
  const exchangeRate = Number(row.exchange_rate);
  return {
    id: String(row.id),
    type: row.kind === 'expense' ? 'expense' : 'income',
    amount: Number(row.amount || 0),
    tip: Number(row.tip_amount || 0),
    platformId: String(row.platform_key || 'particular'),
    paymentMethod: (row.payment_method || 'cash') as PaymentMethod,
    currency,
    category: typeof row.category === 'string' ? row.category : undefined,
    km: row.kilometers == null ? undefined : Number(row.kilometers),
    note: typeof row.note === 'string' ? row.note : undefined,
    createdAt: String(row.created_at || new Date().toISOString()),
    commissionRate: Number(row.commission_rate || 0),
    exchangeRate: Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : getReferenceRate(currency),
  };
}

function createId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.random() * 16 | 0;
    return (char === 'x' ? random : (random & 0x3 | 0x8)).toString(16);
  });
}

function movementPayload(movement: Movement, fallbackRate: number) {
  return {
    p_id: movement.id,
    p_kind: movement.type,
    p_amount: movement.amount,
    p_tip_amount: movement.tip,
    p_platform_key: movement.platformId,
    p_payment_method: movement.paymentMethod,
    p_category: movement.category || null,
    p_currency: movement.currency,
    p_kilometers: movement.km ?? null,
    p_note: movement.note || null,
    p_commission_rate: movement.commissionRate ?? 0,
    p_exchange_rate: movement.exchangeRate && movement.exchangeRate > 0 ? movement.exchangeRate : fallbackRate,
    p_created_at: movement.createdAt,
  };
}

export function FinanceProvider({ children }: { children: ReactNode }) {
  const { user, sessionStatus, isConfigured } = useAuth();
  const [data, setData] = useState<FinanceData>(() => ({ ...emptyFinanceData(), theme: readPublicTheme() }));
  const [dataOwnerId, setDataOwnerId] = useState<string | undefined>();
  const [hydrated, setHydrated] = useState(false);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [remoteReadyId, setRemoteReadyId] = useState<string | undefined>();
  const [syncPulse, setSyncPulse] = useState(0);
  const [movementRegistrationPulse, setMovementRegistrationPulse] = useState(0);

  useEffect(() => {
    const updateNetwork = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateNetwork);
    window.addEventListener('offline', updateNetwork);
    return () => {
      window.removeEventListener('online', updateNetwork);
      window.removeEventListener('offline', updateNetwork);
    };
  }, []);

  useEffect(() => {
    setRemoteReadyId(undefined);
    if (!user) {
      setData({ ...emptyFinanceData(), theme: readPublicTheme() });
      setDataOwnerId(undefined);
      setHydrated(false);
      return;
    }
    setData(loadLocal(user.id, user.country, Boolean(user.isDemo)));
    setDataOwnerId(user.id);
    setHydrated(true);
  }, [user?.id]);

  useEffect(() => {
    const client = supabase;
    if (!user || user.isDemo || !client || (isConfigured && sessionStatus !== 'active')) return;
    let cancelled = false;
    const hydrateRemote = async () => {
      const [settingsResult, movementsResult, goalsResult] = await Promise.all([
        client.from('user_settings').select('*').eq('user_id', user.id).maybeSingle(),
        fetchAllMovements(client, user.id),
        client.from('goals').select('*').eq('user_id', user.id),
      ]);
      if (cancelled) return;
      let pendingOAuthCountry: UserSettings['country'] | undefined;
      try {
        const savedCountry = sessionStorage.getItem('nexochek.google-oauth-country');
        if (savedCountry === 'VE' || savedCountry === 'CO' || savedCountry === 'PE') pendingOAuthCountry = savedCountry;
      } catch { /* Country can still be changed from Settings. */ }
      setData((current) => {
        let remoteSettings = current.settings;
        if (settingsResult.data && !settingsResult.error) {
          const row = settingsResult.data;
          const remoteCountry = pendingOAuthCountry || (row.country === 'CO' || row.country === 'PE' || row.country === 'VE' ? row.country : current.settings.country);
          const remoteCurrency = pendingOAuthCountry ? current.settings.currency : ['VES', 'COP', 'PEN', 'USD'].includes(String(row.currency)) ? row.currency as UserSettings['currency'] : current.settings.currency;
          const remoteExchangeRate = pendingOAuthCountry
            ? current.settings.currency === COUNTRIES[pendingOAuthCountry].currency ? COUNTRIES[pendingOAuthCountry].initialRate : current.settings.exchangeRate
            : Number(row.exchange_rate ?? current.settings.exchangeRate);
          remoteSettings = {
            ...current.settings,
            country: remoteCountry,
            currency: remoteCurrency,
            exchangeRate: remoteExchangeRate,
            dailyGoal: pendingOAuthCountry ? current.settings.dailyGoal : Number(row.daily_goal ?? current.settings.dailyGoal),
            weeklyGoal: pendingOAuthCountry ? current.settings.weeklyGoal : Number(row.weekly_goal ?? current.settings.weeklyGoal),
            weekStartsOn: (Number(row.week_starts_on) === 0 ? 0 : 1) as 0 | 1,
            vehicleType: String(row.vehicle_type || current.settings.vehicleType),
            wearCostPerKm: Number(row.wear_cost_per_km || 0),
            platforms: platformsForCountry(remoteCountry, Array.isArray(row.platforms) ? row.platforms as UserSettings['platforms'] : current.settings.platforms),
            reminder: String(row.reminder || ''),
            reminderDate: String(row.reminder_date || ''),
          };
        }
        const goalRows = !pendingOAuthCountry && !goalsResult.error && Array.isArray(goalsResult.data) ? goalsResult.data as Array<{ period: string; amount: number }> : [];
        const daily = goalRows.find((goal) => goal.period === 'daily')?.amount;
        const weekly = goalRows.find((goal) => goal.period === 'weekly')?.amount;
        if (daily !== undefined) remoteSettings = { ...remoteSettings, dailyGoal: Number(daily) };
        if (weekly !== undefined) remoteSettings = { ...remoteSettings, weeklyGoal: Number(weekly) };

        let movements = current.movements;
        if (!movementsResult.error && Array.isArray(movementsResult.data)) {
          const pendingSync = new Set(current.pendingSyncIds);
          const pendingDeletes = new Set(current.pendingDeleteIds);
          const merged = new Map<string, Movement>();
          movementsResult.data.map((row) => mapRemoteMovement(row as Record<string, unknown>, current.settings.currency))
            .filter((movement) => !pendingSync.has(movement.id) && !pendingDeletes.has(movement.id))
            .forEach((movement) => merged.set(movement.id, movement));
          current.movements.filter((movement) => pendingSync.has(movement.id)).forEach((movement) => merged.set(movement.id, movement));
          movements = Array.from(merged.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }
        return {
          ...current,
          settings: remoteSettings,
          theme: settingsResult.data?.theme === 'dark' ? 'dark' : current.theme,
          movements,
        };
      });
      setRemoteReadyId(user.id);
    };
    void hydrateRemote().catch(() => { if (!cancelled) setRemoteReadyId(user.id); });
    return () => { cancelled = true; };
  }, [user?.id, user?.isDemo, sessionStatus, isConfigured]);

  useEffect(() => {
    document.documentElement.dataset.theme = data.theme;
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColor) themeColor.content = data.theme === 'dark' ? '#0d1322' : '#f5f6fa';
    try { localStorage.setItem(PUBLIC_THEME_KEY, data.theme); } catch { /* theme remains active in memory */ }
  }, [data.theme]);

  useEffect(() => {
    if (!user || !hydrated || dataOwnerId !== user.id) return;
    try {
      localStorage.setItem(storageKey(user.id), JSON.stringify(data));
    } catch {
      // Keep the live session usable even if device storage is full.
    }
  }, [data, dataOwnerId, hydrated, user?.id]);

  useEffect(() => {
    const client = supabase;
    if (!user || user.isDemo || !client || !online || remoteReadyId !== user.id || (isConfigured && sessionStatus !== 'active')) return;
    let cancelled = false;
    let retryTimer: number | undefined;
    const { settings } = data;
    const synchronizeSettings = async () => {
      const results = await Promise.all([
        client.from('user_settings').upsert({
          user_id: user.id,
          country: settings.country,
          currency: settings.currency,
          exchange_rate: settings.exchangeRate,
          daily_goal: settings.dailyGoal,
          weekly_goal: settings.weeklyGoal,
          week_starts_on: settings.weekStartsOn,
          vehicle_type: settings.vehicleType,
          wear_cost_per_km: settings.wearCostPerKm,
          platforms: settings.platforms,
          reminder: settings.reminder,
          reminder_date: settings.reminderDate || null,
          theme: data.theme,
        }, { onConflict: 'user_id' }),
        client.from('goals').upsert([
          { user_id: user.id, period: 'daily', amount: settings.dailyGoal, currency: settings.currency },
          { user_id: user.id, period: 'weekly', amount: settings.weeklyGoal, currency: settings.currency },
        ], { onConflict: 'user_id,period' }),
      ]);
      if (cancelled) return;
      if (results.some((result) => result.error)) retryTimer = window.setTimeout(() => setSyncPulse((pulse) => pulse + 1), 5_000);
      else {
        try {
          if (sessionStorage.getItem('nexochek.google-oauth-country')) sessionStorage.removeItem('nexochek.google-oauth-country');
        } catch { /* The server copy is already saved; unavailable session storage is harmless. */ }
      }
    };
    void synchronizeSettings();
    return () => { cancelled = true; if (retryTimer) window.clearTimeout(retryTimer); };
  }, [data.settings, data.theme, online, remoteReadyId, syncPulse, user?.id, user?.isDemo, sessionStatus, isConfigured]);

  useEffect(() => {
    const client = supabase;
    if (!user || user.isDemo || !client || !online || remoteReadyId !== user.id || (isConfigured && sessionStatus !== 'active')) return;
    const pendingIds = new Set(data.pendingSyncIds);
    const queuedMovements = data.movements.filter((movement) => pendingIds.has(movement.id));
    const queuedDeletes = [...data.pendingDeleteIds];
    if (!queuedMovements.length && !queuedDeletes.length) return;
    let cancelled = false;
    let retryTimer: number | undefined;
    const synchronize = async () => {
      const uploaded = await Promise.all(queuedMovements.map(async (movement) => {
        const { error } = await client.rpc('nexochek_save_movement', movementPayload(movement, data.settings.exchangeRate));
        return error ? null : movement.id;
      }));
      const deleted = await Promise.all(queuedDeletes.map(async (id) => {
        const { error } = await client.rpc('nexochek_delete_movement', { p_id: id });
        return error ? null : id;
      }));
      if (cancelled) return;
      const uploadedIds = new Set(uploaded.filter((id): id is string => Boolean(id)));
      const deletedIds = new Set(deleted.filter((id): id is string => Boolean(id)));
      if (uploadedIds.size || deletedIds.size) setData((current) => ({
        ...current,
        pendingSyncIds: current.pendingSyncIds.filter((id) => !uploadedIds.has(id)),
        pendingDeleteIds: current.pendingDeleteIds.filter((id) => !deletedIds.has(id)),
      }));
      if (uploaded.some((id) => !id) || deleted.some((id) => !id)) retryTimer = window.setTimeout(() => setSyncPulse((pulse) => pulse + 1), 5_000);
    };
    void synchronize();
    return () => { cancelled = true; if (retryTimer) window.clearTimeout(retryTimer); };
  }, [data.movements, data.pendingSyncIds, data.pendingDeleteIds, online, remoteReadyId, syncPulse, user?.id, user?.isDemo, sessionStatus, isConfigured]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((current) => ({ ...current, settings: { ...current.settings, ...patch } }));
  }, []);

  const setTheme = useCallback((theme: ThemeMode) => {
    setData((current) => ({ ...current, theme }));
    document.documentElement.dataset.theme = theme;
  }, []);

  const setSkin = useCallback((skin: ThemeSkin) => {
    setData((current) => ({ ...current, skin }));
  }, []);

  const toggleTheme = useCallback(() => {
    const nextTheme: ThemeMode = data.theme === 'light' ? 'dark' : 'light';
    setData((current) => ({ ...current, theme: nextTheme }));
    document.documentElement.dataset.theme = nextTheme;
  }, [data.theme]);

  const addMovement = useCallback((input: MovementInput) => {
    const id = createId();
    const platform = data.settings.platforms.find((item) => item.id === input.platformId);
    const movement: Movement = {
      id,
      type: input.type,
      amount: input.amount,
      tip: input.type === 'income' ? input.tip || 0 : 0,
      platformId: input.platformId,
      paymentMethod: input.paymentMethod,
      currency: data.settings.currency,
      category: input.category,
      km: input.km,
      note: input.note,
      createdAt: input.createdAt || new Date().toISOString(),
      commissionRate: platform?.commission || 0,
      exchangeRate: data.settings.exchangeRate,
    };
    const shouldSync = Boolean(user && !user.isDemo && supabase);
    setData((current) => ({
      ...current,
      movements: [movement, ...current.movements],
      pendingSyncIds: shouldSync ? [...new Set([...current.pendingSyncIds, id])] : current.pendingSyncIds,
    }));
    setMovementRegistrationPulse((pulse) => pulse + 1);
    if (data.settings.soundOnRegister) playConfirmationSound();
    return movement;
  }, [data.settings.platforms, data.settings.currency, data.settings.exchangeRate, data.settings.soundOnRegister, user]);

  const updateMovement = useCallback((id: string, input: MovementInput) => {
    const shouldSync = Boolean(user && !user.isDemo && supabase);
    setData((current) => {
      const existing = current.movements.find((movement) => movement.id === id);
      if (!existing) return current;
      const platform = current.settings.platforms.find((item) => item.id === input.platformId);
      const updated: Movement = {
        ...existing,
        ...input,
        id,
        tip: input.type === 'income' ? input.tip || 0 : 0,
        createdAt: input.createdAt || existing.createdAt,
        commissionRate: platform?.commission ?? existing.commissionRate ?? 0,
        currency: current.settings.currency,
        exchangeRate: current.settings.exchangeRate,
      };
      return {
        ...current,
        movements: current.movements.map((movement) => movement.id === id ? updated : movement),
        pendingSyncIds: shouldSync ? [...new Set([...current.pendingSyncIds, id])] : current.pendingSyncIds,
        pendingDeleteIds: current.pendingDeleteIds.filter((pendingId) => pendingId !== id),
      };
    });
  }, [user]);

  const removeMovement = useCallback((id: string) => {
    const shouldSync = Boolean(user && !user.isDemo && supabase);
    setData((current) => {
      return {
        ...current,
        movements: current.movements.filter((movement) => movement.id !== id),
        pendingSyncIds: current.pendingSyncIds.filter((pendingId) => pendingId !== id),
        pendingDeleteIds: shouldSync ? [...new Set([...current.pendingDeleteIds, id])] : current.pendingDeleteIds,
      };
    });
  }, [user]);

  const exportBackup = useCallback(() => {
    const payload = { product: 'Nexochek', version: 1, exportedAt: new Date().toISOString(), user: user?.name, ...data };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `nexochek-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }, [data, user?.name]);

  const resetDemo = useCallback(() => {
    const fresh = emptyFinanceData(user?.country || 'VE', true);
    fresh.movements = makeSampleMovements(fresh.settings.country);
    fresh.settings = { ...DEFAULT_SETTINGS, country: fresh.settings.country, currency: fresh.settings.currency, exchangeRate: fresh.settings.exchangeRate, platforms: fresh.settings.platforms };
    setData(fresh);
  }, [user?.country]);

  const visibleData = useMemo(() => user && dataOwnerId !== user.id ? emptyFinanceData(user.country, Boolean(user.isDemo)) : data, [data, dataOwnerId, user?.id, user?.country, user?.isDemo]);
  const value = useMemo(() => ({ data: visibleData, updateSettings, setTheme, setSkin, toggleTheme, movementRegistrationPulse, addMovement, updateMovement, removeMovement, exportBackup, resetDemo }), [visibleData, updateSettings, setTheme, setSkin, toggleTheme, movementRegistrationPulse, addMovement, updateMovement, removeMovement, exportBackup, resetDemo]);
  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance() {
  const context = useContext(FinanceContext);
  if (!context) throw new Error('useFinance debe utilizarse dentro de FinanceProvider');
  return context;
}
