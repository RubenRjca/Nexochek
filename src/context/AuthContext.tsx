import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppUser, CountryCode, CurrencyCode } from '../types';
import { COUNTRIES } from '../data/defaults';
import { getDeviceId } from '../lib/deviceId';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const SESSION_KEY = 'nexochek.local-session';

export type DeviceTrialStatus = 'active' | 'paid' | 'expired' | 'used';
export interface DeviceTrial {
  status: DeviceTrialStatus;
  startedAt: string | null;
  expiresAt: string | null;
}

type AuthResult = { error?: string; message?: string; confirmationRequired?: boolean };
interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  isConfigured: boolean;
  trial: DeviceTrial | null;
  trialLoading: boolean;
  trialError: string | null;
  refreshTrial: () => void;
  signIn: (identifier: string, password: string, captchaToken?: string) => Promise<AuthResult>;
  signInWithGoogle: (redirectTo: string) => Promise<AuthResult>;
  signUp: (details: { name: string; identifier: string; password: string; country: CountryCode; referralCode?: string; captchaToken?: string; phoneChannel?: 'sms' | 'whatsapp' }) => Promise<AuthResult>;
  enterDemo: () => void;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<AuthResult>;
  updateUser: (patch: Partial<AppUser>) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function localUserId(identifier: string) {
  return `local-${encodeURIComponent(identifier.trim().toLowerCase())}`;
}

function userFromSupabase(raw: { id: string; email?: string; phone?: string; user_metadata?: Record<string, unknown> }): AppUser {
  const metadata = raw.user_metadata || {};
  const countryCandidate = String(metadata.country || 'VE') as CountryCode;
  const country = countryCandidate in COUNTRIES ? countryCandidate : 'VE';
  const currencyCandidate = String(metadata.currency || COUNTRIES[country].currency) as CurrencyCode;
  const currency = (['VES', 'COP', 'PEN'] as string[]).includes(currencyCandidate) ? currencyCandidate : COUNTRIES[country].currency;
  const displayName = String(metadata.full_name || metadata.name || raw.email?.split('@')[0] || raw.phone || 'Mi cuenta');
  return {
    id: raw.id,
    name: displayName,
    email: raw.email,
    phone: raw.phone,
    country,
    currency,
    avatar: typeof metadata.avatar_url === 'string' ? metadata.avatar_url : undefined,
    isDemo: false,
  };
}

function deviceTrialFromRpc(value: unknown): DeviceTrial | null {
  const payload = Array.isArray(value) ? value[0] : value;
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const status = record.status;
  if (status !== 'active' && status !== 'paid' && status !== 'expired' && status !== 'used') return null;
  const startedAt = typeof record.started_at === 'string' ? record.started_at : null;
  const expiresAt = typeof record.expires_at === 'string' ? record.expires_at : null;
  return { status, startedAt, expiresAt };
}

function readLocalUser(): AppUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) as AppUser : null;
  } catch {
    return null;
  }
}

