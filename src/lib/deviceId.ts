const DEVICE_ID_KEY = 'nexochek.device-id.v1';
let memoryDeviceId = '';

function createUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * A first-party, random browser-install identifier. It is intentionally not a
 * hardware/browser fingerprint and is never derived from location, canvas,
 * fonts, IP address, or other identifying signals.
 */
export function getDeviceId() {
  if (memoryDeviceId) return memoryDeviceId;
  try {
    const saved = localStorage.getItem(DEVICE_ID_KEY);
    if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)) {
      memoryDeviceId = saved;
      return saved;
    }
  } catch {
    // Some privacy modes disable localStorage; retain an in-memory ID for this tab.
  }
  memoryDeviceId = createUuid();
  try { localStorage.setItem(DEVICE_ID_KEY, memoryDeviceId); } catch { /* in-memory fallback remains */ }
  return memoryDeviceId;
}
