const DEVICE_ID_KEY = 'nexochek.device-id.v1';
const DEVICE_DB_NAME = 'nexochek-device-identity';
const DEVICE_STORE_NAME = 'identity';
const DEVICE_STORE_KEY = 'installation-id';
const DEVICE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let memoryDeviceId = '';
let persistentIdRequest: Promise<string> | null = null;

function isDeviceId(value: unknown): value is string {
  return typeof value === 'string' && DEVICE_ID_PATTERN.test(value);
}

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

function readLocalDeviceId() {
  try {
    const saved = localStorage.getItem(DEVICE_ID_KEY);
    return isDeviceId(saved) ? saved : null;
  } catch {
    return null;
  }
}

function writeLocalDeviceId(deviceId: string) {
  try { localStorage.setItem(DEVICE_ID_KEY, deviceId); } catch { /* IndexedDB or memory may still be available. */ }
}

function openDeviceDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) { db?.close(); return; }
      settled = true;
      resolve(db);
    };
    try { request = indexedDB.open(DEVICE_DB_NAME, 1); }
    catch { finish(null); return; }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DEVICE_STORE_NAME)) db.createObjectStore(DEVICE_STORE_NAME);
    };
    request.onsuccess = () => finish(request.result);
    request.onerror = () => finish(null);
    request.onblocked = () => finish(null);
  });
}

async function readIndexedDbDeviceId(): Promise<string | null> {
  const db = await openDeviceDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    let transaction: IDBTransaction;
    try { transaction = db.transaction(DEVICE_STORE_NAME, 'readonly'); }
    catch { db.close(); resolve(null); return; }
    let request: IDBRequest;
    try { request = transaction.objectStore(DEVICE_STORE_NAME).get(DEVICE_STORE_KEY); }
    catch { db.close(); resolve(null); return; }
    request.onsuccess = () => resolve(isDeviceId(request.result) ? request.result : null);
    request.onerror = () => resolve(null);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => { db.close(); resolve(null); };
    transaction.onabort = () => { db.close(); resolve(null); };
  });
}

async function writeIndexedDbDeviceId(deviceId: string) {
  const db = await openDeviceDatabase();
  if (!db) return;
  await new Promise<void>((resolve) => {
    let transaction: IDBTransaction;
    try { transaction = db.transaction(DEVICE_STORE_NAME, 'readwrite'); }
    catch { db.close(); resolve(); return; }
    try { transaction.objectStore(DEVICE_STORE_NAME).put(deviceId, DEVICE_STORE_KEY); }
    catch { db.close(); resolve(); return; }
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); resolve(); };
    transaction.onabort = () => { db.close(); resolve(); };
  });
}

/**
 * Returns the first-party random installation ID, mirroring it to localStorage
 * and IndexedDB. It is an identifier, not a hardware or browser fingerprint.
 */
export async function getPersistentDeviceId(): Promise<string> {
  if (memoryDeviceId) return memoryDeviceId;
  if (persistentIdRequest) return persistentIdRequest;
  persistentIdRequest = (async () => {
    const localId = readLocalDeviceId();
    const indexedDbId = localId ? null : await readIndexedDbDeviceId();
    const deviceId = localId || indexedDbId || createUuid();
    memoryDeviceId = deviceId;
    writeLocalDeviceId(deviceId);
    await writeIndexedDbDeviceId(deviceId);
    return deviceId;
  })().finally(() => { persistentIdRequest = null; });
  return persistentIdRequest;
}

/** Synchronous compatibility helper for existing first-party callers. */
export function getDeviceId() {
  if (memoryDeviceId) return memoryDeviceId;
  const saved = readLocalDeviceId();
  if (saved) {
    memoryDeviceId = saved;
    return saved;
  }
  memoryDeviceId = createUuid();
  writeLocalDeviceId(memoryDeviceId);
  return memoryDeviceId;
}
