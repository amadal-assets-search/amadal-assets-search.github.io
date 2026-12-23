import MiniSearch from 'minisearch';
import { normalize } from '../nlp/normalize';
import type { Asset, Provider } from '../types';
type Row = [id: string, title: string, tags: string, w: number, h: number];
let load: Promise<{ rows: Row[]; ms: MiniSearch }> | undefined;
const base = import.meta.env.BASE_URL;
const index = () => load ??= fetch(`${base}data/peeps-index.json`).then(r => r.json()).then((rows: Row[]) => {
  const ms = new MiniSearch({ fields: ['title', 'tags'], processTerm: t => normalize(t), searchOptions: { boost: { title: 3 }, prefix: t => t.length > 3, fuzzy: t => t.length > 5 ? .2 : 0 } });
  ms.addAll(rows.map((r, id) => ({ id, title: r[1], tags: r[2] }))); return { rows, ms };
}).catch(e => { load = undefined; throw e; });
export const peepUrl = (id: string) => `${base}art/peeps/${id}.svg`;
const map = (r: Row): Asset => ({
  id: 'peeps:' + r[0], provider: 'peeps', kind: 'illustration', title: r[1], creator: 'Pablo Stanley (Open Peeps)', page: 'https://openpeeps.com/', license: 'cc0', tags: r[2].split(' '), width: r[3], height: r[4], format: 'svg',
  thumb: peepUrl(r[0]), preview: peepUrl(r[0]), previewIs: 'original', variants: [{ label: 'SVG', url: peepUrl(r[0]), mime: 'image/svg+xml' }],
});
export const peeps: Provider = {
  id: 'peeps', name: 'Open Peeps', home: 'https://openpeeps.com/', kinds: ['illustration'], local: true,
  can: { search: true, preview: true, attribution: true, variants: false, download: true, pagination: false, auth: false, newest: false },
  ready: () => true,
  async search(q) { const { rows, ms } = await index(); const items = ms.search(q.text).map(h => map(rows[h.id as number])); return { items: q.page > 1 ? [] : items, total: items.length, more: false }; },
};
