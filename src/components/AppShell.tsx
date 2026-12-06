import { useEffect, useRef, useState } from 'react';
import { Activity, CalendarDays, ChevronDown, CircleHelp, Clock3, Home, LogOut, Menu, Plus, Settings2, Share2, ShieldCheck, X, Zap } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Brand } from './Brand';
import { ThemeToggle } from './ThemeToggle';
import { HelpAssistant } from './HelpAssistant';
import { InstallAppNotice } from './InstallAppNotice';
import { NotificationCenter } from './NotificationCenter';
import { QuickWindow, type QuickWindowMode } from './QuickWindow';
import { DailyPhraseCard } from './DailyPhraseCard';
import { ReviewNudge } from './ReviewNudge';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { useBackDismissal, useBackNavigation } from '../context/BackButtonContext';
import { COUNTRIES } from '../data/defaults';
import { createReferralShareUrl } from '../lib/shareLinks';
import { supabase } from '../lib/supabase';

async function copyTextToClipboard(value: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
  } catch {
    // Try the legacy clipboard API in browsers that block Clipboard.writeText.
  }

  const temporaryInput = document.createElement('textarea');
  temporaryInput.value = value;
  temporaryInput.setAttribute('readonly', '');
  temporaryInput.style.position = 'fixed';
  temporaryInput.style.opacity = '0';
  temporaryInput.style.pointerEvents = 'none';
  document.body.appendChild(temporaryInput);
  let copied = false;
  try {
    temporaryInput.select();
    temporaryInput.setSelectionRange(0, value.length);
    copied = document.execCommand('copy');
  } finally {
    temporaryInput.remove();
  }
  if (!copied) throw new Error('No se pudo copiar el enlace.');
}

const navItems = [
  { to: '/app', label: 'Hoy', icon: Home, end: true },
  { to: '/app/week', label: 'Semana', icon: CalendarDays },
  { to: '/app/history', label: 'Historial', icon: Clock3 },
  { to: '/app/settings', label: 'Ajustes', icon: Settings2 },
];

