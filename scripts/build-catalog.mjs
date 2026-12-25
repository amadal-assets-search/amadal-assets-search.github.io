// Builds the local, licensed catalogue from npm packages at build time:
//  - Tabler Icons (MIT), outline and filled
//  - Open Peeps artwork by Pablo Stanley (CC0), composed through react-peeps (MIT)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const Peep = require('react-peeps').default;

const out = new URL('../public/data/', import.meta.url);
mkdirSync(out, { recursive: true });

const attr = o => Object.entries(o).map(([k, v]) => ` ${k}="${String(v).replace(/"/g, '&quot;')}"`).join('');
const body = nodes => nodes.map(([t, a]) => `<${t}${attr(a)}/>`).join('');
const meta = require('@tabler/icons/icons.json');
const nodes = { outline: require('@tabler/icons/tabler-nodes-outline.json'), filled: require('@tabler/icons/tabler-nodes-filled.json') };
const index = [], art = { outline: {}, filled: {} };
for (const [name, m] of Object.entries(meta)) {
  if (m.category === 'Brand' || name.startsWith('brand-')) continue; // logos are trademarks, not stock icons
  let s = 0;
  if (nodes.outline[name]) { s |= 1; art.outline[name] = body(nodes.outline[name]); }
  if (nodes.filled[name]) { s |= 2; art.filled[name] = body(nodes.filled[name]); }
  if (s) index.push([name, m.category || '', [...new Set((m.tags || []).map(String))].join(' '), s]);
}
const save = (n, d) => { const j = JSON.stringify(d); writeFileSync(new URL(n, out), j); return `${n} ${(j.length / 1024).toFixed(0)} KB`; };
console.log(save('icons-index.json', index), '|', save('icons-outline.json', art.outline), '|', save('icons-filled.json', art.filled), `| ${index.length} icons`);

