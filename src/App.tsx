import { useEffect } from 'react';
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
import { useAuth } from './context/AuthContext';
import { Brand } from './components/Brand';
import { ContentProtection } from './components/ContentProtection';
import { TrialAccessGate } from './components/TrialAccessGate';
import WelcomePage from './pages/WelcomePage';
import ActivatePassPage from './pages/ActivatePassPage';

function ProtectedRoute() {
  const { user, loading, isConfigured, sessionStatus, sessionNotice, trial, trialLoading, trialError } = useAuth();
  const location = useLocation();
  if (loading) return <div className="auth-loading"><Brand /><div className="loading-orbit" /><p>Preparando tu espacio privado…</p></div>;
  if (!user) {
    const next = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (isConfigured && !user.isDemo) {
    if (sessionStatus === 'registering' || sessionStatus === 'idle') return <div className="auth-loading"><Brand /><div className="loading-orbit" /><p>Validando tu sesión segura…</p></div>;
    if (sessionStatus !== 'active') return <div className="auth-loading"><Brand /><p className="session-blocked-message" role="alert">{sessionNotice || 'No pudimos verificar esta sesión.'}</p><Link className="button button-primary" to="/login">Volver a iniciar sesión</Link></div>;
    if (trialLoading || (!trial && !trialError)) return <div className="auth-loading"><Brand /><div className="loading-orbit" /><p>Verificando tu acceso…</p></div>;
    const openingActivation = location.pathname === '/app/activate';
    if (!openingActivation && (trialError || !trial || (trial.status !== 'active' && trial.status !== 'paid'))) return <TrialAccessGate error={trialError || undefined} />;
  }
  return <Outlet />;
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
    <Route element={<ProtectedRoute />}>
      <Route path="/app" element={<AppShell />}>
        <Route index element={<TodayPage />} />
        <Route path="week" element={<WeekPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="data" element={<AnalyticsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="activate" element={<ActivatePassPage />} />
      </Route>
    </Route>
    <Route path="*" element={<NotFoundPage />} />
  </Routes></>;
}
