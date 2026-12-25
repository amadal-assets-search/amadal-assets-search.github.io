import { computed, signal } from '@preact/signals';
import { idb } from './lib/net';
import { slim } from './lib/prefs';
import { credit, licName } from './lib/license';
import { assetBlob, canDownload, ext, safeName, save } from './lib/download';
import { splitScript } from './nlp/plan';
import { scope, teach } from './engine';
import { t } from './lib/i18n';
import type { Asset, Project, Scene, SceneItem } from './types';

export const uid = () => crypto.randomUUID().slice(0, 8);
export const projects = signal<Project[]>([]), activeId = signal(''), activeScene = signal('');
export const project = computed(() => projects.value.find(p => p.id === activeId.value) ?? null);
export const scene = computed(() => project.value?.scenes.find(s => s.id === activeScene.value) ?? project.value?.scenes[0] ?? null);
export const replacing = signal<{ scene: string; asset: string; title: string } | null>(null);
export const marks = signal<Record<string, { in?: number; out?: number }>>({});

export async function loadSaved() { const all = await idb<Project[]>('projects', 'readonly', s => s.getAll()); if (all?.length) projects.value = [...projects.value, ...all.filter(p => validProject(p) && !projects.value.some(x => x.id === p.id))]; }
const newScene = (text = ''): Scene => ({ id: uid(), text, note: '', items: [] });
export function select(id: string) { activeId.value = id; scope.value = id || 'none'; activeScene.value = projects.value.find(p => p.id === id)?.scenes[0]?.id ?? ''; }
export function create(name = '', lines: string[] = ['']) { const p: Project = { id: uid(), name: name || t('newProject'), scenes: lines.map(newScene), saved: false, updated: Date.now() }; projects.value = [p, ...projects.value]; select(p.id); return p; }
export const createFromScript = (text: string) => create(text.trim().split(/\s+/).slice(0, 5).join(' '), splitScript(text));
export function change(f: (p: Project) => Project) { projects.value = projects.value.map(p => p.id === activeId.value ? { ...f(p), saved: false, updated: Date.now() } : p); }
export const changeScene = (id: string, f: (s: Scene) => Scene) => change(p => ({ ...p, scenes: p.scenes.map(s => s.id === id ? f(s) : s) }));
export const addScene = () => { const s = newScene(); change(p => ({ ...p, scenes: [...p.scenes, s] })); activeScene.value = s.id; };
export function move(id: string, by: number) { change(p => { const a = [...p.scenes], i = a.findIndex(s => s.id === id), j = i + by; if (j < 0 || j >= a.length) return p; [a[i], a[j]] = [a[j], a[i]]; return { ...p, scenes: a }; }); }
export function place(id: string, before: string) { if (id === before) return; change(p => { const s = p.scenes.find(x => x.id === id); if (!s) return p; const rest = p.scenes.filter(x => x.id !== id), i = rest.findIndex(x => x.id === before); rest.splice(i < 0 ? rest.length : i, 0, s); return { ...p, scenes: rest }; }); }

/** Adds to the scene being worked on, or takes the place of the shot being replaced. Returns the scene's number. */
export function addToScene(a: Asset, query: string): number {
  if (!project.value) create();
  const m = marks.value[a.id] ?? {}, item: SceneItem = { asset: a.file ? a : slim(a), chosen: false, query, ...m }, r = replacing.value, target = r?.scene ?? scene.value!.id;
  changeScene(target, s => ({ ...s, items: r && s.items.some(i => i.asset.id === r.asset) ? s.items.map(i => i.asset.id === r.asset ? { ...item, chosen: i.chosen } : i) : s.items.some(i => i.asset.id === a.id) ? s.items.map(i => i.asset.id === a.id ? { ...i, ...m } : i) : [...s.items, item] }));
  replacing.value = null; teach(a, 1); return project.value!.scenes.findIndex(s => s.id === target) + 1;
}
export function setMark(a: Asset, k: 'in' | 'out', v?: number) {
  const m = { ...marks.value[a.id], [k]: v }; if (m.in !== undefined && m.out !== undefined && m.out <= m.in) { if (k === 'in') m.out = undefined; else m.in = undefined; }
  marks.value = { ...marks.value, [a.id]: m };
  if (project.value?.scenes.some(s => s.items.some(i => i.asset.id === a.id))) change(p => ({ ...p, scenes: p.scenes.map(s => ({ ...s, items: s.items.map(i => i.asset.id === a.id ? { ...i, in: m.in, out: m.out } : i) })) }));
}

