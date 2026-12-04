import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface InstallChoice {
  outcome: 'accepted' | 'dismissed';
  platform: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallChoice>;
}

interface PwaContextValue {
  canPromptInstall: boolean;
  isStandalone: boolean;
  wasInstalled: boolean;
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

const PWA_INSTALLED_KEY = 'nexochek.pwa-installed.v1';
const PwaContext = createContext<PwaContextValue | undefined>(undefined);

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  const iosStandalone = 'standalone' in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

function readInstalledFlag() {
  try {
    return localStorage.getItem(PWA_INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [wasInstalled, setWasInstalled] = useState(readInstalledFlag);

  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setWasInstalled(true);
      setInstallPrompt(null);
      try { localStorage.setItem(PWA_INSTALLED_KEY, '1'); } catch { /* storage may be unavailable */ }
      setIsStandalone(detectStandalone());
    };
    const onDisplayModeChange = () => setIsStandalone(detectStandalone());
    const displayMode = window.matchMedia?.('(display-mode: standalone)');

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    displayMode?.addEventListener?.('change', onDisplayModeChange);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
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

  const value = useMemo(() => ({
    canPromptInstall: Boolean(installPrompt),
    isStandalone,
    wasInstalled,
    promptInstall,
  }), [installPrompt, isStandalone, wasInstalled, promptInstall]);

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa() {
  const context = useContext(PwaContext);
  if (!context) throw new Error('usePwa debe utilizarse dentro de PwaProvider');
  return context;
}
