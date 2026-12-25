import MiniSearch from 'minisearch';
import { normalize } from '../nlp/normalize';
import type { Asset, Provider, SearchPage, SearchQuery } from '../types';

type Row = [name: string, category: string, tags: string, styles: number];
const base = import.meta.env.BASE_URL, once = <T,>(f: () => Promise<T>) => { let p: Promise<T> | undefined; return () => p ??= f().catch(e => { p = undefined; throw e; }); };
const json = <T,>(n: string) => fetch(`${base}data/${n}`).then(r => { if (!r.ok) throw new Error('catalogue missing'); return r.json() as Promise<T>; });

const index = once(async () => {
  const rows = await json<Row[]>('icons-index.json');
  const ms = new MiniSearch<{ id: number; name: string; tags: string; category: string }>({ fields: ['name', 'tags', 'category'], processTerm: t => normalize(t), searchOptions: { boost: { name: 4, tags: 2 }, prefix: t => t.length > 2, fuzzy: t => t.length > 4 ? .2 : 0 } });
  ms.addAll(rows.map((r, id) => ({ id, name: r[0].replace(/-/g, ' '), tags: r[2], category: r[1] })));
  return { rows, ms, byName: new Map(rows.map(r => [r[0], r])) };
});
const art = { outline: once(() => json<Record<string, string>>('icons-outline.json')), filled: once(() => json<Record<string, string>>('icons-filled.json')) };

const asset = (r: Row, style: 'outline' | 'filled'): Asset => ({
  id: `tabler:${r[0]}${style === 'filled' ? '-filled' : ''}`, provider: 'tabler', kind: 'icon', title: r[0].replace(/-/g, ' ') + (style === 'filled' ? ' filled' : ''), creator: 'Tabler Icons',
  page: `https://tabler.io/icons/icon/${r[0]}`, license: 'mit', tags: [r[1], ...r[2].split(' ').slice(0, 8)].filter(Boolean), width: 24, height: 24, format: 'svg', previewIs: 'original', svg: { name: r[0], style },
});
export const iconSvg = async (a: Asset, o: { size?: number; color?: string; stroke?: number } = {}) => {
  const { name, style } = a.svg!, body = (await art[style]())[name] ?? '', s = o.size ?? 24, c = o.color ?? 'currentColor';
  return style === 'outline'
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${o.stroke ?? 1.75}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 24 24" fill="${c}">${body}</svg>`;
};
const PER = 60;
export const icons: Provider = {
  id: 'tabler', name: 'Tabler Icons', home: 'https://tabler.io/icons', kinds: ['icon'], local: true,
  can: { search: true, preview: true, attribution: true, variants: true, download: true, pagination: true, auth: false, newest: false },
  ready: () => true,
  async search(q: SearchQuery): Promise<SearchPage> {
    const { rows, ms, byName } = await index();
    const exact = byName.get(q.text.trim().replace(/\s+/g, '-'));
    const hits = q.text.trim() ? ms.search(q.text, { combineWith: 'AND' }) : [];
    const found = hits.length ? hits : ms.search(q.text, { combineWith: 'OR' });
    const list = [...new Set([...(exact ? [exact] : []), ...found.map(h => rows[h.id as number])])];
    const one = q.filters.style; if (one === 'colour') return { items: [], more: false }; const styles: ('outline' | 'filled')[] = one === 'outline' || one === 'filled' ? [one] : ['outline', 'filled'];
    // An icon named exactly after the idea beats one that only lists it as a tag. "-off", "-minus" and similar are interface states, not pictures.
    const names = q.text.trim().toLowerCase().split(/\s+/), STATE = /-(off|minus|plus|x|check|cancel|pause|search|share|cog|code|dollar|exclamation|question|bolt|pin|star|heart|up|down|edit|spark)$/, value = (r: Row) => { const own = r[0].split('-'), hit = names.filter(n => own.includes(n)).length / names.length, asked = names.includes(own[own.length - 1]); return (r === exact ? 1.6 : .35 + hit * .75) * (!asked && STATE.test(r[0]) ? .45 : 1); };
    list.sort((a, b) => value(b) - value(a));
    const all = styles.length === 1 ? list.filter(r => r[3] & (styles[0] === 'filled' ? 2 : 1)).map(r => ({ ...asset(r, styles[0]), weight: value(r) })) : list.flatMap(r => styles.filter(s => r[3] & (s === 'filled' ? 2 : 1)).map(s => ({ ...asset(r, s), weight: value(r) * (s === 'filled' ? .8 : 1) })));
    const from = (q.page - 1) * PER;
    return { items: all.slice(from, from + PER), total: all.length, more: all.length > from + PER };
  },
};
