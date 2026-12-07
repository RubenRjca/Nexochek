import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { AppUser, CountryCode, CurrencyCode } from '../types';
import { DEVICE_TRIAL_CONSENT_VERSION, getDeviceIdentityHashes, clearPendingDeviceTrialConsent, hasDeviceTrialConsentForUser, hasPendingDeviceTrialConsent, recordDeviceTrialConsentForUser } from '../lib/deviceFingerprint';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { DISPOSABLE_EMAIL_ERROR, isDisposableEmail } from '../lib/disposableEmail';

const SESSION_KEY = 'nexochek.local-session';
const GOOGLE_COUNTRY_KEY = 'nexochek.google-oauth-country';
const PRODUCTION_APP_ORIGIN = 'https://nexochek.vercel.app';
const SESSION_REPLACED_NOTICE = 'Tu sesión se cerró porque se inició otra en tu cuenta. Por seguridad, NexoCheck permite una sola sesión activa.';
const SESSION_TAKEN_OVER_NOTICE = 'Por seguridad, cerramos la sesión anterior de esta cuenta.';
const SESSION_VALIDATION_ERROR = 'No pudimos verificar tu sesión con el servidor. Vuelve a iniciar sesión cuando tengas conexión.';

function googleOAuthRedirectTo() {
  if (typeof window === 'undefined') return `${PRODUCTION_APP_ORIGIN}/app`;
  const hostname = window.location.hostname.toLowerCase();
  const isLoopback = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]' || hostname.endsWith('.localhost');
  const origin = import.meta.env.DEV || isLoopback ? window.location.origin : PRODUCTION_APP_ORIGIN;
  return new URL('/app', origin).toString();
}

function googleOAuthErrorMessage(message: string) {
  if (/unsupported provider|provider.{0,40}(?:not enabled|disabled)/i.test(message)) {
    return 'El acceso con Google de NexoCheck no está disponible por el momento. Puedes entrar con tu correo.';
  }
  return 'No pudimos conectar con Google para iniciar sesión en NexoCheck. Inténtalo de nuevo o usa tu correo.';
}

function authErrorMessage(message: string, action: 'sign-in' | 'sign-up') {
  if (/disposable email/i.test(message)) return DISPOSABLE_EMAIL_ERROR;
  if (/captcha|turnstile/i.test(message)) return 'No se pudo validar la verificación. Complétala de nuevo e inténtalo otra vez.';
  if (/too many requests|rate.?limit|too many emails/i.test(message)) return 'Se hicieron demasiados intentos. Espera unos minutos y vuelve a probar.';
  if (/email.*not.*confirm|not confirmed/i.test(message)) return 'Confirma tu correo desde el enlace que te enviamos antes de iniciar sesión.';
  if (/invalid login credentials|invalid credentials|invalid email or password/i.test(message)) return 'El correo o la contraseña no son correctos.';
  if (/already registered|user already exists|email.*already.*registered/i.test(message)) return 'No pudimos crear la cuenta. Inicia sesión o recupera el acceso si ya tienes una cuenta.';
  if (/weak.?password|password.{0,40}(?:short|at least|characters)/i.test(message)) return 'Elige una contraseña de al menos 8 caracteres.';
  if (/invalid email|email address.{0,30}invalid/i.test(message)) return 'Revisa que el correo esté escrito correctamente.';
  if (/signup.{0,40}(?:disabled|not allowed)|registration.{0,40}(?:disabled|not allowed)/i.test(message)) return 'El registro no está disponible por el momento. Inténtalo más tarde.';
  if (/failed to fetch|network|timeout|timed out|connection/i.test(message)) return 'No pudimos conectar con el servicio de acceso. Revisa tu conexión e inténtalo de nuevo.';
  return action === 'sign-in'
    ? 'No pudimos iniciar sesión. Revisa tus datos e inténtalo de nuevo.'
    : 'No pudimos crear tu cuenta. Verifica los datos e inténtalo de nuevo.';
}

type SessionStatus = 'idle' | 'registering' | 'active' | 'error' | 'replaced';
export type DeviceTrialStatus = 'active' | 'paid' | 'expired' | 'used';
export interface DeviceTrial {
  status: DeviceTrialStatus;
  startedAt: string | null;
  expiresAt: string | null;
  startedElsewhere: boolean;
  remainingDays: number | null;
  deviceRegistered: boolean;
}

