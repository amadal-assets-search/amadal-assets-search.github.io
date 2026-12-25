#!/usr/bin/env python3
"""Amadal Creative companion (experimental). Optional, for one person on their own computer.

It does two things and nothing else:
  1. serves the same website from a local folder, so it can be tried without publishing it;
  2. passes a search to a SearXNG instance that the person already runs on this computer.

It listens on 127.0.0.1 only, needs a pairing code that it prints in its own window, answers only known pages,
forgets everything when it closes, and never installs itself, starts with Windows, runs commands, opens a file
path it was sent, or fetches an address it was sent. Only the Python standard library is used.
"""
import argparse, hmac, json, mimetypes, secrets, sys, threading, time, urllib.error, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION, SITE = '0.1', 'https://amadal-assets-search.github.io'
SESSION_SECONDS, MAX_BODY, MAX_TRIES = 8 * 3600, 4096, 5
KINDS = {'image': 'images', 'video': 'videos'}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """A local search engine has no reason to send this program somewhere else."""
    def redirect_request(self, *a, **k):
        return None


def loopback_url(value):
    u = urllib.parse.urlsplit(value)
    if u.scheme != 'http' or u.hostname not in ('127.0.0.1', 'localhost') or u.username or u.query or u.fragment:
        raise argparse.ArgumentTypeError('must be an http address on this computer, for example http://127.0.0.1:8888')
    return value.rstrip('/')


def https(value):
    try:
        return value if isinstance(value, str) and len(value) < 2000 and urllib.parse.urlsplit(value).scheme == 'https' else None
    except ValueError:
        return None


def seconds(value):
    try:
        n = 0
        for part in str(value).split(':'):
            n = n * 60 + int(part)
        return n or None
    except ValueError:
        return None


class State:
    def __init__(self, args):
        self.site, self.searxng, self.port = Path(args.site).resolve() if args.site else None, args.searxng, args.port
        self.lock, self.sessions, self.tries, self.paused, self.last = threading.Lock(), {}, 0, False, 0.0
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)
        self.new_code()

    def new_code(self):
        self.code, self.tries = f'{secrets.randbelow(10**6):06d}', 0

    def pair(self, code):
        with self.lock:
            ok = hmac.compare_digest(self.code.encode(), str(code).encode())
            if not ok:
                self.tries += 1
                if self.tries >= MAX_TRIES:
                    self.new_code()
                    print(f'  Too many wrong codes. New pairing code: {self.code}', flush=True)
                return None
            token = secrets.token_urlsafe(32)
            self.sessions = {t: e for t, e in self.sessions.items() if e > time.time()}
            self.sessions[token] = time.time() + SESSION_SECONDS
            self.new_code()
            print(f'  Paired. Code for another browser: {self.code}', flush=True)
            return token

    def valid(self, header):
        token = (header or '').removeprefix('Bearer ')
        with self.lock:
            return any(hmac.compare_digest(t.encode(), token.encode()) and e > time.time() for t, e in self.sessions.items())

    def search(self, text, kind, page):
        with self.lock:  # at most one request a second, so the local engine's sources are not hurried
            wait = self.last + 1 - time.time()
            self.last = max(time.time(), self.last + 1)
        if wait > 0:
            time.sleep(min(wait, 5))
        q = urllib.parse.urlencode({'q': text, 'categories': KINDS[kind], 'format': 'json', 'pageno': page, 'safesearch': 1})
        req = urllib.request.Request(f'{self.searxng}/search?{q}', headers={'User-Agent': f'amadal-companion/{VERSION}', 'Accept': 'application/json'})
        with self.opener.open(req, timeout=12) as r:
            data = json.loads(r.read(4_000_000))
        out = []
        for h in data.get('results', [])[:40]:
            link = https(h.get('url'))
            if not link:
                continue
            thumb = https(h.get('thumbnail_src')) or https(h.get('thumbnail')) or https(h.get('img_src'))
            w, _, hgt = str(h.get('resolution') or '').replace('×', 'x').partition('x')
            out.append({'page': link, 'title': str(h.get('title') or '')[:300], 'thumb': thumb, 'about': str(h.get('content') or '')[:400], 'source': str(h.get('source') or urllib.parse.urlsplit(link).hostname or '')[:80],
                        'width': int(w) if w.strip().isdigit() else None, 'height': int(hgt) if hgt.strip().isdigit() else None, 'duration': seconds(h.get('length')) if h.get('length') else None})
        return {'items': out, 'more': len(out) >= 10}


