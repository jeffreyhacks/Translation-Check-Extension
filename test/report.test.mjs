// The HTML report page (src/report.js): pure helpers, escaping, and the page's own script run in jsdom.
import { JSDOM } from 'jsdom';
import {
  escapeHtml, formatTimestamp, cleanWhy, splitContext, splitSelector, commonSelectorPrefix, selectorParts, itemBadge,
  buildFixList, renderReport, includeNote, ITEM_WORD,
} from '../src/report.js';
let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = JSON.stringify;

// ---------- escapeHtml ----------
t('escape: <script>, quotes and &', escapeHtml(`<script>alert("x")</script> & 'y'`) === '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;');
t('escape: null and numbers', escapeHtml(null) === '' && escapeHtml(3) === '3');

// ---------- formatTimestamp ----------
// local time with its offset (the tests run in any time zone, so the expected text is worked out the same way)
{ const d = new Date('2026-11-26T10:05:42.120Z'), p = (n) => String(n).padStart(2, '0'), o = -d.getTimezoneOffset(), a = Math.abs(o);
  const want = `${d.getDate()} Nov 2026, ${p(d.getHours())}:${p(d.getMinutes())} (UTC${o < 0 ? '-' : '+'}${p(Math.floor(a / 60))}:${p(a % 60)})`;
  t('timestamp: local time with the UTC offset', formatTimestamp('2026-11-26T10:05:42.120Z') === want, formatTimestamp('2026-11-26T10:05:42.120Z'));
  globalThis.__tsWant = want; }
t('timestamp: not a date is kept as it was', formatTimestamp('now') === 'now' && formatTimestamp(undefined) === '');

// ---------- why parsing ----------
const EN = 'Looks like English text (en) · 2/3 models (confirmed)';
t('why: a suggested replacement is never shown', cleanWhy('Date written two ways; usually « 12 mars 2026 » (note)') === 'Date written two ways' && cleanWhy(EN) === EN && cleanWhy(undefined) === '');

// ---------- context ----------
t('context: before / match / after', J(splitContext('Voir les [Add to cart] du client', 'Add to cart')) === J({ before: 'Voir les ', match: 'Add to cart', after: ' du client' }));
t('context: no brackets -> all before, no match', J(splitContext('Plain text only')) === J({ before: 'Plain text only', match: '', after: '' }));
t('context: flagged text that itself has brackets', splitContext('a [x [1] y] b', 'x [1] y').match === 'x [1] y');
t('context: empty', J(splitContext(undefined)) === J({ before: '', match: '', after: '' }));

// ---------- selectors ----------
const A = '#root > div:nth-of-type(2) > div > main > div > div > div:nth-of-type(3) > div:nth-of-type(26) > div:nth-of-type(1) > p';
const B = '#root > div:nth-of-type(2) > div > main > div > div > div:nth-of-type(3) > div:nth-of-type(4) > div:nth-of-type(1) > p';
t('selector: segments, ">" inside [attr] and :not() kept', J(splitSelector('main > a[title="a > b"] > li:not(.x > .y)')) === J(['main', 'a[title="a > b"]', 'li:not(.x > .y)']));
const pre = commonSelectorPrefix([A, B]);
t('selector: longest common prefix by whole segments', pre.join(' > ') === '#root > div:nth-of-type(2) > div > main > div > div > div:nth-of-type(3)', pre.join(' > '));
t('selector: tail and item badge', selectorParts(A, pre).tail === 'div:nth-of-type(26) > div:nth-of-type(1) > p' && itemBadge(selectorParts(A, pre).tail) === 26 && itemBadge(selectorParts(B, pre).tail) === 4);
t('selector: prefix part ends with " > "', selectorParts(A, pre).prefix === '#root > div:nth-of-type(2) > div > main > div > div > div:nth-of-type(3) > ');
t('selector: no shared prefix -> [] and the whole selector is the tail', commonSelectorPrefix(['header > a', 'main > p']).length === 0 && selectorParts('main > p', []).tail === 'main > p' && selectorParts('main > p', []).prefix === '');
t('selector: a single selector keeps its last segment as the tail', commonSelectorPrefix([A]).length === splitSelector(A).length - 1 && selectorParts(A, commonSelectorPrefix([A])).tail === 'p');
t('selector: one selector inside another never leaves an empty tail', selectorParts('main > div', commonSelectorPrefix(['main > div', 'main > div > p'])).tail === 'div');
t('selector: nothing / empty strings', commonSelectorPrefix([]).length === 0 && commonSelectorPrefix(['', null]).length === 0);
t('item badge: only for tag:nth-of-type(N) first', itemBadge('li:nth-of-type(7) > span') === 7 && itemBadge('p') === null && itemBadge('div > li:nth-of-type(2)') === null);
t('item badge: word is a constant', ITEM_WORD === 'Item');

