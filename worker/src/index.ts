/**
 * Optional private backend for Amadal Assets Search. It holds the provider keys, so the static site never sees them.
 * Only the owner can use the search routes: they sign in with GitHub and the numeric account id is checked here.
 */
export interface Env {
  ALLOWED_ORIGIN: string;          // https://amadal-assets-search.github.io
  OWNER_GITHUB_ID: string;         // numeric id, set as a secret so it is not in the repository
  GITHUB_CLIENT_ID: string; GITHUB_CLIENT_SECRET: string;
  SESSION_SECRET?: string;         // optional: without it, sessions are signed with the GitHub client secret, which also never leaves the server
  FREESOUND_API_KEY?: string; PIXABAY_API_KEY?: string;
  COMMERCIAL_MODE?: string;        // "true" turns Freesound off: its free API is for non-commercial use
  USER_LIMIT?: RateLimit; GLOBAL_LIMIT?: RateLimit;
}
interface RateLimit { limit(o: { key: string }): Promise<{ success: boolean }> }

const enc = new TextEncoder(), b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const key = (s: string) => crypto.subtle.importKey('raw', enc.encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
type Claims = { kind: 'state' | 'code' | 'session'; exp: number; challenge?: string; sub?: string };
export async function sign(c: Claims, secret: string) { const body = b64(enc.encode(JSON.stringify(c))); return `${body}.${b64(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)))}`; }
export async function verify(token: string, kind: Claims['kind'], secret: string): Promise<Claims | null> {
  try { const [body, sig, extra] = token.split('.'); if (!body || !sig || extra !== undefined) return null; if (!await crypto.subtle.verify('HMAC', await key(secret), unb64(sig), enc.encode(body))) return null; const c = JSON.parse(new TextDecoder().decode(unb64(body))) as Claims; return c.kind === kind && c.exp > Date.now() ? c : null; } catch { return null; }
}
const headers = (env: Env, req: Request, extra: Record<string, string> = {}) => { const h: Record<string, string> = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin', ...extra }; if (req.headers.get('origin') === env.ALLOWED_ORIGIN) { h['access-control-allow-origin'] = env.ALLOWED_ORIGIN; h['access-control-expose-headers'] = 'retry-after'; } return h; };
const json = (env: Env, req: Request, data: unknown, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: headers(env, req, { 'content-type': 'application/json', ...extra }) });

const signer = (env: Env) => { const s = env.SESSION_SECRET || env.GITHUB_CLIENT_SECRET; if (!s) throw new Error('not configured'); return 'amadal-session:' + s; };

/** Exact upstream endpoints. The caller only ever chooses the words, a page number and the sort. */
const FS = 'https://freesound.org/apiv2/search/', PB = 'https://pixabay.com/api/';
const local = new Map<string, { n: number; t: number }>();
async function limited(env: Env, who: string) {
  if (env.USER_LIMIT && env.GLOBAL_LIMIT) return !(await env.USER_LIMIT.limit({ key: who })).success || !(await env.GLOBAL_LIMIT.limit({ key: 'all' })).success;
  for (const [k, max] of [[who, 40], ['all', 55]] as const) { const now = Date.now(), e = local.get(k); if (!e || now - e.t > 60e3) local.set(k, { n: 1, t: now }); else if (++e.n > max) return true; } return false;
}
const fsLicense = (u = '') => /publicdomain\/zero/.test(u) ? 'cc0' : /by-nc/.test(u) ? 'by-nc' : /\/by\//.test(u) ? 'by' : 'unknown';
interface FsHit { id: number; name: string; username: string; license: string; duration: number; tags: string[]; url: string; type: string; filesize: number; created: string; previews: Record<string, string> }
interface PbHit { id: number; pageURL: string; tags: string; user: string; user_id: number; webformatURL?: string; largeImageURL?: string; imageWidth?: number; imageHeight?: number; imageSize?: number; duration?: number; videos?: Record<string, { url: string; width: number; height: number; size: number; thumbnail?: string }> }

export async function handle(req: Request, env: Env, wait: (p: Promise<unknown>) => void = () => {}): Promise<Response> {
  const u = new URL(req.url), no = (s: number, error: string, extra = {}) => json(env, req, { error }, s, extra);
  if (req.method === 'OPTIONS') return req.headers.get('origin') === env.ALLOWED_ORIGIN ? new Response(null, { status: 204, headers: headers(env, req, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' }) }) : no(403, 'origin');
  const freesound = !!env.FREESOUND_API_KEY && env.COMMERCIAL_MODE !== 'true', pixabay = !!env.PIXABAY_API_KEY;
  if (u.pathname === '/health' && req.method === 'GET') return json(env, req, { ok: true, providers: [freesound && 'freesound', pixabay && 'pixabay'].filter(Boolean) });

  if (!env.GITHUB_CLIENT_SECRET || !env.GITHUB_CLIENT_ID || !env.OWNER_GITHUB_ID) return no(503, 'not configured');

  if (u.pathname === '/auth/login' && req.method === 'GET') {
    const challenge = u.searchParams.get('challenge') ?? ''; if (!/^[\w-]{43}$/.test(challenge)) return no(400, 'challenge');
    const nonce = b64(crypto.getRandomValues(new Uint8Array(16))), state = await sign({ kind: 'state', exp: Date.now() + 600e3, challenge, sub: nonce }, signer(env)), g = new URL('https://github.com/login/oauth/authorize');
    g.search = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${u.origin}/auth/callback`, state, allow_signup: 'false' }).toString();
    return new Response(null, { status: 302, headers: { location: g.href, 'cache-control': 'no-store', 'set-cookie': `__Host-amadal=${nonce}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600` } });
  }
  if (u.pathname === '/auth/callback' && req.method === 'GET') {
    const home = (q: string) => new Response(null, { status: 302, headers: { location: `${env.ALLOWED_ORIGIN}/#/auth?${q}`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'set-cookie': '__Host-amadal=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0' } });
    const st = await verify(u.searchParams.get('state') ?? '', 'state', signer(env)), cookie = /(?:^|;\s*)__Host-amadal=([\w-]+)/.exec(req.headers.get('cookie') ?? '')?.[1];
    if (!st || !cookie || cookie !== st.sub) return no(400, 'state'); if (u.searchParams.get('error') || !u.searchParams.get('code')) return home('error=cancelled');
    try {
      const t = await (await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: u.searchParams.get('code'), redirect_uri: `${u.origin}/auth/callback` }) })).json() as { access_token?: string };
      if (!t.access_token) return home('error=failed'); const me = await (await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${t.access_token}`, 'user-agent': 'amadal-assets-search', accept: 'application/vnd.github+json' } })).json() as { id?: number };
      if (!me.id || String(me.id) !== env.OWNER_GITHUB_ID) return home('error=owner'); return home('code=' + await sign({ kind: 'code', exp: Date.now() + 60e3, challenge: st.challenge, sub: 'owner' }, signer(env)));
    } catch { return home('error=failed'); }
  }
  if (u.pathname === '/auth/exchange' && req.method === 'POST') {
    if (req.headers.get('origin') !== env.ALLOWED_ORIGIN) return no(403, 'origin'); const b = await req.json().catch(() => ({})) as { code?: string; verifier?: string }, c = await verify(String(b.code ?? ''), 'code', signer(env));
    if (!c || typeof b.verifier !== 'string' || b.verifier.length > 100 || b64(await crypto.subtle.digest('SHA-256', enc.encode(b.verifier))) !== c.challenge) return no(401, 'code'); return json(env, req, { token: await sign({ kind: 'session', exp: Date.now() + 8 * 3600e3, sub: 'owner' }, signer(env)) });
  }

  const route = /^\/v1\/(freesound|pixabay\/(images|illustrations|videos))$/.exec(u.pathname); if (!route || req.method !== 'GET') return no(404, 'not found');
  if (req.headers.get('origin') !== env.ALLOWED_ORIGIN) return no(403, 'origin'); const s = await verify((req.headers.get('authorization') ?? '').replace(/^Bearer /, ''), 'session', signer(env)); if (!s) return no(401, 'sign in');
  if (await limited(env, s.sub!)) return no(429, 'slow down', { 'retry-after': '60' });
  const q = (u.searchParams.get('q') ?? '').trim().slice(0, 100), page = Number(u.searchParams.get('page') ?? 1), newest = u.searchParams.get('sort') === 'newest'; if (!q || !Number.isInteger(page) || page < 1 || page > 10) return no(400, 'query');
  const fs = route[1] === 'freesound'; if (fs ? !freesound : !pixabay) return no(503, 'not configured');
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default, ck = new Request(`https://cache.invalid${u.pathname}?${new URLSearchParams({ q: q.toLowerCase(), page: String(page), sort: newest ? 'n' : 'r' })}`), hit = await cache?.match(ck); if (hit) return json(env, req, await hit.json());
  try {
    let r: Response;
    if (fs) { const x = new URL(FS); x.search = new URLSearchParams({ query: q, page: String(page), page_size: '30', sort: newest ? 'created_desc' : 'score', fields: 'id,name,username,license,duration,tags,url,type,filesize,created,previews' }).toString(); r = await fetch(x, { headers: { authorization: `Token ${env.FREESOUND_API_KEY}` } }); }
    else { const kind = route[2], x = new URL(kind === 'videos' ? PB + 'videos/' : PB); x.search = new URLSearchParams({ key: env.PIXABAY_API_KEY!, q, page: String(page), per_page: '30', safesearch: 'true', order: newest ? 'latest' : 'popular', ...(kind === 'images' ? { image_type: 'photo' } : kind === 'illustrations' ? { image_type: 'illustration' } : {}) }).toString(); r = await fetch(x); }
    if (r.status === 429) return no(429, 'provider limit', { 'retry-after': r.headers.get('retry-after') ?? r.headers.get('x-ratelimit-reset') ?? '60' }); if (!r.ok) return no(502, 'provider error');
    let data: { items: unknown[]; total: number; more: boolean };
    if (fs) { const d = await r.json() as { count: number; next: string | null; results: FsHit[] }; data = { total: d.count, more: !!d.next, items: d.results.map(h => ({ id: 'freesound:' + h.id, provider: 'freesound', kind: 'sfx', title: h.name, creator: h.username, creatorUrl: `https://freesound.org/people/${encodeURIComponent(h.username)}/`, page: h.url, license: fsLicense(h.license), licenseUrl: h.license?.replace(/^http:/, 'https:'), tags: h.tags.slice(0, 20), duration: h.duration, format: h.type, bytes: h.filesize, date: h.created, preview: h.previews['preview-hq-mp3'] ?? h.previews['preview-lq-mp3'], previewIs: 'preview' })) }; }
    else { const kind = route[2] === 'videos' ? 'video' : route[2] === 'images' ? 'image' : 'illustration', d = await r.json() as { totalHits: number; hits: PbHit[] }; data = { total: d.totalHits, more: page * 30 < d.totalHits, items: d.hits.map(h => { const v = h.videos, small = v?.small?.url ? v.small : v?.tiny; return { id: `pixabay:${kind}:${h.id}`, provider: 'pixabay', kind, title: h.tags.split(',').slice(0, 3).join(', '), creator: h.user, creatorUrl: `https://pixabay.com/users/${encodeURIComponent(h.user)}-${h.user_id}/`, page: h.pageURL, license: 'pixabay', licenseUrl: 'https://pixabay.com/service/license-summary/', tags: h.tags.split(',').map(t => t.trim()), width: h.imageWidth ?? v?.large?.width ?? v?.medium?.width, height: h.imageHeight ?? v?.large?.height ?? v?.medium?.height, duration: h.duration, thumb: h.webformatURL ?? v?.medium?.thumbnail ?? v?.small?.thumbnail, preview: h.largeImageURL ?? small?.url, previewIs: 'preview' }; }) }; }
    if (cache) wait(cache.put(ck, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${fs ? 3600 : 86400}` } })));
    return json(env, req, data);
  } catch { return no(502, 'provider unreachable'); } // never echo the upstream error: its URL can hold a key
}
export default { fetch: (r: Request, e: Env, c: { waitUntil(p: Promise<unknown>): void }) => handle(r, e, p => c.waitUntil(p)) };
