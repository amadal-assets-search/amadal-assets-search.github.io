import MiniSearch from 'minisearch';
import { normalize } from '../nlp/normalize';
import type { Asset, Provider } from '../types';

const base = import.meta.env.BASE_URL, PER = 40;
interface Pic { name: string; title: string; words: string }
/** Colour pictograms and flags that ship with the site. They keep their own colours and a transparent background. */
function set(id: string, name: string, home: string, creator: string, dir: string, load: () => Promise<Pic[]>, page: (p: Pic) => string, size: [number, number], all = false): Provider {
  let ready: Promise<{ rows: Pic[]; ms: MiniSearch }> | undefined;
  const index = () => ready ??= load().then(rows => { const ms = new MiniSearch({ fields: ['title', 'words'], processTerm: t => normalize(t), searchOptions: { boost: { title: 3 }, prefix: t => t.length > 3, combineWith: 'AND' } }); ms.addAll(rows.map((r, i) => ({ id: i, title: r.title, words: r.words }))); return { rows, ms }; }).catch(e => { ready = undefined; throw e; });
  const map = (p: Pic): Asset => { const url = `${base}art/${dir}/${p.name}.svg`; return { id: `${id}:${p.name}`, provider: id, kind: 'icon', title: p.title, creator, page: page(p), license: 'mit', tags: p.words.split('|').filter(Boolean), width: size[0], height: size[1], format: 'svg', thumb: url, preview: url, previewIs: 'original', variants: [{ label: 'SVG', url, mime: 'image/svg+xml' }] }; };
  return {
    id, name, home, kinds: ['icon'], local: true, bundled: true, can: { search: true, preview: true, attribution: true, variants: false, download: true, pagination: true, auth: false, newest: false }, ready: () => true,
    async search(q) {
      if (q.filters.style && q.filters.style !== 'colour') return { items: [], more: false };
      const { rows, ms } = await index(), want = normalize(q.text), hits = want ? ms.search(want).map(h => rows[h.id as number]) : all ? rows : [], from = (q.page - 1) * PER;
      // A picture named exactly after the word comes before one that only contains it.
      const items = hits.map(r => ({ r, w: normalize(r.title) === want ? 1.7 : normalize(r.title).split(' ').includes(want) || dir === 'flags' ? 1.2 : .8 })).sort((a, b) => b.w - a.w);
      return { items: items.slice(from, from + PER).map(x => ({ ...map(x.r), weight: x.w })), total: hits.length, more: hits.length > from + PER };
    },
  };
}
const json = <T,>(n: string) => fetch(`${base}data/${n}`).then(r => { if (!r.ok) throw new Error('catalogue missing'); return r.json() as Promise<T>; });
export const emoji = set('fluent', 'Fluent Emoji', 'https://github.com/microsoft/fluentui-emoji', 'Microsoft (Fluent Emoji)', 'emoji', async () => (await json<string[]>('emoji-index.json')).map(n => ({ name: n, title: n.replace(/-/g, ' '), words: '' })), () => 'https://github.com/microsoft/fluentui-emoji', [32, 32]);
export const flags = set('flags', 'Flag Icons', 'https://github.com/lipis/flag-icons', 'Panayiotis Lipiridis (flag-icons)', 'flags', async () => (await json<string[][]>('flags-index.json')).map(([c, en, fr, ar]) => ({ name: c, title: `${en} flag`, words: ['flag', 'drapeau', 'علم', fr, ar].join('|') })), () => 'https://github.com/lipis/flag-icons', [640, 480]);
