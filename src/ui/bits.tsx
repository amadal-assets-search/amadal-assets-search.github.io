import { signal } from '@preact/signals';
import type { ComponentChildren, JSX } from 'preact';
import glyphs from './glyphs.json';
import logo from './logo.json';

export type Glyph = keyof typeof glyphs;
/** Interface icons come from the bundled Tabler set at build time, never from a provider. */
const SOLID = new Set(['heart-filled', 'bookmark-filled']);
export const Icon = ({ n, s = 20 }: { n: Glyph; s?: number }) => <svg class="i" width={s} height={s} viewBox="0 0 24 24" aria-hidden="true" fill={SOLID.has(n) ? 'currentColor' : 'none'} stroke={SOLID.has(n) ? 'none' : 'currentColor'} stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" dangerouslySetInnerHTML={{ __html: glyphs[n] }} />;

export const toastMsg = signal<{ text: string; act?: { label: string; run: () => void } } | null>(null); let tt: ReturnType<typeof setTimeout>;
export function toast(text: string, act?: { label: string; run: () => void }) { toastMsg.value = { text, act }; clearTimeout(tt); tt = setTimeout(() => (toastMsg.value = null), act ? 5000 : 2400); }

export const IconBtn = ({ n, label, onClick, pressed, expanded, cls = '', ...r }: { n: Glyph; label: string; onClick?: (e: MouseEvent) => void; pressed?: boolean; expanded?: boolean; cls?: string } & Omit<JSX.IntrinsicElements['button'], 'label' | 'onClick'>) =>
  <button type="button" {...r} class={'ib ' + cls} aria-label={label} title={label} aria-pressed={pressed} aria-expanded={expanded} onClick={onClick}><Icon n={n} /></button>;

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, ComponentChildren][]; onChange: (v: T) => void; label: string }) {
  return <div class="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
}
export const Switch = ({ on, set, title, note }: { on: boolean; set: (v: boolean) => void; title: string; note?: string }) =>
  <label class="switch"><input type="checkbox" role="switch" checked={on} onChange={e => set(e.currentTarget.checked)} /><span><b>{title}</b>{note && <small>{note}</small>}</span></label>;

/** The mark and the wordmark are outlines, drawn left to right in every language. */
export const Logo = () => <><svg class="mark" width="38" height="38" viewBox="0 0 480 480" aria-hidden="true" dangerouslySetInnerHTML={{ __html: logo.mark }} /><svg class="nm" viewBox={`0 0 ${logo.w} 31`} aria-hidden="true" fill="currentColor"><path d={logo.name} /><path d={logo.second} /></svg></>;

export const fmt = (s = 0) => { s = Math.max(0, s); const m = Math.floor(s / 60), x = Math.floor(s % 60); return `${m}:${String(x).padStart(2, '0')}`; };
export const fmtFine = (s = 0) => `${fmt(s)}.${Math.floor((s % 1) * 10)}`;
export const bytes = (n?: number) => n === undefined ? '' : n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
export async function copy(s: string) { try { await navigator.clipboard.writeText(s); return true; } catch { return false; } }
