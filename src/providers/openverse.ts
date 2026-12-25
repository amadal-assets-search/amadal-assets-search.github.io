import { getJson } from '../lib/net';
import type { Asset, Filters, Kind, Provider, SearchPage, SearchQuery } from '../types';

const API = 'https://api.openverse.org/v1/';
interface Hit {
  id: string; title: string | null; creator?: string | null; creator_url?: string | null; url: string; foreign_landing_url: string; license: string; license_version?: string; license_url?: string;
  source?: string; provider?: string; tags?: { name: string }[] | null; width?: number | null; height?: number | null; filetype?: string | null; filesize?: number | null; thumbnail?: string | null;
  duration?: number | null; waveform?: string | null; category?: string | null; alt_files?: { url: string; filetype?: string; filesize?: number; bit_rate?: number }[] | null;
}
const LICENSE: Record<string, string> = { free: 'cc0,pdm,by,by-sa', client: 'cc0,pdm,by', cc0: 'cc0,pdm', by: 'cc0,pdm,by', sa: 'by-sa', nc: 'by-nc,by-nc-sa,by-nc-nd' };

export function openverseUrl(kind: Kind, text: string, page: number, f: Filters, client: boolean) {
  const audio = kind === 'sfx' || kind === 'music', u = new URL((audio ? 'audio/' : 'images/'), API), p = u.searchParams;
  p.set('q', text.slice(0, 180)); p.set('page', String(page)); p.set('page_size', '20');
  if (kind === 'illustration') p.set('category', 'illustration');
  if (kind === 'sfx') p.set('length', 'shortest,short'); // most effects, all of Freesound included, carry no category there
  if (kind === 'music') p.set('category', 'music');
  const l = client ? (f.license === 'cc0' ? LICENSE.cc0 : LICENSE.by) : LICENSE[f.license]; if (l) p.set('license', l);
  if (!audio && f.orientation) p.set('aspect_ratio', f.orientation);
  if (!audio && f.size) p.set('size', f.size);
  if (f.ext) p.set('extension', f.ext);
  return u.href;
}
export function mapOpenverse(h: Hit, kind: Kind): Asset {
  const audio = kind === 'sfx' || kind === 'music';
  // Openverse points at the provider's own media URL. For Freesound that is the preview mp3, not the uploaded original.
  const isPreview = audio && (h.source === 'freesound' || h.provider === 'freesound');
  return {
    id: 'openverse:' + h.id, provider: 'openverse', source: h.source ?? h.provider, kind, title: h.title?.trim() || 'Untitled', creator: h.creator ?? undefined, creatorUrl: h.creator_url ?? undefined,
    page: h.foreign_landing_url, license: h.license?.toLowerCase() || 'unknown', licenseVersion: h.license_version, licenseUrl: h.license_url, tags: (h.tags ?? []).map(t => t.name).slice(0, 20),
    width: h.width ?? undefined, height: h.height ?? undefined, duration: h.duration ? h.duration / 1000 : undefined, format: h.filetype ?? undefined, bytes: h.filesize ?? undefined,
    thumb: audio ? undefined : `${API}images/${h.id}/thumb/`, preview: h.url, previewIs: isPreview ? 'preview' : 'original', waveform: audio ? `${API}audio/${h.id}/waveform/` : undefined,
    variants: isPreview ? [] : [{ label: h.filetype?.toUpperCase() || 'Original', url: h.url, width: h.width ?? undefined, height: h.height ?? undefined, bytes: h.filesize ?? undefined }],
  };
}
export const openverse = (client: () => boolean): Provider => ({
  id: 'openverse', name: 'Openverse', home: 'https://openverse.org/', kinds: ['image', 'illustration', 'sfx', 'music'],
  can: { search: true, preview: true, attribution: true, variants: false, download: true, pagination: true, auth: false, newest: false },
  scarce: true, // Openverse gives a visitor without an account about ten searches a day (x-ratelimit-limit-anon_search), so spend them one at a time
  ready: () => true,
  async search(q: SearchQuery): Promise<SearchPage> {
    const d = await getJson<{ result_count: number; page_count: number; results: Hit[] }>(openverseUrl(q.kind, q.text, q.page, q.filters, client()), { signal: q.signal });
    return { items: d.results.map(h => mapOpenverse(h, q.kind)), total: d.result_count, more: q.page < Math.min(d.page_count, 12) };
  },
});
export async function waveform(url: string, signal?: AbortSignal): Promise<number[]> {
  const d = await getJson<{ points: number[] }>(url, { signal, ttl: 7 * 24 * 3600e3 }); return d.points;
}
