import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, AtSign, Eye, EyeOff, LockKeyhole, Mail, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';
import { clearPendingDeviceTrialConsent, recordPendingDeviceTrialConsent } from '../lib/deviceFingerprint';
import { COUNTRIES } from '../data/defaults';
import { detectCountry } from '../lib/countryDetection';
import type { CountryCode } from '../types';

const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '';

function referralFromSearch(search: string) {
  const params = new URLSearchParams(search);
  const directReferral = params.get('ref')?.trim();
  if (directReferral) return directReferral.toUpperCase();

  const next = params.get('next')?.trim();
  if (!next) return '';
  try {
    const destination = new URL(next, window.location.origin);
    if (destination.origin !== window.location.origin) return '';
    return new URLSearchParams(destination.search).get('ref')?.trim().toUpperCase() || '';
  } catch {
    return '';
  }
}

export default function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { isStandalone, wasInstalled, openApp } = usePwa();
  const navigate = useNavigate();
  const location = useLocation();
  const isRegister = mode === 'register' || (isStandalone && new URLSearchParams(location.search).get('mode') === 'register');
  const { signIn, signInWithGoogle, signUp, enterDemo, isConfigured } = useAuth();
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${isRegister ? 'Crea tu cuenta' : 'Inicia sesión'} | NexoCheck`;
    return () => { document.title = previousTitle; };
  }, [isRegister]);
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState<CountryCode>('VE');
  const [countrySource, setCountrySource] = useState('');
  const countryTouched = useRef(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [registrationConsent, setRegistrationConsent] = useState(false);
  const captchaContainer = useRef<HTMLDivElement>(null);
  const captchaWidgetId = useRef<string | undefined>(undefined);
  const [referralCode, setReferralCode] = useState(() => referralFromSearch(location.search));
  const requestedNext = new URLSearchParams(location.search).get('next');
  const next = (() => {
    if (!requestedNext) return '/app';
    try {
      const url = new URL(requestedNext, window.location.origin);
      return url.origin === window.location.origin && (url.pathname === '/app' || url.pathname.startsWith('/app/'))
        ? `${url.pathname}${url.search}${url.hash}`
        : '/app';
    } catch {
      return '/app';
    }
  })();
  const authSwitchBase = isStandalone || isRegister ? '/login' : '/registro';
  const authSwitchParams = new URLSearchParams();
  if (isStandalone && !isRegister) authSwitchParams.set('mode', 'register');
  if (referralCode) authSwitchParams.set('ref', referralCode);
  if (requestedNext) authSwitchParams.set('next', next);
  const authSwitchQuery = authSwitchParams.toString();
  const authSwitchPath = `${authSwitchBase}${authSwitchQuery ? `?${authSwitchQuery}` : ''}`;
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(() => new URLSearchParams(location.search).get('session') === 'replaced'
    ? 'Tu sesión anterior se cerró porque se inició otra en tu cuenta. NexoCheck permite una sesión activa por cuenta; inicia sesión para continuar.'
    : '');

  useEffect(() => {
    if (!isRegister) return;
    let active = true;
    let timeZone = '';
    try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* The country can always be selected manually. */ }
    void detectCountry(timeZone).then((suggestion) => {
      if (!active) return;
      if (!countryTouched.current && suggestion.country) setCountry(suggestion.country);
      setCountrySource(suggestion.source);
    });
    return () => { active = false; };
  }, [isRegister]);

  useEffect(() => {
    if (!isConfigured || !turnstileSiteKey) return;
    let active = true;
    let script: HTMLScriptElement | null = null;
    const renderWidget = () => {
      if (!active || !captchaContainer.current || !window.turnstile || captchaWidgetId.current) return;
      captchaWidgetId.current = window.turnstile.render(captchaContainer.current, {
        sitekey: turnstileSiteKey,
        theme: 'auto',
        size: window.innerWidth < 360 ? 'compact' : 'normal',
        callback: (token) => { setCaptchaToken(token); setCaptchaError(''); },
        'expired-callback': () => setCaptchaToken(''),
        'error-callback': () => { setCaptchaToken(''); setCaptchaError('No se pudo verificar el reto. Recarga la página e inténtalo de nuevo.'); },
      });
    };
    const handleScriptError = () => { if (active) setCaptchaError('No se pudo cargar la verificación anti-bots. Revisa tu conexión.'); };
    if (window.turnstile) renderWidget();
    else {
      const existing = document.querySelector<HTMLScriptElement>('script[data-nexochek-turnstile]');
      script = existing || document.createElement('script');
      if (!existing) {
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.nexochekTurnstile = 'true';
        document.head.appendChild(script);
      }
      script.addEventListener('load', renderWidget);
      script.addEventListener('error', handleScriptError);
    }
    return () => {
      active = false;
      script?.removeEventListener('load', renderWidget);
      script?.removeEventListener('error', handleScriptError);
      if (captchaWidgetId.current && window.turnstile) {
        window.turnstile.remove(captchaWidgetId.current);
        captchaWidgetId.current = undefined;
      }
    };
  }, [isConfigured]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isRegister && !registrationConsent) {
      setError('Para crear una cuenta, acepta los Términos de servicio y la Política de privacidad.');
      return;
    }
    if (isConfigured && turnstileSiteKey && !captchaToken) {
      setError(captchaError || 'Completa la verificación anti-bots para continuar.');
      return;
    }
    if (isRegister && isConfigured) recordPendingDeviceTrialConsent(identifier);
    setBusy(true); setError(''); setMessage('');
    let result: Awaited<ReturnType<typeof signIn>>;
    try {
      result = isRegister
        ? await signUp({ name, identifier, password, country, referralCode, captchaToken: captchaToken || undefined })
        : await signIn(identifier, password, captchaToken || undefined);
    } catch {
      if (isRegister && isConfigured) clearPendingDeviceTrialConsent();
      setBusy(false);
      setError('No pudimos conectar con el servicio de acceso. Revisa tu conexión e inténtalo de nuevo.');
      setCaptchaToken('');
      if (captchaWidgetId.current) window.turnstile?.reset(captchaWidgetId.current);
      return;
    }
    setBusy(false);
    if (result.error) {
      if (isRegister && isConfigured) clearPendingDeviceTrialConsent();
      setError(result.error);
      setCaptchaToken('');
      if (captchaWidgetId.current) window.turnstile?.reset(captchaWidgetId.current);
      return;
    }
    if (result.confirmationRequired) {
      navigate('/bienvenida', { replace: true, state: { name: name.trim(), confirmationRequired: true, next: requestedNext ? next : undefined } });
      return;
    }
    setMessage(result.message || 'Listo.');
    const destination = isRegister ? (requestedNext ? next : (isStandalone || wasInstalled ? '/app' : '/bienvenida')) : next;
    const navigationState = isRegister && !isStandalone && !wasInstalled && !requestedNext ? { state: { name: name.trim() } } : undefined;
    window.setTimeout(() => {
      if (!isStandalone && (!isRegister || wasInstalled)) openApp(destination, true);
      else navigate(destination, { ...navigationState, replace: true });
    }, 260);
  };

  const continueWithGoogle = async () => {
    if (isRegister && !registrationConsent) {
      setError('Para crear una cuenta, acepta los Términos de servicio y la Política de privacidad.');
      return;
    }
    if (isRegister && isConfigured) recordPendingDeviceTrialConsent(identifier);
    setBusy(true); setError(''); setMessage('');
    const result = await signInWithGoogle(isRegister ? country : undefined);
    setBusy(false);
    if (result.error) {
      if (isRegister && isConfigured) clearPendingDeviceTrialConsent();
      setError(result.error);
    }
  };

  const demo = () => { enterDemo(); navigate('/app'); };

  return <div className={`auth-page${isStandalone ? ' auth-page--app' : ''}`}><div className="auth-brand"><Brand to={isStandalone ? '/login' : '/'} />{!isStandalone && <Link to="/" className="back-to-site"><ArrowLeft size={15} /> Sitio público</Link>}</div><div className="auth-layout">{!isStandalone && <section className="auth-side protected-copy"><div className="auth-side-glow" /><div className="auth-side-content"><div className="auth-orbit"><img src="/assets/nexochek-mark-512.png" alt="Isotipo NexoCheck" draggable={false} /></div><span className="eyebrow">EL CAMINO ES TUYO</span><h1>Conoce lo que<br /><span>realmente ganas.</span></h1><p>Un espacio privado para ordenar tu jornada, ver el panorama completo y avanzar a tu manera.</p><div className="auth-side-points"><span><ShieldCheck size={15} /> Tus registros, bajo tu control</span><span><Sparkles size={15} /> Hecho para trabajar en movimiento</span></div></div><div className="auth-side-foot">NexoCheck · Tu centro de control financiero en la calle</div></section>}<main className="auth-main"><div className="auth-card"><div className="auth-topline"><span className="auth-icon"><LockKeyhole size={17} /></span><span>{isStandalone ? (isRegister ? 'NUEVA CUENTA' : 'ACCESO A TU ESPACIO') : (isRegister ? 'CREA TU CUENTA A TU RITMO' : 'QUÉ BUENO VOLVER A VERTE')}</span><span className="auth-topline-dot" /></div><h2>{isStandalone ? (isRegister ? 'Crear cuenta' : 'Iniciar sesión') : (isRegister ? 'Crea tu cuenta.' : 'Inicia sesión.')}</h2><p className="auth-intro">{isStandalone ? (isRegister ? 'Configura tu espacio para empezar.' : 'Entra para continuar tu jornada.') : (isRegister ? 'Tu centro de control financiero empieza aquí.' : 'Tus números están a un paso.')}</p><form className="auth-form" onSubmit={submit}>
          {isRegister && <div className="field-group"><label htmlFor="auth-name">¿Cómo te llamas?</label><div className="auth-input-wrap"><AtSign size={16} /><input id="auth-name" type="text" autoComplete="name" placeholder="Tu nombre" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required /></div></div>}
          <div className="field-group"><label htmlFor="auth-identifier">Correo electrónico</label><div className="auth-input-wrap"><Mail size={16} /><input id="auth-identifier" type="email" autoComplete="email" placeholder="tu@correo.com" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required /></div><span className="field-hint">Usa tu correo para crear una cuenta o iniciar sesión.</span></div>
          <div className="field-group"><div className="label-row"><label htmlFor="auth-password">Contraseña</label>{!isRegister && <button className="text-link-button" type="button" onClick={() => setMessage('El restablecimiento automático aún no está disponible. Contacta al equipo de NexoCheck para recuperar el acceso.')}>¿La olvidaste?</button>}</div><div className="auth-input-wrap"><LockKeyhole size={16} /><input id="auth-password" type={showPassword ? 'text' : 'password'} autoComplete={isRegister ? 'new-password' : 'current-password'} placeholder={isRegister ? 'Al menos 8 caracteres' : 'Tu contraseña'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={isRegister ? 8 : undefined} required /><button type="button" className="password-toggle" aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></div>
          {isRegister && <div className="field-group"><label htmlFor="auth-country">País y moneda de trabajo</label><select id="auth-country" value={country} onChange={(event) => { countryTouched.current = true; setCountrySource('manual'); setCountry(event.target.value as CountryCode); }}>{(Object.entries(COUNTRIES) as [CountryCode, typeof COUNTRIES['VE']][]).map(([code, details]) => <option key={code} value={code}>{details.flag} {details.label} · {details.currency}</option>)}</select><span className="field-hint">{countrySource === 'manual' ? 'Selección editable. No usamos GPS.' : countrySource === 'timezone-disambiguated' ? 'Sugerencia de red y zona horaria; no usamos GPS. Puedes cambiarla.' : countrySource === 'vercel' ? 'Sugerencia por región de conexión; puedes cambiarla. No usamos GPS.' : countrySource === 'timezone' ? 'Sugerencia por zona horaria del dispositivo; puedes cambiarla. No usamos GPS.' : 'Sin GPS: sugerencia de país opcional, siempre editable.'}</span></div>}
          {isRegister && <div className="field-group"><label htmlFor="auth-referral">Código de invitación <span className="optional-label">opcional</span></label><div className="auth-input-wrap"><Sparkles size={16} /><input id="auth-referral" type="text" autoComplete="off" maxLength={17} placeholder="NEXO-123ABC" value={referralCode} onChange={(event) => setReferralCode(event.target.value.toUpperCase())} /></div><span className="field-hint">Si alguien te invitó, sus días de regalo quedan asociados a tu cuenta.</span></div>}
          {isRegister && <label className="device-trial-consent-field"><input type="checkbox" checked={registrationConsent} onChange={(event) => setRegistrationConsent(event.target.checked)} required /><span>Acepto los <Link to="/terminos" replace={isStandalone}>Términos de servicio</Link> y la <Link to="/privacidad" replace={isStandalone}>Política de privacidad</Link>. Autorizo a NexoCheck a usar un identificador aleatorio y hashes de señales generales del navegador para limitar el beneficio de 30 días por cuenta e instalación. No identifica el equipo con certeza. No usamos GPS ni cámara ni vendemos información personal.</span></label>}
          {isConfigured && turnstileSiteKey && <div className="auth-turnstile-wrap"><div className="auth-turnstile" ref={captchaContainer} /><span>Verificación protegida contra registros automatizados.</span></div>}
          {captchaError && <div className="auth-feedback error-feedback" role="alert">{captchaError}</div>}
          {error && <div className="auth-feedback error-feedback" role="alert">{error}</div>}{message && <div className="auth-feedback success-feedback" role="status">{message}</div>}
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>{busy ? 'Un momento…' : isRegister ? 'Crear mi cuenta' : 'Entrar a mi espacio'}{!busy && <ArrowRight size={16} />}</button>
        </form>
        <div className="auth-switch">{isRegister ? '¿Ya tienes cuenta?' : '¿Primera vez aquí?'} <Link to={authSwitchPath}>{isRegister ? 'Inicia sesión' : 'Crea tu cuenta'}</Link></div>
        <div className="auth-divider"><span />también puedes<span /></div>
        <button className="button button-google" type="button" onClick={() => { void continueWithGoogle(); }} disabled={busy}>
          <svg aria-hidden="true" viewBox="0 0 48 48" width="18" height="18"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.7h11c-.5 2.5-1.9 4.6-4.1 6v5h6.6c3.9-3.6 6.1-8.8 6.1-14.6z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2C9.2 39.4 16 44 24 44z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6z"/><path fill="#EA4335" d="M24 11.8c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.7 29.5 4 24 4 16 4 9.2 8.6 5.8 15.2l6.8 5.2c1.6-4.8 6.1-8.6 11.4-8.6z"/></svg>
          Continuar con Google
        </button>
        <div className="auth-divider"><span />o<span /></div>
        <button className="button button-demo" type="button" onClick={demo}><MessageCircle size={16} /> Explorar en modo demo</button>
        <p className="auth-privacy">{isRegister ? "También puedes consultar" : "Consulta"} <Link to="/terminos" replace={isStandalone}>Términos de servicio</Link> y <Link to="/privacidad" replace={isStandalone}>Política de privacidad</Link>.</p>
        <div className="auth-storage"><span className={`storage-pip${isConfigured ? ' storage-cloud' : ''}`} />{isConfigured ? 'Conexión segura con NexoCheck' : 'Modo local · datos de prueba en este dispositivo'}</div>
      </div></main></div>{!isStandalone && <footer className="auth-footer"><span>© NexoCheck · Tu camino, tus números</span><span><ShieldCheck size={13} /> No pedimos contraseñas de apps externas.</span></footer>}</div>;
}
