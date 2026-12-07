import { ArrowRight, Check, MailCheck, ShieldCheck, Sparkles, TimerReset } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { PwaInstallButton } from '../components/PwaInstallButton';
import { useAuth } from '../context/AuthContext';
import { usePwa } from '../context/PwaContext';

interface WelcomeNavigationState {
  name?: string;
  confirmationRequired?: boolean;
  next?: string;
}

function expiryLabel(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('es', { dateStyle: 'long' }).format(date);
}

export default function WelcomePage() {
  const { user, trial, trialLoading, trialError, trialConsentRequired, isConfigured } = useAuth();
  const { isStandalone, wasInstalled, openApp } = usePwa();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Bienvenido | NexoCheck';
    return () => { document.title = previousTitle; };
  }, []);
  useEffect(() => {
    if (!user || (!isStandalone && !wasInstalled)) return;
    if (isStandalone) navigate('/app', { replace: true });
    else openApp('/app', true);
  }, [isStandalone, wasInstalled, user?.id, navigate, openApp]);
  const state = (location.state || {}) as WelcomeNavigationState;
  const confirmationRequired = state.confirmationRequired === true && !user;
  const nextPath = (() => {
    if (!state.next) return null;
    try {
      const target = new URL(state.next, window.location.origin);
      return target.origin === window.location.origin && (target.pathname === '/app' || target.pathname.startsWith('/app/'))
        ? `${target.pathname}${target.search}${target.hash}`
        : null;
    } catch {
      return null;
    }
  })();
  const loginPath = confirmationRequired && nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login';
  const displayName = user?.name || state.name || '';
  const firstName = displayName.trim().split(/\s+/)[0];
  const trialEndsAt = expiryLabel(trial?.expiresAt);
  const trialBlocked = trial?.status === 'used' || trial?.status === 'expired';
  const trialDaysRemaining = trial?.remainingDays ?? 30;

  return <div className="welcome-page">
    <header className="welcome-header"><Brand /><Link className="welcome-back-link" to="/">Volver al sitio público</Link></header>
    <main className="welcome-card">
      <div className="welcome-orbit"><img src="/assets/nexochek-mark-512.png" alt="Isotipo NexoCheck" draggable={false} /></div>
      <span className="eyebrow eyebrow-on-light">UN NUEVO COMIENZO, CON MÁS CLARIDAD</span>
      <h1>{firstName ? `¡Bienvenido, ${firstName}!` : '¡Te damos la bienvenida a NexoCheck!'}</h1>
      <p className="welcome-lead">Cada jornada suma. NexoCheck te ayuda a ordenar viajes, entregas, gastos y metas para que puedas ver con claridad lo que realmente te queda, estés donde estés.</p>
      {confirmationRequired ? <div className="welcome-confirmation"><MailCheck size={19} /><div><strong>Confirma tu correo para activar tu cuenta</strong><span>Te enviamos el enlace de confirmación. Cuando termines, vuelve e inicia sesión; tus 30 días gratis se activan al entrar por primera vez.</span></div></div> : <div className={`welcome-trial${trial?.status === 'used' || trial?.status === 'expired' ? ' welcome-trial-blocked' : ''}`}><span className="welcome-trial-icon"><TimerReset size={18} /></span><div><strong>{trialLoading ? 'Preparando tu prueba gratuita…' : trialConsentRequired ? 'Confirma cómo se administra tu prueba' : trial?.status === 'active' ? 'Tu primer mes gratis ya está activo' : trial?.status === 'paid' ? 'Tu Pase Pago está activo' : trial?.status === 'used' ? 'Este dispositivo ya utilizó su prueba gratuita' : trial?.status === 'expired' && trial.startedElsewhere ? 'La prueba de este equipo ya venció' : trial?.status === 'expired' ? 'Tu prueba gratuita terminó' : trialError ? 'No pudimos validar tu prueba' : isConfigured && user && !user.isDemo ? 'Tienes 30 días gratis para empezar' : 'Explora NexoCheck en modo local'}</strong><span>{trial?.startedElsewhere && trialEndsAt ? `Este periodo comenzó antes con otra cuenta o instalación y vence el ${trialEndsAt}; ${trial.status === 'active' ? `te quedan ${trialDaysRemaining} ${trialDaysRemaining === 1 ? 'día' : 'días'} y ` : ''}cambiar de equipo no inicia otra prueba ni reinicia el plazo.` : trialConsentRequired ? 'La prueba no empezará hasta revisar y aceptar el aviso dentro de NexoCheck.' : trial?.status === 'active' && trialEndsAt ? `Te quedan ${trialDaysRemaining} ${trialDaysRemaining === 1 ? 'día' : 'días'}; vence el ${trialEndsAt}.` : trial?.status === 'paid' && trialEndsAt ? `Pase activo hasta el ${trialEndsAt}.` : trial?.status === 'used' || trial?.status === 'expired' ? trial.startedElsewhere ? 'Este equipo ya tiene un periodo de prueba registrado y no puede iniciar otro. Consulta los paquetes para continuar.' : 'Para continuar en el espacio operativo, activa un Pase Pago.' : trialError ? 'Inicia sesión cuando tengas conexión para volver a validar tu acceso.' : 'Sin rastreo GPS y con tus registros bajo tu control.'}</span></div><Check size={17} /></div>}
      <div className="welcome-actions">
        <PwaInstallButton className="button button-primary button-large full-width" label="Instalar NexoCheck" openLabel="Abrir NexoCheck" />
        <Link className="button button-soft button-large full-width" to={trialBlocked ? '/app/activate#paquetes' : user ? '/app' : loginPath}>{trialBlocked ? 'Ver paquetes y activar Pase' : user ? 'Ir a mi espacio privado' : 'Iniciar sesión para continuar'}<ArrowRight size={16} /></Link>
      </div>
      <div className="welcome-install-tip"><Sparkles size={15} /><span>En Android usa Chrome → menú ⋮ → “Instalar app”. En iPhone usa Safari → Compartir → “Añadir a pantalla de inicio”.</span></div>
      <p className="welcome-trust"><ShieldCheck size={14} /> Tu información queda asociada a tu cuenta NexoCheck y protegida en tu espacio privado.</p>
    </main>
    <footer className="welcome-footer">© {new Date().getFullYear()} NexoCheck · Tu camino, tus números.</footer>
  </div>;
}
