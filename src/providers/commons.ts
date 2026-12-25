import { getJson } from '../lib/net';
import { parseLicense } from '../lib/license';
import type { Asset, Kind, Provider, SearchPage, SearchQuery, Variant } from '../types';

const API = 'https://commons.wikimedia.org/w/api.php', PAGE = 20;
type Meta = Record<string, { value?: string } | undefined>;
interface Info { url: string; descriptionurl: string; width?: number; height?: number; duration?: number; size?: number; mime?: string; thumburl?: string; user?: string; timestamp?: string; extmetadata?: Meta; derivatives?: { src: string; type?: string; width?: number; height?: number; transcodekey?: string }[] }
interface Page { pageid: number; title: string; index?: number; videoinfo?: Info[] }

/** Commons metadata is HTML written by many people: only its text is used. */
const text = (html?: string) => html ? (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
const FILE: Partial<Record<Kind, string>> = { video: 'filetype:video', motion: 'filetype:video', image: 'filetype:bitmap', illustration: 'filetype:drawing', sfx: 'filetype:audio' };

export function mapCommons(p: Page, kind: Kind): Asset | null {
  const i = p.videoinfo?.[0]; if (!i) return null;
  const m = i.extmetadata ?? {}, l = parseLicense(m.LicenseShortName?.value ?? m.License?.value), av = kind === 'video' || kind === 'motion' || kind === 'sfx';
  const name = p.title.replace(/^File:/, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ');
  const variants: Variant[] = [{ label: `Original · ${(i.mime ?? '').split('/')[1] ?? ''}`, url: i.url, width: i.width, height: i.height, mime: i.mime, bytes: i.size }];
  (i.derivatives ?? []).filter(d => d.transcodekey && d.src).sort((a, b) => (b.height ?? 0) - (a.height ?? 0)).forEach(d => variants.push({ label: d.transcodekey!, url: d.src, width: d.width, height: d.height, mime: d.type }));
  const light = (i.derivatives ?? []).filter(d => d.src && (d.height ?? 0) <= 480 && (d.height ?? 0) >= 240 && /webm|mp4|ogg|mpeg/.test(d.type ?? '')).sort((a, b) => (b.height ?? 0) - (a.height ?? 0))[0];
  const licUrl = m.LicenseUrl?.value;
  return {
    id: 'commons:' + p.pageid, provider: 'commons', kind, title: text(m.ObjectName?.value) || name, creator: text(m.Artist?.value).slice(0, 120) || undefined, page: i.descriptionurl,
    license: l.license, licenseVersion: l.version, licenseUrl: licUrl && /^https?:/.test(licUrl) ? licUrl.replace(/^http:/, 'https:') : undefined,
    tags: text(m.Categories?.value).split('|').filter(t => t && !/^(CC-|Self-pub|Files|All |Media |Uploaded|PD)/i.test(t)).slice(0, 12), width: i.width || undefined, height: i.height || undefined, duration: i.duration, format: (i.mime ?? '').split('/')[1], bytes: i.size,
    about: text(m.ImageDescription?.value).slice(0, 400) || undefined, date: i.timestamp, thumb: i.thumburl, preview: av ? (light?.src ?? i.url) : i.url, previewIs: light ? 'preview' : 'original', variants,
  };
}
export const commons = (client: () => boolean): Provider => ({
  id: 'commons', name: 'Wikimedia Commons', home: 'https://commons.wikimedia.org/', kinds: ['video', 'motion', 'image', 'illustration', 'sfx'],
  can: { search: true, preview: true, attribution: true, variants: true, download: true, pagination: true, auth: false, newest: true },
  ready: () => true,
  async search(q: SearchQuery): Promise<SearchPage> {
    const f = q.filters, words = q.text.replace(/[":|~*\\]/g, ' ').slice(0, 150) + (q.kind === 'motion' ? ' animation' : '');
    const extra = [f.size ? 'filew:>1900' : '', f.ext ? `filemime:${f.ext}` : ''].filter(Boolean).join(' ');
    const p = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: String(PAGE), gsroffset: String((q.page - 1) * PAGE), gsrinfo: 'totalhits',
      gsrsearch: `${words} ${FILE[q.kind]} ${extra}`.trim(), prop: 'videoinfo', viprop: 'url|size|mime|user|timestamp|extmetadata|derivatives', viurlwidth: '640',
      viextmetadatafilter: 'LicenseShortName|License|LicenseUrl|Artist|ObjectName|Categories|ImageDescription',
    });
    if (f.sort === 'newest') p.set('gsrsort', 'create_timestamp_desc');
    const d = await getJson<{ continue?: { gsroffset?: number }; query?: { searchinfo?: { totalhits: number }; pages?: Page[] }; error?: { info: string } }>(`${API}?${p}`, { signal: q.signal });
    const items = (d.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map(x => mapCommons(x, q.kind)).filter((a): a is Asset => !!a);
    const keep = items.filter(a => (!client() || ['cc0', 'pdm', 'by'].includes(a.license)) && (!f.license || (f.license === 'cc0' ? ['cc0', 'pdm'] : f.license === 'by' ? ['cc0', 'pdm', 'by'] : f.license === 'sa' ? ['by-sa'] : ['by-nc']).includes(a.license)));
    return { items: keep, total: keep.length === items.length ? d.query?.searchinfo?.totalhits : undefined, more: !!d.continue?.gsroffset };
  },
});
