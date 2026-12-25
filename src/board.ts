import { computed, signal } from '@preact/signals';
import { idb } from './lib/net';
import { slim } from './lib/prefs';
import { credit, licName } from './lib/license';
import { assetBlob, canDownload, ext, safeName, save } from './lib/download';
import { guessSeconds, propose, segment } from './nlp/segment';
import { candidates, finding } from './scenes';
import type { Times } from './voice';
import { scope, teach } from './engine';
import { t } from './lib/i18n';
import type { Asset, Direction, Project, Scene, SceneItem } from './types';

export const uid = () => crypto.randomUUID().slice(0, 8);
export const projects = signal<Project[]>([]), activeId = signal(''), activeScene = signal('');
export const project = computed(() => projects.value.find(p => p.id === activeId.value) ?? null);
export const scene = computed(() => project.value?.scenes.find(s => s.id === activeScene.value) ?? project.value?.scenes[0] ?? null);
export const replacing = signal<{ scene: string; asset: string; title: string } | null>(null);
/** A voice-over waiting to be read. It is never uploaded and never saved with the project. */
export const voice = signal<File | null>(null);
export const marks = signal<Record<string, { in?: number; out?: number }>>({});

export async function loadSaved() { const all = await idb<Project[]>('projects', 'readonly', s => s.getAll()); if (all?.length) projects.value = [...projects.value, ...all.filter(p => validProject(p) && !projects.value.some(x => x.id === p.id))]; }
const newScene = (text = ''): Scene => ({ id: uid(), text, note: '', items: [] });
export function select(id: string) { activeId.value = id; scope.value = id || 'none'; activeScene.value = projects.value.find(p => p.id === id)?.scenes[0]?.id ?? ''; }
/** A new scene with its first ideas. Every one of them can be changed, and none is treated as a fact. */
const drafted = (texts: string[], d: Direction = 'literal'): Scene[] => { let at = 0; return texts.map((text, i) => { const p = propose(text, i, texts.length, d), start = Math.round(at * 10) / 10; at += guessSeconds(text); return { ...newScene(text), start, end: Math.round(at * 10) / 10, timed: 'estimated', purpose: p.purpose, shot: p.shot || undefined, metaphor: p.metaphor || undefined, design: p.design || undefined, sfx: p.sfx || undefined, camera: p.camera || undefined }; }); };
export function create(name = '', lines: string[] = ['']) { const p: Project = { id: uid(), name: name || t('newProject'), scenes: lines.some(l => l.trim()) ? drafted(lines) : lines.map(newScene), saved: false, updated: Date.now() }; projects.value = [p, ...projects.value]; select(p.id); return p; }
export const createFromScript = (text: string) => create(text.trim().split(/\s+/).slice(0, 5).join(' '), segment(text));
/* ---- undo: whole steps, with quick typing in one field counted as one ---- */
const past = signal<{ id: string; p: Project }[]>([]); let lastKey = '', lastAt = 0;
export const canUndo = computed(() => past.value.some(x => x.id === activeId.value));
export function undo() { const i = past.value.map(x => x.id).lastIndexOf(activeId.value); if (i < 0) return; const { p } = past.value[i]; past.value = past.value.filter((_, k) => k !== i); lastKey = ''; projects.value = projects.value.map(x => x.id === p.id ? { ...p, saved: false, updated: Date.now() } : x); }
export function change(f: (p: Project) => Project, key = '') {
  const p = project.value; if (p && !(key && key === lastKey && Date.now() - lastAt < 1500)) past.value = [...past.value.slice(-39), { id: p.id, p }]; lastKey = key; lastAt = Date.now();
  projects.value = projects.value.map(p => p.id === activeId.value ? { ...f(p), saved: false, updated: Date.now() } : p);
}
export const changeScene = (id: string, f: (s: Scene) => Scene, key = '') => change(p => ({ ...p, scenes: p.scenes.map(s => s.id === id ? f(s) : s) }), key && id + key);
/** Cuts a scene in two at the given character, or at the word nearest its middle. The text stays exactly as it was. */
export function splitScene(id: string, at?: number) {
  const s = project.value?.scenes.find(x => x.id === id); if (!s || s.locked) return; const mid = at && at > 0 && at < s.text.length ? at : s.text.length / 2, gaps = [...s.text.matchAll(/\s+/g)].map(m => m.index); if (!gaps.length) return;
  const cut = gaps.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0], a = s.text.slice(0, cut), b = s.text.slice(cut).trimStart(); if (!a.trim() || !b) return; const db = drafted([a, b])[1], share = s.start !== undefined && s.end !== undefined ? Math.round((s.start + (s.end - s.start) * cut / s.text.length) * 10) / 10 : undefined;
  change(p => ({ ...p, scenes: p.scenes.flatMap(x => x.id !== id ? [x] : [{ ...s, text: a, end: share ?? s.end, timed: share === undefined ? s.timed : 'estimated' }, { ...db, start: share, end: s.end, timed: 'estimated' }]) }));
}
export function mergeNext(id: string) {
  change(p => { const i = p.scenes.findIndex(s => s.id === id), a = p.scenes[i], b = p.scenes[i + 1]; if (!a || !b || a.locked || b.locked) return p; const have = new Set(a.items.map(x => x.asset.id));
    return { ...p, scenes: [...p.scenes.slice(0, i), { ...a, text: `${a.text} ${b.text}`.trim(), note: [a.note, b.note].filter(Boolean).join(' · '), items: [...a.items, ...b.items.filter(x => !have.has(x.asset.id))], end: b.end ?? a.end, timed: a.timed === b.timed ? a.timed : 'estimated', camera: a.camera && b.camera, rejected: [...(a.rejected ?? []), ...(b.rejected ?? [])] }, ...p.scenes.slice(i + 2)] }; });
}
/** Locked scenes and times the person typed are left alone. */
export const setTimes = (l: Times[]) => change(p => ({ ...p, scenes: p.scenes.map((s, i) => l[i] && !s.locked && s.timed !== 'edited' ? { ...s, ...l[i] } : s) }));

