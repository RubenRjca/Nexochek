import { getPersistentDeviceId } from './deviceId';

export const DEVICE_TRIAL_CONSENT_VERSION = 'v1';
const CONSENT_USER_PREFIX = 'nexochek.device-trial-consent.v1.';
const CONSENT_PENDING_KEY = 'nexochek.device-trial-consent-pending.v1';
const PENDING_CONSENT_TTL_MS = 45 * 60 * 1000;

interface NavigatorSignals extends Navigator {
  deviceMemory?: number;
  userAgentData?: { platform?: string };
}

export interface DeviceIdentityHashes {
  deviceId: string;
  deviceHash: string;
  deviceMatchHash: string;
}

function normalizeEmail(email?: string | null) {
  return (email || '').trim().toLowerCase();
}

function readPendingConsent(): { email: string; createdAt: number } | null {
  const candidates: Storage[] = [];
  try { candidates.push(localStorage); } catch { /* private browsing may block storage */ }
  try { candidates.push(sessionStorage); } catch { /* session storage is an optional fallback */ }
  for (const storage of candidates) {
    try {
      const raw = storage.getItem(CONSENT_PENDING_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { version?: unknown; email?: unknown; createdAt?: unknown };
      if (parsed.version !== DEVICE_TRIAL_CONSENT_VERSION || typeof parsed.createdAt !== 'number' || typeof parsed.email !== 'string') continue;
      if (Date.now() - parsed.createdAt > PENDING_CONSENT_TTL_MS || parsed.createdAt > Date.now() + 60_000) continue;
      return { email: parsed.email, createdAt: parsed.createdAt };
    } catch {
      // Try the other storage area if this entry is unavailable or malformed.
    }
  }
  return null;
}

export function hasDeviceTrialConsentForUser(userId?: string | null) {
  if (!userId) return false;
  try { return localStorage.getItem(`${CONSENT_USER_PREFIX}${userId}`) === DEVICE_TRIAL_CONSENT_VERSION; }
  catch { return false; }
}

export function hasPendingDeviceTrialConsent(email?: string | null) {
  const pending = readPendingConsent();
  if (!pending) return false;
  const normalizedEmail = normalizeEmail(email);
  return !pending.email || !normalizedEmail || pending.email === normalizedEmail;
}

/** Call only after the user has actively checked the device-trial notice. */
export function recordPendingDeviceTrialConsent(email?: string | null) {
  const value = JSON.stringify({ version: DEVICE_TRIAL_CONSENT_VERSION, email: normalizeEmail(email), createdAt: Date.now() });
  try { localStorage.setItem(CONSENT_PENDING_KEY, value); } catch { /* use the session-scoped fallback */ }
  try { sessionStorage.setItem(CONSENT_PENDING_KEY, value); } catch { /* consent can still be kept in component state */ }
}

export function recordDeviceTrialConsentForUser(userId?: string | null) {
  if (!userId) return;
  try { localStorage.setItem(`${CONSENT_USER_PREFIX}${userId}`, DEVICE_TRIAL_CONSENT_VERSION); } catch { /* the current session can still proceed */ }
}

export function clearPendingDeviceTrialConsent() {
  try { localStorage.removeItem(CONSENT_PENDING_KEY); } catch { /* no-op */ }
  try { sessionStorage.removeItem(CONSENT_PENDING_KEY); } catch { /* no-op */ }
}

function collectStableSignals() {
  const nav = navigator as NavigatorSignals;
  const userAgent = nav.userAgent || '';
  const dimensions = typeof screen === 'undefined' ? [] : [screen.width, screen.height].sort((a, b) => a - b);
  const browserFamily = /Edg\//i.test(userAgent) ? 'edge'
    : /Firefox\//i.test(userAgent) ? 'firefox'
      : /(?:Chrome|CriOS)\//i.test(userAgent) ? 'chromium'
        : /Safari\//i.test(userAgent) ? 'safari'
          : 'other';
  const operatingSystemFamily = /Android/i.test(userAgent) ? 'android'
    : /iPhone|iPad|iPod/i.test(userAgent) ? 'ios'
      : /Windows/i.test(userAgent) ? 'windows'
        : /Macintosh|Mac OS/i.test(userAgent) ? 'macos'
          : /Linux/i.test(userAgent) ? 'linux'
            : 'other';
  let timeZone = '';
  try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* optional signal */ }
  const languages = Array.isArray(nav.languages) && nav.languages.length ? nav.languages.slice(0, 3) : [nav.language || ''];
  return {
    version: 1,
    browserFamily,
    operatingSystemFamily,
    platform: nav.userAgentData?.platform || nav.platform || '',
    screen: dimensions,
    colorDepth: typeof screen === 'undefined' ? 0 : screen.colorDepth || 0,
    language: languages,
    timeZone,
    touchPoints: nav.maxTouchPoints || 0,
    hardwareConcurrency: nav.hardwareConcurrency || 0,
    deviceMemory: nav.deviceMemory || 0,
  };
}

async function sha256(value: string) {
  if (!globalThis.crypto?.subtle) throw new Error('No está disponible el hash seguro del navegador.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Produces pseudonymous hashes only. The stable-signal hash is used as a
 * best-effort fallback after browser storage is cleared; the composite hash
 * also includes the random first-party ID mirrored to localStorage and IDB.
 * This cannot guarantee recognition if browser/device signals change.
 */
export async function getDeviceIdentityHashes(): Promise<DeviceIdentityHashes> {
  const deviceId = await getPersistentDeviceId();
  const deviceMatchHash = await sha256(JSON.stringify(collectStableSignals()));
  const deviceHash = await sha256(`nexochek-device-hash-v1|${deviceId}|${deviceMatchHash}`);
  return { deviceId, deviceHash, deviceMatchHash };
}
