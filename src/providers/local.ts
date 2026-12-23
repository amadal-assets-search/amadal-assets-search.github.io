import { signal } from '@preact/signals';
import MiniSearch from 'minisearch';
import { normalize } from '../nlp/normalize';
import type { Asset, Kind, Provider } from '../types';

const EXT: Record<string, Kind> = { jpg: 'image', jpeg: 'image', png: 'image', webp: 'image', avif: 'image', gif: 'image', bmp: 'image', svg: 'icon', mp4: 'video', mov: 'video', webm: 'video', m4v: 'video', mkv: 'video', avi: 'video', mxf: 'video', wav: 'sfx', mp3: 'sfx', ogg: 'sfx', flac: 'sfx', m4a: 'sfx', aac: 'sfx', aif: 'sfx', aiff: 'sfx' };
export const localFiles = signal<Asset[]>([]);
export const localNote = signal('');
const urls = new Map<string, string>();
let ms: MiniSearch | null = null;

const split = (s: string) => s.replace(/\.[a-z0-9]+$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-./\\()[\]]+/g, ' ');
export function localUrl(a: Asset) { if (!a.file) return undefined; let u = urls.get(a.id); if (!u) urls.set(a.id, u = URL.createObjectURL(a.file)); return u; }

/** Names, folder names and small sidecar files (.txt or .json next to the media) are read in memory. Nothing is uploaded or changed. */
export async function addFiles(files: { file: File; path: string }[]) {
  const side = new Map<string, File>(), key = (p: string) => p.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
  files.forEach(({ file, path }) => { if (/\.(txt|json)$/i.test(path) && file.size < 64e3) side.set(key(path), file); });
  const have = new Set(localFiles.value.map(a => a.id)), added: Asset[] = [];
  for (const { file, path } of files) {
    const ext = path.split('.').pop()!.toLowerCase(); let kind = EXT[ext]; let tags: string[] = [];
    const id = `local:${path}:${file.size}:${file.lastModified}`; if (have.has(id)) continue;
    if (ext === 'json' && file.size < 8e6) { try { const j = JSON.parse(await file.text()); if (j && Array.isArray(j.layers) && 'fr' in j && 'op' in j) kind = 'motion'; } catch { /* not JSON we can use */ } }
    if (!kind) continue;
    if (kind === 'sfx' && /music|musique|bgm|soundtrack/i.test(path)) kind = 'music';
    const s = side.get(key(path)); if (s && s !== file) { try { const t = await s.text(); tags = /\.json$/i.test(s.name) ? [JSON.parse(t).tags].flat().filter(x => typeof x === 'string') : t.split(/[,;\n]+/); tags = tags.map(x => x.trim()).filter(Boolean).slice(0, 40); } catch { tags = []; } }
    const folder = path.split('/').slice(0, -1).join('/');
    added.push({ id, provider: 'local', kind, title: file.name, page: '', license: 'local', tags: [...tags, ...folder.split('/').filter(Boolean).slice(-2)], format: ext, bytes: file.size, date: new Date(file.lastModified).toISOString(), previewIs: 'original', file, path });
    have.add(id); if (added.length % 400 === 0) await new Promise(r => setTimeout(r));
  }
  localFiles.value = [...localFiles.value, ...added];
  ms = new MiniSearch({ fields: ['title', 'tags', 'path'], processTerm: t => normalize(t), searchOptions: { boost: { title: 3, tags: 2 }, prefix: true, fuzzy: t => t.length > 4 ? .2 : 0 } });
  ms.addAll(localFiles.value.map((a, id) => ({ id, title: split(a.title), tags: a.tags.join(' '), path: split(a.path ?? '') })));
  return added.length;
}
export function clearLocal() { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); localFiles.value = []; ms = null; }

async function walk(dir: FileSystemDirectoryHandle, prefix = dir.name, depth = 0, out: { file: File; path: string }[] = []) {
  if (depth > 8 || out.length >= 20000) return out;
  for await (const h of dir.values()) {
    if (h.kind === 'file') { try { out.push({ file: await h.getFile(), path: `${prefix}/${h.name}` }); } catch { /* unreadable file: skip it */ } }
    else await walk(h, `${prefix}/${h.name}`, depth + 1, out);
    if (out.length >= 20000) break;
  }
  return out;
}
export const canPickFolder = () => 'showDirectoryPicker' in window;
/** 'denied' when the browser or the person refused, 'cancel' when they closed the picker. */
export async function pickFolder(): Promise<number | 'denied' | 'cancel'> {
  try { return await addFiles(await walk(await window.showDirectoryPicker({ mode: 'read' }))); }
  catch (e) { return (e as DOMException).name === 'AbortError' ? 'cancel' : 'denied'; }
}
export const fromInput = (l: FileList) => addFiles([...l].map(file => ({ file, path: file.webkitRelativePath || file.name })));

export function searchLocal(text: string, kind?: Kind) {
  const all = localFiles.value, hits = text.trim() && ms ? ms.search(text).map(h => all[h.id as number]) : all;
  return kind ? hits.filter(a => a.kind === kind || (kind === 'motion' && a.kind === 'motion')) : hits;
}
export const local: Provider = {
  id: 'local', name: 'Local', home: '', kinds: ['image', 'icon', 'video', 'sfx', 'music', 'motion'], local: true,
  can: { search: true, preview: true, attribution: false, variants: false, download: false, pagination: false, auth: false, newest: true },
  ready: () => localFiles.value.length > 0,
  async search(q) { const items = searchLocal(q.text, q.kind); if (q.filters.sort === 'newest') items.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')); return { items: q.page > 1 ? [] : items, total: items.length, more: false }; },
};
/** Size and length are only known once the browser opens the file. */
export function setLocalMeta(id: string, m: Partial<Asset>) { const a = localFiles.peek().find(x => x.id === id); if (!a || (a.width && a.height && (a.duration || a.kind === 'image'))) return; Object.assign(a, m); }
