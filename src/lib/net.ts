/** One place for outbound provider calls: caps concurrency, reuses identical requests, honours 429 and caches by provider rules. */
export class ProviderError extends Error {
  constructor(public kind: 'quota' | 'offline' | 'auth' | 'failed' | 'timeout', message: string, public retryAt?: number) { super(message); }
}
const MAX = 4; let running = 0; const queue: (() => void)[] = [];
const slot = () => new Promise<void>(ok => { const go = () => { running++; ok(); }; running < MAX ? go() : queue.push(go); });
const free = () => { running--; queue.shift()?.(); };
const blockedUntil = new Map<string, number>(), unknownWait = new Set<string>();
const memory = new Map<string, { at: number; data: unknown }>();

const DB = 'amadal-search-v1';
let dbp: Promise<IDBDatabase | null> | undefined;
export function db(): Promise<IDBDatabase | null> {
  return dbp ??= new Promise(ok => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { for (const s of ['cache', 'projects', 'vectors']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
      r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); r.onblocked = () => ok(null);
    } catch { ok(null); }
  });
}
export async function idb<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  const d = await db(); if (!d) return undefined;
  return new Promise(ok => { try { const r = fn(d.transaction(store, mode).objectStore(store)); r.onsuccess = () => ok(r.result as T); r.onerror = () => ok(undefined); } catch { ok(undefined); } });
}
export async function closeDb() { (await dbp)?.close(); dbp = undefined; }
export const DB_NAME = DB;

export interface GetOptions { signal?: AbortSignal; ttl?: number; headers?: Record<string, string>; persist?: boolean; timeout?: number }

/** Each caller can cancel on its own, so a shared request never dies because one of its readers left. */
export async function getJson<T>(url: string, o: GetOptions = {}): Promise<T> {
  const host = new URL(url).host, ttl = o.ttl ?? 6 * 3600e3;
  const m = memory.get(url); if (m && Date.now() - m.at < ttl) return m.data as T;
  if (o.persist !== false) { const c = await idb<{ at: number; data: T }>('cache', 'readonly', s => s.get(url)); if (c && Date.now() - c.at < ttl) { memory.set(url, c); return c.data; } }
  const wait = blockedUntil.get(host) ?? 0; if (wait > Date.now()) throw new ProviderError('quota', 'rate limited', unknownWait.has(host) ? undefined : wait);
  if (!navigator.onLine) throw new ProviderError('offline', 'offline');
  await slot();
  try {
    if (o.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const late = AbortSignal.timeout(o.timeout ?? 15000), signal = o.signal ? AbortSignal.any([o.signal, late]) : late;
    let r: Response;
    try { r = await fetch(url, { signal, headers: o.headers, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' }); }
    catch (e) {
      if (o.signal?.aborted) throw e;
      if (late.aborted) throw new ProviderError('timeout', 'timed out');
      throw new ProviderError(navigator.onLine ? 'failed' : 'offline', 'network error');
    }
    if (r.status === 429) {
      const ra = r.headers.get('retry-after'), s = ra ? (/^\d+$/.test(ra) ? +ra * 1000 : Date.parse(ra) - Date.now()) : undefined, at = Date.now() + Math.min(Math.max(s || 600000, 1000), 86400e3);
      // A provider that hides Retry-After from browsers gets no invented countdown.
      blockedUntil.set(host, at); if (!s) unknownWait.add(host); else unknownWait.delete(host); throw new ProviderError('quota', 'rate limited', s ? at : undefined);
    }
    if (r.status === 401 || r.status === 403) throw new ProviderError('auth', `refused (${r.status})`);
    if (!r.ok) throw new ProviderError('failed', `error ${r.status}`);
    const data = await r.json() as T, entry = { at: Date.now(), data };
    memory.set(url, entry); if (memory.size > 200) memory.delete(memory.keys().next().value!);
    if (o.persist !== false) idb('cache', 'readwrite', s => s.put(entry, url));
    return data;
  } finally { free(); }
}
export async function pruneCache(maxAge = 24 * 3600e3) {
  const d = await db(); if (!d) return;
  const s = d.transaction('cache', 'readwrite').objectStore('cache'), r = s.openCursor();
  r.onsuccess = () => { const c = r.result; if (!c) return; if (Date.now() - (c.value.at ?? 0) > maxAge) c.delete(); c.continue(); };
}