class Handler(BaseHTTPRequestHandler):
    server_version, sys_version, state = 'AmadalCompanion', '', None

    def log_message(self, *a):  # nothing that was searched or opened is ever written down
        pass

    def origins(self):
        p = self.state.port
        return {SITE, f'http://127.0.0.1:{p}', f'http://localhost:{p}'}

    def reply(self, code, body=b'', kind='application/json', extra=None):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(code)
        origin = self.headers.get('Origin')
        if origin in self.origins():
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Vary', 'Origin')
        for k, v in {'Content-Type': kind, 'Content-Length': str(len(body)), 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', **(extra or {})}.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def allowed(self, api):
        """A page on another site, or a name that merely points here, is turned away before anything is read."""
        if self.headers.get('Host') not in (f'127.0.0.1:{self.state.port}', f'localhost:{self.state.port}'):
            self.reply(421, {'error': 'host'})
            return False
        if api and self.headers.get('Origin') not in self.origins():
            self.reply(403, {'error': 'origin'})
            return False
        return True

    def do_OPTIONS(self):
        if self.allowed(True):
            self.reply(204, extra={'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600'})

    def do_POST(self):
        path = self.path
        if not self.allowed(True):
            return
        try:
            size = int(self.headers.get('Content-Length') or 0)
            if not 0 <= size <= MAX_BODY:
                return self.reply(413, {'error': 'size'})
            body = json.loads(self.rfile.read(size) or b'{}')
            assert isinstance(body, dict)
        except (ValueError, AssertionError):
            return self.reply(400, {'error': 'body'})
        s = self.state
        if path == '/api/pair':
            token = s.pair(body.get('code', ''))
            return self.reply(200, {'token': token, 'seconds': SESSION_SECONDS}) if token else self.reply(401, {'error': 'code'})
        if not s.valid(self.headers.get('Authorization')):
            return self.reply(401, {'error': 'session'})
        if path == '/api/status':
            return self.reply(200, {'version': VERSION, 'paused': s.paused, 'web': bool(s.searxng)})
        if path in ('/api/pause', '/api/resume'):
            s.paused = path.endswith('pause')
            return self.reply(200, {'paused': s.paused})
        if path == '/api/stop':
            self.reply(200, {'stopped': True})
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return
        if path == '/api/search':
            text, kind, page = body.get('q'), body.get('kind'), body.get('page', 1)
            if not isinstance(text, str) or not 0 < len(text.strip()) <= 200 or kind not in KINDS or not isinstance(page, int) or not 1 <= page <= 10:
                return self.reply(400, {'error': 'request'})
            if s.paused:
                return self.reply(503, {'error': 'paused'})
            if not s.searxng:
                return self.reply(503, {'error': 'no engine'})
            try:
                return self.reply(200, s.search(text.strip(), kind, page))
            except urllib.error.HTTPError as e:
                return self.reply(429 if e.code == 429 else 502, {'error': f'engine {e.code}'})
            except (OSError, ValueError):
                return self.reply(502, {'error': 'engine'})
        self.reply(404, {'error': 'unknown'})

    def do_GET(self):
        if not self.allowed(False):
            return
        site = self.state.site
        name = urllib.parse.unquote(self.path.split('?')[0].split('#')[0]).lstrip('/') or 'index.html'
        # Only files that were in the folder when the program started can be asked for, by their exact name.
        file = site and self.server.files.get(name)
        if not file:
            return self.reply(404, {'error': 'unknown'})
        kind = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json'}.get(file.suffix) or mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        self.reply(200, file.read_bytes(), kind + ('; charset=utf-8' if kind.startswith('text/') else ''))

    do_HEAD = do_GET


def serve(argv=None):
    ap = argparse.ArgumentParser(description='Amadal Creative companion (experimental)')
    ap.add_argument('--port', type=int, default=43117)
    ap.add_argument('--site', help='folder with the built website')
    ap.add_argument('--searxng', type=loopback_url, help='address of a SearXNG that already runs on this computer')
    args = ap.parse_args(argv)
    state = State(args)
    server = ThreadingHTTPServer(('127.0.0.1', args.port), type('Bound', (Handler,), {'state': state}))
    server.daemon_threads = True
    server.files = {p.relative_to(state.site).as_posix(): p for p in state.site.rglob('*') if p.is_file() and not p.is_symlink()} if state.site else {}
    print('Amadal Creative companion (experimental)')
    if state.site:
        print(f'  Website:      http://127.0.0.1:{args.port}/')
    print(f'  Web search:   {"on, through your SearXNG" if state.searxng else "off (no SearXNG address given)"}')
    print(f'  Pairing code: {state.code}')
    print('  Close this window to stop it.', flush=True)
    return server


if __name__ == '__main__':
    try:
        server = serve()
    except OSError as e:
        sys.exit(f'Could not start: {e}')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    print('Stopped.')
