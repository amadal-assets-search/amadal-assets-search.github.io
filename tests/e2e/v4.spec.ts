import { expect, mock, test, url } from './fixtures';
import type { Page } from '@playwright/test';

const SCRIPT = 'After 193 days of travel, I came back to Morocco. House prices went up. Time flies.';
const board = async (page: Page, text = SCRIPT) => { await page.goto('/#/board'); await page.locator('.intake textarea').fill(text); await page.locator('.intake .btn').first().click(); await expect(page.locator('.scene').first()).toBeVisible(); };
const titles = (page: Page, n: number) => page.locator('.scene').nth(n).locator('.shot > b').allTextContents();

for (const [w, h] of [[1024, 768], [1440, 900], [1920, 1080]]) test(`results start in the first quarter at ${w}px`, async ({ page, context }) => {
  await mock(context); await page.setViewportSize({ width: w, height: h }); await page.goto(url('Tunisia', 'all', 'auto')); await expect(page.locator('.tile').first()).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(0); expect(await page.locator('.tile').first().evaluate(e => e.getBoundingClientRect().top)).toBeLessThanOrEqual(Math.max(h / 4, 225) + 1);
});
test('Tunisia is asked for as Tunisia, and never as a health topic', async ({ page, context }) => {
  const sent = await mock(context); await page.goto(url('Tunisia', 'all', 'auto')); await expect(page.locator('.tile').first()).toBeVisible();
  const asked = sent.map(decodeURIComponent).join(' '); expect(asked).toMatch(/gsrsearch=Tunisia/); expect(asked).not.toMatch(/blood|newspaper|berber/i);
});
test('a slow answer to an old search never lands in the new one', async ({ page, context }) => {
  await mock(context); await context.route('https://commons.wikimedia.org/**', async r => { if (/oldword/.test(r.request().url())) await new Promise(f => setTimeout(f, 1200)); await r.fallback(); });
  await page.goto(url('oldword', 'image', 'quick')); await page.locator('#q').fill('newword'); await page.keyboard.press('Enter'); await expect(page.locator('.tile').first()).toBeVisible(); await page.waitForTimeout(1600);
  expect((await page.locator('.tile').evaluateAll(l => l.map(e => e.textContent))).join(' ')).not.toContain('oldword');
});
test('no result says so, without unrelated fallbacks', async ({ page, context }) => {
  await mock(context); await context.route(/commons\.wikimedia|openverse/, r => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { results: [], result_count: 0, page_count: 0, query: { pages: [] } } }));
  await page.goto(url('Zubarev Lintok', 'image', 'auto')); await expect(page.locator('.none')).toContainText('Zubarev Lintok'); await expect(page.locator('.tile')).toHaveCount(0);
});
test('the selection survives a new search and the dock never covers the last row', async ({ page, context }) => {
  await mock(context); await page.goto(url('Tunisia', 'image', 'quick')); await expect(page.locator('.dock')).toHaveCount(0); await page.locator('.tile').first().hover(); await page.locator('.pick-one').first().click();
  await page.locator('#q').fill('clock'); await page.keyboard.press('Enter'); await expect(page.locator('.tile').first()).toBeVisible(); await expect(page.locator('.dock')).toContainText('1');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(300); const gap = await page.evaluate(() => document.querySelector('.dock')!.getBoundingClientRect().top - Math.max(...[...document.querySelectorAll('.tile')].map(e => e.getBoundingClientRect().bottom))); expect(gap).toBeGreaterThanOrEqual(0);
});
test('one shot is swapped, and its neighbours and locked scenes stay as they were', async ({ page, context }) => {
  // Every query gets files of its own, as on the real site.
  await mock(context); const ids = new Map<string, number>(); await context.route('https://commons.wikimedia.org/**', async r => { const q = new URL(r.request().url()).searchParams.get('gsrsearch')!; if (!ids.has(q)) ids.set(q, ids.size + 1); const n = ids.get(q)! * 100; await r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { query: { pages: [1, 2, 3, 4, 5].map(i => ({ pageid: n + i, title: `File:${q.split(' filetype')[0]} ${i}.png`, index: i, videoinfo: [{ url: `https://upload.wikimedia.org/${n + i}.png`, thumburl: `https://upload.wikimedia.org/${n + i}.png`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${n + i}`, width: 800, height: 600, mime: 'image/png', extmetadata: { LicenseShortName: { value: 'CC0' } } }] })) } } }); }); await board(page); await page.locator('.scene').nth(1).getByRole('button', { name: 'Lock' }).click(); await page.getByRole('button', { name: /Suggest for every scene/ }).click();
  await expect(page.locator('.scene').nth(0).locator('.shot').first()).toBeVisible(); await expect(page.locator('.scene').last().locator('.shot').first()).toBeVisible(); await expect(page.locator('.scene').nth(1).locator('.shot')).toHaveCount(0); await expect(page.getByRole('button', { name: /Suggest for every scene/ })).toBeVisible();
  const first = await titles(page, 0), last = await titles(page, await page.locator('.scene').count() - 1);
  await page.locator('.scene').nth(0).getByRole('button', { name: 'Swap', exact: false }).first().click(); await expect.poll(() => titles(page, 0)).not.toEqual(first); expect(await titles(page, await page.locator('.scene').count() - 1)).toEqual(last);
  await page.getByRole('button', { name: 'Undo' }).first().click(); await expect.poll(() => titles(page, 0)).toEqual(first);
});
test('split, merge and undo from the board', async ({ page, context }) => {
  await mock(context); await board(page); const n = await page.locator('.scene').count(); await page.locator('.scene').first().getByRole('button', { name: /split/i }).click(); await expect(page.locator('.scene')).toHaveCount(n + 1); await page.locator('.scene').first().getByRole('button', { name: /merge/i }).click(); await expect(page.locator('.scene')).toHaveCount(n);
});
test('Paste script opens the board ready for text', async ({ page, context }) => { await mock(context); await page.goto('/'); await page.getByRole('button', { name: 'Paste script' }).click(); await expect(page.locator('.intake textarea')).toBeFocused(); });
test('fonts are found by name and only the font file is requested', async ({ page, context }) => { const sent = await mock(context); await page.goto(url('Amiri', 'font', 'auto')); await expect(page.locator('.tile').first()).toBeVisible(); expect(sent.filter(u => !u.startsWith('https://fonts.gstatic.com/'))).toEqual([]); });
test('reduced motion stops the search rim', async ({ page, context }) => { await mock(context); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.goto('/'); await page.locator('#q').fill('Tunisia'); await page.keyboard.press('Enter'); await expect(page.locator('.tile').first()).toBeVisible(); expect(await page.evaluate(() => document.getAnimations().filter(a => (a.effect?.getComputedTiming().duration as number) > 50).length)).toBe(0); });
test('light by default, own name in the title', async ({ page, context }) => { await mock(context); await page.goto('/'); await expect(page).toHaveTitle(/Amadal Creative/); await expect(page.locator('html')).toHaveAttribute('data-theme', 'light'); });
test('the library finds files by name and reads nothing out', async ({ page, context }) => {
  const sent = await mock(context); await page.goto('/#/library'); const [c] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose files' }).click()]);
  await c.setFiles([{ name: 'mosque by the sea.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==', 'base64') }, { name: 'IMG_2.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==', 'base64') }]);
  await expect(page.locator('.tile')).toHaveCount(2); await page.locator('#q').fill('مسجد بجانب البحر'); await page.keyboard.press('Enter'); await expect(page.locator('.tile')).toHaveCount(1); await page.waitForTimeout(700); expect(sent).toEqual([]);
  await page.getByRole('button', { name: 'Discover' }).first().click(); await expect.poll(() => sent.length).toBeGreaterThan(0);
});
test('Internet Archive is asked for titled, licensed files only', async ({ page, context }) => { const sent = await mock(context); await page.goto(url('Tunisia', 'video', 'auto')); await expect(page.locator('.tile').first()).toBeVisible(); const q = new URL(sent.find(u => u.startsWith('https://archive.org/'))!).searchParams.get('q')!; expect(q).toContain('title:"Tunisia"'); expect(q).toContain('licenseurl:*'); expect(q).not.toContain('subject:'); });
test('a drone search answered only by army briefings asks wider and says so', async ({ page, context }) => {
  const sent = await mock(context); await context.route('https://commons.wikimedia.org/**', async r => {
    const s = new URL(r.request().url()).searchParams.get('gsrsearch') ?? ''; sent.push(s); const title = s.startsWith('Agadir drone') ? 'Inaugural drone academics during African Lion 26 in Agadir' : s.startsWith('Morocco drone') ? 'Morocco Swim Trek Drone' : s.startsWith('Agadir filetype') ? "Carnaval d'Agadir 2024" : '';
    await r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: title ? { query: { pages: [{ pageid: title.length, title: `File:${title}.webm`, index: 1, videoinfo: [{ url: 'https://upload.wikimedia.org/t.webm', descriptionurl: 'https://commons.wikimedia.org/wiki/' + title.length, mime: 'video/webm', thumburl: 'https://upload.wikimedia.org/t.png', extmetadata: {} }] }] } } : {} });
  });
  await page.goto(url('Agadir drone', 'video', 'auto')); await expect(page.locator('.tile')).toHaveCount(2); await expect(page.locator('.tile .open[aria-label*="Swim Trek"]')).toHaveCount(1);
  await expect(page.getByText('Set aside, about something else: 1.')).toBeVisible(); await page.locator('.srcnote > button').click(); await expect(page.locator('.srcnote .pop')).toContainText('Morocco drone'); expect(sent.filter(s => / filetype:video/.test(s)).sort()).toEqual(['Agadir aerial filetype:video', 'Agadir drone filetype:video', 'Agadir filetype:video', 'Morocco drone filetype:video']);
});
