// End-to-end checks of the built extension in real Chromium: service worker, popup, side panel, content script,
// CLD3 WebAssembly under the extension security policy, CSS highlights, live updates, pdf.js worker and the exports.
// Run: npm run e2e  (report: npm run e2e:report)
import fs from 'fs';
import { test, expect, runCheck, setLang, chips, rows, BASE } from './fixtures.mjs';

test.describe('popup on a web page', () => {
  test('popup opens with the version from the manifest and no errors', async ({ ext, openPopup }) => {
    const pop = await openPopup('de.html');
    await expect(pop.locator('#scan')).toBeEnabled();
    const version = await ext.sw.evaluate(() => chrome.runtime.getManifest().version);
    const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    expect(version, 'manifest.json and package.json versions match').toBe(pkg.version);
  });

  test('German page: real German is kept, English leftovers are flagged', async ({ openSite, openPopup }) => {
    const page = await openSite('de.html');
    const pop = await openPopup('de.html');
    await runCheck(pop);
    await expect(pop.locator('#result')).toBeVisible();
    expect(await pop.innerText('#status')).toBe('');
    expect((await chips(pop))[0], '"auto" resolves to the page language').toContain('German');
    expect((await chips(pop)).join(' | '), 'all three models active (CLD3 WebAssembly loads)').toContain('3 models');

    const r = (await rows(pop)).join(' ');
    for (const ok of ['Erstellen und verwalten', 'Verwalten Sie Szenarien', 'Anfrage zu Versand', 'Beschwerde über', 'Umgang mit Preiswiderstand', 'Admin Playground', 'Bewertungsraster', '154m', 'gpt-6', 'v2.1'])
      expect(r, `"${ok}" must not be flagged`).not.toContain(ok);
    expect(r).toContain('best sellers');
    expect(r).toMatch(/Sign in|Add to cart/);
    expect(r, 'English placeholder attribute').toContain('Enter your email');
    expect(await pop.locator('#list .pips .check').count(), 'model-agreement dots').toBeGreaterThanOrEqual(1);

    await pop.click('#tabBug');
    expect((await rows(pop)).join(' '), 'leaked translation key under "Broken"').toContain('checkout.button.save');
    await pop.click('#tabBad');

    const hl = await page.evaluate(() => ['bad', 'bug'].map((s) => [...CSS.highlights.keys()].some((k) => new RegExp(`^tc2-[a-z0-9]{6}-${s}$`).test(k))));
    expect(hl, 'CSS highlights registered on the page').toEqual([true, true]);
    await pop.click('#next');
    await expect.poll(() => page.evaluate(() => [...CSS.highlights.keys()].some((k) => /^tc2-[a-z0-9]{6}-focus$/.test(k))), { message: '"next" focuses an issue' }).toBe(true);
    await test.info().attach('popup', { body: await pop.screenshot(), contentType: 'image/png' });
    await test.info().attach('page', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test('wrong target language shows the banner, and one click fixes it', async ({ openSite, openPopup }) => {
    await openSite('de.html');
    const pop = await openPopup('de.html');
    await setLang(pop, 'en');
    await runCheck(pop);
    await expect(pop.locator('#mismatch')).toBeVisible();
    await expect(pop.locator('#mismatchText')).toContainText('German');
    await pop.click('#mismatchFix');
    await pop.waitForTimeout(400);
    await expect(pop.locator('#scan')).toBeEnabled({ timeout: 60000 });
    expect(await pop.inputValue('#langInput')).toMatch(/^German/);
    await expect(pop.locator('#mismatch')).toBeHidden();
  });

  test('"Confirmed only" still reports clear leftovers, and Ignore removes a row', async ({ openSite, openPopup }) => {
    await openSite('de.html');
    const pop = await openPopup('de.html');
    await pop.click('#settingsBtn');
    await pop.click('label.opt:has(#confirmed)');
    await runCheck(pop);
    expect((await rows(pop)).join(' ')).toContain('best sellers');
    await pop.click('label.opt:has(#confirmed)');
    await pop.click('#settingsBtn');
    await runCheck(pop);

    const before = await pop.locator('#list .ignore-btn').count();
    test.skip(!before, 'no row with an Ignore button');
    const row = pop.locator('#list li').filter({ has: pop.locator('.ignore-btn') }).first(); // not every row can be ignored
    const ignored = (await row.innerText()).split('\n')[0].trim();
    await row.locator('.ignore-btn').click();
    await expect.poll(async () => (await rows(pop)).some((x) => x.startsWith(ignored)), { message: `"${ignored}" is gone after Ignore` }).toBe(false);
    expect(await pop.locator('#list .ignore-btn').count()).toBe(before - 1);
  });

  test('French page: false positives from bug reports stay fixed', async ({ openSite, openPopup }) => {
    await openSite('fr.html');
    const pop = await openPopup('fr.html');
    await runCheck(pop);
    await expect(pop.locator('#score')).toHaveText('100%');
    const r = (await rows(pop)).join(' ');
    for (const w of ['Active archive', 'Archives', 'Turkish', 'German']) expect(r).not.toContain(w);
  });

  test('German "Ändert Menüs…" is not called Turkish, real Turkish is', async ({ openSite, openPopup }) => {
    await openSite('de2.html');
    const pop = await openPopup('de2.html');
    await runCheck(pop);
    const r = (await rows(pop)).join(' ');
    expect(r).not.toContain('Ändert');
    expect(r).toMatch(/Sepete ekle|alışverişe/);
  });

  test('live mode catches text added after the check, and the toolbar badge counts it', async ({ ext, openSite, openPopup }) => {
    const page = await openSite('es.html');
    const pop = await openPopup('es.html');
    await runCheck(pop);
    await expect(pop.locator('#score')).toHaveText('100%');
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<p id=late>Our new model is shipping this week with free delivery for everyone.</p>'));
    await pop.bringToFront();
    await expect.poll(async () => (await rows(pop)).some((x) => x.includes('new model')) || Number(await pop.innerText('#nBad')) >= 1, { timeout: 10000 }).toBe(true);
    const badge = await ext.sw.evaluate(async (url) => { const [t] = await chrome.tabs.query({ url }); return chrome.action.getBadgeText({ tabId: t.id }); }, `${BASE}/es.html`);
    expect(badge).toBe('1');
  });

  test('exports: CSV and the HTML report download with the findings', async ({ openSite, openPopup }) => {
    await openSite('de.html');
    const pop = await openPopup('de.html');
    await runCheck(pop);

    const [csv] = await Promise.all([pop.waitForEvent('download'), pop.click('#expCsv')]);
    expect(csv.suggestedFilename()).toBe('translation-issues.csv');
    const text = fs.readFileSync(await csv.path(), 'utf8');
    expect(text.split('\r\n')[0]).toContain('"type","text","reason"');
    expect(text).toContain('best sellers');

    await pop.click('#expHtml');
    await expect(pop.locator('#reportPick')).toBeVisible();
    const [rep] = await Promise.all([pop.waitForEvent('download', { timeout: 60000 }), pop.click('#expGo')]);
    expect(rep.suggestedFilename()).toMatch(/\.html$/);
    const html = fs.readFileSync(await rep.path(), 'utf8');
    expect(html).toContain('best sellers');
    expect(await pop.innerText('#status'), 'no error message after the export').not.toMatch(/couldn.t|error/i);
  });
});

test.describe('PDF', () => {
  test('PDF with an English paragraph is checked and the issue jumps to its page', async ({ openSite, openPopup }) => {
    const pdf = await openSite('handbook.pdf');
    await pdf.waitForTimeout(1500);
    const pop = await openPopup('handbook.pdf');
    await expect(pop.locator('#scanLabel')).toHaveText('Check PDF');
    await runCheck(pop, 120000);
    await expect(pop.locator('#result')).toBeVisible();
    expect(await pop.innerText('#status')).toBe('');
    expect((await rows(pop)).some((x) => x.includes('scoring rubric') && x.includes('p.1'))).toBe(true);
    expect((await chips(pop)).some((c) => c.includes('PDF'))).toBe(true);
    await pop.locator('#list li > button').first().click();
    await expect.poll(() => pdf.url()).toContain('#page=1');
  });

  test('clean Spanish PDF scores 100%', async ({ openSite, openPopup }) => {
    const pdf = await openSite('guia.pdf');
    await pdf.waitForTimeout(1000);
    const pop = await openPopup('guia.pdf');
    await runCheck(pop, 120000);
    await expect(pop.locator('#score')).toHaveText('100%');
  });
});

test('side panel page checks a page too', async ({ openSite, openPopup }) => {
  await openSite('de.html');
  const pan = await openPopup('de.html', 'panel.html');
  await runCheck(pan);
  await expect(pan.locator('#result')).toBeVisible();
});
