// src/nlp/concepts.txt is the hand-edited source; this writes concepts.json for the app.
import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/nlp/concepts.txt', import.meta.url), 'utf8');
const list = s => (s || '').split('|').map(x => x.trim()).filter(Boolean);
const seen = new Set();
const out = src.split('\n').filter(l => l.trim() && !l.startsWith('#')).map((l, n) => {
  const f = l.split(';');
  if (f.length !== 12) throw new Error(`concepts.txt row ${n + 1} (${f[0]}) has ${f.length} fields, expected 12`);
  if (seen.has(f[0])) throw new Error('duplicate concept ' + f[0]); seen.add(f[0]);
  const [id, ar, fr, en, aliases, literal, emotional, metaphor, sfx, music, motion, icons] = f;
  return { id: id.trim(), label: { ar, fr, en }, aliases: list(aliases), literal: list(literal), emotional: list(emotional), metaphor: list(metaphor), sfx: list(sfx), music: list(music), motion: list(motion), icons: list(icons) };
});
writeFileSync(new URL('../src/nlp/concepts.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(out.length, 'concepts');
