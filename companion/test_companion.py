"""Run with: python -m unittest companion/test_companion.py  (standard library only, everything stays on 127.0.0.1)"""
import http.client, json, re, subprocess, sys, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

PORT, SITE = 43991, 'https://amadal-assets-search.github.io'


class Engine(BaseHTTPRequestHandler):
    asked = []

    def do_GET(self):
        Engine.asked.append(self.path)
        body = json.dumps({'results': [{'url': 'https://example.org/a', 'title': 'Agadir', 'img_src': 'http://plain.example/x.jpg', 'resolution': '800 x 600'}, {'url': 'javascript:alert(1)', 'title': 'bad'}]}).encode()
        self.send_response(200); self.end_headers(); self.wfile.write(body)

    def log_message(self, *a): pass


class Companion(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = HTTPServer(('127.0.0.1', 0), Engine); threading.Thread(target=cls.engine.serve_forever, daemon=True).start()
        cls.dir = tempfile.TemporaryDirectory(); root = Path(cls.dir.name); (root / 'site').mkdir(); (root / 'site/index.html').write_text('<p>hello'); (root / 'secret.txt').write_text('no')
        cls.p = subprocess.Popen([sys.executable, '-u', str(Path(__file__).with_name('amadal_companion.py')), '--port', str(PORT), '--site', str(root / 'site'), '--searxng', f'http://127.0.0.1:{cls.engine.server_port}'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        cls.out = []; threading.Thread(target=lambda: [cls.out.append(l) for l in cls.p.stdout], daemon=True).start(); cls.code()

    @classmethod
    def tearDownClass(cls): cls.p.kill(); cls.p.wait(); cls.p.stdout.close(); cls.engine.shutdown(); cls.engine.server_close(); cls.dir.cleanup()

    @classmethod
    def code(cls):
        for _ in range(50):
            time.sleep(.1); found = re.findall(r'\b(\d{6})\b', ''.join(cls.out))
            if found: return found[-1]
        raise AssertionError('no code printed')

    def ask(self, path, body=None, origin=SITE, host=f'127.0.0.1:{PORT}', token=None, method='POST'):
        c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=10); h = {'Host': host, **({'Origin': origin} if origin else {}), **({'Authorization': 'Bearer ' + token} if token else {})}
        c.request(method, path, json.dumps(body or {}) if method == 'POST' else None, h); r = c.getresponse(); d = r.read(); c.close(); return r.status, (json.loads(d) if d[:1] == b'{' else d), r.headers

    def test_everything(self):
        self.assertEqual(self.ask('/api/status', origin='https://evil.example')[0], 403)
        self.assertEqual(self.ask('/api/status', origin=None)[0], 403)
        self.assertEqual(self.ask('/api/status', host='evil.example')[0], 421)
        self.assertEqual(self.ask('/', method='GET', host='evil.example')[0], 421)
        self.assertEqual(self.ask('/api/status')[0], 401)
        self.assertEqual(self.ask('/api/pair', {'code': 'nope'})[0], 401)
        s, _, h = self.ask('/api/status', method='OPTIONS'); self.assertEqual((s, h['Access-Control-Allow-Origin'], h['Access-Control-Allow-Private-Network']), (204, SITE, 'true'))
        self.assertEqual(self.ask('/', method='GET')[1], b'<p>hello')
        for bad in ('/../secret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/etc/passwd', '//etc/passwd'): self.assertEqual(self.ask(bad, method='GET')[0], 404, bad)
        code = self.code(); s, d, _ = self.ask('/api/pair', {'code': code}); self.assertEqual(s, 200); t = d['token']
        self.assertEqual(self.ask('/api/pair', {'code': code})[0], 401, 'a code works once')
        self.assertEqual(self.ask('/api/status', token=t)[1]['web'], True)
        self.assertEqual(self.ask('/api/status', token='x' * 43)[0], 401)
        s, d, _ = self.ask('/api/search', {'q': 'Agadir drone', 'kind': 'image'}, token=t); self.assertEqual((s, [(i['page'], i['thumb'], i['width']) for i in d['items']]), (200, [('https://example.org/a', None, 800)]))
        for body in ({'q': '', 'kind': 'image'}, {'q': 'x', 'kind': 'files'}, {'q': 'x', 'kind': 'image', 'page': 99}, {'q': 'x', 'kind': 'image', 'url': 'http://169.254.169.254'} | {'q': 5}): self.assertEqual(self.ask('/api/search', body, token=t)[0], 400)
        self.assertEqual(self.ask('/api/run', {'cmd': 'dir'}, token=t)[0], 404)
        self.ask('/api/pause', token=t); self.assertEqual(self.ask('/api/search', {'q': 'x', 'kind': 'image'}, token=t)[0], 503); self.ask('/api/resume', token=t)
        said = ''.join(self.out); self.assertNotIn('Agadir', said); self.assertNotIn(t, said)
        for _ in range(6): self.ask('/api/pair', {'code': '000000'})
        time.sleep(.3); self.assertIn('Too many wrong codes', ''.join(self.out))
        self.assertEqual(self.ask('/api/stop', token=t)[0], 200); self.assertEqual(self.p.wait(5), 0)


if __name__ == '__main__': unittest.main()
