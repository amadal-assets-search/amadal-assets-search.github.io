import { useEffect, useRef, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import { mode } from '../lib/prefs';
import { t } from '../lib/i18n';
import { query, reference, tab } from '../engine';
import { splitScript } from '../nlp/plan';
import { fileLook } from '../lib/perceptual';
import { createFromScript } from '../board';
import { go } from './nav';
import { IconBtn, Icon, Seg, toast } from './bits';

export async function setReference(f?: File | null) {
  if (!f || !f.type.startsWith('image/')) return;
  try { const look = await fileLook(f); if (reference.value) URL.revokeObjectURL(reference.value.url); reference.value = { name: f.name, url: URL.createObjectURL(f), look }; go('search'); } catch { toast(t('mediaFail')); }
}
export const ModeSeg = () => <Seg label={t('search')} value={mode.value} options={[['quick', <><Icon n="bolt" s={16} />{t('quick')}</>], ['smart', <><Icon n="bulb" s={16} />{t('smart')}</>]]} onChange={m => { mode.value = m; if (location.hash.startsWith('#/search') && query.value.trim()) go('search'); }} />;

export function SearchBox({ big }: { big?: boolean }) {
  const [v, set] = useState(query.peek()), el = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), n = splitScript(v).length;
  useSignalEffect(() => { set(query.value); });
  const fit = () => { const e = el.current; if (!e) return; e.style.height = 'auto'; e.style.height = Math.min(e.scrollHeight, big ? 260 : 44) + 'px'; };
  useEffect(fit, [v]);
  const scenes = () => { createFromScript(v); go('board'); };
  const submit = () => { if (!v.trim()) { el.current?.focus(); return; } if (n > 2 && big) return scenes(); go('search', { q: v.trim().replace(/\s+/g, ' ') , tab: big ? 'all' : tab.value }); };
  return <form class={'find' + (big ? ' big' : '')} role="search" onSubmit={e => { e.preventDefault(); submit(); }}
    onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) setReference(f); }}>
    <Icon n="search" />
    <textarea id="q" ref={el} dir="auto" rows={1} value={v} placeholder={t('homeHint')} aria-label={t('search')} enterkeyhint="search" autocomplete="off" spellcheck={false}
      onInput={e => set(e.currentTarget.value)} onPaste={e => { const f = [...(e.clipboardData?.files ?? [])][0]; if (f) { e.preventDefault(); setReference(f); } }}
      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } }} />
    {v && <IconBtn n="x" label={t('remove')} onClick={() => { set(''); el.current?.focus(); }} />}
    <IconBtn n="photo-search" label={t('refImage')} onClick={() => file.current?.click()} />
    <input ref={file} type="file" accept="image/*" hidden onChange={e => { setReference(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
    {big && n > 1 && <button type="button" class="btn soft" onClick={scenes}>{t('toScenes', { n })}</button>}
    <button class="btn go" aria-label={t('search')}>{big ? t('search') : <Icon n="search" s={18} />}</button>
  </form>;
}
