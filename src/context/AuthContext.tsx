import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppUser, CountryCode, CurrencyCode } from '../types';
import { COUNTRIES } from '../data/defaults';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

const SESSION_KEY = 'nexochek.local-session';

type AuthResult = { error?: string; message?: string; confirmationRequired?: boolean };
interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  isConfigured: boolean;
  signIn: (identifier: string, password: string, captchaToken?: string) => Promise<AuthResult>;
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

  const signUp = async ({ name, identifier, password, country, referralCode, captchaToken, phoneChannel = 'sms' }: { name: string; identifier: string; password: string; country: CountryCode; referralCode?: string; captchaToken?: string; phoneChannel?: 'sms' | 'whatsapp' }): Promise<AuthResult> => {
    if (!name.trim() || !identifier.trim() || password.length < 8) return { error: 'Revisa tus datos. La contraseña debe tener al menos 8 caracteres.' };
    if (supabase) {
      const normalized = identifier.trim();
      const credentials = normalized.includes('@')
        ? { email: normalized, password }
        : { phone: normalized, password };
      const { data, error } = await supabase.auth.signUp({
        ...credentials,
        options: {
          data: { full_name: name, country, referral_code: referralCode?.trim().toUpperCase().slice(0, 17) || null },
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

  const value = useMemo(() => ({ user, loading, isConfigured: isSupabaseConfigured, signIn, signUp, enterDemo, signOut, signOutAll, updateUser }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  return context;
}
