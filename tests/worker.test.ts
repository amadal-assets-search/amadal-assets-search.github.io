import { afterEach, describe, expect, it, vi } from 'vitest';
import { handle, sign, type Env } from '../worker/src/index';
const O = 'https://site.test', env: Env = { ALLOWED_ORIGIN: O, OWNER_GITHUB_ID: '42', GITHUB_CLIENT_ID: 'cid', GITHUB_CLIENT_SECRET: 'csecret', SESSION_SECRET: 'unit-test-session', FREESOUND_API_KEY: 'fs-test-value', PIXABAY_API_KEY: 'pb-test-value' };
const get = (p: string, h: Record<string, string> = {}, e = env) => handle(new Request('https://api.test' + p, { headers: { origin: O, ...h } }), e);
const session = async (exp = Date.now() + 1e5, kind: 'session' | 'code' = 'session') => ({ authorization: 'Bearer ' + await sign({ kind, exp, sub: 'owner' }, 'amadal-session:' + env.SESSION_SECRET) });
const b64 = (b: ArrayBuffer) => Buffer.from(b).toString('base64url');
afterEach(() => vi.unstubAllGlobals());
describe('private routes', () => {
  it('refuses no token, wrong kind, expired, tampered and foreign origin', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    expect((await get('/v1/freesound?q=x')).status).toBe(401); expect((await get('/v1/freesound?q=x', await session(undefined, 'code'))).status).toBe(401); expect((await get('/v1/freesound?q=x', await session(1))).status).toBe(401);
    expect((await get('/v1/freesound?q=x', { authorization: (await session()).authorization + 'x' })).status).toBe(401);
    const bad = await get('/v1/freesound?q=x', { ...await session(), origin: 'https://evil.test' }); expect(bad.status).toBe(403); expect(bad.headers.get('access-control-allow-origin')).toBeNull(); expect(f).not.toHaveBeenCalled();
  });
  it('only reaches the listed endpoints and keeps keys out of answers', async () => {
    const f = vi.fn(async () => new Response('boom fs-test-value', { status: 500 })); vi.stubGlobal('fetch', f);
    expect((await get('/v1/proxy?url=https://evil.test', await session())).status).toBe(404); expect((await get('/v1/pixabay/images?q=x&page=99', await session())).status).toBe(400);
    const r = await get('/v1/freesound?q=' + 'a'.repeat(500), await session()); expect(r.status).toBe(502); expect(await r.text()).not.toContain('test-value'); const [[url, init]] = f.mock.calls as unknown as [[URL, RequestInit]]; expect(url.host).toBe('freesound.org'); expect(url.href).not.toContain('fs-test-value'); expect(url.searchParams.get('query')).toHaveLength(100); expect(JSON.stringify(init)).toContain('Token');
  });
  it('maps Freesound as previews and turns it off in commercial mode', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ count: 1, next: null, results: [{ id: 7, name: 'Tick', username: 'ann', license: 'http://creativecommons.org/publicdomain/zero/1.0/', duration: 2, tags: ['clock'], url: 'https://freesound.org/s/7/', type: 'wav', filesize: 9, created: '', previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/p.mp3' } }] }));
    const d = await (await get('/v1/freesound?q=tick', await session())).json() as { items: { previewIs: string; license: string }[] }; expect(d.items[0]).toMatchObject({ previewIs: 'preview', license: 'cc0' });
    expect((await get('/v1/freesound?q=tick', await session(), { ...env, COMMERCIAL_MODE: 'true' })).status).toBe(503);
  });
  it('rate limits and reports a missing key', async () => {
    const no = { limit: async () => ({ success: false }) }; const r = await get('/v1/freesound?q=a', await session(), { ...env, USER_LIMIT: no, GLOBAL_LIMIT: no }); expect(r.status).toBe(429); expect(r.headers.get('retry-after')).toBe('60');
    expect((await get('/v1/pixabay/images?q=a', await session(), { ...env, PIXABAY_API_KEY: undefined })).status).toBe(503);
  });
});
it('does nothing until sign-in is configured', async () => { for (const p of ['/auth/login?challenge=' + 'a'.repeat(43), '/v1/freesound?q=x']) expect((await get(p, {}, { ...env, GITHUB_CLIENT_SECRET: '' })).status).toBe(503); });
describe('sign-in', () => {
  const verifier = 'v'.repeat(43); const start = async () => { const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))), r = await get('/auth/login?challenge=' + challenge), state = new URL(r.headers.get('location')!).searchParams.get('state')!, cookie = r.headers.get('set-cookie')!.split(';')[0]; return { state: encodeURIComponent(state), cookie }; };
  const gh = (id: number) => vi.stubGlobal('fetch', async (u: string) => Response.json(String(u).includes('access_token') ? { access_token: 't' } : { id }));
  it('signs the owner in once state, cookie and verifier all match', async () => {
    gh(42); const { state, cookie } = await start(), back = await get(`/auth/callback?code=c&state=${state}`, { cookie }), loc = back.headers.get('location')!; expect(loc.startsWith(O + '/#/auth?code=')).toBe(true); const code = decodeURIComponent(loc.split('code=')[1]);
    const ex = (v: string, origin = O) => handle(new Request('https://api.test/auth/exchange', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier: v }) }), env); expect((await ex('wrong')).status).toBe(401); expect((await ex(verifier, 'https://evil.test')).status).toBe(403); expect((await ex(verifier)).status).toBe(200);
  });
  it('refuses other accounts, a missing cookie and bad state, and handles cancel', async () => {
    gh(7); const { state, cookie } = await start(); expect((await get(`/auth/callback?code=c&state=${state}`, { cookie })).headers.get('location')).toContain('error=owner'); expect((await get(`/auth/callback?code=c&state=${state}`)).status).toBe(400); expect((await get('/auth/callback?code=c&state=nope', { cookie })).status).toBe(400); expect((await get(`/auth/callback?error=access_denied&state=${state}`, { cookie })).headers.get('location')).toContain('error=cancelled');
  });
});
