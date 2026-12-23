// worker/src/index.ts
var enc = new TextEncoder();
var b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
var key = (s) => crypto.subtle.importKey("raw", enc.encode(s), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
async function sign(c, secret) {
  const body = b64(enc.encode(JSON.stringify(c)));
  return `${body}.${b64(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(body)))}`;
}
async function verify(token, kind, secret) {
  try {
    const [body, sig, extra] = token.split(".");
    if (!body || !sig || extra !== void 0) return null;
    if (!await crypto.subtle.verify("HMAC", await key(secret), unb64(sig), enc.encode(body))) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64(body)));
    return c.kind === kind && c.exp > Date.now() ? c : null;
  } catch {
    return null;
  }
}
var headers = (env, req, extra = {}) => {
  const h = { "cache-control": "no-store", "x-content-type-options": "nosniff", vary: "Origin", ...extra };
  if (req.headers.get("origin") === env.ALLOWED_ORIGIN) {
    h["access-control-allow-origin"] = env.ALLOWED_ORIGIN;
    h["access-control-expose-headers"] = "retry-after";
  }
  return h;
};
var json = (env, req, data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: headers(env, req, { "content-type": "application/json", ...extra }) });
var signer = (env) => {
  const s = env.SESSION_SECRET || env.GITHUB_CLIENT_SECRET;
  if (!s) throw new Error("not configured");
  return "amadal-session:" + s;
};
var FS = "https://freesound.org/apiv2/search/";
var PB = "https://pixabay.com/api/";
var local = /* @__PURE__ */ new Map();
async function limited(env, who) {
  if (env.USER_LIMIT && env.GLOBAL_LIMIT) return !(await env.USER_LIMIT.limit({ key: who })).success || !(await env.GLOBAL_LIMIT.limit({ key: "all" })).success;
  for (const [k, max] of [[who, 40], ["all", 55]]) {
    const now = Date.now(), e = local.get(k);
    if (!e || now - e.t > 6e4) local.set(k, { n: 1, t: now });
    else if (++e.n > max) return true;
  }
  return false;
}
var fsLicense = (u = "") => /publicdomain\/zero/.test(u) ? "cc0" : /by-nc/.test(u) ? "by-nc" : /\/by\//.test(u) ? "by" : "unknown";
async function handle(req, env, wait = () => {
}) {
  const u = new URL(req.url), no = (s2, error, extra = {}) => json(env, req, { error }, s2, extra);
  if (req.method === "OPTIONS") return req.headers.get("origin") === env.ALLOWED_ORIGIN ? new Response(null, { status: 204, headers: headers(env, req, { "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "authorization, content-type", "access-control-max-age": "600" }) }) : no(403, "origin");
  const freesound = !!env.FREESOUND_API_KEY && env.COMMERCIAL_MODE !== "true", pixabay = !!env.PIXABAY_API_KEY;
  if (u.pathname === "/health" && req.method === "GET") return json(env, req, { ok: true, providers: [freesound && "freesound", pixabay && "pixabay"].filter(Boolean) });
  if (!env.GITHUB_CLIENT_SECRET || !env.GITHUB_CLIENT_ID || !env.OWNER_GITHUB_ID) return no(503, "not configured");
  if (u.pathname === "/auth/login" && req.method === "GET") {
    const challenge = u.searchParams.get("challenge") ?? "";
    if (!/^[\w-]{43}$/.test(challenge)) return no(400, "challenge");
    const nonce = b64(crypto.getRandomValues(new Uint8Array(16))), state = await sign({ kind: "state", exp: Date.now() + 6e5, challenge, sub: nonce }, signer(env)), g = new URL("https://github.com/login/oauth/authorize");
    g.search = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${u.origin}/auth/callback`, state, allow_signup: "false" }).toString();
    return new Response(null, { status: 302, headers: { location: g.href, "cache-control": "no-store", "set-cookie": `__Host-amadal=${nonce}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600` } });
  }
  if (u.pathname === "/auth/callback" && req.method === "GET") {
    const home = (q2) => new Response(null, { status: 302, headers: { location: `${env.ALLOWED_ORIGIN}/#/auth?${q2}`, "cache-control": "no-store", "referrer-policy": "no-referrer", "set-cookie": "__Host-amadal=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0" } });
    const st = await verify(u.searchParams.get("state") ?? "", "state", signer(env)), cookie = /(?:^|;\s*)__Host-amadal=([\w-]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
    if (!st || !cookie || cookie !== st.sub) return no(400, "state");
    if (u.searchParams.get("error") || !u.searchParams.get("code")) return home("error=cancelled");
    try {
      const t = await (await fetch("https://github.com/login/oauth/access_token", { method: "POST", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: u.searchParams.get("code"), redirect_uri: `${u.origin}/auth/callback` }) })).json();
      if (!t.access_token) return home("error=failed");
      const me = await (await fetch("https://api.github.com/user", { headers: { authorization: `Bearer ${t.access_token}`, "user-agent": "amadal-assets-search", accept: "application/vnd.github+json" } })).json();
      if (!me.id || String(me.id) !== env.OWNER_GITHUB_ID) return home("error=owner");
      return home("code=" + await sign({ kind: "code", exp: Date.now() + 6e4, challenge: st.challenge, sub: "owner" }, signer(env)));
    } catch {
      return home("error=failed");
    }
  }
  if (u.pathname === "/auth/exchange" && req.method === "POST") {
    if (req.headers.get("origin") !== env.ALLOWED_ORIGIN) return no(403, "origin");
    const b = await req.json().catch(() => ({})), c = await verify(String(b.code ?? ""), "code", signer(env));
    if (!c || typeof b.verifier !== "string" || b.verifier.length > 100 || b64(await crypto.subtle.digest("SHA-256", enc.encode(b.verifier))) !== c.challenge) return no(401, "code");
    return json(env, req, { token: await sign({ kind: "session", exp: Date.now() + 8 * 36e5, sub: "owner" }, signer(env)) });
  }
  const route = /^\/v1\/(freesound|pixabay\/(images|illustrations|videos))$/.exec(u.pathname);
  if (!route || req.method !== "GET") return no(404, "not found");
  if (req.headers.get("origin") !== env.ALLOWED_ORIGIN) return no(403, "origin");
  const s = await verify((req.headers.get("authorization") ?? "").replace(/^Bearer /, ""), "session", signer(env));
  if (!s) return no(401, "sign in");
  if (await limited(env, s.sub)) return no(429, "slow down", { "retry-after": "60" });
  const q = (u.searchParams.get("q") ?? "").trim().slice(0, 100), page = Number(u.searchParams.get("page") ?? 1), newest = u.searchParams.get("sort") === "newest";
  if (!q || !Number.isInteger(page) || page < 1 || page > 10) return no(400, "query");
  const fs = route[1] === "freesound";
  if (fs ? !freesound : !pixabay) return no(503, "not configured");
  const cache = globalThis.caches?.default, ck = new Request(`https://cache.invalid${u.pathname}?${new URLSearchParams({ q: q.toLowerCase(), page: String(page), sort: newest ? "n" : "r" })}`), hit = await cache?.match(ck);
  if (hit) return json(env, req, await hit.json());
  try {
    let r;
    if (fs) {
      const x = new URL(FS);
      x.search = new URLSearchParams({ query: q, page: String(page), page_size: "30", sort: newest ? "created_desc" : "score", fields: "id,name,username,license,duration,tags,url,type,filesize,created,previews" }).toString();
      r = await fetch(x, { headers: { authorization: `Token ${env.FREESOUND_API_KEY}` } });
    } else {
      const kind = route[2], x = new URL(kind === "videos" ? PB + "videos/" : PB);
      x.search = new URLSearchParams({ key: env.PIXABAY_API_KEY, q, page: String(page), per_page: "30", safesearch: "true", order: newest ? "latest" : "popular", ...kind === "images" ? { image_type: "photo" } : kind === "illustrations" ? { image_type: "illustration" } : {} }).toString();
      r = await fetch(x);
    }
    if (r.status === 429) return no(429, "provider limit", { "retry-after": r.headers.get("retry-after") ?? r.headers.get("x-ratelimit-reset") ?? "60" });
    if (!r.ok) return no(502, "provider error");
    let data;
    if (fs) {
      const d = await r.json();
      data = { total: d.count, more: !!d.next, items: d.results.map((h) => ({ id: "freesound:" + h.id, provider: "freesound", kind: "sfx", title: h.name, creator: h.username, creatorUrl: `https://freesound.org/people/${encodeURIComponent(h.username)}/`, page: h.url, license: fsLicense(h.license), licenseUrl: h.license?.replace(/^http:/, "https:"), tags: h.tags.slice(0, 20), duration: h.duration, format: h.type, bytes: h.filesize, date: h.created, preview: h.previews["preview-hq-mp3"] ?? h.previews["preview-lq-mp3"], previewIs: "preview" })) };
    } else {
      const kind = route[2] === "videos" ? "video" : route[2] === "images" ? "image" : "illustration", d = await r.json();
      data = { total: d.totalHits, more: page * 30 < d.totalHits, items: d.hits.map((h) => {
        const v = h.videos, small = v?.small?.url ? v.small : v?.tiny;
        return { id: `pixabay:${kind}:${h.id}`, provider: "pixabay", kind, title: h.tags.split(",").slice(0, 3).join(", "), creator: h.user, creatorUrl: `https://pixabay.com/users/${encodeURIComponent(h.user)}-${h.user_id}/`, page: h.pageURL, license: "pixabay", licenseUrl: "https://pixabay.com/service/license-summary/", tags: h.tags.split(",").map((t) => t.trim()), width: h.imageWidth ?? v?.large?.width ?? v?.medium?.width, height: h.imageHeight ?? v?.large?.height ?? v?.medium?.height, duration: h.duration, thumb: h.webformatURL ?? v?.medium?.thumbnail ?? v?.small?.thumbnail, preview: h.largeImageURL ?? small?.url, previewIs: "preview" };
      }) };
    }
    if (cache) wait(cache.put(ck, new Response(JSON.stringify(data), { headers: { "content-type": "application/json", "cache-control": `max-age=${fs ? 3600 : 86400}` } })));
    return json(env, req, data);
  } catch {
    return no(502, "provider unreachable");
  }
}
var index_default = { fetch: (r, e, c) => handle(r, e, (p) => c.waitUntil(p)) };
export {
  index_default as default,
  handle,
  sign,
  verify
};