/* ---- saving, exporting, importing ---- */
const clean = (p: Project): Project => ({ ...p, scenes: p.scenes.map(s => ({ ...s, items: s.items.map(i => ({ ...i, asset: slim(i.asset) })) })) });
export async function saveHere() { const p = project.value; if (!p) return; await idb('projects', 'readwrite', s => s.put({ ...clean(p), saved: true }, p.id)); projects.value = projects.value.map(x => x.id === p.id ? { ...x, saved: true } : x); }
export async function removeProject(id: string) { await idb('projects', 'readwrite', s => s.delete(id)); projects.value = projects.value.filter(p => p.id !== id); if (activeId.value === id) select(projects.value[0]?.id ?? ''); }
export function exportJson() { const p = project.value!; save(new Blob([JSON.stringify({ app: 'amadal-assets-search', version: 1, project: clean(p) }, null, 2)], { type: 'application/json' }), safeName(p.name) + '.amadal.json'); }
const items = (p: Project) => p.scenes.flatMap((s, n) => s.items.map(i => ({ n: n + 1, s, i })));
export function creditText(p: Project) {
  const any = items(p).some(x => x.i.chosen), list = items(p).filter(x => !any || x.i.chosen), lines = [p.name, ''];
  p.scenes.forEach((s, n) => { const mine = list.filter(x => x.n === n + 1); if (!mine.length) return; lines.push(`${t('sceneN', { n: n + 1 })}: ${s.text}`); mine.forEach(({ i }) => lines.push(`- ${credit(i.asset)}${i.in !== undefined || i.out !== undefined ? ` [${(i.in ?? 0).toFixed(1)}s – ${i.out?.toFixed(1) ?? '…'}s]` : ''}`)); lines.push(''); });
  return lines.join('\n');
}
export const exportCredits = () => save(new Blob(['\ufeff' + creditText(project.value!)], { type: 'text/plain;charset=utf-8' }), safeName(project.value!.name) + ' credits.txt');

