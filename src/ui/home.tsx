import { keepRecent, lang, mode, favorites, recent } from '../lib/prefs';
import { num, t } from '../lib/i18n';
import { projects, select } from '../board';
import { peepUrl } from '../providers/peeps';
import { go } from './nav';
import { ModeSeg, SearchBox } from './searchbox';
import { Icon } from './bits';

const TRY = { ar: ['بعد 193 يوم من السفر رجعت للمغرب', 'ضياع الوقت', 'أكادير بالدرون', 'معنديش باش نخلص'], fr: ['Consultation chez le médecin', 'Le loyer augmente chaque année', 'Coucher de soleil à Agadir', 'Je repars de zéro'], en: ['Morocco drone', 'I came back home after 193 days', 'time flies', 'opening a small shop'] };
const CAST = ['traveller-walking', 'doctor-with-headscarf', 'presenter-pointing', 'riding-a-bike', 'office-worker-in-blazer', 'dancing-the-robot', 'sitting-quietly', 'walking-with-confidence', 'wheelchair-user', 'friend-in-polka-dots', 'speaker-making-a-point', 'sitting-and-relaxing'];
export const Home = () => <main id="main" class="home">
  <div class="stage">
    <h1>{t('tagline')}</h1>
    <div class="crop"><SearchBox big /></div>
    <div class="under"><ModeSeg /><span>{mode.value === 'smart' ? t('smartHint') : t('quickHint')}</span></div>
    <div class="tries"><span>{t('tryThese')}</span>{TRY[lang.value].map(q => <button type="button" class="chip" onClick={() => go('search', { q, tab: 'all' })}>{q}</button>)}</div>
    {(keepRecent.value && recent.value.length > 0 || favorites.value.length > 0 || projects.value.length > 0) && <div class="mine">
      {keepRecent.value && recent.value.length > 0 && <section><h2>{t('recent')}</h2>{recent.value.slice(0, 5).map(q => <button type="button" class="line" dir="auto" onClick={() => go('search', { q })}><Icon n="search" s={16} />{q}</button>)}</section>}
      {projects.value.length > 0 && <section><h2>{t('board')}</h2>{projects.value.slice(0, 4).map(p => <button type="button" class="line" onClick={() => { select(p.id); go('board'); }}><Icon n="layout-kanban" s={16} /><span dir="auto">{p.name}</span><small>{num(p.scenes.length)}</small></button>)}</section>}
      {favorites.value.length > 0 && <section><h2>{t('favorites')}</h2><button type="button" class="line" onClick={() => go('favorites')}><Icon n="star" s={16} />{t('favorites')}<small>{num(favorites.value.length)}</small></button></section>}
    </div>}
  </div>
  <div class="cast" aria-hidden="true">{CAST.map(c => <img src={peepUrl(c)} alt="" loading="lazy" class={/bike|wheel|sitting/.test(c) ? 'low' : ''} />)}</div>
</main>;
