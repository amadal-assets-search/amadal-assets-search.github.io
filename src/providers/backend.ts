import { signal } from '@preact/signals';
import { getJson, ProviderError } from '../lib/net';
import type { Asset, Kind, Provider } from '../types';

/** The optional private backend. The page only ever knows its public address; every provider key stays on the server. */
export const backend = signal<{ url: string; providers: string[]; token: string; state: 'none' | 'signed-out' | 'signed-in' | 'error' }>({ url: '', providers: [], token: '', state: 'none' });

export async function initBackend() {
  try {
    const c = await fetch(`${import.meta.env.BASE_URL}config.json`).then(r => r.json()) as { backendUrl?: string };
    if (!c.backendUrl || !/^https:\/\//.test(c.backendUrl)) return;
    const url = c.backendUrl.replace(/\/$/, ''), h = await getJson<{ providers: string[] }>(`${url}/health`, { persist: false, ttl: 0 });
    if (!h.providers.length) return; // running, but no provider key has been added yet
    backend.value = { url, providers: h.providers, token: '', state: 'signed-out' };
  } catch { if (backend.value.url) backend.value = { ...backend.value, state: 'error' }; }
}
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Popup sign-in. The popup comes back to this site with a one-time code; only this tab holds the verifier that makes the code useful. */
export async function signIn(): Promise<boolean> {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32))), challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const ch = new BroadcastChannel('amadal-search-auth'), url = backend.value.url;
  const w = window.open(`${url}/auth/login?challenge=${challenge}`, 'amadal-auth', 'popup,width=520,height=680');
  if (!w) { ch.close(); return false; }
  const code = await new Promise<string>(ok => { const t = setTimeout(() => ok(''), 180e3); ch.onmessage = e => { clearTimeout(t); ok(typeof e.data?.code === 'string' ? e.data.code : ''); }; });
  ch.close(); if (!code) return false;
  const r = await fetch(`${url}/auth/exchange`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier }) });
  if (!r.ok) return false;
  backend.value = { ...backend.value, token: (await r.json()).token, state: 'signed-in' }; return true; // memory only: a reload signs out
}
export function finishPopup(params: URLSearchParams) { const ch = new BroadcastChannel('amadal-search-auth'); ch.postMessage({ code: params.get('code') ?? '' }); ch.close(); setTimeout(() => window.close(), 50); }

const make = (id: string, name: string, home: string, kinds: Kind[], path: (k: Kind) => string, scarce = false): Provider => ({
  id, name, scarce, home, kinds, can: { search: true, preview: true, attribution: true, variants: false, download: false, pagination: true, auth: true, newest: true },
  ready: () => backend.value.state === 'signed-in' && backend.value.providers.includes(id),
  async search(q) {
    const u = new URL(backend.value.url + path(q.kind)); u.searchParams.set('q', q.text.slice(0, 100)); u.searchParams.set('page', String(q.page)); if (q.filters.sort === 'newest') u.searchParams.set('sort', 'newest');
    try { return await getJson<{ items: Asset[]; total: number; more: boolean }>(u.href, { signal: q.signal, headers: { authorization: `Bearer ${backend.value.token}` }, ttl: 24 * 3600e3, persist: false }); }
    catch (e) { if (e instanceof ProviderError && e.kind === 'auth') backend.value = { ...backend.value, token: '', state: 'signed-out' }; throw e; }
  },
});
export const freesound = make('freesound', 'Freesound', 'https://freesound.org/', ['sfx', 'music'], () => '/v1/freesound');
export const pixabay = make('pixabay', 'Pixabay', 'https://pixabay.com/', ['image', 'illustration', 'video'], k => k === 'video' ? '/v1/pixabay/videos' : k === 'illustration' ? '/v1/pixabay/illustrations' : '/v1/pixabay/images', true);