/* ---- proposals ---- */
let run: AbortController | null = null; export const filling = signal(false);
export const directionOf = (s: Scene): Direction => s.direction ?? project.value?.direction ?? 'literal';
const takenBy = (id: string) => new Set((project.value?.scenes ?? []).filter(s => s.id !== id).flatMap(s => s.items.map(i => i.asset.id)));
const asItem = (a: Asset): SceneItem => ({ asset: a.file ? a : slim(a), chosen: false, query: a.matchedBy ?? '' });
export async function propose3(id: string, n = 3) { const s = project.value?.scenes.find(x => x.id === id); if (!s || s.locked) return; const got = await candidates(s, directionOf(s), takenBy(id), n, (run ??= new AbortController()).signal); if (got.length) changeScene(id, x => x.locked ? x : { ...x, camera: false, items: [...x.items, ...got.map(asItem)] }); }
/** One scene after another, so a long script does not flood the sources. Scenes that are locked, filled or on the speaker are skipped. */
export async function fillAll() { if (filling.value) return; filling.value = true; const mine = run = new AbortController(); try { for (const s of project.value?.scenes ?? []) { if (mine.signal.aborted) break; if (!s.locked && !s.camera && !s.items.length && s.text.trim()) await propose3(s.id); } } finally { filling.value = false; if (run === mine) run = null; } }
export function stopFilling() { run?.abort(); run = null; filling.value = false; }
/** Puts another candidate in one place. The rest of the scene, and every other scene, stays as it is. */
export async function swap(id: string, asset: string, reject = false) {
  const s = project.value?.scenes.find(x => x.id === id); if (!s || s.locked) return false; const no = { ...s, rejected: [...(s.rejected ?? []), asset] }, [next] = await candidates(no, directionOf(s), takenBy(id), 1, (run ??= new AbortController()).signal); if (!next && !reject) return false;
  changeScene(id, x => ({ ...x, rejected: [...(x.rejected ?? []), asset], items: x.items.flatMap(i => i.asset.id !== asset ? [i] : next ? [{ ...asItem(next), chosen: i.chosen }] : []) })); return !!next;
}
export { finding };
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

