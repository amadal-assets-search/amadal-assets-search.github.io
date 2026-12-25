import { favorites, keepRecent, lang, recent } from '../lib/prefs';
import { num, t } from '../lib/i18n';
import { projects, select } from '../board';
import { go } from './nav';
import { SearchBox } from './searchbox';
import { Icon } from './bits';

const TRY = { ar: ['بعد 193 يوم من السفر رجعت للمغرب', 'ضياع الوقت', 'أكادير بالدرون', 'معنديش باش نخلص'], fr: ['Consultation chez le médecin', 'Le loyer augmente chaque année', 'Coucher de soleil à Agadir', 'Je repars de zéro'], en: ['Morocco drone', 'I came back home after 193 days', 'time flies', 'opening a small shop'] };
export const Home = () => <main id="main" class="home">
  <h1 class="sr">{t('tagline')}</h1>
  <SearchBox big />
  <p class="tries"><span>{t('tryThese')}</span>{TRY[lang.value].map(q => <button type="button" key={q} onClick={() => go('search', { q, tab: 'all' })}>{q}</button>)}</p>
  <p class="shortcuts"><button type="button" class="link quiet" onClick={() => go('search', { tab: 'sfx' })}><Icon n="wave-sine" s={18} />{t('audioLink')}</button><button type="button" class="link quiet" onClick={() => go('search', { tab: 'local' })}><Icon n="folder" s={18} />{t('localLink')}</button></p>
  {(keepRecent.value && recent.value.length > 0 || favorites.value.length > 0 || projects.value.length > 0) && <div class="mine">
    {projects.value.length > 0 && <section><h2>{t('board')}</h2>{projects.value.slice(0, 4).map(p => <button type="button" class="line" key={p.id} onClick={() => { select(p.id); go('board'); }}><Icon n="movie" s={17} /><span dir="auto">{p.name}</span><small>{num(p.scenes.length)}</small></button>)}</section>}
    {favorites.value.length > 0 && <section><h2>{t('favorites')}</h2><button type="button" class="strip" aria-label={`${t('favorites')} ${num(favorites.value.length)}`} onClick={() => go('favorites')}>{favorites.value.filter(a => a.thumb).slice(0, 4).map(a => <img key={a.id} src={a.thumb} alt="" loading="lazy" />)}<small>{num(favorites.value.length)}</small></button></section>}
    {keepRecent.value && recent.value.length > 0 && <section><h2>{t('recent')}</h2>{recent.value.slice(0, 4).map(q => <button type="button" class="line" key={q} dir="auto" onClick={() => go('search', { q })}><Icon n="search" s={16} />{q}</button>)}</section>}
  </div>}
</main>;
