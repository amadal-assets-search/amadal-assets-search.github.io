import { useEffect, useRef, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import { mode } from '../lib/prefs';
import * as e from '../engine';
import { t } from '../lib/i18n';
import { fileLook } from '../lib/perceptual';
import { createFromScript } from '../board';
import { go } from './nav';
import { IconBtn, Icon, Seg, toast } from './bits';

export async function setReference(f?: File | null) {
  if (!f || !f.type.startsWith('image/')) return;
  try { const look = await fileLook(f); if (e.reference.value) URL.revokeObjectURL(e.reference.value.url); e.reference.value = { name: f.name, url: URL.createObjectURL(f), look }; go('search'); } catch { toast(t('mediaFail')); }
}
type Mode = typeof mode.value;
const choose = (m: Mode) => { mode.value = m; if (location.hash.startsWith('#/search') && e.query.value.trim()) go('search'); };
export const ModeSeg = () => <Seg label={t('mode')} value={mode.value} options={[['auto', t('auto')], ['quick', t('quick')], ['smart', t('smart')]]} onChange={choose} />;

export function SearchBox({ big }: { big?: boolean }) {
  const [v, set] = useState(e.query.peek()), [ask, setAsk] = useState(false), el = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), split = useRef<HTMLButtonElement>(null), n = e.scenesIn(v);
  useSignalEffect(() => { set(e.query.value); });
  const fit = () => { const x = el.current; if (!x) return; x.style.height = 'auto'; x.style.height = Math.min(x.scrollHeight, big ? 260 : document.activeElement === x ? 170 : 34) + 'px'; };
  useEffect(fit, [v]);
  useEffect(() => { if (ask) split.current?.focus(); }, [ask]);
  const search = () => { setAsk(false); go('search', { q: v.trim().replace(/\s+/g, ' '), tab: big ? 'all' : e.tab.value }); if (!big) el.current?.blur(); };
  // A whole script is never searched or split without asking first.
  const submit = () => { if (!v.trim()) { el.current?.focus(); return; } if (n > 2 && v.trim().replace(/\s+/g, ' ') !== e.query.value) return setAsk(true); search(); };
  return <div class={'findwrap' + (big ? ' big' : '')}><form class="find" role="search" onSubmit={x => { x.preventDefault(); submit(); }}
    onDragOver={x => x.preventDefault()} onDrop={x => { x.preventDefault(); const f = x.dataTransfer?.files[0]; if (f) setReference(f); }}>
    <button class="ib go" aria-label={t('search')} title={t('search')}><Icon n="search" s={24} /></button>
    <textarea id="q" ref={el} dir="auto" rows={1} value={v} placeholder={t('homeHint')} aria-label={t('homeHint')} enterkeyhint="search" autocomplete="off" spellcheck={false}
      onInput={x => { set(x.currentTarget.value); setAsk(false); }} onFocus={fit} onBlur={fit} onPaste={x => { const f = [...(x.clipboardData?.files ?? [])][0]; if (f) { x.preventDefault(); setReference(f); } }}
      onKeyDown={x => { if (x.key === 'Enter' && !x.shiftKey && !x.isComposing) { x.preventDefault(); submit(); } }} />
    {v && <IconBtn n="x" label={t('clearText')} onClick={() => { set(''); el.current?.focus(); }} />}
    <IconBtn n="photo-search" label={t('refImage')} onClick={() => file.current?.click()} />
    <input ref={file} type="file" accept="image/*" hidden onChange={x => { setReference(x.currentTarget.files?.[0]); x.currentTarget.value = ''; }} />
    <i class="vr" /><label class="modesel" title={mode.value === 'auto' && e.query.value ? t('autoIs', { x: t(e.mode.value) }) : t(e.mode.value === 'smart' ? 'smartHint' : 'quickHint')}><select value={mode.value} aria-label={t('mode')} onChange={x => choose(x.currentTarget.value as Mode)}>{(['auto', 'quick', 'smart'] as const).map(m => <option key={m} value={m}>{t(m)}</option>)}</select><Icon n="chevron-down" s={16} /></label>
  </form>
    {n > 1 && (ask || v.trim().replace(/\s+/g, ' ') !== e.query.value) && <p class="scenesq" role="status"><span>{t('scenesQ', { n })}</span><button ref={split} type="button" class="btn soft" onClick={() => { createFromScript(v); go('board'); }}><Icon n="movie" s={17} />{t('toScenes', { n })}</button><button type="button" class="link" onClick={search}>{t('asOne')}</button></p>}
  </div>;
}
