import { favorites, keepRecent, lang, recent } from '../lib/prefs';
import { num, t } from '../lib/i18n';
import { projects, select } from '../board';
import { go } from './nav';
import { SearchBox } from './searchbox';
import { Icon } from './bits';

const TRY = { ar: ['تونس', 'أكادير بالدرون', 'طار ليا الوقت', 'مسجد بجانب البحر'], fr: ['Tunisie', 'Agadir drone', 'Le loyer augmente chaque année', 'Coucher de soleil à la mer'], en: ['Tunisia', 'Agadir drone', 'Hassan II Mosque', 'time flies'] };
const Tagline = () => { const s = t('tagline'); return <h1>{s.slice(0, -1)}<i>{s.slice(-1)}</i></h1>; };
export const Home = () => <main id="main" class="home">
  <Tagline />
  <SearchBox big />
  <p class="tries"><span>{t('tryThese')}</span>{TRY[lang.value].map(q => <button type="button" key={q} dir="auto" onClick={() => go('search', { q, tab: 'all' })}>{q}</button>)}</p>
  <div class="thread" aria-hidden="true" />
  {(keepRecent.value && recent.value.length > 0 || favorites.value.length > 0 || projects.value.length > 0) && <div class="mine">
    {projects.value.length > 0 && <section><h2>{t('board')}</h2>{projects.value.slice(0, 4).map(p => <button type="button" class="line" key={p.id} onClick={() => { select(p.id); go('board'); }}><Icon n="movie" s={17} /><span dir="auto">{p.name}</span><small>{num(p.scenes.length)}</small></button>)}</section>}
    {favorites.value.length > 0 && <section><h2>{t('favorites')}</h2><button type="button" class="strip" aria-label={`${t('favorites')} ${num(favorites.value.length)}`} onClick={() => go('favorites')}>{favorites.value.filter(a => a.thumb).slice(0, 4).map(a => <img key={a.id} src={a.thumb} alt="" loading="lazy" />)}<small>{num(favorites.value.length)}</small></button></section>}
    {keepRecent.value && recent.value.length > 0 && <section><h2>{t('recent')}</h2>{recent.value.slice(0, 4).map(q => <button type="button" class="line" key={q} dir="auto" onClick={() => go('search', { q })}><Icon n="search" s={16} />{q}</button>)}</section>}
  </div>}
</main>;
