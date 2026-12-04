import { useEffect, useState } from 'react';
import { Activity, CalendarDays, ChevronDown, CircleHelp, Clock3, Home, LogOut, Menu, Settings2, ShieldCheck, X, Zap } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Brand } from './Brand';
import { ThemeToggle } from './ThemeToggle';
import { HelpAssistant } from './HelpAssistant';
import { InstallAppNotice } from './InstallAppNotice';
import { QuickWindow, type QuickWindowMode } from './QuickWindow';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { COUNTRIES } from '../data/defaults';

const navItems = [
  { to: '/app', label: 'Hoy', icon: Home, end: true },
  { to: '/app/week', label: 'Semana', icon: CalendarDays },
  { to: '/app/history', label: 'Historial', icon: Clock3 },
  { to: '/app/settings', label: 'Ajustes', icon: Settings2 },
];

export function AppShell() {
  const { user, signOut, sessionNotice } = useAuth();
  const { data } = useFinance();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [quickMode, setQuickMode] = useState<QuickWindowMode>('closed');
  const navigate = useNavigate();
  const region = COUNTRIES[data.settings.country];
  const quickCaptureActive = quickMode === 'floating';

  useEffect(() => {
    if (!quickCaptureActive) return;
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, [quickCaptureActive]);

  const leave = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <div className={`app-layout${quickCaptureActive ? ' quick-capture-active' : ''}`}>
      <aside className={`app-sidebar protected-copy${menuOpen ? ' mobile-open' : ''}`}>
        <div className="sidebar-top"><Brand to="/app" onClick={() => setMenuOpen(false)} /><button className="icon-button sidebar-close" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)}><X size={18} /></button></div>
        <div className="workspace-label">TU ESPACIO DE TRABAJO</div>
        <nav className="sidebar-nav" aria-label="Navegación de la app">
          {navItems.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} onClick={() => setMenuOpen(false)} className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}><Icon size={18} strokeWidth={1.9} /><span>{label}</span>{label === 'Hoy' && <span className="nav-live-dot" />}</NavLink>)}
        </nav>
        <div className="sidebar-grow" />
        <div className="sidebar-tip"><div className="tip-icon"><Activity size={17} /></div><strong>Un día a la vez.</strong><p>Un registro pequeño hoy te da claridad mañana.</p></div>
        <div className="sidebar-bottom"><div className="sync-status"><span className={`sync-dot${data.pendingSyncIds.length || data.pendingDeleteIds.length ? ' sync-pending' : ''}`} /><span>{user?.isDemo ? 'Guardado en este dispositivo' : data.pendingSyncIds.length || data.pendingDeleteIds.length ? 'Cambios por sincronizar' : 'Datos sincronizados'}</span></div><p>© Nexochek · Tu jornada, tus números.</p></div>
      </aside>
      {menuOpen && <button className="sidebar-scrim" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)} />}
      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-start"><button className="icon-button mobile-sidebar-trigger" aria-label="Abrir navegación" onClick={() => setMenuOpen(true)}><Menu size={20} /></button><div className="breadcrumb"><span>Mi espacio</span><span className="breadcrumb-slash">/</span><strong>{navItems.find((item) => item.to === location.pathname)?.label || (location.pathname === '/app/activate' ? 'Activar Pase' : 'Nexochek')}</strong></div></div>
          <div className="topbar-actions"><button className={`button button-soft quick-mode-trigger${quickMode !== 'closed' ? ' active' : ''}`} type="button" aria-pressed={quickMode !== 'closed'} onClick={() => setQuickMode(quickMode === 'closed' ? 'floating' : 'closed')}><Zap size={15} /><span>Ventanilla rápida</span></button><button className="country-pill" type="button" title="Cambiar país y moneda" aria-label={`Cambiar país o moneda, actual ${region.label} ${data.settings.currency}`} onClick={() => navigate('/app/settings#region')}><span>{region.flag}</span><span>{data.settings.currency}</span><ChevronDown size={13} /></button><ThemeToggle className="theme-toggle--app" /><div className="topbar-divider" /><div className="account-wrap"><button className="account-button" onClick={() => setAccountOpen((value) => !value)} aria-expanded={accountOpen}><span className="avatar avatar-small">{user?.avatar ? <img src={user.avatar} alt="" draggable={false} /> : user?.name.slice(0, 1).toUpperCase()}</span><span className="account-name">{user?.name || 'Mi cuenta'}</span><ChevronDown size={14} /></button>{accountOpen && <div className="account-popover"><div className="account-popover-person"><strong>{user?.name}</strong><span>{user?.email || user?.phone || (user?.isDemo ? 'Modo demostración' : 'Cuenta Nexochek')}</span></div><NavLink to="/app/settings" onClick={() => setAccountOpen(false)}><Settings2 size={15} /> Perfil y ajustes</NavLink><button onClick={leave}><LogOut size={15} /> Cerrar sesión</button></div>}</div></div>
        </header>
        {sessionNotice && <div className="session-notice" role="status"><ShieldCheck size={14} /><span>{sessionNotice}</span></div>}
        <InstallAppNotice />
        {user?.isDemo && <div className="demo-notice"><span className="demo-notice-dot" /> Estás explorando datos de demostración. Tus movimientos de prueba se guardan solo en este dispositivo.</div>}
        <main className="app-content"><Outlet /></main>
        <footer className="app-footer protected-copy"><span>Hecho para que tu esfuerzo rinda más.</span><span>Tu centro de control financiero en la calle</span></footer>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Navegación móvil">
        {navItems.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `mobile-nav-item${isActive ? ' active' : ''}`}><Icon size={18} /><span>{label}</span></NavLink>)}
      </nav>
      <QuickWindow mode={quickMode} onModeChange={setQuickMode} />
      <HelpAssistant />
      {menuOpen && <div className="mobile-only-help"><CircleHelp size={14} /> Centro de ayuda</div>}
      <span className="sr-only" aria-live="polite">{menuOpen ? 'Menú abierto' : ''}</span>
    </div>
  );
}