// [title, body, face, hair, facialHair, accessory, extra tags]
const P = [
  ['Traveller walking', 'WalkingWB', 'Smile', 'ShortVolumed', '', '', 'travel walk journey leaving go street arrival'],
  ['Person walking away', 'WalkingBW', 'Calm', 'Afro', '', '', 'travel walk journey street commute'],
  ['Walking with confidence', 'WalkingFilled', 'SmileBig', 'BunCurly', '', 'SunglassWayfarer', 'walk confident success street'],
  ['Relaxed standing pose', 'EasingWB', 'Calm', 'MediumStraight', '', '', 'relax calm wait casual'],
  ['Leaning back, at ease', 'EasingBW', 'Smile', 'Twists', '', '', 'relax calm wait casual'],
  ['Standing with crossed arms', 'CrossedArmsWB', 'Serious', 'ShortCurly', 'FullMedium', '', 'confident boss doubt angry serious'],
  ['Confident founder', 'CrossedArmsBW', 'Driven', 'Bun', '', 'GlassRound', 'business confident leader boss founder'],
  ['Presenter pointing', 'PointingFingerWB', 'Explaining', 'Medium', '', '', 'explain present teach idea show tutorial'],
  ['Speaker making a point', 'PointingFingerBW', 'SmileTeeth', 'GrayShort', 'Handlebars', 'GlassAviator', 'explain present teach idea show tutorial senior'],
  ['Doctor', 'Doc', 'Smile', 'BaldSides', '', 'GlassRound', 'doctor healthcare medical physician clinic medecin'],
  ['Doctor with stethoscope', 'DocStethoscope', 'SmileBig', 'LongBangs', '', '', 'doctor healthcare medical consultation physician stethoscope medecin'],
  ['Healthcare worker in protective clothing', 'DocProtectiveClothe', 'Calm', 'ShortWavy', '', '', 'nurse healthcare medical protection hospital safety'],
  ['Office worker in blazer', 'BlazerWB', 'Smile', 'ShortMessy', '', '', 'business office work corporate suit job'],
  ['Manager in suit', 'BlazerPantsBW', 'Serious', 'FlatTop', '', '', 'business office work corporate suit manager'],
  ['Business owner', 'BlazerPantsWB', 'SmileLol', 'MediumBangs', '', '', 'business office work corporate suit success'],
  ['Consultant in dark blazer', 'BlazerBW', 'Calm', 'GrayMedium', '', 'GlassButterfly', 'business office corporate senior'],
  ['Dancing the robot', 'RoboDanceWB', 'SmileLol', 'Pomp', '', '', 'dance party celebrate fun joy'],
  ['Dance move', 'RoboDanceBW', 'Cheeky', 'TwistsVolumed', '', '', 'dance party celebrate fun joy'],
  ['Hands resting, thinking', 'RestingWB', 'Contempt', 'LongCurly', '', '', 'think wait wonder decision'],
  ['Waiting patiently', 'RestingBW', 'Tired', 'Bald', 'Chin', '', 'wait tired time bored'],
  ['Person in shirt and pants', 'ShirtPantsWB', 'Smile', 'CornRows', '', '', 'person standing casual'],
  ['Friend in polka dots', 'PolkaDots', 'LoveGrin', 'LongAfro', '', '', 'person standing happy love fashion'],
  ['Riding a bike', 'Bike', 'Driven', 'ShortVolumed', '', '', 'bike bicycle ride transport city commute travel sport'],
  ['Wheelchair user', 'WheelChair', 'SmileBig', 'MediumShort', '', '', 'wheelchair accessibility disability inclusion person'],
  ['Sitting cross-legged', 'CrossedLegs', 'EyesClosed', 'Bun', '', '', 'meditation calm sit yoga relax breathe'],
  ['Sitting with one leg up', 'OneLegUpWB', 'Concerned', 'ShortVolumed', '', '', 'sit think worry problem alone'],
  ['Sitting and relaxing', 'HandsBackWB', 'Calm', 'Long', '', 'SunglassClubmaster', 'sit relax holiday rest beach'],
  ['Sitting quietly', 'ClosedLegWB', 'Tired', 'Medium', '', '', 'sit wait tired sad alone'],
  ['Sitting, looking worried', 'ClosedLegBW', 'ConcernedFear', 'ShortCurly', '', '', 'sit worry fear stress anxiety'],
  ['Sitting on the floor', 'MediumWB', 'Smile', 'HatHip', '', '', 'sit casual creative'],
  ['Gamer with controller', 'Gaming', 'Driven', 'ShortMessy', '', '', 'game gaming play controller screen fun'],
  ['Person using a phone', 'Device', 'Smile', 'MediumBangsFilled', '', '', 'phone social media mobile scroll device app telephone'],
  ['Shocked by a phone', 'Device', 'Awe', 'Afro', '', 'GlassRoundThick', 'phone social media mobile shock surprise news'],
  ['Coffee break', 'Coffee', 'SmileTeeth', 'Bun', '', '', 'coffee cafe break drink morning'],
  ['Reading a paper', 'Paper', 'Serious', 'GrayBun', '', 'GlassRound', 'paper document contract bill letter read school exam money'],
  ['Worried about a bill', 'Paper', 'ConcernedFear', 'ShortVolumed', '', '', 'paper document bill debt letter money problem stress rent'],
  ['Explaining with hands', 'Explaining', 'Explaining', 'ShortWavy', 'Goatee', '', 'explain talk teach speak interview podcast'],
  ['Pointing up with an idea', 'PointingUp', 'SmileBig', 'MediumStraight', '', '', 'idea point explain important attention'],
  ['Shrugging, no idea', 'Whatever', 'Suspicious', 'Medium', '', '', 'shrug doubt question unknown confused'],
  ['Arms crossed, annoyed', 'ArmsCrossed', 'Angry', 'FlatTop', '', '', 'angry annoyed doubt conflict'],
  ['Student in hoodie', 'Hoodie', 'Smile', 'Twists', '', '', 'student young school study casual'],
  ['Tired creator in hoodie', 'Hoodie', 'Tired', 'MediumShort', '', 'GlassRound', 'tired burnout creator night work editing'],
  ['Geek with glasses', 'Geek', 'Cheeky', 'ShortCurly', '', 'GlassRoundThick', 'developer computer tech nerd code'],
  ['Woman in dress', 'Dress', 'EatingHappy', 'LongBangs', '', '', 'fashion elegant party food happy'],
  ['Winter jacket', 'FurJacket', 'Calm', 'Beanie', '', '', 'winter cold snow jacket travel'],
  ['Woman with headscarf', 'Sweater', 'Smile', 'Hijab', '', '', 'hijab muslim woman morocco culture family'],
  ['Woman with headscarf explaining', 'Explaining', 'SmileTeeth', 'Hijab', '', '', 'hijab muslim woman teacher explain education morocco'],
  ['Doctor with headscarf', 'DocStethoscope', 'Smile', 'Hijab', '', '', 'hijab muslim doctor healthcare medical consultation morocco medecin'],
  ['Man with turban', 'ButtonShirt', 'Calm', 'Turban', 'Full', '', 'turban man desert culture traditional'],
  ['Elder smiling', 'Turtleneck', 'Smile', 'GrayShort', 'GrayFull', '', 'old senior grandfather family wise'],
  ['Grandmother', 'SweaterDots', 'SmileBig', 'GrayBun', '', 'GlassButterflyOutline', 'old senior grandmother family home'],
  ['In love', 'StripedShirt', 'LoveGrin', 'MediumBangs', '', '', 'love happy heart romance'],
  ['Crying with laughter', 'SportyShirt', 'SmileLol', 'ShortVolumed', '', '', 'laugh funny joy happy'],
  ['Very angry person', 'Shirt', 'VeryAngry', 'Pomp', '', '', 'angry rage conflict stress'],
  ['Furious, facing a problem', 'PoloSweater', 'Rage', 'ShortMessy', '', '', 'angry rage frustration problem'],
  ['Surprised face', 'PocketShirt', 'Awe', 'BunFancy', '', '', 'surprise shock wow reaction'],
  ['Skeptical friend', 'DotJacket', 'Suspicious', 'LongCurly', '', '', 'doubt scam suspicious question'],
  ['Calm with closed eyes', 'ShirtFilled', 'EyesClosed', 'MediumStraight', '', '', 'calm peace pray meditation sleep breathe'],
  ['In a hurry', 'ShirtCoat', 'Hectic', 'ShortVolumed', '', '', 'stress busy time hurry'],
];
const boxUrl = new URL('./peeps-boxes.json', import.meta.url);
const boxes = existsSync(boxUrl) ? JSON.parse(readFileSync(boxUrl)) : {};
const artDir = new URL('../public/art/peeps/', import.meta.url); mkdirSync(artDir, { recursive: true });
const files = {}, peeps = [];
for (const [title, bodyName, face, hair, fh, acc, tags] of P) {
  let html = '';
  const props = { body: bodyName, face, hair, facialHair: fh || 'None', accessory: acc || 'None', strokeColor: '#101513', backgroundColor: '#ffffff' };
  try { html = renderToStaticMarkup(React.createElement(Peep, props)); } catch (e) { console.warn('skip', title, e.message.split('\n')[0]); continue; }
  const svg = html.match(/<svg[\s\S]*<\/svg>/)?.[0]; if (!svg) { console.warn('skip', title, 'no svg'); continue; }
  const id = title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  files[id] = svg;
  const [x, y, w, h] = boxes[id] || [0, 0, 850, 1200];
  writeFileSync(new URL(`${id}.svg`, artDir), svg.replace(/<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">`).replace(/(\d+\.\d)\d+/g, '$1'));
  peeps.push([id, title, tags, w, h]);
}
if (process.argv.includes('--raw')) writeFileSync(new URL('peeps-raw.json', out), JSON.stringify(files));
console.log(`${peeps.length} illustrations`, save('peeps-index.json', peeps));

// Colour pictograms and flags (both MIT), one small file each so that only the ones on screen are fetched. Skin-tone copies are left out.
const emoji = JSON.parse(readFileSync(new URL('../node_modules/@iconify-json/fluent-emoji-flat/icons.json', import.meta.url))), flags = JSON.parse(readFileSync(new URL('../node_modules/@iconify-json/flag/icons.json', import.meta.url)));
const put = (dir, name, body, w, h) => writeFileSync(new URL(`../public/art/${dir}/${name}.svg`, import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`);
for (const d of ['emoji', 'flags']) mkdirSync(new URL(`../public/art/${d}/`, import.meta.url), { recursive: true });
const pics = Object.keys(emoji.icons).filter(n => !/(?:^|-)(?:light|medium|dark)(?:-|$)/.test(n)); pics.forEach(n => put('emoji', n, emoji.icons[n].body, emoji.icons[n].width ?? emoji.width ?? 32, emoji.icons[n].height ?? emoji.height ?? 32));
const names = Object.fromEntries(['en', 'fr', 'ar'].map(l => [l, new Intl.DisplayNames([l], { type: 'region', fallback: 'none' })])), lands = Object.keys(flags.icons).filter(n => /^[a-z]{2}-4x3$/.test(n)).flatMap(n => { const c = n.slice(0, 2), en = (() => { try { return names.en.of(c.toUpperCase()); } catch { return undefined; } })(); if (!en) return []; put('flags', c, flags.icons[n].body, flags.icons[n].width ?? flags.width ?? 640, flags.icons[n].height ?? flags.height ?? 480); return [[c, en, names.fr.of(c.toUpperCase()), names.ar.of(c.toUpperCase())]]; });
console.log(`${pics.length} colour pictograms`, save('emoji-index.json', pics), `${lands.length} flags`, save('flags-index.json', lands), 'fonts', save('fonts-index.json', JSON.parse(readFileSync(new URL('./fonts-index.json', import.meta.url)))));

// The interface uses the same icon set.
const ui = 'home search volume layout-kanban star folder settings keyboard x chevron-left chevron-right chevron-down chevron-up player-play player-pause plus pencil arrow-back-up photo download external-link copy zoom-in eye-off trash device-floppy file-export file-import link sun moon menu-2 bulb movie icons mood-smile wave-sine music sparkles bolt filter check alert-triangle wifi-off scissors repeat adjustments replace columns shield-lock cpu-2 arrow-up-right photo-search world list-details file-zip heart dots user layout-dashboard layout-grid grid-dots brand-github table minus circle-check link-plus info-circle bookmark camera microphone file-text typography brush stack-2 books lock lock-open arrows-split-2 arrow-merge refresh thumb-down map-pin clock player-stop check checks hourglass wand'.split(' ');
const glyphs = {}; for (const n of ui) { if (n === 'brand-github') { glyphs[n] = body(nodes.outline[n]); continue; } if (!art.outline[n]) throw new Error('no icon ' + n); glyphs[n] = art.outline[n]; } glyphs['heart-filled'] = art.filled.heart; glyphs['bookmark-filled'] = art.filled.bookmark;
writeFileSync(new URL('../src/ui/glyphs.json', import.meta.url), JSON.stringify(glyphs));
