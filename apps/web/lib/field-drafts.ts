/**
 * Encrypted field drafts (docs/52-VISITES-TERRAIN.md). Only what the agent is writing is kept on the device:
 * no API response is cached. The key comes from a code the agent types; neither is ever stored.
 */
const DATABASE = 'fodip-terrain';
const STORE = 'brouillons';
const SALT = 'salt';
// Says only that drafts exist, so that logging out never waits for the database.
const FLAG = 'fodip:brouillons';
const LIFETIME_MS = 7 * 86_400_000;
const ITERATIONS = 600_000;
export const FIELD_PAGE = '/saisie-terrain';
const FIELD_CACHE = 'fodip-terrain-v1';

type Stored = { id: string; owner: string; expiresAt: number; iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };
export type DraftInfo = Pick<Stored, 'id' | 'owner' | 'expiresAt'>;

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      // Resolved only once written to disk, not when merely accepted.
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

function hasDrafts(): boolean {
  try { return localStorage.getItem(FLAG) !== null; } catch { return false; }
}

async function stored(): Promise<Stored[]> {
  return (await run<Stored[]>('readonly', (store) => store.getAll())).filter((item) => item.id !== SALT);
}

/** Lists what is on the device after deleting what has expired or belongs to someone else. */
export async function listDrafts(owner?: string): Promise<DraftInfo[]> {
  const kept: DraftInfo[] = [];
  for (const item of await stored()) {
    if (item.expiresAt <= Date.now() || (owner && item.owner !== owner)) await removeDraft(item.id);
    else kept.push({ id: item.id, owner: item.owner, expiresAt: item.expiresAt });
  }
  if (kept.length === 0) localStorage.removeItem(FLAG);
  return kept;
}

export async function deriveKey(code: string): Promise<CryptoKey> {
  let salt = (await run<{ value: Uint8Array<ArrayBuffer> } | undefined>('readonly', (store) => store.get(SALT)))?.value;
  if (!salt) {
    salt = crypto.getRandomValues(new Uint8Array(16));
    const value = salt;
    await run('readwrite', (store) => store.put({ id: SALT, value }));
  }
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// The expiry and the owner are readable but signed: changing them makes the draft unreadable.
const label = (item: DraftInfo) => new TextEncoder().encode(`${item.id}|${item.owner}|${item.expiresAt}`);

export async function saveDraft(key: CryptoKey, owner: string, id: string, value: unknown): Promise<void> {
  const info = { id, owner, expiresAt: Date.now() + LIFETIME_MS };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label(info) }, key, new TextEncoder().encode(JSON.stringify(value)));
  localStorage.setItem(FLAG, '1');
  await run('readwrite', (store) => store.put({ ...info, iv, data }));
}

/** Throws when the code is wrong or a draft was altered. */
export async function openDrafts<T>(key: CryptoKey): Promise<T[]> {
  return Promise.all((await stored()).map(async (item) =>
    JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: item.iv, additionalData: label(item) }, key, item.data))) as T));
}

export async function removeDraft(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
}

export async function purgeDrafts(): Promise<void> {
  await run('readwrite', (store) => store.clear());
  localStorage.removeItem(FLAG);
}

/**
 * Called in the click itself. Nothing here may be awaited before the logout request is sent: someone who
 * closes the tab right after clicking must be logged out.
 */
export function confirmLeavingDrafts(): boolean {
  return !hasDrafts() || window.confirm('Les brouillons de visite non envoyés seront effacés de cet appareil. Continuer ?');
}

export async function eraseDraftsOnLeaving(): Promise<void> {
  if (hasDrafts()) await purgeDrafts().catch(() => undefined);
}

/** Keeps the empty page and its scripts, which hold no data. The old copy is replaced only by a complete one. */
export async function keepPageOffline(): Promise<boolean> {
  if (!('caches' in window) || !('serviceWorker' in navigator)) return false;
  const page = await fetch(FIELD_PAGE, { cache: 'no-store' });
  if (!page.ok || page.redirected) return false;
  const html = await page.clone().text();
  const assets = new Set([
    ...(html.match(/\/_next\/static\/[^"'\\\s)]+/g) ?? []),
    ...performance.getEntriesByType('resource').map((entry) => new URL(entry.name)).filter((url) => url.origin === location.origin && url.pathname.startsWith('/_next/static/')).map((url) => url.pathname + url.search),
  ]);
  const files = await Promise.all([...assets].map(async (url) => ({ url, response: await fetch(url) })));
  if (files.some((file) => !file.response.ok)) return false;
  await navigator.serviceWorker.ready;
  await caches.delete(FIELD_CACHE);
  const cache = await caches.open(FIELD_CACHE);
  await Promise.all(files.map((file) => cache.put(file.url, file.response)));
  await cache.put(FIELD_PAGE, page);
  return true;
}
