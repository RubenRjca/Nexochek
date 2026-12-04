/**
 * Adapter contract for a future Capacitor/native host. The current production
 * implementation is PWA/browser-only; Android must explicitly add a reviewed
 * plugin and request SYSTEM_ALERT_WINDOW before presenting outside the app.
 */
export interface NativeQuickWindowAdapter {
  canDrawOverlays(): Promise<boolean>;
  requestOverlayPermission(): Promise<boolean>;
  showQuickWindow(payload: { amount: number; platformId: string }): Promise<void>;
  hideQuickWindow(): Promise<void>;
}

export type QuickWindowRuntime = 'pwa' | 'native-overlay';

export function quickWindowRuntime(): QuickWindowRuntime {
  if (typeof window === 'undefined') return 'pwa';
  return 'NexochekNativeOverlay' in window ? 'native-overlay' : 'pwa';
}

declare global {
  interface Window {
    NexochekNativeOverlay?: NativeQuickWindowAdapter;
  }
}
