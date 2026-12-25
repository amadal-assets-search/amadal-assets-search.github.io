import { useEffect, useState } from 'preact/hooks';
import { localOnly, personal } from '../lib/prefs';
import { t } from '../lib/i18n';
import * as e from '../engine';
import { normalize } from '../nlp/normalize';
import type { Chip, Lens } from '../types';
import { isShareable, shareLink } from './nav';
import { copy, Icon, IconBtn, Seg, toast } from './bits';
import { StylePick } from './results';

const LENSES: Lens[] = ['literal', 'similar', 'emotional', 'metaphor'];
const put = (c: Chip, n: Partial<Chip>) => e.setChips(e.chips.value.map(x => x.key === c.key ? { ...x, ...n } : x));

/** Renaming, keeping out and removing one suggestion. Also asks what an unknown word means. */
function Edit({ c, close }: { c: Chip; close: () => void }) {
  const [v, set] = useState(c.query), [keep, setKeep] = useState(false);
  return <form class="sugedit" onSubmit={ev => {
    ev.preventDefault(); const q = v.trim(); if (!q) return; close();
    if (keep && c.unknown && c.why) personal.value = { ...personal.value, [normalize(c.why.split(' ')[0])]: q };
    if (q === c.query && c.active) return;
    put(c, { key: c.key === 'new' ? 'own:' + q : c.key, query: q, label: q, active: true, unknown: false, excluded: false, negated: false, icons: undefined, sfx: undefined, music: undefined, motion: undefined, photo: undefined, drawing: undefined, alts: undefined });
  }} onKeyDown={ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } }}>
    {c.unknown && c.label && <span class="ask">{t('unknownAsk', { x: c.label })}</span>}
    <input value={v} dir="auto" autoFocus onInput={ev => set(ev.currentTarget.value)} aria-label={t('edit')} />
    <button class="btn"><Icon n="check" s={17} />{t('search')}</button>
    {!c.unknown && <><button type="button" class="link" onClick={() => { close(); put(c, { active: false, negated: true, excluded: true }); }}><Icon n="eye-off" s={16} />{t('keepOut')}</button>
      <button type="button" class="link" onClick={() => { close(); e.setChips(e.chips.value.filter(x => x.key !== c.key)); }}><Icon n="x" s={16} />{t('remove')}</button></>}
    {c.unknown && c.why && <label class="tick"><input type="checkbox" checked={keep} onChange={ev => setKeep(ev.currentTarget.checked)} />{t('remember')}</label>}
    <IconBtn n="chevron-up" label={t('close')} onClick={() => { if (c.key === 'new') e.chips.value = e.chips.value.filter(x => x.key !== 'new'); close(); }} />
  </form>;
}
function Suggestion({ c, edit }: { c: Chip; edit: () => void }) {
  if (c.negated) return <span class="sug out"><s title={t('from', { x: c.why })}>{c.label}</s><small>{t('avoided')}</small>{c.excluded && <button type="button" class="link" onClick={() => put(c, { active: true, negated: false, excluded: false })}>{t('putBack')}</button>}</span>;
  return <span class={'sug' + (c.active ? ' on' : '')}>
    <button type="button" aria-pressed={c.active} title={`${t('from', { x: c.why })} → ${c.query}`} onClick={() => put(c, { active: !c.active })}>{c.active && <Icon n="check" s={14} />}{c.label}</button>
    {c.active && <button type="button" class="dots" aria-label={`${t('edit')}: ${c.label}`} title={t('edit')} onClick={edit}><Icon n="pencil" s={14} /></button>}
  </span>;
}
export function Ideas() {
  const all = e.chips.value, sent = e.outbound.value, [lens, setLens] = useState<Lens>('literal'), [at, setAt] = useState(''), [how, setHow] = useState(false), has = LENSES.filter(l => all.some(c => c.lens === l && !c.negated)), quiet = localOnly.value || !sent.length;
  useEffect(() => { setLens('literal'); setAt(''); }, [e.currentPlan.value]);
  const ask = all.find(c => c.unknown), editing = all.find(c => c.key === at) ?? ask, on = all.filter(c => c.active || c.negated), offered = all.filter(c => !c.active && !c.negated && !c.unknown && c.lens === lens), line = [...on, ...offered.slice(0, Math.max(3, 7 - on.length))], pl = e.currentPlan.value;
  if (!e.query.value.trim() && !all.length) return null;
  // With few ideas on the line, other ways to show the same one are offered too.
  const used = new Set([...all.map(c => c.query), ...sent].map(q => normalize(q))), extra = [...new Set(all.filter(c => c.active && !c.negated).flatMap(c => [...(c.photo ?? []), ...(c.alts ?? [])]))].filter(q => !used.has(normalize(q))).slice(0, Math.max(0, 4 - line.length));
  const add = (q: string) => e.setChips([...all, { key: 'own:' + q, label: q[0].toUpperCase() + q.slice(1), query: q, lens: 'literal', why: q, active: true }]);
  const words = [...new Set(all.filter(c => c.active && !c.negated).map(c => c.query))].slice(0, 2).join(' ') || (isShareable(e.query.value) ? e.query.value : '');
  return <section class="ideas" aria-label={t('ideas')}>
    <div class="line1">{line.map(c => <Suggestion key={c.key} c={c} edit={() => setAt(c.key)} />)}
      {extra.map(q => <span class="sug" key={q}><button type="button" aria-pressed={false} onClick={() => add(q)}>{q[0].toUpperCase() + q.slice(1)}</button></span>)}
      <span class="sug"><button type="button" onClick={() => { e.chips.value = [...all.filter(c => c.key !== 'new'), { key: 'new', label: '', query: '', why: '', lens: 'literal', active: false, unknown: true }]; setAt('new'); }}><Icon n="plus" s={14} />{t('addKeyword')}</button></span>
      {e.undoStack.value.length > 0 && <span class="sug"><button type="button" onClick={e.undoChips}><Icon n="arrow-back-up" s={14} />{t('undo')}</button></span>}
      <span class="sug"><button type="button" class="howb" aria-expanded={how} aria-label={t('how')} title={t('how')} onClick={() => setHow(!how)}><Icon n="info-circle" s={17} /></button></span></div>
    {editing && <Edit key={editing.key} c={editing} close={() => setAt('')} />}
    {e.isArabicQuick.value && <p class="hint"><Icon n="bulb" s={16} />{t('arabicQuick')}</p>}
    {how && <div class="how">
      <p>{e.mode.value === 'smart' ? t('readSmart') : t('readQuick')}{pl?.places.length ? <> · {t('place')}: <bdi>{pl.places.join(', ')}</bdi></> : null}</p>
      <p class="sent">{quiet ? t('nothingSent') : <>{t('sent')}: {sent.map(s => <code key={s}><bdi>{s}</bdi></code>)}</>}</p>
      <div class="lens">{has.length > 1 && <div><span>{t('lenses')}</span><Seg label={t('lenses')} value={lens} options={has.map(l => [l, t(l)])} onChange={setLens} /></div>}<StylePick />
        {words && isShareable(words) && <button type="button" class="link" title={t('linkNote')} onClick={async () => toast(await copy(shareLink(words)) ? t('linkNote') : t('copyFail'))}><Icon n="link" s={16} />{t('linkCopy')}</button>}</div>
    </div>}
  </section>;
}
