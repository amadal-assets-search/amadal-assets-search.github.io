import { test as base, type BrowserContext } from '@playwright/test';
/** Provider answers for tests only. Nothing here is part of the site. */
const PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==', 'base64');
export function wav(seconds = 2) { const sr = 8000, n = sr * seconds, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 6) * 9000 * (i / n), 44 + i * 2); return b; }
const cors = { 'access-control-allow-origin': '*' };
export interface Net { sent: string[]; openverse: (r: { fulfill: (o: object) => Promise<void> }) => Promise<void>; }
export async function mock(ctx: BrowserContext, o: { openverse?: number; commons?: number; media?: number } = {}) {
  const sent: string[] = [];
  await ctx.route(/^https:\/\//, async r => {
    const u = new URL(r.request().url()); if (u.host.endsWith('.workers.dev')) return r.fulfill({ headers: cors, json: { ok: true, providers: [] } }); if (!/\/(images|audio)\/.+\/(thumb|waveform)/.test(u.pathname) && !/upload|flickr/.test(u.host)) sent.push(u.href);
    if (u.host === 'api.openverse.org') {
      if (o.openverse) return r.fulfill({ status: o.openverse, headers: cors, json: {} }); if (/waveform/.test(u.pathname)) return r.fulfill({ headers: cors, json: { points: [.1, .5, .9, .3] } }); if (/thumb/.test(u.pathname)) return r.fulfill({ body: PX, contentType: 'image/png' });
      const q = u.searchParams.get('q')!, audio = u.pathname.includes('/audio/'); return r.fulfill({ headers: cors, json: { result_count: 2, page_count: 1, results: [1, 2].map(i => ({ id: `${audio ? 'a' : 'i'}${i}`, title: `${q} photo ${i}`, creator: 'Test Author', url: audio ? 'https://upload.wikimedia.org/t.wav' : 'https://live.staticflickr.com/t.png', foreign_landing_url: `https://example.org/${audio ? 'a' : 'i'}/${i}`, license: 'by', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/', source: 'flickr', tags: [{ name: q }], width: 1600, height: 900, filetype: 'png', duration: 2000 })) } });
    }
    if (u.host === 'archive.org') return r.fulfill({ headers: cors, json: { response: { numFound: 0, start: 0, docs: [] } } });
    if (u.host === 'commons.wikimedia.org') {
      if (o.commons) return r.fulfill({ status: o.commons, headers: { ...cors, 'retry-after': '30', 'access-control-expose-headers': 'retry-after' }, json: {} });
      const s = u.searchParams.get('gsrsearch')!, audio = s.includes('audio'), vid = s.includes('video'); return r.fulfill({ headers: cors, json: { query: { searchinfo: { totalhits: 3 }, pages: [1, 2, 3].map(i => ({ pageid: i + (audio ? 10 : vid ? 20 : 30), title: `File:${s.split(' filetype')[0]} ${i}.${audio ? 'wav' : vid ? 'webm' : 'png'}`, index: i, videoinfo: [{ url: `https://upload.wikimedia.org/t.${audio ? 'wav' : vid ? 'webm' : 'png'}`, descriptionurl: `https://commons.wikimedia.org/wiki/${audio ? 'a' : vid ? 'v' : 'i'}${i}`, width: 1280, height: 720, duration: 2, size: 32044, mime: audio ? 'audio/wav' : vid ? 'video/webm' : 'image/png', thumburl: audio ? undefined : 'https://upload.wikimedia.org/thumb.png', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a href="javascript:alert(1)">Ann</a>' } } }] })) } } });
    }
    if (o.media) return r.fulfill({ status: o.media, headers: cors, body: '' });
    if (/\.wav$/.test(u.pathname)) return r.fulfill({ headers: cors, body: wav(), contentType: 'audio/wav' }); if (/\.(png|jpg)$/.test(u.pathname)) return r.fulfill({ headers: cors, body: PX, contentType: 'image/png' });
    return r.abort();
  });
  return sent;
}
export const url = (q: string, tab = 'all', mode = 'smart') => `/#/search?q=${encodeURIComponent(q)}&tab=${tab}&mode=${mode}`;
/** Fails any test in which the page throws or logs an unexpected error. */
export const test = base.extend<{ watch: void }>({ watch: [async ({ context }, use) => { const errs: string[] = []; context.on('weberror', e => errs.push(e.error().message)); context.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|CORS/.test(m.text())) errs.push(m.text()); }); await use(); if (errs.length) throw new Error('page errors: ' + errs.join(' | ')); }, { auto: true }] });
export { expect } from '@playwright/test';