interface Shot { scene: number | string; order: number | string; text: string; note: string; status: string; asset: Asset; in?: number; out?: number; of?: Scene }
/** A cell that a spreadsheet would run as a formula is written as plain text. */
export const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** Times are seconds from the start of the clip. No source here reports a frame rate, so the file says so instead of guessing one. */
export function shotList(rows: Shot[]): string {
  const head = ['scene', 'order', 'scene_text', 'status', 'title', 'type', 'source', 'filename', 'timebase', 'in', 'out', 'duration', 'license', 'license_url', 'creator', 'source_page', 'credit', 'notes', 'scene_start', 'scene_end', 'scene_timing', 'direction', 'purpose', 'proposed_shot', 'metaphor', 'design_element', 'sound_effect', 'reuse'];
  return '\ufeff' + [head, ...rows.map(r => { const a = r.asset, timed = ['video', 'sfx', 'music', 'motion'].includes(a.kind); return [r.scene, r.order, r.text, r.status, a.title, a.kind, a.source ? `${a.provider} (${a.source})` : a.provider, a.file?.name ?? (canDownload(a) ? `${safeName(a.title)}.${a.svg ? 'svg' : ext(a, a.variants?.[0]?.url ?? a.preview)}` : ''), timed ? 'seconds (frame rate unknown)' : '', r.in?.toFixed(3), r.out?.toFixed(3), a.duration?.toFixed(3), a.license, a.licenseUrl, a.creator, a.page, a.file ? '' : credit(a), r.note, r.of?.start?.toFixed(1), r.of?.end?.toFixed(1), r.of?.timed, r.of?.direction, r.of?.purpose, r.of?.shot, r.of?.metaphor, r.of?.design, r.of?.sfx, a.license === 'unknown' ? 'reference only' : '']; })].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export const boardShots = (p: Project): Shot[] => p.scenes.flatMap((s, n) => s.items.map((i, k) => ({ scene: n + 1, order: k + 1, text: s.text, note: s.note, status: i.chosen ? 'chosen' : 'candidate', asset: i.asset, in: i.in, out: i.out, of: s })));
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
  const a = x as Asset; if (!a || typeof a !== 'object' || !str(a.id) || !str(a.title) || !['image', 'illustration', 'icon', 'video', 'sfx', 'music', 'motion', 'font'].includes(a.kind)) return null;
  const svg = a.svg && /^[a-z0-9-]+$/.test(a.svg.name) && ['outline', 'filled'].includes(a.svg.style) ? { name: a.svg.name, style: a.svg.style } : undefined;
  return { id: str(a.id, 400)!, provider: str(a.provider, 40) ?? 'unknown', source: str(a.source, 60), kind: a.kind, title: str(a.title, 300)!, creator: str(a.creator, 200), creatorUrl: url(a.creatorUrl), page: url(a.page) ?? '', license: str(a.license, 30) ?? 'unknown', licenseVersion: str(a.licenseVersion, 10), licenseUrl: url(a.licenseUrl), tags: Array.isArray(a.tags) ? a.tags.filter(z => typeof z === 'string').slice(0, 30) : [], width: numb(a.width), height: numb(a.height), duration: numb(a.duration), format: str(a.format, 20), bytes: numb(a.bytes), date: str(a.date, 40), thumb: url(a.thumb), preview: url(a.preview), previewIs: a.previewIs === 'preview' ? 'preview' : 'original', waveform: url(a.waveform), variants: Array.isArray(a.variants) ? a.variants.map(v => ({ label: str(v?.label, 80) ?? '', url: url(v?.url) ?? '', width: numb(v?.width), height: numb(v?.height), mime: str(v?.mime, 80), bytes: numb(v?.bytes) })).filter(v => v.url).slice(0, 20) : undefined, svg };
}
export const DIRECTIONS: Direction[] = ['literal', 'documentary', 'emotional', 'cinematic', 'graphic'];
const one = <T extends string>(v: unknown, of: readonly T[]) => of.includes(v as T) ? v as T : undefined;
function validProject(p: unknown): p is Project { const x = p as Project; return !!x && typeof x.name === 'string' && Array.isArray(x.scenes); }
export function parseProject(text: string): Project | null {
  let j: unknown; try { j = JSON.parse(text); } catch { return null; } const raw = (j as { project?: unknown })?.project ?? j; if (!validProject(raw)) return null;
  const scenes: Scene[] = raw.scenes.slice(0, 500).map(s => ({ id: uid(), text: str(s?.text, 5000) ?? '', note: str(s?.note, 5000) ?? '', items: (Array.isArray(s?.items) ? s.items : []).slice(0, 200).flatMap(i => { const asset = cleanAsset(i?.asset); return asset ? [{ asset, chosen: !!i.chosen, in: numb(i.in), out: numb(i.out), query: str(i.query, 300) ?? '' }] : []; }), start: numb(s?.start), end: numb(s?.end), timed: one(s?.timed, ['measured', 'estimated', 'edited']), direction: one(s?.direction, DIRECTIONS), purpose: str(s?.purpose, 60), shot: str(s?.shot, 300), metaphor: str(s?.metaphor, 300), design: str(s?.design, 300), sfx: str(s?.sfx, 300), camera: s?.camera === true || undefined, locked: s?.locked === true || undefined, rejected: Array.isArray(s?.rejected) ? s.rejected.filter(x => typeof x === 'string').slice(0, 200) : undefined }));
  return { id: uid(), name: raw.name.slice(0, 200), scenes: scenes.length ? scenes : [newScene()], saved: false, updated: Date.now(), direction: one(raw.direction, DIRECTIONS) };
}
export function importProject(text: string) { const p = parseProject(text); if (!p) return false; projects.value = [p, ...projects.value]; select(p.id); return true; }
export { licName };