type AuthResult = { error?: string; message?: string; confirmationRequired?: boolean };
interface SessionActivationResult {
  active: boolean;
  replaced: boolean;
  error?: string;
}
interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  isConfigured: boolean;
  sessionStatus: SessionStatus;
  sessionNotice: string | null;
  trial: DeviceTrial | null;
  trialLoading: boolean;
  trialError: string | null;
  trialConsentRequired: boolean;
  acceptDeviceTrialConsent: () => void;
  refreshTrial: () => void;
  signIn: (identifier: string, password: string, captchaToken?: string) => Promise<AuthResult>;
  signInWithGoogle: (country?: CountryCode) => Promise<AuthResult>;
  signUp: (details: { name: string; identifier: string; password: string; country: CountryCode; referralCode?: string; captchaToken?: string }) => Promise<AuthResult>;
  enterDemo: () => void;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<AuthResult>;
  updateUser: (patch: Partial<AppUser>) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isCountryCode(value: unknown): value is CountryCode {
  return value === 'VE' || value === 'CO' || value === 'PE';
}

function localUserId(identifier: string) {
  return `local-${encodeURIComponent(identifier.trim().toLowerCase())}`;
}

function userFromSupabase(raw: { id: string; email?: string; phone?: string; user_metadata?: Record<string, unknown> }): AppUser {
  const metadata = raw.user_metadata || {};
  const countryCandidate = metadata.country;
  const country = isCountryCode(countryCandidate) ? countryCandidate : 'VE';
  const currencyCandidate = String(metadata.currency || 'USD') as CurrencyCode;
  const currency = (['VES', 'COP', 'PEN', 'USD'] as string[]).includes(currencyCandidate) ? currencyCandidate : 'USD';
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

function readSessionId(accessToken: string): string | null {
  try {
    const encoded = accessToken.split('.')[1];
    if (!encoded) return null;
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as { session_id?: unknown };
    return typeof payload.session_id === 'string' ? payload.session_id : null;
  } catch {
    return null;
  }
}

function deviceTrialFromRpc(value: unknown): DeviceTrial | null {
  const payload = Array.isArray(value) ? value[0] : value;
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const status = record.status;
  if (status !== 'active' && status !== 'paid' && status !== 'expired' && status !== 'used') return null;
  const startedAt = typeof record.started_at === 'string' ? record.started_at : null;
  const expiresAt = typeof record.expires_at === 'string' ? record.expires_at : null;
  const rawRemainingDays = record.remaining_days;
  const fallbackRemainingDays = expiresAt ? Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 86_400_000)) : null;
  return {
    status,
    startedAt,
    expiresAt,
    startedElsewhere: record.started_elsewhere === true,
    remainingDays: typeof rawRemainingDays === 'number' && Number.isFinite(rawRemainingDays)
      ? Math.max(0, Math.floor(rawRemainingDays))
      : fallbackRemainingDays,
    deviceRegistered: record.device_registered === true,
  };
}

