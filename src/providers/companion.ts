import { signal } from '@preact/signals';
import { ProviderError } from '../lib/net';
import type { Asset, Provider } from '../types';

/** The optional helper on the person's own computer. The session lives in this tab's memory and ends with it. */
export const companion = signal<{ state: 'off' | 'paired' | 'paused' | 'offline'; token: string; web: boolean }>({ state: 'off', token: '', web: false });
const HERE = 'http://127.0.0.1:43117';
const local = () => /^(?:127\.0\.0\.1|localhost)$/.test(location.hostname) && location.port === '43117' ? location.origin : HERE;
/** Chrome asks the person before a public page may talk to their computer, and needs to be told that this is what the request is for. */
async function call<T>(path: string, body: object = {}, signal?: AbortSignal): Promise<T> {
  const o = { method: 'POST', headers: { 'content-type': 'application/json', ...(companion.value.token ? { authorization: `Bearer ${companion.value.token}` } : {}) }, body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20e3)]) : AbortSignal.timeout(20e3), credentials: 'omit', targetAddressSpace: 'loopback' } as RequestInit;
  let r: Response; try { r = await fetch(local() + path, o); } catch (e) { if (signal?.aborted) throw e; if (companion.value.token) companion.value = { ...companion.value, state: 'offline' }; throw new ProviderError('failed', 'companion not running'); }
  if (r.status === 401) { companion.value = { state: 'off', token: '', web: false }; throw new ProviderError('auth', 'pair again'); }
  if (r.status === 429) throw new ProviderError('quota', 'engine limit'); if (!r.ok) throw new ProviderError('failed', `error ${r.status}`); return r.json() as Promise<T>;
}
export async function pair(code: string): Promise<'ok' | 'code' | 'offline'> {
  try { const { token } = await call<{ token: string }>('/api/pair', { code: code.replace(/\D/g, '') }); companion.value = { state: 'paired', token, web: false }; await status(); return 'ok'; }
  catch (e) { return (e as ProviderError).kind === 'auth' ? 'code' : 'offline'; }
}
export async function status() { const s = await call<{ paused: boolean; web: boolean }>('/api/status'); companion.value = { ...companion.value, state: s.paused ? 'paused' : 'paired', web: s.web }; }
export async function control(what: 'pause' | 'resume' | 'stop') { try { await call('/api/' + what); if (what === 'stop') companion.value = { state: 'off', token: '', web: false }; else await status(); } catch { /* the state above already says so */ } }

interface Found { page: string; title: string; thumb?: string; about?: string; source?: string; width?: number; height?: number; duration?: number }
export const web: Provider = {
  id: 'web', name: 'Web (your SearXNG)', home: 'https://docs.searxng.org/', kinds: ['image', 'video'], can: { search: true, preview: false, attribution: true, variants: false, download: false, pagination: true, auth: true, newest: false },
  ready: () => companion.value.state === 'paired' && companion.value.web,
  async search(q) {
    const r = await call<{ items: Found[]; more: boolean }>('/api/search', { q: q.text.slice(0, 200), kind: q.kind, page: q.page }, q.signal);
    return { items: r.items.map((f): Asset => ({ id: `web:${q.kind}:${f.page}`, provider: 'web', source: f.source, kind: q.kind, title: f.title || f.source || f.page, page: f.page, license: 'unknown', tags: [], width: f.width ?? undefined, height: f.height ?? undefined, duration: f.duration ?? undefined, thumb: f.thumb ?? undefined, previewIs: 'preview', about: f.about })), more: r.more };
  },
};
