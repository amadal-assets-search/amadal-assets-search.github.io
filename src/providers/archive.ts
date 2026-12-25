import { getJson } from '../lib/net';
import { parseLicense } from '../lib/license';
import type { Asset, Kind, Provider } from '../types';

const API = 'https://archive.org/', PAGE = 20;
interface Doc { identifier: string; title?: string | string[]; creator?: string | string[]; licenseurl?: string; subject?: string | string[]; description?: string | string[]; date?: string }
interface File_ { name: string; format?: string; length?: string; width?: string; height?: string; size?: string; source?: string }
const TYPE: Partial<Record<Kind, string>> = { video: 'mediatype:movies', image: 'mediatype:image', sfx: 'mediatype:audio AND (subject:"sound effects" OR subject:"field recording")', music: 'mediatype:audio AND (collection:netlabels OR subject:music)' };
const one = (v?: string | string[]) => Array.isArray(v) ? v[0] : v, plain = (s?: string) => (s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
export function mapArchive(d: Doc, kind: Kind): Asset {
  const l = d.licenseurl ? /publicdomain\/zero/.test(d.licenseurl) ? { license: 'cc0' } : /publicdomain/.test(d.licenseurl) ? { license: 'pdm' } : parseLicense('cc ' + (/licenses\/([a-z-]+\/[\d.]+)/.exec(d.licenseurl)?.[1] ?? '').replace('/', ' ')) : { license: 'unknown' } as { license: string; version?: string };
  return { id: 'archive:' + kind + ':' + d.identifier, provider: 'archive', kind, title: plain(one(d.title)) || d.identifier, creator: plain(one(d.creator)) || undefined, page: `${API}details/${encodeURIComponent(d.identifier)}`, license: l.license, licenseVersion: 'version' in l ? l.version : undefined, licenseUrl: d.licenseurl?.replace(/^http:/, 'https:'), tags: [d.subject ?? []].flat().flatMap(s => s.split(/[;,]/)).map(s => s.trim()).filter(Boolean).slice(0, 15), date: d.date, thumb: kind === 'sfx' || kind === 'music' ? undefined : `${API}services/img/${encodeURIComponent(d.identifier)}`, previewIs: 'preview', about: plain(one(d.description)).slice(0, 400) || undefined };
}
/** The list has no media address, so it is asked for once, when a card is opened or played. */
const done = new Map<string, Promise<Partial<Asset>>>();
export function archiveMedia(a: Asset): Promise<Partial<Asset>> {
  const id = a.id.split(':').slice(2).join(':'); let p = done.get(id);
  if (!p) done.set(id, p = getJson<{ files?: File_[] }>(`${API}metadata/${encodeURIComponent(id)}`, { ttl: 7 * 864e5 }).then(({ files = [] }) => {
    const want = a.kind === 'video' ? /\.(mp4|webm|ogv)$/i : a.kind === 'image' ? /\.(jpe?g|png)$/i : /\.(mp3|ogg|flac|wav)$/i, list = files.filter(f => want.test(f.name) && !/_thumb|__ia/i.test(f.name)).sort((x, y) => +(x.size ?? 1e12) - +(y.size ?? 1e12)), pick = a.kind === 'image' ? list[list.length - 1] : list[0]; if (!pick) return {};
    const url = (f: File_) => `${API}download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`, sec = pick.length?.includes(':') ? pick.length.split(':').reduce((n, x) => n * 60 + +x, 0) : +(pick.length ?? 0);
    return { preview: url(pick), duration: sec || undefined, width: +(pick.width ?? 0) || undefined, height: +(pick.height ?? 0) || undefined, format: pick.name.split('.').pop()!.toLowerCase(), bytes: +(pick.size ?? 0) || undefined, variants: list.slice(0, 8).map(f => ({ label: f.format ?? f.name, url: url(f), width: +(f.width ?? 0) || undefined, height: +(f.height ?? 0) || undefined, bytes: +(f.size ?? 0) || undefined })) };
  }).catch(e => { done.delete(id); throw e; })); return p;
}
/** Subject tags there are loose and its most downloaded films are often propaganda or whole TV broadcasts, so the title must name the subject and the licence must be stated. */
export const archive: Provider = {
  id: 'archive', name: 'Internet Archive', home: 'https://archive.org/', kinds: ['video', 'image', 'sfx', 'music'], can: { search: true, preview: true, attribution: true, variants: true, download: false, pagination: true, auth: false, newest: true }, ready: () => true,
  async search(q) {
    const words = q.text.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').trim().split(/\s+/).slice(0, 8), p = new URLSearchParams({ q: `(${words.map(w => `title:${JSON.stringify(w)}`).join(' AND ')}) AND ${TYPE[q.kind]} AND licenseurl:* AND NOT collection:(tvarchive OR tvnews)`, rows: String(PAGE), page: String(q.page), output: 'json' });
    ['identifier', 'title', 'creator', 'licenseurl', 'subject', 'description', 'date'].forEach(f => p.append('fl[]', f)); if (q.filters.sort === 'newest') p.append('sort[]', 'publicdate desc');
    const d = await getJson<{ response?: { numFound: number; start: number; docs: Doc[] } }>(`${API}advancedsearch.php?${p}`, { signal: q.signal }), r = d.response; return { items: (r?.docs ?? []).map(x => mapArchive(x, q.kind)), total: r?.numFound, more: !!r && r.start + PAGE < r.numFound };
  },
};