// ---------- a report ----------
const occ = (selector, context = '', kind = 'paragraph', breadcrumb = 'Main › “Copie du modèle de vente…”') => ({ kind, breadcrumb, context, selector });
const JPEG = 'data:image/jpeg;base64,/9j/AAAA';
const sample = {
  siteName: 'app.example.com', pageUrl: 'https://app.example.com/fr/scenarios?id=4', targetLanguage: 'fr', timestamp: '2026-11-26T10:05:00Z', notes: [],
  review: [],
  findings: [
    { type: 'Not translated', severity: 'untranslated', text: 'Identify the customer pain points', count: 2, why: EN, screenshot: JPEG,
      where: [occ(A, 'Étape 2 : [Identify the customer pain points] avant la démo'), occ(B, 'Identify the customer pain points')] },
    { type: 'Broken text', severity: 'broken', text: 'scenario.rubric.title', count: 1, why: 'Looks like a translation key', where: [occ(B.replace('(4)', '(9)'))] },
    { type: 'Not translated', severity: 'untranslated', text: 'Save draft', count: 1, why: 'Looks like English text (en)', where: [occ(B.replace('(4)', '(11)'))] },
    { type: 'Not translated', severity: 'untranslated', text: 'Odd one', count: 1, why: '', where: [] },
  ],
  hints: [{ type: 'Format hint', severity: 'format', text: '12/03/2026', count: 1, why: 'Date written two ways on this page; usually « 12 mars 2026 »', where: [occ('main > time')] }],
  skipped: Array.from({ length: 300 }, (_, k) => ({ type: 'Ignored', severity: 'skip', text: `${k} pt.`, count: 2, why: 'Number with a unit or abbreviation (“pt.”)', where: [occ(`main > em:nth-of-type(${k + 1})`, '', 'text', '')] })),
};
const html = renderReport(sample);
t('report: lang="en" chrome, page text in lang="fr"', /<html lang="en">/.test(html) && /<p class="page-text"><span lang="fr">Identify the customer pain points<\/span>/.test(html));
t('report: no replacement suggestion and no wording hints anywhere', !/12 mars|usually|Wording|<mark/.test(html));
t('report: no external requests', !/<script src|<link |@import|url\(|https?:\/\/(?!app\.example\.com)/.test(html), (html.match(/https?:\/\/[^"'\s<]+/g) || []).join());
t('report: header pill EN → FR and readable time', /EN → FR/.test(html) && html.includes('Scanned ' + globalThis.__tsWant));
t('report: red banner for findings, the findings tile highlighted', /class="banner red"[^>]*>4 problems need fixing before release\./.test(html) && /class="tile top red" href="#section-findings"/.test(html));
t('report: the format hints tile counts places', /Format hints<\/span><span class="tile-n">1<\/span><span class="tile-desc">1 place on the page/.test(html));
const hintsOnly = renderReport({ ...sample, findings: [] });
t('report: green banner when only format hints', /class="banner green"[^>]*>No broken or untranslated text\. 1 format hint is worth a look before release\./.test(hintsOnly) && /class="tile top blue" href="#section-hints"/.test(hintsOnly));
t('report: empty sections collapse to a small card', /Findings <span class="count">\(0\)<\/span><\/h2><p class="muted">No untranslated or broken text found\./.test(hintsOnly) && /Needs review <span class="count">\(0\)/.test(html));
t('report: the reason is the card title', /<span class="muted">Looks like a translation key<\/span>/.test(html));
t('report: a card without a screenshot has no screenshot column', !/hint-2"[\s\S]*?col-shot[\s\S]*?hint-3"/.test(html));
t('report: context equal to the text is hidden, a real context is shown with the bracket part bold', (html.match(/<p class="ctx">/g) || []).length === 1 && /<p class="ctx"><span lang="fr">Étape 2 : <strong>Identify the customer pain points<\/strong> avant la démo/.test(html));
t('report: 300 skipped rows render, grouped by reason', (html.match(/class="skip-row"/g) || []).length === 300 && /Number with a unit or abbreviation · 300 \(600 on page\)/.test(html));

// unsafe values from the page never become markup, links or images
const evil = '<img src=x onerror="window.__pwned=1">"\'&';
const bad = renderReport({ siteName: evil, pageUrl: 'javascript:alert(1)', targetLanguage: 'fr"><b', timestamp: evil,
  findings: [{ type: 'Not translated', severity: 'untranslated', text: evil, count: 1, why: evil, screenshot: 'javascript:alert(1)',
    where: [{ kind: evil, breadcrumb: evil, context: `a [${evil}] b`, selector: `div[title="${evil}"] > p` }] }],
  review: [], hints: [], skipped: [{ type: 'Ignored', severity: 'skip', text: evil, count: 1, why: evil, where: [{ kind: 'text', selector: 'p' }] }] });
{
  const dom = new JSDOM(bad, { runScripts: 'dangerously' });
  const d = dom.window.document;
  t('escaping: <img onerror> in scanned text is shown as text, never as an element', !d.querySelector('img') && !dom.window.__pwned && d.querySelector('.page-text').textContent === evil);
  t('escaping: no javascript: link or image source', !/href="javascript|src="javascript/i.test(bad));
  t('escaping: the copy attribute gives back the full selector', d.querySelector('[data-action="copy"]').dataset.selector === `div[title="${evil}"] > p`);
  t('escaping: no stray elements from text, context, breadcrumb, kind or lang', d.querySelectorAll('b').length === 0);
  dom.window.close();
}

// ---------- choosing sections ----------
const pick = renderReport({ ...sample, include: ['findings', 'skipped'] });
t('include: only the chosen sections, tiles and cards', /id="section-findings"/.test(pick) && /id="section-skipped"/.test(pick) && !/id="section-hints"|id="section-review"|href="#section-hints"|12\/03\/2026/.test(pick));
t('include: the report says what was left out', /<p>Not included in this report: Needs review, Format hints\.<\/p>/.test(pick) && includeNote(sample) === '');
t('include: the fix list only has the chosen sections', !/12\/03\/2026/.test(buildFixList({ ...sample, include: ['findings'] })) && /12\/03\/2026/.test(buildFixList(sample)));
const noFind = renderReport({ ...sample, include: ['hints'] });
t('include: without findings the banner never says all clear', /class="banner grey"[^>]*>1 format hint is worth a look before release\./.test(noFind) && !/All clear|No broken/.test(noFind));
t('include: only skipped -> nothing to report, no fix-list button', /Nothing to report in the sections included\./.test(renderReport({ ...sample, include: ['skipped'] })) && !/data-action="copy-fix"/.test(renderReport({ ...sample, include: ['skipped'] })));

// ---------- fix list ----------
const fix = buildFixList(sample);
t('fix list: header and the item format', fix.startsWith('Translation hints — app.example.com /fr/scenarios?id=4 (FR)\n\n#1 “Identify the customer pain points” (' + EN + ')\n   Text: Identify the customer pain points\n   - ' + A + '\n   - ' + B), fix.slice(0, 400));
t('fix list: no reason, just the text; format hints after findings', /\n#4 “Odd one”\n/.test(fix) && /#5 “12\/03\/2026” \(Date written two ways on this page\)/.test(fix));
t('fix list: skipped items are not in it', !/pt\./.test(fix));
t('report: the fix list is embedded as escaped text', /<pre id="fix-list" hidden>Translation hints — /.test(html));

// ---------- empty report and banners ----------
const none = renderReport({ siteName: 's', pageUrl: 'https://s/', targetLanguage: 'de', timestamp: '' });
t('empty report: All clear, no fix-list button, every section a small card', /All clear\./.test(none) && !/data-action="copy-fix"/.test(none) && (none.match(/class="card empty"/g) || []).length === 4);
const red = renderReport({ ...sample, findings: [{ severity: 'broken', type: 'Broken text', text: 'checkout.save', count: 1, why: 'Looks like a translation key', where: [] }], review: [{ severity: 'review', type: 'Needs review', text: 'Lorem', count: 1, why: '', where: [] }] });
t('banner: findings win (red), the findings tile is highlighted', /class="banner red"[^>]*>1 problem needs fixing before release\./.test(red) && /class="tile top red" href="#section-findings"/.test(red));
const amber = renderReport({ ...sample, findings: [], review: [{ severity: 'review', type: 'Needs review', text: 'Lorem', count: 1, why: '', where: [] }, { severity: 'review', type: 'Needs review', text: 'Ipsum', count: 1, why: '', where: [] }] });
t('banner: review next (amber)', /class="banner amber"[^>]*>2 items need a human check\./.test(amber));
t('numbering: cards are numbered across sections', /id="hint-1"[\s\S]*Broken[\s\S]*id="hint-2"[\s\S]*Review/.test(red));

// ---------- the page's script ----------
{
  const copied = [], errors = [];
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'file:///C:/report/translation-report.html#hint-3', pretendToBeVisual: true,
    beforeParse(w) { // browser features jsdom lacks, set before the page's script runs
      w.addEventListener('error', (e) => errors.push(e.message));
      Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (x) => { copied.push(x); } }, configurable: true });
      w.Element.prototype.scrollIntoView = function () { this.dataset.scrolled = '1'; };
    } });
  const w = dom.window, d = w.document;
  await sleep(20);
  t('deep link: the card in the hash is scrolled to and outlined', d.getElementById('hint-3').dataset.scrolled === '1' && d.getElementById('hint-3').classList.contains('flash'));
  const chips = [...d.querySelectorAll('#section-findings .chip')];
  t('chips: "All findings" plus one per reason, with counts', chips.length === 4 && /All findings\s*4/.test(chips[0].textContent) && /Looks like English text\s*2/.test(chips[1].textContent), chips.map((c) => c.textContent).join(' | '));
  chips[1].click();
  const shown = [...d.querySelectorAll('#section-findings .issue')].filter((c) => !c.hidden).map((c) => c.id);
  t('chips: filter shows only that reason and updates "(X of N)"', J(shown) === J(['hint-1', 'hint-3']) && d.querySelector('#section-findings [data-visible]').textContent === '2' && chips[1].getAttribute('aria-pressed') === 'true' && chips[0].getAttribute('aria-pressed') === 'false');
  chips[0].click();
  t('chips: "All findings" shows every card again', [...d.querySelectorAll('#section-findings .issue')].every((c) => !c.hidden) && d.querySelector('#section-findings [data-visible]').textContent === '4');
  const copy = d.querySelector('#hint-1 [data-action="copy"]');
  copy.click(); await sleep(10);
  t('copy: copies the full selector, label says Copied', copied[0] === A && copy.textContent.trim() === 'Copied', `${copied[0]} | ${copy.textContent}`);
  d.querySelector('[data-action="copy-fix"]').click(); await sleep(10);
  t('copy fix list: the plain-text checklist', copied[1] === fix);
  const tog = d.querySelector('.skip-toggle');
  tog.click();
  t('skipped: toggle opens the list, aria-expanded in sync', tog.getAttribute('aria-expanded') === 'true' && !d.getElementById('skip-list').hidden && /Hide list/.test(tog.textContent));
  const row = d.querySelector('.skip-row .link-btn');
  row.click();
  t('skipped: a row shows its places', row.getAttribute('aria-expanded') === 'true' && !d.getElementById(row.getAttribute('aria-controls')).hidden && /Hide 1 place/.test(row.textContent));
  tog.click();
  t('skipped: toggles close again', tog.getAttribute('aria-expanded') === 'false' && d.getElementById('skip-list').hidden && /Show list/.test(tog.textContent));
  // no clipboard API: the hidden-textarea fallback is used
  Object.defineProperty(w.navigator, 'clipboard', { value: undefined, configurable: true });
  let exec = 0; d.execCommand = (c) => { if (c === 'copy') exec++; return true; };
  copy.click(); await sleep(10);
  t('copy: falls back to execCommand when the clipboard API is missing', exec === 1 && !d.querySelector('textarea'));
  t('script: no errors', !errors.length, errors.join());
  t('copy buttons: aria-label and a 44px minimum height', [...d.querySelectorAll('.btn-copy')].every((b) => b.getAttribute('aria-label') === 'Copy CSS selector') && /\.btn-copy\{[^}]*min-height:44px/.test(html));
  t('screenshot: lazy, alt names the phrase, opens full size', /<a href="data:image\/jpeg;base64,\/9j\/AAAA" target="_blank" rel="noopener"><img src="data:image\/jpeg;base64,\/9j\/AAAA" loading="lazy" alt="Screenshot of “Identify the customer pain points” on the page">/.test(html));
  t('item badges in location rows', d.querySelector('#hint-1 .item-badge')?.textContent === 'Item 26');
  w.close();
}

console.log(`\nreport: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
