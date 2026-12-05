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
import WelcomePage from './pages/WelcomePage';
import ActivatePassPage from './pages/ActivatePassPage';

function DeviceTrialConsentGate({ onAccept }: { onAccept: () => void }) {
  const [accepted, setAccepted] = useState(false);
  return <main className="device-trial-consent-page">
    <section className="device-trial-consent-card">
      <span className="device-trial-consent-icon"><TimerReset size={24} /></span>
      <span className="eyebrow eyebrow-on-light">NEXOCHEK · PRUEBA GRATUITA</span>
      <h1>Antes de iniciar tus 30 días</h1>
      <p>Para conservar la fecha de la prueba, Nexochek guarda un ID aleatorio de instalación en el navegador y calcula en este dispositivo un hash de señales técnicas básicas, como la familia del navegador y sistema, pantalla, idioma y zona horaria. El servidor recibe el UUID y los hashes, no esos atributos en claro.</p>
      <p>Es una señal probabilística, no una identidad de hardware: puede cambiar al borrar datos o cambiar de navegador o ajustes, y no garantiza reconocer el mismo equipo. No usamos GPS.</p>
      <label className="device-trial-consent-check"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /><span>Entiendo y acepto este uso para administrar mi prueba gratuita de 30 días.</span></label>
      <button className="button button-primary button-large full-width" type="button" disabled={!accepted} onClick={onAccept}>Aceptar y activar la prueba <ArrowRight size={16} /></button>
      <Link className="device-trial-consent-privacy" to="/privacidad"><ShieldCheck size={14} /> Leer la política de privacidad</Link>
    </section>
  </main>;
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
    <Route path="/" element={<LandingPage />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/registro" element={<AuthPage mode="register" />} />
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
