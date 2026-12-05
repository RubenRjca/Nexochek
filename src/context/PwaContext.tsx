import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface InstallChoice {
  outcome: 'accepted' | 'dismissed';
  platform: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
}

interface RelatedApplication {
  platform?: string;
  url?: string;
  id?: string;
}

interface PwaNavigator extends Navigator {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<RelatedApplication[]>;
}

interface PwaContextValue {
  canPromptInstall: boolean;
  isStandalone: boolean;
  wasInstalled: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  openApp: (path?: string, replace?: boolean) => void;
}

const PWA_INSTALLED_KEY = 'nexochek.pwa-installed.v1';
const PWA_MANIFEST_URL = 'https://nexochek.vercel.app/manifest.webmanifest';
const PwaContext = createContext<PwaContextValue | undefined>(undefined);

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  const nav = navigator as PwaNavigator;
  return Boolean(nav.standalone) || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

function readInstalledHint() {
  if (typeof window === 'undefined') return false;
  try { return localStorage.getItem(PWA_INSTALLED_KEY) === '1'; }
  catch { return false; }
}

function writeInstalledFlag(installed: boolean) {
  try {
    if (installed) localStorage.setItem(PWA_INSTALLED_KEY, '1');
    else localStorage.removeItem(PWA_INSTALLED_KEY);
  } catch {
    // Browser storage is an optional cache of a best-effort installation signal.
  }
}

function isNexochekRelatedApp(app: RelatedApplication) {
  if (app.platform !== 'webapp') return false;
  if (app.id === '/app' || app.id === 'https://nexochek.vercel.app/app') return true;
  if (!app.url) return false;
  try {
    const actual = new URL(app.url, window.location.origin);
    const expected = new URL(PWA_MANIFEST_URL);
    return actual.origin === expected.origin && actual.pathname === expected.pathname;
  } catch {
    return false;
  }
}

function safeAppPath(path: string | undefined) {
  if (typeof window === 'undefined' || !path) return '/app';
  try {
    const url = new URL(path, window.location.origin);
    if (url.origin !== window.location.origin || (url.pathname !== '/app' && !url.pathname.startsWith('/app/'))) return '/app';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/app';
  }
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [wasInstalled, setWasInstalled] = useState(() => detectStandalone() || readInstalledHint());

  useEffect(() => {
    let mounted = true;
    let refreshVersion = 0;
    let installedEventSeen = false;

    const refreshInstallationState = async () => {
      const version = ++refreshVersion;
      const standalone = detectStandalone();
      if (!mounted) return;
      setIsStandalone(standalone);
      if (standalone) {
        setWasInstalled(true);
        writeInstalledFlag(true);
        return;
      }
      if (installedEventSeen) return;

      const installedHint = readInstalledHint();
      const getInstalledRelatedApps = (navigator as PwaNavigator).getInstalledRelatedApps;
      if (!getInstalledRelatedApps) {
        // The hint lets us attempt direct opening where the browser cannot query installed PWAs.
        setWasInstalled(installedHint);
        return;
      }
      try {
        const relatedApps = await getInstalledRelatedApps.call(navigator);
        if (!mounted || version !== refreshVersion || installedEventSeen) return;
        const installed = relatedApps.some(isNexochekRelatedApp) || installedHint;
        setWasInstalled(installed);
        writeInstalledFlag(installed);
      } catch {
        if (!mounted || version !== refreshVersion || installedEventSeen) return;
        setWasInstalled(installedHint);
      }
    };

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      installedEventSeen = true;
      setWasInstalled(true);
      setInstallPrompt(null);
      writeInstalledFlag(true);
      setIsStandalone(detectStandalone());
    };
    const onDisplayModeChange = () => { void refreshInstallationState(); };
    const onVisible = () => { if (!document.hidden) void refreshInstallationState(); };
    const displayMode = window.matchMedia?.('(display-mode: standalone)');

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    displayMode?.addEventListener?.('change', onDisplayModeChange);
    void refreshInstallationState();
    return () => {
      mounted = false;
      refreshVersion += 1;
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      displayMode?.removeEventListener?.('change', onDisplayModeChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!installPrompt) return 'unavailable' as const;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === 'accepted') return 'accepted' as const;
      return 'dismissed' as const;
    } catch {
      setInstallPrompt(null);
      return 'unavailable' as const;
    }
  }, [installPrompt]);

  const openApp = useCallback((path = '/app', replace = false) => {
    const destination = safeAppPath(path);
    if (replace) window.location.replace(destination);
    else window.location.assign(destination);
  }, []);

  const value = useMemo(() => ({
    canPromptInstall: Boolean(installPrompt),
    isStandalone,
    wasInstalled,
    promptInstall,
    openApp,
  }), [installPrompt, isStandalone, wasInstalled, promptInstall, openApp]);

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa() {
  const context = useContext(PwaContext);
  if (!context) throw new Error('usePwa debe utilizarse dentro de PwaProvider');
  return context;
}
