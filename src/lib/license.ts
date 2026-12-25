import type { Asset, Rights } from '../types';
export const LICENSES: Record<string, { name: string; url?: string; credit: boolean; nc?: boolean; nd?: boolean; sa?: boolean; client: boolean }> = {
  cc0: { name: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/', credit: false, client: true },
  pdm: { name: 'Public Domain Mark', url: 'https://creativecommons.org/publicdomain/mark/1.0/', credit: false, client: true },
  by: { name: 'CC BY', url: 'https://creativecommons.org/licenses/by/4.0/', credit: true, client: true },
  'by-sa': { name: 'CC BY-SA', url: 'https://creativecommons.org/licenses/by-sa/4.0/', credit: true, sa: true, client: false },
  'by-nc': { name: 'CC BY-NC', url: 'https://creativecommons.org/licenses/by-nc/4.0/', credit: true, nc: true, client: false },
  'by-nd': { name: 'CC BY-ND', url: 'https://creativecommons.org/licenses/by-nd/4.0/', credit: true, nd: true, client: false },
  'by-nc-sa': { name: 'CC BY-NC-SA', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', credit: true, nc: true, sa: true, client: false },
  'by-nc-nd': { name: 'CC BY-NC-ND', url: 'https://creativecommons.org/licenses/by-nc-nd/4.0/', credit: true, nc: true, nd: true, client: false },
  mit: { name: 'MIT', url: 'https://opensource.org/license/mit', credit: false, client: true },
  ofl: { name: 'SIL Open Font License', url: 'https://openfontlicense.org', credit: false, client: true },
  apache: { name: 'Apache License 2.0', url: 'https://www.apache.org/licenses/LICENSE-2.0', credit: false, client: true },
  ufl: { name: 'Ubuntu Font Licence', url: 'https://ubuntu.com/legal/font-licence', credit: false, client: true },
  pixabay: { name: 'Pixabay Content License', url: 'https://pixabay.com/service/license-summary/', credit: false, client: false },
  local: { name: '', credit: false, client: true },
  unknown: { name: '', credit: true, client: false },
};
export const lic = (a: Asset) => LICENSES[a.license] ?? LICENSES.unknown;
export const licName = (a: Asset) => [lic(a).name || a.license, a.licenseVersion && !['mit', 'pixabay', 'local'].includes(a.license) ? a.licenseVersion : ''].join(' ').trim();
/** Conservative default for paid client work: public domain, CC BY with credit, and the bundled MIT icons. */
export const clientSafe = (a: Asset) => lic(a).client;

const GROUP: Record<Exclude<Rights, ''>, (a: Asset) => boolean> = {
  free: a => a.license in LICENSES && !lic(a).nc && !lic(a).nd && a.license !== 'unknown', client: clientSafe, cc0: a => ['cc0', 'pdm'].includes(a.license), by: a => ['cc0', 'pdm', 'mit', 'by'].includes(a.license),
  sa: a => a.license === 'by-sa', nc: a => !!lic(a).nc, unknown: a => a.license === 'unknown' || !(a.license in LICENSES),
};
export const hasRights = (a: Asset, r: Rights) => !r || a.license === 'local' || GROUP[r](a);

export function credit(a: Asset): string {
  if (a.license === 'local') return `${a.title} (local file)`;
  const who = a.creator ? ` by ${a.creator}` : '', from = a.page ? `, ${a.page}` : '', l = licName(a), lu = a.licenseUrl ?? lic(a).url;
  return `“${a.title}”${who}${from}, ${l}${lu ? ` (${lu})` : ''}`;
}
/** "CC BY-SA 4.0", "Public domain", "CC0" → our short code and version. */
export function parseLicense(s = ''): { license: string; version?: string } {
  const t = s.toLowerCase(), v = /(\d\.\d)/.exec(t)?.[1];
  if (/cc0|cc-zero/.test(t)) return { license: 'cc0' };
  if (/public domain|^pd\b|pdm/.test(t)) return { license: 'pdm' };
  const m = /by(?:-(nc|sa|nd))?(?:-(sa|nd))?/.exec(t.replace(/\s+/g, '-'));
  if (m && /cc|creative/.test(t)) return { license: ['by', m[1], m[2]].filter(Boolean).join('-'), version: v };
  return { license: 'unknown' };
}