interface Shot { scene: number | string; order: number | string; text: string; note: string; status: string; asset: Asset; in?: number; out?: number }
/** A cell that a spreadsheet would run as a formula is written as plain text. */
export const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** Times are seconds from the start of the clip. No source here reports a frame rate, so the file says so instead of guessing one. */
export function shotList(rows: Shot[]): string {
  const head = ['scene', 'order', 'scene_text', 'status', 'title', 'type', 'source', 'filename', 'timebase', 'in', 'out', 'duration', 'license', 'license_url', 'creator', 'source_page', 'credit', 'notes'];
  return '\ufeff' + [head, ...rows.map(r => { const a = r.asset, timed = ['video', 'sfx', 'music', 'motion'].includes(a.kind); return [r.scene, r.order, r.text, r.status, a.title, a.kind, a.source ? `${a.provider} (${a.source})` : a.provider, a.file?.name ?? (canDownload(a) ? `${safeName(a.title)}.${a.svg ? 'svg' : ext(a, a.variants?.[0]?.url ?? a.preview)}` : ''), timed ? 'seconds (frame rate unknown)' : '', r.in?.toFixed(3), r.out?.toFixed(3), a.duration?.toFixed(3), a.license, a.licenseUrl, a.creator, a.page, a.file ? '' : credit(a), r.note]; })].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export const boardShots = (p: Project): Shot[] => p.scenes.flatMap((s, n) => s.items.map((i, k) => ({ scene: n + 1, order: k + 1, text: s.text, note: s.note, status: i.chosen ? 'chosen' : 'candidate', asset: i.asset, in: i.in, out: i.out })));
export const exportCsv = () => save(new Blob([shotList(boardShots(project.value!))], { type: 'text/csv;charset=utf-8' }), safeName(project.value!.name) + ' shots.csv');

export async function exportFiles(onProgress: (done: number, total: number) => void, signal: AbortSignal) {
  const p = project.value!, list = items(p).filter(x => x.i.chosen), files: Record<string, Uint8Array> = {}, links: string[] = []; let done = 0, size = 0;
  for (const { n, s, i } of list) {
    const folder = `${String(n).padStart(2, '0')} ${safeName(s.text).slice(0, 40)}`.trim(), a = i.asset;
    if (canDownload(a) && size < 700e6) try { const { blob, name } = await assetBlob(a, undefined, signal); size += blob.size; let k = `${folder}/${name}`, c = 2; while (files[k]) k = `${folder}/${c++} ${name}`; files[k] = new Uint8Array(await blob.arrayBuffer()); } catch (e) { if (signal.aborted) throw e; links.push(`${folder}: ${a.title} ${a.page}`); }
    else links.push(`${folder}: ${a.title} ${a.page || '(local file, choose it again)'}`);
    onProgress(++done, list.length);
  }
  const { zipSync, strToU8 } = await import('fflate'); files['credits.txt'] = strToU8('\ufeff' + creditText(p)); if (links.length) files['links.txt'] = strToU8(links.join('\n'));
  save(new Blob([zipSync(files, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), safeName(p.name) + '.zip'); return { files: Object.keys(files).length - 1 - (links.length ? 1 : 0), links: links.length };
}

const str = (v: unknown, max = 2000) => typeof v === 'string' ? v.slice(0, max) : undefined, numb = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined;
const url = (v: unknown) => { const s = str(v); try { return s && (new URL(s, location.href).protocol === 'https:' || s.startsWith('/art/')) ? s : undefined; } catch { return undefined; } };
/** Imported files are untrusted: every field is checked and rebuilt, and only https links survive. */
export function cleanAsset(x: unknown): Asset | null {
  const a = x as Asset; if (!a || typeof a !== 'object' || !str(a.id) || !str(a.title) || !['image', 'illustration', 'icon', 'video', 'sfx', 'music', 'motion'].includes(a.kind)) return null;
  const svg = a.svg && /^[a-z0-9-]+$/.test(a.svg.name) && ['outline', 'filled'].includes(a.svg.style) ? { name: a.svg.name, style: a.svg.style } : undefined;
  return { id: str(a.id, 400)!, provider: str(a.provider, 40) ?? 'unknown', source: str(a.source, 60), kind: a.kind, title: str(a.title, 300)!, creator: str(a.creator, 200), creatorUrl: url(a.creatorUrl), page: url(a.page) ?? '', license: str(a.license, 30) ?? 'unknown', licenseVersion: str(a.licenseVersion, 10), licenseUrl: url(a.licenseUrl), tags: Array.isArray(a.tags) ? a.tags.filter(z => typeof z === 'string').slice(0, 30) : [], width: numb(a.width), height: numb(a.height), duration: numb(a.duration), format: str(a.format, 20), bytes: numb(a.bytes), date: str(a.date, 40), thumb: url(a.thumb), preview: url(a.preview), previewIs: a.previewIs === 'preview' ? 'preview' : 'original', waveform: url(a.waveform), variants: Array.isArray(a.variants) ? a.variants.map(v => ({ label: str(v?.label, 80) ?? '', url: url(v?.url) ?? '', width: numb(v?.width), height: numb(v?.height), mime: str(v?.mime, 80), bytes: numb(v?.bytes) })).filter(v => v.url).slice(0, 20) : undefined, svg };
}
function validProject(p: unknown): p is Project { const x = p as Project; return !!x && typeof x.name === 'string' && Array.isArray(x.scenes); }
export function parseProject(text: string): Project | null {
  let j: unknown; try { j = JSON.parse(text); } catch { return null; } const raw = (j as { project?: unknown })?.project ?? j; if (!validProject(raw)) return null;
  const scenes: Scene[] = raw.scenes.slice(0, 500).map(s => ({ id: uid(), text: str(s?.text, 5000) ?? '', note: str(s?.note, 5000) ?? '', items: (Array.isArray(s?.items) ? s.items : []).slice(0, 200).flatMap(i => { const asset = cleanAsset(i?.asset); return asset ? [{ asset, chosen: !!i.chosen, in: numb(i.in), out: numb(i.out), query: str(i.query, 300) ?? '' }] : []; }) }));
  return { id: uid(), name: raw.name.slice(0, 200), scenes: scenes.length ? scenes : [newScene()], saved: false, updated: Date.now() };
}
export function importProject(text: string) { const p = parseProject(text); if (!p) return false; projects.value = [p, ...projects.value]; select(p.id); return true; }
export { licName };
