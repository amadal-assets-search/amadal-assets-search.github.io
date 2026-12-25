// Stops a build that is broken, too large for Pages, or carries something that must never be public.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('../dist/', import.meta.url).pathname, files = []; const walk = d => readdirSync(d).forEach(f => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); }); walk(root);
const fail = m => { console.error('✗ ' + m); process.exit(1); };
for (const f of ['index.html', 'config.json', 'data/icons-index.json', 'data/peeps-index.json', 'data/fonts-index.json', 'data/flags-index.json', 'favicon.svg', 'THIRD-PARTY.txt', 'og.png']) if (!existsSync(join(root, f))) fail('missing ' + f);
const bad = [/VITE_[A-Z]/, /[?&](?:token|key|client_secret)=[A-Za-z0-9_-]{12,}/, /(?:api[_-]?key|client_secret)["']?\s*[:=]\s*["'][A-Za-z0-9_-]{16,}/i, /-----BEGIN [A-Z ]*PRIVATE KEY/, /[A-Z]:\\\\?Users/, /\/home\/(?:user|runner)\//]; let size = 0;
for (const f of files) { size += statSync(f).size; if (/\.map$/.test(f)) fail('source map ' + f); if (statSync(f).size > 95e6) fail('file too large ' + f); if (/\.(html|js|mjs|css|json|txt|svg)$/.test(f)) { const s = readFileSync(f, 'utf8'); for (const b of bad) { const m = b.exec(s); if (m) fail(`${f} contains ${m[0].slice(0, 24)}…`); } } }
if (size > 900e6) fail('site too large'); console.log(`✓ dist: ${files.length} files, ${(size / 1e6).toFixed(1)} MB`);
