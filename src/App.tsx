import { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck, TimerReset } from 'lucide-react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import LegalPage from './pages/LegalPage';
import AuthPage from './pages/AuthPage';
import TodayPage from './pages/TodayPage';
import WeekPage from './pages/WeekPage';
import HistoryPage from './pages/HistoryPage';
import AnalyticsPage from './pages/AnalyticsPage';
import SettingsPage from './pages/SettingsPage';
import NotFoundPage from './pages/NotFoundPage';
import { AppShell } from './components/AppShell';
import { PwaWorkspaceGate } from './components/PwaWorkspaceGate';
import { useAuth } from './context/AuthContext';
import { FinanceProvider } from './context/FinanceContext';
import { Brand } from './components/Brand';
import { ContentProtection } from './components/ContentProtection';
import { TrialAccessGate } from './components/TrialAccessGate';
import { usePwa } from './context/PwaContext';
import WelcomePage from './pages/WelcomePage';
import ActivatePassPage from './pages/ActivatePassPage';

function DeviceTrialConsentGate({ onAccept }: { onAccept: () => void }) {
  const [accepted, setAccepted] = useState(false);
  return <main className="device-trial-consent-page">
    <section className="device-trial-consent-card">
      <span className="device-trial-consent-icon"><TimerReset size={24} /></span>
      <span className="eyebrow eyebrow-on-light">NEXOCHEK · PRUEBA GRATUITA</span>
      <h1>Antes de iniciar tus 30 días</h1>
      <p>Para administrar el beneficio de prueba sin reiniciarlo al cambiar de cuenta, NexoCheck registra un identificador aleatorio de esta instalación y una señal general del navegador convertida en hash. El reloj de 30 días se valida en el servidor y queda asociado a tu cuenta.</p>
      <p>La señal es aproximada: puede cambiar si borras los datos o modificas el navegador, y no identifica tu equipo con certeza. No usamos GPS ni vendemos tu información personal.</p>
      <label className="device-trial-consent-check"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /><span>Acepto este uso del identificador para administrar mi prueba gratuita de 30 días.</span></label>
      <button className="button button-primary button-large full-width" type="button" disabled={!accepted} onClick={onAccept}>Aceptar y activar la prueba <ArrowRight size={16} /></button>
      <div className="device-trial-consent-links"><Link className="device-trial-consent-privacy" to="/terminos" replace><ShieldCheck size={14} /> Términos</Link><Link className="device-trial-consent-privacy" to="/privacidad" replace><ShieldCheck size={14} /> Privacidad</Link></div>
    </section>
  </main>;
}

function StandalonePublicEntry({ mode }: { mode: 'landing' | 'register' }) {
  const { isStandalone } = usePwa();
  const { user, loading, isConfigured, sessionStatus } = useAuth();
  const location = useLocation();

  if (!isStandalone) return mode === 'landing' ? <LandingPage /> : <AuthPage mode="register" />;

  const sessionCheckPending = loading
    || Boolean(user && isConfigured && !user.isDemo && sessionStatus !== 'active' && sessionStatus !== 'error' && sessionStatus !== 'replaced');
  if (sessionCheckPending) {
    return <div className="auth-loading" role="status" aria-live="polite"><Brand /><div className="loading-orbit" /><p>Validando tu acceso seguro…</p></div>;
  }

  if (user && (user.isDemo || !isConfigured || sessionStatus === 'active')) {
    return <Navigate to="/app" replace />;
  }

  const loginParams = new URLSearchParams();
  const referralCode = new URLSearchParams(location.search).get('ref')?.trim();
  if (referralCode) loginParams.set('ref', referralCode);
  if (sessionStatus === 'replaced') loginParams.set('session', 'replaced');
  const loginSearch = loginParams.toString();
  return <Navigate to={`/login${loginSearch ? `?${loginSearch}` : ''}`} replace />;
}

function ProtectedRoute() {
  const { user, loading, isConfigured, sessionStatus, sessionNotice, trial, trialLoading, trialError, trialConsentRequired, acceptDeviceTrialConsent } = useAuth();
  const location = useLocation();
  if (loading) return <div className="auth-loading"><Brand /><div className="loading-orbit" /><p>Preparando tu espacio privado…</p></div>;
  if (!user) {
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (isConfigured && !user.isDemo) {
    if (sessionStatus === 'registering' || sessionStatus === 'idle') return <div className="auth-loading"><Brand /><div className="loading-orbit" /><p>Validando tu sesión segura…</p></div>;
    if (sessionStatus !== 'active') return <div className="auth-loading"><Brand /><p className="session-blocked-message" role="alert">{sessionNotice || 'No pudimos verificar esta sesión.'}</p><Link className="button button-primary" to="/login">Volver a iniciar sesión</Link></div>;
    if (trialConsentRequired) return <DeviceTrialConsentGate onAccept={acceptDeviceTrialConsent} />;
    if (trialLoading || (!trial && !trialError)) return <div className="auth-loading"><Brand /><div className="loading-orbit" /><p>Verificando tu acceso…</p></div>;
    const openingActivation = location.pathname === '/app/activate';
    if (!openingActivation && (trialError || !trial || (trial.status !== 'active' && trial.status !== 'paid'))) return <TrialAccessGate error={trialError || undefined} />;
  }
  return <FinanceProvider><Outlet /></FinanceProvider>;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      window.requestAnimationFrame(() => document.querySelector(hash)?.scrollIntoView({ behavior: 'smooth' }));
    } else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return <><ScrollToTop /><ContentProtection /><Routes>
    <Route path="/" element={<StandalonePublicEntry mode="landing" />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/registro" element={<StandalonePublicEntry mode="register" />} />
    <Route path="/bienvenida" element={<WelcomePage />} />
    <Route path="/terminos" element={<LegalPage />} />
    <Route path="/privacidad" element={<LegalPage />} />
    <Route path="/app" element={<PwaWorkspaceGate />}>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<TodayPage />} />
          <Route path="week" element={<WeekPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="data" element={<AnalyticsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="activate" element={<ActivatePassPage />} />
        </Route>
      </Route>
    </Route>
    <Route path="*" element={<NotFoundPage />} />
  </Routes></>;
}
