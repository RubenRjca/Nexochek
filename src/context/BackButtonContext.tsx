import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useId, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

const BACK_TRAP_STATE_KEY = '__nexochekBackTrap';

interface DismissalLayer {
  id: string;
  order: number;
  priority: number;
  dismiss: () => void;
}

interface BackNavigationContextValue {
  hasBackDismissals: boolean;
  registerDismissal: (id: string, dismiss: () => void, priority?: number) => () => void;
}

const BackNavigationContext = createContext<BackNavigationContextValue | undefined>(undefined);
let historyTrapSequence = 0;
let dismissalOrder = 0;

function historyTrapToken(state: unknown): string | undefined {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return undefined;
  const token = (state as Record<string, unknown>)[BACK_TRAP_STATE_KEY];
  return typeof token === 'string' ? token : undefined;
}

function withHistoryTrap(state: unknown, token: string): Record<string, unknown> {
  const base = state && typeof state === 'object' && !Array.isArray(state)
    ? state as Record<string, unknown>
    : {};
  return { ...base, [BACK_TRAP_STATE_KEY]: token };
}

export function BackButtonProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const layersRef = useRef<DismissalLayer[]>([]);
  const sentinelRef = useRef<string | null>(null);
  const pendingRemovalRef = useRef<string | null>(null);
  const cleanupTimerRef = useRef<number | undefined>(undefined);
  const [activeLayerCount, setActiveLayerCount] = useState(0);
  const [hasHistorySentinel, setHasHistorySentinel] = useState(false);

  const clearCleanupTimer = useCallback(() => {
    if (cleanupTimerRef.current !== undefined) {
      window.clearTimeout(cleanupTimerRef.current);
      cleanupTimerRef.current = undefined;
    }
  }, []);

  const pushSentinel = useCallback(() => {
    const currentToken = sentinelRef.current;
    if (currentToken && historyTrapToken(window.history.state) === currentToken) return;

    const token = `nexochek-back-${++historyTrapSequence}`;
    try {
      window.history.pushState(withHistoryTrap(window.history.state, token), '', window.location.href);
      sentinelRef.current = token;
      pendingRemovalRef.current = null;
      setHasHistorySentinel(true);
    } catch {
      // Keep the app usable if a constrained browser refuses a same-URL history entry.
      sentinelRef.current = null;
      setHasHistorySentinel(false);
    }
  }, []);

  const scheduleSentinelRemoval = useCallback(() => {
    clearCleanupTimer();
    cleanupTimerRef.current = window.setTimeout(() => {
      cleanupTimerRef.current = undefined;
      if (layersRef.current.length) return;

      const token = sentinelRef.current;
      if (!token) return;
      if (historyTrapToken(window.history.state) !== token) {
        sentinelRef.current = null;
        pendingRemovalRef.current = null;
        setHasHistorySentinel(false);
        return;
      }

      pendingRemovalRef.current = token;
      window.history.back();
    }, 0);
  }, [clearCleanupTimer]);

  const registerDismissal = useCallback((id: string, dismiss: () => void, priority = 0) => {
    clearCleanupTimer();
    const nextLayers = [
      ...layersRef.current.filter((layer) => layer.id !== id),
      { id, order: ++dismissalOrder, priority, dismiss },
    ];
    layersRef.current = nextLayers;
    setActiveLayerCount(nextLayers.length);
    pushSentinel();

    return () => {
      const currentLayers = layersRef.current;
      if (!currentLayers.some((layer) => layer.id === id)) return;
      const remainingLayers = currentLayers.filter((layer) => layer.id !== id);
      layersRef.current = remainingLayers;
      setActiveLayerCount(remainingLayers.length);
      if (!remainingLayers.length) scheduleSentinelRemoval();
    };
  }, [clearCleanupTimer, pushSentinel, scheduleSentinelRemoval]);

  const handlePopState = useCallback((event: PopStateEvent) => {
    const token = sentinelRef.current;
    if (!token || historyTrapToken(event.state) === token) return;

    clearCleanupTimer();
    cleanupTimerRef.current = undefined;
    sentinelRef.current = null;
    setHasHistorySentinel(false);

    // Removing a dismissed overlay's temporary history entry is not a user back action.
    if (pendingRemovalRef.current === token) {
      pendingRemovalRef.current = null;
      if (layersRef.current.length) pushSentinel();
      return;
    }

    pendingRemovalRef.current = null;
    const currentLayers = layersRef.current;
    const topLayer = currentLayers.reduce<DismissalLayer | undefined>((top, layer) => (
      !top || layer.priority > top.priority || (layer.priority === top.priority && layer.order > top.order)
        ? layer
        : top
    ), undefined);
    if (!topLayer) return;

    const remainingLayers = currentLayers.filter((layer) => layer.id !== topLayer.id);
    layersRef.current = remainingLayers;
    setActiveLayerCount(remainingLayers.length);
    try { topLayer.dismiss(); }
    finally {
      if (remainingLayers.length) pushSentinel();
    }
  }, [clearCleanupTimer, pushSentinel]);

  useEffect(() => {
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [handlePopState]);

  useEffect(() => {
    const token = sentinelRef.current;
    if (!token || historyTrapToken(window.history.state) === token) return;

    clearCleanupTimer();
    cleanupTimerRef.current = undefined;
    sentinelRef.current = null;
    pendingRemovalRef.current = null;
    setHasHistorySentinel(false);
  }, [clearCleanupTimer, location.key, location.pathname, location.search, location.hash]);

  useEffect(() => () => clearCleanupTimer(), [clearCleanupTimer]);

  const value = useMemo(() => ({
    hasBackDismissals: activeLayerCount > 0 || hasHistorySentinel,
    registerDismissal,
  }), [activeLayerCount, hasHistorySentinel, registerDismissal]);

  return <BackNavigationContext.Provider value={value}>{children}</BackNavigationContext.Provider>;
}

export function useBackNavigation() {
  const context = useContext(BackNavigationContext);
  if (!context) throw new Error('useBackNavigation debe usarse dentro de BackButtonProvider');
  return context;
}

export function useBackDismissal(active: boolean, onDismiss: () => void, priority = 0) {
  const { registerDismissal } = useBackNavigation();
  const id = useId();
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!active) return;
    return registerDismissal(id, () => onDismissRef.current(), priority);
  }, [active, id, priority, registerDismissal]);
}