function writeLocalUser(user: AppUser | null) {
  try {
    if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Private browsing can disable storage; the session still works in memory.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(() => isSupabaseConfigured ? null : readLocalUser());
  const [loading, setLoading] = useState(Boolean(isSupabaseConfigured));
  const [trial, setTrial] = useState<DeviceTrial | null>(null);
  const [trialLoading, setTrialLoading] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialRefresh, setTrialRefresh] = useState(0);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setUser(data.session?.user ? userFromSupabase(data.session.user) : null);
        setLoading(false);
      }
    }).catch(() => mounted && setLoading(false));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setUser(session?.user ? userFromSupabase(session.user) : null);
      setLoading(false);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const currentUser = user;
    const client = supabase;
    if (!currentUser || currentUser.isDemo || !client) {
      setTrial(null);
      setTrialLoading(false);
      setTrialError(null);
      return;
    }
    let active = true;
    setTrial(null);
    setTrialLoading(true);
    setTrialError(null);
    const claimTrial = async () => {
      try {
        const { data, error } = await client.rpc('nexochek_claim_device_trial', { p_device_id: getDeviceId() });
        if (!active) return;
        if (error) {
          setTrialError('No pudimos verificar el periodo de prueba con el servidor.');
          setTrialLoading(false);
          return;
        }
        const result = deviceTrialFromRpc(data);
        if (!result) {
          setTrialError('El servidor devolvió un estado de acceso que no reconocemos.');
          setTrialLoading(false);
          return;
        }
        setTrial(result);
        setTrialLoading(false);
      } catch {
        if (!active) return;
        setTrialError('No pudimos conectar con el servicio de prueba. Revisa tu conexión e inténtalo de nuevo.');
        setTrialLoading(false);
      }
    };
    void claimTrial();
    return () => { active = false; };
  }, [user?.id, user?.isDemo, trialRefresh]);

  useEffect(() => {
    if ((trial?.status !== 'active' && trial?.status !== 'paid') || !trial.expiresAt) return;
    const expiresAt = new Date(trial.expiresAt).getTime();
    if (!Number.isFinite(expiresAt)) return;
    const timer = window.setTimeout(() => setTrialRefresh((refresh) => refresh + 1), Math.min(Math.max(0, expiresAt - Date.now() + 1_000), 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [trial?.status, trial?.expiresAt]);

  const refreshTrial = useCallback(() => {
    setTrialError(null);
    setTrialLoading(true);
    setTrialRefresh((refresh) => refresh + 1);
  }, []);

  const signIn = async (identifier: string, password: string, captchaToken?: string): Promise<AuthResult> => {
    if (supabase) {
      const normalized = identifier.trim();
      const credentials = normalized.includes('@') ? { email: normalized, password } : { phone: normalized, password };
      const { error } = await supabase.auth.signInWithPassword({ ...credentials, options: captchaToken ? { captchaToken } : undefined });
      return error ? { error: error.message } : { message: 'Sesión iniciada.' };
    }
    if (!identifier.trim() || !password) return { error: 'Completa tu correo o teléfono y tu contraseña.' };
    const normalized = identifier.trim();
    const localId = localUserId(normalized);
    const previous = readLocalUser();
    const isSameUser = previous?.id === localId;
    const isEmail = normalized.includes('@');
    const localUser: AppUser = {
      id: localId,
      name: isSameUser ? previous.name : (isEmail ? normalized.split('@')[0] : 'Mi cuenta'),
      email: isEmail ? normalized : undefined,
      phone: isEmail ? undefined : normalized,
      country: isSameUser ? previous.country : 'VE',
      currency: isSameUser ? previous.currency : 'VES',
      isDemo: true,
    };
    writeLocalUser(localUser);
    setUser(localUser);
    return { message: 'Sesión local iniciada en este dispositivo.' };
  };

  const signInWithGoogle = async (redirectTo: string): Promise<AuthResult> => {
    if (!supabase) return { error: 'Configura Supabase Auth antes de iniciar sesión con Google.' };
    getDeviceId();
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, queryParams: { prompt: 'select_account' } },
      });
      return error ? { error: error.message } : { message: 'Conectando con Google…' };
    } catch {
      return { error: 'No se pudo iniciar Google OAuth. Verifica que el proveedor Google esté habilitado en Supabase.' };
    }
  };

  const signUp = async ({ name, identifier, password, country, referralCode, captchaToken, phoneChannel = 'sms' }: { name: string; identifier: string; password: string; country: CountryCode; referralCode?: string; captchaToken?: string; phoneChannel?: 'sms' | 'whatsapp' }): Promise<AuthResult> => {
    if (!name.trim() || !identifier.trim() || password.length < 8) return { error: 'Revisa tus datos. La contraseña debe tener al menos 8 caracteres.' };
    getDeviceId();
    if (supabase) {
      const normalized = identifier.trim();
      const credentials = normalized.includes('@')
        ? { email: normalized, password }
        : { phone: normalized, password };
      const { data, error } = await supabase.auth.signUp({
        ...credentials,
        options: {
          data: { full_name: name, country, referral_code: referralCode?.trim().toUpperCase().slice(0, 17) || null },
          emailRedirectTo: `${window.location.origin}/bienvenida`,
          ...(captchaToken ? { captchaToken } : {}),
          ...('phone' in credentials ? { channel: phoneChannel } : {}),
        },
      });
      if (error) return { error: error.message };
      if (!data.session) return { confirmationRequired: true, message: 'Te enviamos un enlace o código para confirmar tu cuenta.' };
      return { message: 'Tu cuenta está lista.' };
    }
    const localUser: AppUser = {
      id: localUserId(identifier),
      name: name.trim(),
      email: identifier.includes('@') ? identifier.trim() : undefined,
      phone: identifier.includes('@') ? undefined : identifier.trim(),
      country,
      currency: COUNTRIES[country].currency,
      isDemo: true,
    };
    writeLocalUser(localUser);
    setUser(localUser);
    return { message: 'Cuenta local creada en este dispositivo.' };
  };

  const enterDemo = () => {
    const demoUser: AppUser = {
      id: 'demo-nexochek', name: 'Andrea', email: 'andrea@nexochek.app', country: 'VE', currency: 'VES', isDemo: true,
    };
    writeLocalUser(demoUser);
    setUser(demoUser);
  };

  const signOut = async () => {
    if (supabase) await supabase.auth.signOut({ scope: 'local' });
    writeLocalUser(null);
    setUser(null);
  };

  const signOutAll = async (): Promise<AuthResult> => {
    if (supabase) {
      const { error } = await supabase.auth.signOut({ scope: 'global' });
      if (error) return { error: error.message };
    }
    writeLocalUser(null);
    setUser(null);
    return { message: 'Se cerraron las sesiones activas.' };
  };

  const updateUser = (patch: Partial<AppUser>) => {
    setUser((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      if (!supabase) writeLocalUser(next);
      else if (!current.isDemo) {
        void supabase.auth.updateUser({ data: { full_name: next.name, country: next.country, currency: next.currency, avatar_url: next.avatar } });
        void supabase.from('profiles').update({ full_name: next.name, phone: next.phone || null, country: next.country, currency: next.currency, avatar_url: next.avatar || null }).eq('id', current.id);
      }
      return next;
    });
  };

  const value = useMemo(() => ({
    user, loading, isConfigured: isSupabaseConfigured,
    trial, trialLoading, trialError, refreshTrial,
    signIn, signInWithGoogle, signUp, enterDemo, signOut, signOutAll, updateUser,
  }), [user, loading, trial, trialLoading, trialError, refreshTrial]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  return context;
}
