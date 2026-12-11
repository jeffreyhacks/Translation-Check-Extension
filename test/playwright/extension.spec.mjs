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

// 2.0.9 bug: the score (54%) didn't match the counts beside it, the red part of the ring was far too big, and the ignored parts overlapped.
test.describe('score and ring', () => {
  const PROJECTS = ['Coating Line 2', 'Payment Platform Migration Planning', 'Riverside Cold-Chain Warehouse Rollout', 'Quarterly Inventory Forecasting Review'];
  const slice = (pop, sel) => pop.locator(sel).getAttribute('stroke-dasharray').then((d) => Number(d.split(' ')[0]));
  // "Translated share of checked text, in German: 23 ÷ (23 + 1 + 5) = 79%, …" -> the numbers, checked against the counts and the ring
  async function readScore(pop) {
    const title = await pop.locator('#score').getAttribute('title');
    const m = title.match(/: (\d+) ÷ \((\d+)(?: \+ (\d+))? \+ (\d+)\) = (\d+)%/);
    expect(m, `score tooltip says how it is worked out: ${title}`).not.toBeNull();
    const [good, , word = 0, bad, score] = [m[1], m[2], m[3], m[4], m[5]].map((x) => Number(x || 0));
    return { good, word, bad, score, title };
  }

  test('German page with ignored English project names: the score and every slice of the ring come from the counts', async ({ openSite, openPopup }) => {
    await openSite('de-score.html');
    const pop = await openPopup('de-score.html'); // "Page should be in" left on the page's own language, as in the report
    await runCheck(pop);
    await expect(pop.locator('#result')).toBeVisible();

    const before = await readScore(pop);
    expect(before.good + before.word, 'translated in the score = the Translated count').toBe(Number(await pop.innerText('#nOk')));
    expect(before.bad, 'untranslated in the score = the Untranslated count').toBe(Number(await pop.innerText('#nBad')));
    expect(before.score).toBe(Math.round((before.good / (before.good + before.word + before.bad)) * 100));
    expect(await pop.innerText('#score')).toBe(`${before.score}%`);
    expect(before.word, 'the German calque is a wording hint on translated text').toBe(1);

    // Ignore the English project names, as in the report
    for (const name of PROJECTS) {
      const row = pop.locator('#list li').filter({ hasText: name }).filter({ has: pop.locator('.ignore-btn') }).first();
      await row.locator('.ignore-btn').click();
      await expect.poll(async () => (await rows(pop)).some((x) => x.includes(name)), { message: `"${name}" leaves Untranslated` }).toBe(false);
    }
    await expect(pop.locator('#chips')).toContainText('4 untranslated ignored by you');
    const after = await readScore(pop);
    expect(after.bad, 'the ignored names are out of the score').toBe(before.bad - 4);
    expect(after.score, 'so the score goes up').toBeGreaterThan(before.score);
    expect(after.title).toContain('Grey: 4 untranslated items you ignored, shown in the ring but not in the score');

    // each slice is its own share of the ring: translated, wording, untranslated, ignored by you
    const total = after.good + after.word + after.bad + 4;
    const pct = (k) => Math.max(1, Math.round((k / total) * 1000) / 10);
    expect(await slice(pop, '#arc')).toBeCloseTo(pct(after.good), 1);
    expect(await slice(pop, '#arcWord')).toBeCloseTo(pct(after.word), 1);
    expect(await slice(pop, '#arcBad')).toBeCloseTo(pct(after.bad), 1);
    expect(await slice(pop, '#arcIgn')).toBeCloseTo(pct(4), 1);

    // the main categories add up to the scanned total; the ignored chips add up to the Ignored count; hints sit apart
    const c = (await chips(pop)).join(' | ');
    const num = (re) => Number((c.match(re) || [])[1] || 0);
    const ignored = Number(await pop.innerText('#tabSkip .n'));
    const unsure = (await pop.locator('#tabUnsure').isVisible()) ? Number(await pop.innerText('#tabUnsure .n')) : 0;
    expect(Number(await pop.innerText('#nOk')) + after.bad + unsure + ignored, `counts add up to the scanned chip: ${c}`).toBe(num(/(\d+) scanned/));
    expect(num(/(\d+) untranslated ignored by you/) + num(/(\d+) (?:more )?items? ignored by you/) + num(/(\d+) skipped/) + num(/(\d+) dates? (?:and|or) times?/) + num(/(\d+) names?\b/),
      `ignored chips add up to ${ignored}: ${c}`).toBe(ignored);
    expect(await pop.locator('#tabSkip').getAttribute('title')).toMatch(new RegExp(`${ignored} places on the page = 4 untranslated ignored by you \\+ `));
    await expect(pop.locator('#hintsSep')).toBeVisible();
    await expect(pop.locator('#tabFmt')).toBeVisible();
    await test.info().attach('popup', { body: await pop.screenshot(), contentType: 'image/png' });
  });
});

test('side panel page checks a page too', async ({ openSite, openPopup }) => {
  await openSite('de.html');
  const pan = await openPopup('de.html', 'panel.html');
  await runCheck(pan);
  await expect(pan.locator('#result')).toBeVisible();
});
