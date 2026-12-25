import { useEffect, useRef, useState } from 'preact/hooks';
import { useSignalEffect } from '@preact/signals';
import { mode } from '../lib/prefs';
import * as e from '../engine';
import { t } from '../lib/i18n';
import { fileLook } from '../lib/perceptual';
import { createFromScript, voice } from '../board';
import { go, intaking } from './nav';
import { IconBtn, Icon, Seg, toast } from './bits';

export async function setReference(f?: File | null) {
  if (!f || !f.type.startsWith('image/')) return;
  try { const look = await fileLook(f); if (e.reference.value) URL.revokeObjectURL(e.reference.value.url); e.reference.value = { name: f.name, url: URL.createObjectURL(f), look, file: f }; go('search'); } catch { toast(t('mediaFail')); }
}
export const voiceOver = (f: File) => { voice.value = f; intaking.value = true; go('board'); };
type Mode = typeof mode.value;
const choose = (m: Mode) => { mode.value = m; if (location.hash.startsWith('#/search') && e.query.value.trim()) go('search'); };
export const ModeSeg = () => <Seg label={t('mode')} value={mode.value} options={[['auto', t('auto')], ['quick', t('quick')], ['smart', t('smart')]]} onChange={choose} />;

export function SearchBox({ big }: { big?: boolean }) {
  const [v, set] = useState(e.query.peek()), [ask, setAsk] = useState(false), el = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), audio = useRef<HTMLInputElement>(null), [sent, setSent] = useState(false), split = useRef<HTMLButtonElement>(null), n = e.scenesIn(v);
  useSignalEffect(() => { set(e.query.value); });
  const fit = () => { const x = el.current; if (!x) return; x.style.height = 'auto'; x.style.height = Math.min(x.scrollHeight, big ? 260 : document.activeElement === x ? 170 : 34) + 'px'; };
  useEffect(fit, [v]);
  useEffect(() => { if (ask) split.current?.focus(); }, [ask]);
  const search = () => { setAsk(false); setSent(true); go('search', { q: v.trim().replace(/\s+/g, ' '), tab: big ? 'all' : e.tab.value }); if (!big) el.current?.blur(); };
  // A whole script is never searched or split without asking first.
  const submit = () => { if (!v.trim()) { el.current?.focus(); return; } if (n > 2 && v.trim().replace(/\s+/g, ' ') !== e.query.value) return setAsk(true); search(); };
  return <div class={'findwrap' + (big ? ' big' : '')}><div class="findline"><form class={'find' + (sent ? ' sent' : '')} role="search" onSubmit={x => { x.preventDefault(); submit(); }} onAnimationEnd={() => setSent(false)}
    onDragOver={x => x.preventDefault()} onDrop={x => { x.preventDefault(); const f = x.dataTransfer?.files[0]; if (f) f.type.startsWith('audio/') ? voiceOver(f) : setReference(f); }}>
    <span class="ib go" aria-hidden="true"><Icon n="search" s={big ? 26 : 22} /></span>
    <textarea id="q" ref={el} dir="auto" rows={1} value={v} placeholder={innerWidth < 560 ? t('homeHintS') : t('homeHint')} aria-label={t('homeHint')} enterkeyhint="search" autocomplete="off" spellcheck={false}
      onInput={x => { set(x.currentTarget.value); setAsk(false); }} onFocus={fit} onBlur={fit} onPaste={x => { const f = [...(x.clipboardData?.files ?? [])][0]; if (f) { x.preventDefault(); setReference(f); } }}
      onKeyDown={x => { if (x.key === 'Enter' && !x.shiftKey && !x.isComposing) { x.preventDefault(); submit(); } }} />
    {v && <IconBtn n="x" label={t('clearText')} onClick={() => { set(''); el.current?.focus(); }} />}
    <IconBtn n="camera" label={t('refImage')} onClick={() => file.current?.click()} /><i class="vr" /><IconBtn n="microphone" label={t('voiceBtn')} onClick={() => audio.current?.click()} />
    <input ref={file} type="file" accept="image/*" hidden onChange={x => { setReference(x.currentTarget.files?.[0]); x.currentTarget.value = ''; }} />
    <input ref={audio} type="file" accept="audio/*,video/mp4,video/webm" hidden onChange={x => { const f = x.currentTarget.files?.[0]; x.currentTarget.value = ''; if (f) voiceOver(f); }} />
    <button class="btn submit">{t('search')}</button>
  </form><button type="button" class="btn script" aria-label={t('pasteBtn')} onClick={() => { intaking.value = true; go('board'); }}><Icon n="file-text" /><span>{t('pasteBtn')}</span></button></div>
    {n > 1 && (ask || v.trim().replace(/\s+/g, ' ') !== e.query.value) && <p class="scenesq" role="status"><span>{t('scenesQ', { n })}</span><button ref={split} type="button" class="btn soft" onClick={() => { createFromScript(v); go('board'); }}><Icon n="movie" s={17} />{t('toScenes', { n })}</button><button type="button" class="link" onClick={search}>{t('asOne')}</button></p>}
  </div>;
}