export function AppShell() {
  const { user, signOut, sessionNotice, trial } = useAuth();
  const { data } = useFinance();
  const { hasBackDismissals } = useBackNavigation();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [quickMode, setQuickMode] = useState<QuickWindowMode>('closed');
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [referralCodeLoading, setReferralCodeLoading] = useState(true);
  const [shareFeedback, setShareFeedback] = useState('');
  const shareFeedbackTimer = useRef<number | undefined>(undefined);
  const navigate = useNavigate();
  const region = COUNTRIES[data.settings.country];
  const quickCaptureActive = quickMode === 'floating';
  const deviceSessionNotice = [
    sessionNotice,
    trial?.deviceRegistered && (sessionNotice || trial.startedElsewhere) ? 'Este equipo está registrado como el equipo activo de tu cuenta.' : null,
    trial?.status === 'active' && trial.remainingDays !== null && (sessionNotice || trial.startedElsewhere)
      ? `Te quedan ${trial.remainingDays} ${trial.remainingDays === 1 ? 'día' : 'días'} de prueba; el vencimiento se calcula en el servidor.`
      : null,
  ].filter(Boolean).join(' ');

  useBackDismissal(menuOpen, () => setMenuOpen(false), 10);
  useBackDismissal(accountOpen, () => setAccountOpen(false), 20);
  useBackDismissal(quickCaptureActive, () => setQuickMode('closed'), 60);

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

  useEffect(() => {
    const client = supabase;
    if (!user || user.isDemo || !client) {
      setReferralCode(null);
      setReferralCodeLoading(false);
      return;
    }

    let active = true;
    setReferralCodeLoading(true);
    void (async () => {
      try {
        const { data: code, error } = await client.from('referral_codes').select('code').eq('owner_id', user.id).maybeSingle();
        if (active) setReferralCode(!error && typeof code?.code === 'string' ? code.code : null);
      } catch {
        if (active) setReferralCode(null);
      } finally {
        if (active) setReferralCodeLoading(false);
      }
    })();

    return () => { active = false; };
  }, [user?.id, user?.isDemo]);

  useEffect(() => () => {
    if (shareFeedbackTimer.current) window.clearTimeout(shareFeedbackTimer.current);
  }, []);

  const showShareFeedback = (message: string) => {
    if (shareFeedbackTimer.current) window.clearTimeout(shareFeedbackTimer.current);
    setShareFeedback(message);
    shareFeedbackTimer.current = window.setTimeout(() => {
      setShareFeedback('');
      shareFeedbackTimer.current = undefined;
    }, 2200);
  };

  const shareApp = async () => {
    const url = createReferralShareUrl(referralCode);
    setMenuOpen(false);

    if (typeof navigator.share !== 'function') {
      try {
        await copyTextToClipboard(url);
        showShareFeedback('Enlace copiado');
      } catch {
        showShareFeedback('No se pudo copiar el enlace');
      }
      return;
    }

    try {
      await navigator.share({
        title: 'NexoCheck',
        text: 'Te comparto NexoCheck para llevar tus ingresos y gastos con claridad.',
        url,
      });
      showShareFeedback('Enlace compartido');
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      try {
        await copyTextToClipboard(url);
        showShareFeedback('Enlace copiado');
      } catch {
        showShareFeedback('No se pudo copiar el enlace');
      }
    }
  };

  const leave = async () => {
    setMenuOpen(false);
    setAccountOpen(false);
    setQuickMode('closed');
    await signOut();
    // Replace the current history entry so Back cannot restore a signed-out workspace.
    window.location.replace('/login');
  };

  return (
    <div className={`app-layout${quickCaptureActive ? ' quick-capture-active' : ''}`} data-skin={data.skin}>
      <aside className={`app-sidebar protected-copy${menuOpen ? ' mobile-open' : ''}`}>
        <div className="sidebar-top"><Brand to="/app" replace={hasBackDismissals} onClick={() => { setMenuOpen(false); setAccountOpen(false); }} /><button className="icon-button sidebar-close" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)}><X size={18} /></button></div>
        <div className="workspace-label">TU ESPACIO DE TRABAJO</div>
        <nav className="sidebar-nav" aria-label="Navegación de la app">
          {navItems.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} replace={hasBackDismissals} onClick={() => { setMenuOpen(false); setAccountOpen(false); }} className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}><Icon size={18} strokeWidth={1.9} /><span>{label}</span>{label === 'Hoy' && <span className="nav-live-dot" />}</NavLink>)}
          <button className="sidebar-link sidebar-share-button" type="button" aria-label="Compartir app" disabled={referralCodeLoading} onClick={() => { void shareApp(); }}><Share2 size={18} strokeWidth={1.9} /><span>Compartir app</span></button>
        </nav>
        <div className="sidebar-grow" />
        <DailyPhraseCard enabled={data.settings.dailyPhrasesEnabled} />
        <div className="sidebar-tip"><div className="tip-icon"><Activity size={17} /></div><strong>Un día a la vez.</strong><p>Un registro pequeño hoy te da claridad mañana.</p></div>
        <div className="sidebar-bottom"><div className="sync-status"><span className={`sync-dot${data.pendingSyncIds.length || data.pendingDeleteIds.length ? ' sync-pending' : ''}`} /><span>{user?.isDemo ? 'Guardado en este dispositivo' : data.pendingSyncIds.length || data.pendingDeleteIds.length ? 'Cambios por sincronizar' : 'Datos sincronizados'}</span></div><p>© NexoCheck · Tu jornada, tus números.</p></div>
      </aside>
      {menuOpen && <button className="sidebar-scrim" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)} />}
      <div className="app-main">
        <header className="app-topbar">
          <div className="topbar-start"><button className="icon-button mobile-sidebar-trigger" aria-label="Abrir navegación" onClick={() => { setAccountOpen(false); setMenuOpen(true); }}><Menu size={20} /></button><div className="breadcrumb"><span>Mi espacio</span><span className="breadcrumb-slash">/</span><strong>{navItems.find((item) => item.to === location.pathname)?.label || (location.pathname === '/app/activate' ? 'Activar Pase' : 'NexoCheck')}</strong></div></div>
          <div className="topbar-actions"><button className={`button button-soft quick-mode-trigger${quickMode !== 'closed' ? ' active' : ''}`} type="button" aria-pressed={quickMode !== 'closed'} onClick={() => { if (quickMode === 'closed') { setMenuOpen(false); setAccountOpen(false); setQuickMode('floating'); } else setQuickMode('closed'); }}><Zap size={15} /><span>Ventanilla rápida</span></button><NotificationCenter /><button className="country-pill" type="button" title="Cambiar país y moneda" aria-label={`Cambiar país o moneda, actual ${region.label} ${data.settings.currency}`} onClick={() => { setMenuOpen(false); setAccountOpen(false); navigate('/app/settings#region', { replace: hasBackDismissals }); }}><span>{region.flag}</span><span>{data.settings.currency}</span><ChevronDown size={13} /></button><ThemeToggle className="theme-toggle--app" /><div className="topbar-divider" /><div className="account-wrap"><button className="account-button" onClick={() => { setMenuOpen(false); setAccountOpen((value) => !value); }} aria-expanded={accountOpen}><span className="avatar avatar-small">{user?.avatar ? <img src={user.avatar} alt="" draggable={false} /> : user?.name.slice(0, 1).toUpperCase()}</span><span className="account-name">{user?.name || 'Mi cuenta'}</span><ChevronDown size={14} /></button>{accountOpen && <div className="account-popover"><div className="account-popover-person"><strong>{user?.name}</strong><span>{user?.email || user?.phone || (user?.isDemo ? 'Modo demostración' : 'Cuenta NexoCheck')}</span></div><NavLink to="/app/settings" replace={hasBackDismissals} onClick={() => setAccountOpen(false)}><Settings2 size={15} /> Perfil y ajustes</NavLink><button className="account-popover-register" type="button" onClick={() => { setAccountOpen(false); if (location.pathname === '/app') window.dispatchEvent(new Event('nexochek:open-detailed-movement')); else navigate('/app?form=movement', { replace: hasBackDismissals }); }}><Plus size={15} /> Registro detallado</button><button onClick={leave}><LogOut size={15} /> Cerrar sesión</button></div>}</div></div>
        </header>
        {deviceSessionNotice && <div className="session-notice" role="status"><ShieldCheck size={14} /><span>{deviceSessionNotice}</span></div>}
        <InstallAppNotice />
        {user?.isDemo && <div className="demo-notice"><span className="demo-notice-dot" /> Estás explorando datos de demostración. Tus movimientos de prueba se guardan solo en este dispositivo.</div>}
        <ReviewNudge />
        <main className="app-content"><Outlet /></main>
        <footer className="app-footer protected-copy"><span>Hecho para que tu esfuerzo rinda más.</span><span>Tu centro de control financiero en la calle</span></footer>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Navegación móvil">
        {navItems.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} replace={hasBackDismissals} onClick={() => { setMenuOpen(false); setAccountOpen(false); }} className={({ isActive }) => `mobile-nav-item${isActive ? ' active' : ''}`}><Icon size={18} /><span>{label}</span></NavLink>)}
      </nav>
      <QuickWindow mode={quickMode} onModeChange={setQuickMode} />
      {shareFeedback && <div className="app-share-toast" role="status" aria-live="polite">{shareFeedback}</div>}
      <HelpAssistant />
      {menuOpen && <div className="mobile-only-help"><CircleHelp size={14} /> Centro de ayuda</div>}
      <span className="sr-only" aria-live="polite">{menuOpen ? 'Menú abierto' : ''}</span>
    </div>
  );
}
