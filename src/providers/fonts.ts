import MiniSearch from 'minisearch';
import { normalize } from '../nlp/normalize';
import type { Asset, Provider } from '../types';

export type FontRow = [family: string, category: string, scripts: string, weights: number, license: string, path: string, variable: number];
const base = import.meta.env.BASE_URL, ROOT = 'https://fonts.gstatic.com/s/', PER = 24;
/** Words people use for a kind of letter, in the site's three languages. */
const STYLE: [RegExp, string][] = [[/^(?:sans|sans-serif|modern|geometric|عصري)$/, 'sans-serif'], [/^(?:serif|classic|elegant|كلاسيكي)$/, 'serif'], [/^(?:hand|handwriting|handwritten|script|manuscrite|calligraphy|خط يد|يد)$/, 'handwriting'], [/^(?:display|title|poster|bold|titre|عنوان)$/, 'display'], [/^(?:mono|monospace|code|typewriter|machine)$/, 'monospace']];
/** Families editors reach for most, shown when no name was typed. Chosen by hand, not a popularity ranking. */
const START = ['Cairo', 'Alexandria', 'Tajawal', 'IBM Plex Sans Arabic', 'Almarai', 'Readex Pro', 'Amiri', 'Changa', 'El Messiri', 'Lalezar', 'Reem Kufi', 'Aref Ruqaa', 'Rakkas', 'Inter', 'Montserrat', 'Poppins', 'Bebas Neue', 'Anton', 'Oswald', 'Playfair Display', 'DM Serif Display', 'Space Grotesk', 'Archivo Black', 'Caveat'];
let ready: Promise<{ rows: FontRow[]; ms: MiniSearch }> | undefined;
const index = () => ready ??= fetch(`${base}data/fonts-index.json`).then(r => r.json()).then((rows: FontRow[]) => { const ms = new MiniSearch({ fields: ['name'], processTerm: t => normalize(t), searchOptions: { prefix: true, fuzzy: t => t.length > 4 ? .2 : 0, combineWith: 'AND' } }); ms.addAll(rows.map((r, id) => ({ id, name: r[0] }))); return { rows, ms }; }).catch(e => { ready = undefined; throw e; });
export const slugOf = (name: string) => name.replace(/ /g, '+');
export const mapFont = (r: FontRow): Asset => ({
  id: 'gfonts:' + r[0], provider: 'gfonts', kind: 'font', title: r[0], page: `https://fonts.google.com/specimen/${slugOf(r[0])}`, license: r[4], licenseUrl: `https://fonts.google.com/specimen/${slugOf(r[0])}/license`,
  tags: [r[1], ...(r[2].includes('a') ? ['arabic'] : []), ...(r[2].includes('l') ? ['latin'] : []), ...(r[6] ? ['variable'] : []), ...(r[3] > 1 ? [`${r[3]} weights`] : [])], format: 'ttf', preview: ROOT + r[5], previewIs: 'original', variants: [{ label: 'TTF', url: ROOT + r[5], mime: 'font/ttf' }],
});
/** Set when nothing is called what was typed: the words are then shown as the sample instead. */
export const fonts: Provider = {
  id: 'gfonts', name: 'Google Fonts', home: 'https://fonts.google.com/', kinds: ['font'], local: true, bundled: true,
  can: { search: true, preview: true, attribution: true, variants: false, download: true, pagination: true, auth: false, newest: false }, ready: () => true,
  async search(q) {
    const { rows, ms } = await index(), words = normalize(q.text).split(' ').filter(Boolean), arabicAsked = words.some(w => /^(?:arabic|arabe|عربي|عربيه|kufi|naskh|ruqaa|كوفي|نسخ)$/.test(w)), kind = words.map(w => STYLE.find(([re]) => re.test(w))?.[1]).find(Boolean);
    let hits: FontRow[] = words.length ? ms.search(q.text).map(h => rows[h.id as number]) : []; const byName = hits.length > 0;
    if (!hits.length) hits = kind || arabicAsked ? rows.filter(r => (!kind || r[1] === kind) && (!arabicAsked || r[2].includes('a'))) : START.map(n => rows.find(r => r[0] === n)).filter((r): r is FontRow => !!r);
    const s = q.filters.style; if (s) hits = hits.filter(r => s === 'arabic' || s === 'latin' ? r[2].includes(s[0]) : r[1] === s);
    const from = (q.page - 1) * PER; return { items: hits.slice(from, from + PER).map(mapFont), total: hits.length, more: hits.length > from + PER, note: byName ? undefined : 'sample' };
  },
};
/** Loads a font only when its card is on screen. Google receives the font's address, never the sample text. */
const faces = new Map<string, Promise<string>>();
export const loadFont = (a: Asset) => { let p = faces.get(a.id); if (!p) { const name = 'am-' + a.title.replace(/[^\p{L}\p{N}]/gu, ''); p = new FontFace(name, `url(${a.preview})`).load().then(f => { document.fonts.add(f); return `"${name}"`; }); p.catch(() => faces.delete(a.id)); faces.set(a.id, p); } return p; };
