// Rebuilds scripts/fonts-index.json from an unpacked copy of google-font-metadata (MIT). Run only when the list should be refreshed:
//   node scripts/fonts.mjs <folder with google-fonts-v2.json, licenses.json and variable.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2], read = n => JSON.parse(readFileSync(join(dir, n), 'utf8')), fonts = read('google-fonts-v2.json'), licences = read('licenses.json'), variable = read('variable.json');
const CODE = { 'SIL Open Font License, 1.1': 'ofl', 'Apache License, Version 2.0': 'apache', 'Ubuntu Font License, 1.0': 'ufl' }, BIG = /chinese|japanese|korean|emoji|symbols/, ROOT = 'https://fonts.gstatic.com/s/', rows = [];
for (const f of Object.values(fonts)) {
  const arabic = f.subsets.includes('arabic'), latin = f.subsets.includes('latin'); if (!arabic && !latin || f.subsets.some(s => BIG.test(s))) continue; // whole files of those scripts are megabytes each
  const code = CODE[licences[f.id]?.license?.type]; if (!code) continue; // no licence on record: left out
  const w = f.weights.includes(400) ? 400 : f.weights[0], v = f.variants[w]?.normal ?? Object.values(f.variants[w] ?? {})[0], url = (v?.latin ?? v?.arabic ?? Object.values(v ?? {})[0])?.url?.truetype; if (!url?.startsWith(ROOT)) continue;
  rows.push([f.family, f.category, (arabic ? 'a' : '') + (latin ? 'l' : ''), f.weights.length, code, url.slice(ROOT.length), variable[f.id] ? 1 : 0]);
}
writeFileSync(new URL('./fonts-index.json', import.meta.url), JSON.stringify(rows)); console.log(rows.length, 'families,', rows.filter(r => r[2].includes('a')).length, 'with Arabic');