function registrationFromRpc(value: unknown): { active: boolean; replaced: boolean } | null {
  const payload = Array.isArray(value) ? value[0] : value;
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.active !== 'boolean') return null;
  return { active: record.active, replaced: record.replaced === true };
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
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('idle');
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [trial, setTrial] = useState<DeviceTrial | null>(null);
  const [trialLoading, setTrialLoading] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialConsentRequired, setTrialConsentRequired] = useState(false);
  const [trialRefresh, setTrialRefresh] = useState(0);
  const trialConsentUserIdsRef = useRef(new Set<string>());
  const activeSessionIdRef = useRef<string | null>(null);
  const activationRequestsRef = useRef(new Map<string, Promise<SessionActivationResult>>());
  const replacementRedirectRef = useRef(false);

  const activateSession = useCallback(async (session: Session): Promise<SessionActivationResult> => {
    const client = supabase;
    if (!client) {
      setSessionStatus('active');
      return { active: true, replaced: false };
    }
    const sessionId = readSessionId(session.access_token);
    if (!sessionId) {
      setSessionStatus('error');
      setSessionNotice(SESSION_VALIDATION_ERROR);
      return { active: false, replaced: false, error: SESSION_VALIDATION_ERROR };
    }
    if (activeSessionIdRef.current === sessionId) return { active: true, replaced: false };
    const pending = activationRequestsRef.current.get(sessionId);
    if (pending) return pending;

    setSessionStatus('registering');
    const request = (async (): Promise<SessionActivationResult> => {
      try {
        const { data, error } = await client.rpc('nexochek_register_active_session');
        if (error) {
          setSessionStatus('error');
          setSessionNotice(SESSION_VALIDATION_ERROR);
          return { active: false, replaced: false, error: SESSION_VALIDATION_ERROR };
        }
        const registration = registrationFromRpc(data);
        if (!registration) {
          setSessionStatus('error');
          setSessionNotice(SESSION_VALIDATION_ERROR);
          return { active: false, replaced: false, error: SESSION_VALIDATION_ERROR };
        }
        if (!registration.active) {
          activeSessionIdRef.current = null;
          setSessionStatus('replaced');
          setSessionNotice(SESSION_REPLACED_NOTICE);
          replacementRedirectRef.current = true;
          void client.auth.signOut({ scope: 'local' });
          window.location.replace('/login?session=replaced');
          return { active: false, replaced: false, error: SESSION_REPLACED_NOTICE };
        }
        activeSessionIdRef.current = sessionId;
        replacementRedirectRef.current = false;
        setSessionStatus('active');
        setSessionNotice(registration.replaced ? SESSION_TAKEN_OVER_NOTICE : null);
        return { active: true, replaced: registration.replaced };
      } catch {
        setSessionStatus('error');
        setSessionNotice(SESSION_VALIDATION_ERROR);
        return { active: false, replaced: false, error: SESSION_VALIDATION_ERROR };
      }
    })();
    activationRequestsRef.current.set(sessionId, request);
    try {
      return await request;
    } finally {
      activationRequestsRef.current.delete(sessionId);
    }
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setLoading(false);
      return;
    }
    let mounted = true;
    const receiveSession = (session: Session | null) => {
      if (!mounted) return;
      if (!session) {
        setUser(null);
        setSessionStatus('idle');
        activeSessionIdRef.current = null;
        if (!replacementRedirectRef.current) setSessionNotice(null);
        setLoading(false);
        return;
      }
      const normalizedUser = userFromSupabase(session.user);
      let countryFromRegistration: CountryCode | undefined;
      let shouldUpdateOAuthMetadata = false;
      try {
        const pendingCountry = sessionStorage.getItem(GOOGLE_COUNTRY_KEY) as CountryCode | null;
        const createdAt = Date.parse(session.user.created_at);
        const isNewGoogleAccount = session.user.app_metadata?.provider === 'google'
          && Number.isFinite(createdAt)
          && Date.now() - createdAt >= 0
          && Date.now() - createdAt < 10 * 60_000;
        if (pendingCountry && isNewGoogleAccount && isCountryCode(pendingCountry)) {
          countryFromRegistration = pendingCountry;
          normalizedUser.country = pendingCountry;
          const metadataCurrency = String(session.user.user_metadata?.currency || '');
          const hasSavedCurrency = ['VES', 'COP', 'PEN', 'USD'].includes(metadataCurrency);
          normalizedUser.currency = session.user.user_metadata?.country === pendingCountry && hasSavedCurrency
            ? metadataCurrency as CurrencyCode
            : 'USD';
          shouldUpdateOAuthMetadata = session.user.user_metadata?.country !== pendingCountry
            || session.user.user_metadata?.currency !== normalizedUser.currency;
        } else sessionStorage.removeItem(GOOGLE_COUNTRY_KEY);
      } catch {
        // The country suggestion is optional; OAuth continues if session storage is unavailable.
      }
      setUser((current) => {
        if (current?.id === normalizedUser.id) {
          normalizedUser.country = current.country;
          normalizedUser.currency = current.currency;
        }
        return normalizedUser;
      });
      setSessionStatus((current) => current === 'active' && activeSessionIdRef.current === readSessionId(session.access_token) ? 'active' : 'registering');
      window.setTimeout(() => {
        if (!mounted) return;
        void activateSession(session).then((activation) => {
          if (mounted) setLoading(false);
          if (activation.active && countryFromRegistration) {
            if (shouldUpdateOAuthMetadata) {
              const currency = normalizedUser.currency;
              void client.auth.updateUser({ data: { country: countryFromRegistration, currency } }).catch(() => { /* Finance settings still persist the selected country. */ });
            }
            void Promise.resolve(client.from('profiles').update({ country: countryFromRegistration, currency: normalizedUser.currency }).eq('id', session.user.id)).catch(() => { /* Finance settings still persist the selected country. */ });
          }
        }).catch(() => { if (mounted) setLoading(false); });
      }, 0);
    };
    client.auth.getSession().then(({ data }) => receiveSession(data.session)).catch(() => {
      if (mounted) {
        setLoading(false);
        setSessionStatus('error');
      }
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => receiveSession(session));
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [activateSession]);

  // A replaced client is denied by RLS immediately; polling/focus checks let it
  // clear local credentials and show a human-readable notice without waiting for JWT expiry.
  useEffect(() => {
    const currentUser = user;
    const client = supabase;
    if (!currentUser || currentUser.isDemo || !client || sessionStatus !== 'active') return;
    let cancelled = false;
    let checking = false;
    let timer: number | undefined;
    const check = async () => {
      if (checking || cancelled) return;
      checking = true;
      if (timer) window.clearTimeout(timer);
      const { data, error } = await client.rpc('nexochek_is_active_session');
      checking = false;
      if (cancelled) return;
      if (!error && data !== true) {
        setSessionNotice(SESSION_REPLACED_NOTICE);
        setSessionStatus('replaced');
        replacementRedirectRef.current = true;
        void client.auth.signOut({ scope: 'local' });
        window.location.replace('/login?session=replaced');
        return;
      }
      timer = window.setTimeout(() => { void check(); }, 20_000);
    };
    const checkWhenVisible = () => { if (!document.hidden) void check(); };
    timer = window.setTimeout(() => { void check(); }, 20_000);
    window.addEventListener('focus', checkWhenVisible);
    document.addEventListener('visibilitychange', checkWhenVisible);
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('focus', checkWhenVisible);
      document.removeEventListener('visibilitychange', checkWhenVisible);
    };
  }, [user?.id, user?.isDemo, sessionStatus]);

  useEffect(() => {
    const currentUser = user;
    const client = supabase;
    if (!currentUser || currentUser.isDemo || !client) {
      setTrial(null);
      setTrialLoading(false);
      setTrialError(null);
      setTrialConsentRequired(false);
      return;
    }
    if (sessionStatus !== 'active') {
      setTrial(null);
      setTrialLoading(false);
      setTrialError(sessionStatus === 'error' ? SESSION_VALIDATION_ERROR : null);
      setTrialConsentRequired(false);
      return;
    }

    let consented = trialConsentUserIdsRef.current.has(currentUser.id) || hasDeviceTrialConsentForUser(currentUser.id);
    if (!consented && hasPendingDeviceTrialConsent(currentUser.email)) {
      recordDeviceTrialConsentForUser(currentUser.id);
      clearPendingDeviceTrialConsent();
      trialConsentUserIdsRef.current.add(currentUser.id);
      consented = true;
    }
    if (!consented) {
      setTrial(null);
      setTrialLoading(false);
      setTrialError(null);
      setTrialConsentRequired(true);
      return;
    }

    setTrialConsentRequired(false);
    let active = true;
    setTrial(null);
    setTrialLoading(true);
    setTrialError(null);
    const claimTrial = async () => {
      try {
        const identity = await getDeviceIdentityHashes();
        if (!active) return;
        const { data, error } = await client.rpc('nexochek_claim_device_trial_with_hash', {
          p_device_id: identity.deviceId,
          p_device_hash: identity.deviceHash,
          p_device_match_hash: identity.deviceMatchHash,
          p_consent_version: DEVICE_TRIAL_CONSENT_VERSION,
        });
        if (!active) return;
        if (error) {
          setTrialError('No pudimos verificar el periodo de prueba con el servidor. Revisa tu conexión o inténtalo más tarde.');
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
        setTrialError('No pudimos generar una señal segura para administrar la prueba. Revisa tu conexión e inténtalo de nuevo.');
        setTrialLoading(false);
      }
    };
    void claimTrial();
    return () => { active = false; };
  }, [user?.id, user?.email, user?.isDemo, sessionStatus, trialRefresh]);

  useEffect(() => {
    if ((trial?.status !== 'active' && trial?.status !== 'paid') || !trial.expiresAt) return;
    const timer = window.setTimeout(() => setTrialRefresh((refresh) => refresh + 1), Math.min(Math.max(0, new Date(trial.expiresAt!).getTime() - Date.now() + 1_000), 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [trial?.status, trial?.expiresAt]);

  const acceptDeviceTrialConsent = useCallback(() => {
    const currentUser = user;
    if (!currentUser || currentUser.isDemo) return;
    trialConsentUserIdsRef.current.add(currentUser.id);
    recordDeviceTrialConsentForUser(currentUser.id);
    clearPendingDeviceTrialConsent();
    setTrialConsentRequired(false);
    setTrialError(null);
    setTrialLoading(true);
    setTrialRefresh((refresh) => refresh + 1);
  }, [user?.id, user?.isDemo]);

  const refreshTrial = useCallback(() => {
    setTrialError(null);
    setTrialLoading(true);
    setTrialRefresh((refresh) => refresh + 1);
  }, []);

  const signIn = async (identifier: string, password: string, captchaToken?: string): Promise<AuthResult> => {
    const normalized = identifier.trim();
    if (!normalized.includes('@') || !password) return { error: 'Completa tu correo electrónico y tu contraseña.' };

    const client = supabase;
    if (client) {
      try {
        const { data, error } = await client.auth.signInWithPassword({ email: normalized, password, options: captchaToken ? { captchaToken } : undefined });
        if (error) return { error: authErrorMessage(error.message, 'sign-in') };
        if (data.session) {
          const activation = await activateSession(data.session);
          if (!activation.active) return { error: activation.error || SESSION_VALIDATION_ERROR };
          return { message: activation.replaced ? SESSION_TAKEN_OVER_NOTICE : 'Sesión iniciada.' };
        }
        return { error: 'No se recibió una sesión de acceso válida. Completa la verificación de tu cuenta e inténtalo de nuevo.' };
      } catch {
        return { error: 'No pudimos conectar con el servicio de acceso. Revisa tu conexión e inténtalo de nuevo.' };
      }
    }

    const localId = localUserId(normalized);
    const previous = readLocalUser();
    const isSameUser = previous?.id === localId;
    const localUser: AppUser = {
      id: localId,
      name: isSameUser ? previous.name : normalized.split('@')[0],
      email: normalized,
      country: isSameUser ? previous.country : 'VE',
      currency: isSameUser ? previous.currency : 'USD',
      isDemo: true,
    };
    writeLocalUser(localUser);
    setUser(localUser);
    setSessionStatus('idle');
    return { message: 'Sesión local iniciada en este dispositivo.' };
  };

  const signInWithGoogle = async (country?: CountryCode): Promise<AuthResult> => {
    const client = supabase;
    if (!client) return { error: 'El acceso con Google de NexoCheck no está disponible ahora. Intenta con tu correo.' };
    try {
      try {
        if (country && isCountryCode(country)) sessionStorage.setItem(GOOGLE_COUNTRY_KEY, country);
        else sessionStorage.removeItem(GOOGLE_COUNTRY_KEY);
      } catch { /* Country is optional; OAuth still works when session storage is disabled. */ }
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: googleOAuthRedirectTo(), queryParams: { prompt: 'select_account' } },
      });
      if (error) {
        try { sessionStorage.removeItem(GOOGLE_COUNTRY_KEY); } catch { /* OAuth failure does not depend on browser storage. */ }
      }
      return error ? { error: googleOAuthErrorMessage(error.message) } : { message: 'Conectando con Google…' };
    } catch {
      try { sessionStorage.removeItem(GOOGLE_COUNTRY_KEY); } catch { /* OAuth remains available without this preference */ }
      return { error: 'No pudimos conectar con Google para iniciar sesión en NexoCheck. Inténtalo de nuevo o usa tu correo.' };
    }
  };

  const signUp = async ({ name, identifier, password, country, referralCode, captchaToken }: { name: string; identifier: string; password: string; country: CountryCode; referralCode?: string; captchaToken?: string }): Promise<AuthResult> => {
    const normalized = identifier.trim().toLowerCase();
    if (!name.trim() || !normalized.includes('@') || password.length < 8) return { error: 'Ingresa tu correo electrónico y una contraseña de al menos 8 caracteres.' };
    if (isDisposableEmail(normalized)) return { error: DISPOSABLE_EMAIL_ERROR };
    const client = supabase;
    if (client) {
      try {
        const { data, error } = await client.auth.signUp({
          email: normalized,
          password,
          options: {
            data: { full_name: name, country, currency: 'USD', referral_code: referralCode?.trim().toUpperCase().slice(0, 17) || null },
            emailRedirectTo: `${window.location.origin}/bienvenida`,
            ...(captchaToken ? { captchaToken } : {}),
          },
        });
        if (error) return { error: authErrorMessage(error.message, 'sign-up') };
        if (!data.session) return { confirmationRequired: true, message: 'Te enviamos un enlace para confirmar tu correo.' };
        const activation = await activateSession(data.session);
        if (!activation.active) return { error: activation.error || SESSION_VALIDATION_ERROR };
        return { message: 'Tu cuenta está lista.' };
      } catch {
        return { error: 'No pudimos conectar con el servicio de acceso. Revisa tu conexión e inténtalo de nuevo.' };
      }
    }
    const localUser: AppUser = {
      id: localUserId(normalized),
      name: name.trim(),
      email: normalized,
      country,
      currency: 'USD',
      isDemo: true,
    };
    writeLocalUser(localUser);
    setUser(localUser);
    setSessionStatus('idle');
    return { message: 'Cuenta local creada en este dispositivo.' };
  };

  const enterDemo = () => {
    const demoUser: AppUser = {
      id: 'demo-nexochek', name: 'Andrea', email: 'andrea@nexochek.app', country: 'VE', currency: 'USD', isDemo: true,
    };
    writeLocalUser(demoUser);
    setUser(demoUser);
    setSessionStatus('idle');
  };

  const signOut = async () => {
    const client = supabase;
    if (client) {
      // Remove the server-side session marker before clearing local credentials so
      // a copied access token cannot keep reading private data after sign-out.
      try { await client.rpc('nexochek_unregister_active_session'); } catch { /* local sign-out must still complete offline */ }
      try { await client.auth.signOut({ scope: 'local' }); } catch { /* clear the app's local user even if Auth is unreachable */ }
    }
    writeLocalUser(null);
    setUser(null);
    setSessionStatus('idle');
    setSessionNotice(null);
    setTrial(null);
    setTrialLoading(false);
    setTrialError(null);
    setTrialConsentRequired(false);
    activeSessionIdRef.current = null;
  };

  const signOutAll = async (): Promise<AuthResult> => {
    const client = supabase;
    let failed = false;
    if (client) {
      try { await client.rpc('nexochek_unregister_active_session'); } catch { /* do not trap the user in a session */ }
      try {
        const { error } = await client.auth.signOut({ scope: 'global' });
        if (error) failed = true;
      } catch {
        failed = true;
      }
      if (failed) {
        // The active-session marker is already removed; clear this browser too so
        // an Auth network error cannot leave a signed-in but blocked UI behind.
        try { await client.auth.signOut({ scope: 'local' }); } catch { /* local state is cleared below */ }
      }
    }
    writeLocalUser(null);
    setUser(null);
    setSessionStatus('idle');
    setSessionNotice(null);
    setTrial(null);
    setTrialLoading(false);
    setTrialError(null);
    setTrialConsentRequired(false);
    activeSessionIdRef.current = null;
    return failed
      ? { error: 'No pudimos confirmar el cierre de todas las sesiones. Este dispositivo cerró la sesión; inténtalo de nuevo más tarde.' }
      : { message: 'Se cerraron las sesiones activas.' };
  };

  const updateUser = (patch: Partial<AppUser>) => {
    if (patch.country) {
      try { sessionStorage.removeItem(GOOGLE_COUNTRY_KEY); } catch { /* The explicit country choice is also saved in Finance settings. */ }
    }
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

  const value: AuthContextValue = {
    user,
    loading,
    isConfigured: isSupabaseConfigured,
    sessionStatus,
    sessionNotice,
    trial,
    trialLoading,
    trialError,
    trialConsentRequired,
    acceptDeviceTrialConsent,
    refreshTrial,
    signIn,
    signInWithGoogle,
    signUp,
    enterDemo,
    signOut,
    signOutAll,
    updateUser,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  return context;
}
