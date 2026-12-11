// 2.0.9 accuracy review on Knowledge Harvestor Admin (30 pages in German, Hindi, Malay and Turkish): short English interface labels missed on
// pages without a word list, correct translations flagged, app data in the score, "Page's own language" guessing Hungarian for German, and
// smaller issues in Wording, Broken and the exports. The fixtures in test/e2e/site/ are cut down from the pages where each problem was found.
import { loadNew, loadBg } from './harness.mjs';
import fs from 'fs';
import { plainEnglish, mostlyEnglish, ownEntirely } from '../src/english.js';
import { isStatusValue, isBadge } from '../src/status.js';
import { variants } from '../src/wording.js';
import { detectBug } from '../src/rules.js';
import { isAppData, appLanguage } from '../src/appdata.js';
import { JSDOM } from 'jsdom';

let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const fixture = (f) => fs.readFileSync('test/e2e/site/' + f, 'utf8');
const scan = async (file, lang, o = {}, extra) => {
  const h = loadNew(fixture(file), { url: 'https://knowledge-harvestor.example.com/admin/users', extra });
  return h.call({ type: 'scan', lang, attrs: true, unsure: true, mode: 'balanced', source: false, live: false, ...o });
};
const verdictOf = (r, text) => r.issues.find((i) => i.text === text && i.verdict !== 'fmt' && i.verdict !== 'word')?.verdict || (r.ignored.find((i) => i.text === text) ? 'ignored' : 'ok');
const list = (r) => JSON.stringify(r.issues.map((i) => [i.verdict, i.text, i.reason]));

// ---------- 1, 2. English evidence without the models, word lists for Malay and Turkish ----------
{
  const r = await scan('ms-users.html', 'ms');
  for (const x of ['Employees', 'Managers', 'Active']) t(`ms: the "${x}" tab is untranslated`, verdictOf(r, x) === 'bad', list(r));
  for (const x of ['Reviewer', 'Contributor', 'employee']) t(`ms: the "${x}" role badge is untranslated`, verdictOf(r, x) === 'bad', list(r));
  t('ms: aria-label "breadcrumb" and "Notifications (F8)" are untranslated', verdictOf(r, 'breadcrumb') === 'bad' && verdictOf(r, 'Notifications (F8)') === 'bad', list(r));
  t('ms: English found by the dictionary is labelled English', r.issues.filter((i) => i.verdict === 'bad').every((i) => i.detected === 'en'), list(r));
  for (const x of ['Log masuk', 'Log keluar', 'Projek / sesi', 'Aktif', 'Hantar jemputan', 'Pengurusan pengguna']) t(`ms: correct Malay "${x}" is not a finding`, !r.issues.some((i) => i.text === x && (i.verdict === 'bad' || i.verdict === 'unsure')), list(r));
  t('ms: "Log Audit" (the same in English and Malay) is never untranslated', verdictOf(r, 'Log Audit') !== 'bad', list(r));
  const logo = r.ignored.find((i) => i.text === 'Logo');
  t('hi/ms: the "Logo" alt text is set aside with its reason, not a finding on every page', logo && /^Logo image label/.test(logo.reason), JSON.stringify(r.ignored.map((i) => [i.text, i.reason])));
  t('ms: the language button "🇲🇾 ms" is a language code', /Language code/.test(r.ignored.find((i) => /ms$/.test(i.text))?.reason || ''), JSON.stringify(r.ignored.map((i) => [i.text, i.reason])));
}
{
  const r = await scan('tr-users.html', 'tr');
  for (const x of ['Employees', 'Managers', 'Active', 'Reviewer', 'Contributor']) t(`tr: "${x}" is untranslated`, verdictOf(r, x) === 'bad', list(r));
  for (const x of ['Dil', 'Ad', 'Aktif', 'Sonuçsuz aramalar', 'Kullanıcı yönetimi']) t(`tr: correct Turkish "${x}" is not a finding`, !r.issues.some((i) => i.text === x && (i.verdict === 'bad' || i.verdict === 'unsure')), list(r));
}
{
  // word-level rules, and the guards that keep them from flagging look-alikes
  t('plainEnglish: one long English word on a German page ("Continue")', plainEnglish('Continue', 'de'));
  t('plainEnglish: a French look-alike stays out ("Account" is listed elsewhere as a cognate)', !plainEnglish('Account', 'fr'));
  t('plainEnglish: Swedish "Rapport", "Start" and Polish "Program" are not English', !plainEnglish('Rapport', 'sv') && !plainEnglish('Start', 'sv') && !plainEnglish('Program', 'pl'));
  t('plainEnglish: compound-looking names are not English ("Brightwave", "Pinecrest")', !plainEnglish('Brightwave', 'de') && !plainEnglish('Pinecrest', 'fr'));
  t('plainEnglish: a Title Case phrase is left to the name checks ("Microsoft Teams")', !plainEnglish('Microsoft Teams', 'hi'));
  t('plainEnglish: never on an English check', !plainEnglish('Employees', 'en'));
  t('ownEntirely: Malay and Turkish words by their lists', ownEntirely('Log masuk', 'ms') && ownEntirely('Sonuçsuz aramalar', 'tr') && ownEntirely('İptal', 'tr') && !ownEntirely('Employees', 'ms'));
  t('mostlyEnglish: a template left in English with one German word', mostlyEnglish('Manage active mitarbeiter, send new invitations, and track pending requests', 'de'));
  t('mostlyEnglish: a German sentence with two loanwords is not', !mostlyEnglish('Bitte laden Sie das Dokument im Dashboard für das Team hoch', 'de'));
}

// ---------- 3. Balanced never assumes English labels, and lists what it assumed ----------
{
  const r = await scan('ms-users.html', 'ms');
  const assumed = r.ignored.filter((i) => i.assumed);
  t('assumed: assumed items are listed under Ignored with the reason', r.stats.assumedN === 0 || (assumed.length && assumed.every((i) => /^Assumed translated/.test(i.reason))), JSON.stringify(r.ignored.map((i) => [i.text, i.reason])));
  t('assumed: no English label is among them', !assumed.some((i) => /Employees|Managers|Active|Continue/.test(i.text)));
}

// ---------- 4. "Page's own language" reads the app's own setting ----------
{
  const ms = await scan('ms-users.html', 'auto');
  t('own language: Malay from the language button, although <html lang> says "en"', ms.lang === 'ms' && ms.auto?.from === 'app', JSON.stringify(ms.auto));
  const tr = await scan('tr-users.html', 'auto', {}, (w) => w.localStorage.setItem('i18nextLng', 'tr-TR'));
  t('own language: Turkish from localStorage "i18nextLng"', tr.lang === 'tr' && /i18nextLng/.test(tr.auto?.appFrom || ''), JSON.stringify(tr.auto));
  const bg = loadBg();
  const labels = ['Benutzer verwalten und neue Einladungen senden', 'Mitarbeiter und Manager dieser Organisation', 'Einladungen, die noch nicht angenommen wurden', 'Rollen und Berechtigungen fuer jedes Team festlegen'];
  const pl = await bg({ type: 'tc-pagelang', texts: labels, declared: 'en' });
  t('own language: short plain-ASCII German labels are not read as Hungarian', pl.lang !== 'hu' && pl.detected !== 'hu', JSON.stringify(pl));
  const d = new JSDOM('<html lang="en"><body><select name="language"><option value="en">English</option><option value="de" selected>Deutsch</option></select></body></html>').window.document;
  t('appLanguage: a language select', appLanguage(d)?.lang === 'de');
  const n = new JSDOM('<html lang="en"><body><header><button>Save</button><button>OK</button></header></body></html>').window.document;
  t('appLanguage: nothing when the app says nothing', appLanguage(n) === null);
}

// ---------- 5, 6. Badges, roles, and correct German that used to be flagged ----------
{
  const r = await scan('de-session.html', 'de');
  for (const x of ['Submitted', 'Draft', 'Approved', 'Summary']) t(`de: the status badge "${x}" is untranslated`, verdictOf(r, x) === 'bad', list(r));
  t('de: the "Continue" button and the English placeholder are untranslated', verdictOf(r, 'Continue') === 'bad' && verdictOf(r, 'Describe how this stakeholder is connected to the project...') === 'bad', list(r));
  for (const x of ['Dokument hochladen', 'Kategorien verwalten', 'Abbrechen']) t(`de: correct German "${x}" is not a finding`, verdictOf(r, x) === 'ok', list(r));
  for (const x of ['Projektmanagement', 'Ontologie sperren']) t(`de: correct German "${x}" is no longer "Not translated"`, verdictOf(r, x) !== 'bad', list(r));
  t('status: role values are status values, international ones are not ("Admin" on a German page)', isStatusValue('Reviewer', 'de') && isStatusValue('Contributor', 'ms') && !isStatusValue('Admin', 'de') && !isStatusValue('Manager', 'de'));
  const b = new JSDOM('<span class="inline-flex items-center rounded-md px-2.5 py-0.5 bg-green-100">Approved</span>').window.document.body.firstChild;
  t('status: a utility-class badge without text-xs is a badge', isBadge(b));
  // ---------- 8. mixed strings, quoted data ----------
  t('de: a mostly English template with one German word is untranslated', verdictOf(r, 'Manage active mitarbeiter, send new invitations, and track pending requests') === 'bad', list(r));
  t('de: a German notification quoting an English question is judged by its German part', !r.issues.some((i) => /^Eingabe erforderlich/.test(i.text) && i.verdict !== 'fmt'), list(r));
  // ---------- 10. Wording and Broken ----------
  t('de: two timestamps from one template are not "written two ways"', !r.issues.some((i) => i.verdict === 'word' && /Aktualisiert/.test(i.text)), list(r));
  t('de: UPPER_SNAKE_CASE values are raw values, not translation keys', /^Raw value shown to users/.test(r.issues.find((i) => i.text === 'PUSHES_UPDATES_TO')?.reason || ''), list(r));
  t('rules: dotted keys are still translation keys', detectBug('checkout.button.save') === 'Looks like a translation key');
  t('wording: a label really written two ways is still found', variants(["Manuel de l'utilisateur", 'Manuel utilisateur'], 'fr').size === 2);
  // ---------- 7. app data ----------
  const chat = r.issues.filter((i) => /supplier onboarding process starts|Which certificates/.test(i.text));
  t('data: chat history is found and marked as app data', chat.length === 2 && chat.every((i) => i.data), JSON.stringify(chat));
  t('data: counted apart in the stats', r.stats.dataN >= 2, JSON.stringify(r.stats));
  const io = await scan('de-session.html', 'de', { interfaceOnly: true });
  t('interface only: app data is set aside, out of the score, with its reason', io.stats.dataSkippedN === 2 && io.score > r.score && io.ignored.filter((i) => i.data).every((i) => /^App data/.test(i.reason)), JSON.stringify([io.score, r.score, io.stats]));
  t('interface only: interface findings are unchanged', ['Submitted', 'Continue'].every((x) => verdictOf(io, x) === 'bad'), list(io));
  const cell = new JSDOM(`<table><tr><td><span id="x">${'Long description of the department and what it does. '.repeat(3)}</span></td><td id="y">Kurz</td></tr></table>`).window.document;
  t('isAppData: long text in a table cell is data, a short cell is not', isAppData(cell.getElementById('x'), cell.getElementById('x').textContent) && !isAppData(cell.getElementById('y'), 'Kurz'));
}

// ---------- 9. English pages: English is English ----------
{
  const bg = loadBg();
  const texts = ['Executive dashboard', 'Session Management', 'Notifications alt+T', 'Invite a single user'];
  const r = await bg({ type: 'tc-classify', lang: 'en', texts, ctxTexts: [], htmlLang: 'en', related: true, verify: true });
  texts.forEach((x, k) => t(`en: "${x}" is English, not "Needs review"`, r.verdicts[k].v === 'ok', JSON.stringify(r.verdicts[k])));
  const de = await bg({ type: 'tc-classify', lang: 'de', texts: ['Invite a single user'], ctxTexts: [], htmlLang: 'en', related: true, verify: true });
  t('de: English text is labelled English, not Italian', de.verdicts[0].v === 'bad' && de.verdicts[0].detected === 'en', JSON.stringify(de.verdicts[0]));
}

// ---------- 2.0.9 bugs: ignores belong to a language; auto check runs and reports a failure ----------
{
  const base = await scan('de.html', 'de');
  const target = base.issues.find((i) => i.text === 'Add to cart');
  t('lang ignore 209 page: "Add to cart" is listed on the German check', !!target, JSON.stringify(base.issues.map((i) => i.text)));
  const de = await scan('de.html', 'de', { ignoreLangs: { de: ['Add to cart'] } });
  t('lang ignore 209 page: ignored for German, it is hidden on the German check and counted', !de.issues.some((i) => i.text === 'Add to cart') && de.ignored.some((i) => i.text === 'Add to cart' && i.byUser) && de.stats.userIgnoredN >= 1, JSON.stringify(de.stats));
  const fr = await scan('de.html', 'de', { ignoreLangs: { fr: ['Add to cart'] } });
  t('lang ignore 209 page: ignored for French only, it is still listed on the German check', fr.issues.some((i) => i.text === 'Add to cart') && !fr.stats.userIgnoredN, JSON.stringify(fr.stats));
  const all = await scan('de.html', 'de', { ignore: ['Add to cart'] });
  t('lang ignore 209 page: the all-language list still hides it', !all.issues.some((i) => i.text === 'Add to cart'));
  const auto = await scan('de.html', 'auto', { ignoreLangs: { de: ['Add to cart'], en: ['Sign in'] } });
  t('lang ignore 209 page: with "Page’s own language" the list for the language found is used', auto.lang === 'de' && !auto.issues.some((i) => i.text === 'Add to cart') && auto.issues.some((i) => i.text === 'Sign in'), JSON.stringify([auto.lang, auto.issues.map((i) => i.text)]));
}
{
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const storage = { autoSites: ['knowledge-harvestor.example.com'], ignore: { global: [], sites: {}, langs: { de: { global: [], sites: { 'knowledge-harvestor.example.com': ['Sign in'] } } } } };
  const h = loadNew(fixture('de.html'), { url: 'https://knowledge-harvestor.example.com/admin/users', storage });
  await sleep(1200 + 4000);
  let st = await h.call({ type: 'status' });
  for (let k = 0; k < 20 && !st.result; k++) { await sleep(500); st = await h.call({ type: 'status' }); }
  t('auto 209 page: a site switched on before any setting was saved is checked automatically', !!st.result && st.result.lang === 'de' && !st.autoError, JSON.stringify(st).slice(0, 200));
  t('auto 209 page: the result says when it was checked and tells an open popup', typeof st.result?.checkedAt === 'number' && h.bgCalls.results >= 1, JSON.stringify(h.bgCalls));
  t('auto 209 page: the automatic check uses the ignore list for the language checked', st.result && !st.result.issues.some((i) => i.text === 'Sign in') && st.result.issues.some((i) => i.text === 'Add to cart'));
  const logged = [];
  const bad = loadNew(fixture('de.html'), { url: 'https://knowledge-harvestor.example.com/admin/users', storage: { autoSites: ['knowledge-harvestor.example.com'], opts: { lang: 'de' } },
    extra: (w) => { delete w.Highlight; w.console.error = (...a) => logged.push(a.map(String).join(' ')); } });
  await sleep(1600);
  const sb = await bad.call({ type: 'status' });
  t('auto 209 page: a failed automatic check is kept for the popup', !sb.result && /too old/.test(sb.autoError || ''), JSON.stringify(sb));
  t('auto 209 page: and written in full to the console', logged.some((l) => /\[Translation Check\] Auto check couldn’t check this page/.test(l) && /too old/.test(l)), JSON.stringify(logged));
  const off = loadNew(fixture('de.html'), { url: 'https://other.example.com/', storage: { autoSites: ['knowledge-harvestor.example.com'], opts: { lang: 'de' } } });
  await sleep(1600);
  t('auto 209 page: other sites are not checked', !(await off.call({ type: 'status' })).result);
}

// ---------- score bug (2.0.9): counts that add up, a score worked out from them, and untranslated text you ignore out of the score ----------
{
  const HTML = fs.readFileSync('test/e2e/site/de-score.html', 'utf8');
  const sopts = { type: 'scan', lang: 'de', attrs: true, unsure: true, mode: 'balanced', source: false, live: false };
  const NAMES = ['Coating Line 2: Process Engineer Knowledge Transfer', 'Customer Support Hub Migration', 'Payment Platform Migration Planning', 'Riverside Cold-Chain Warehouse Rollout', 'Quarterly Inventory Forecasting Review'];
  const fromCounts = (s) => { const j = s.okN + s.badN, g = s.okN - s.wordOkN, p = Math.round((g / j) * 100); return p === 100 && g < j ? 99 : p; };
  const sum = (o) => Object.values(o).reduce((n, k) => n + k, 0);
  const base = await loadNew(HTML, { url: 'https://kh.example.com/admin/projects' }).call(sopts);
  const r = await loadNew(HTML, { url: 'https://kh.example.com/admin/projects' }).call({ ...sopts, ignore: NAMES });
  const s = r.stats;
  t('score 209: the score is worked out from the counts beside it (translated without a wording hint ÷ (translated + untranslated))', r.score === fromCounts(s) && base.score === fromCounts(base.stats), JSON.stringify([r.score, base.score, s]));
  t('score 209: untranslated text you ignore leaves the score (the score goes up), and is counted for the ring', s.acceptedN === 4 && s.badN === base.stats.badN - 4 && r.score > base.score && s.okN === base.stats.okN, JSON.stringify([base.score, r.score, s.acceptedN]));
  t('score 209: the main categories add up to the scanned total, hints are on top', s.scannedN === s.okN + s.badN + s.unsureN + s.bugN + s.nameN + s.skipN && s.fmtN > 0 && s.wordOkN === 1, JSON.stringify(s));
  t('score 209: format hints never lower the score', s.fmtN > 0 && r.score === fromCounts(s));
  t('score 209: the ignored parts add up to the Ignored count, each place in one part', sum(s.ignoredParts) === s.nameN + s.skipN && s.ignoredParts.user === NAMES.length && s.ignoredParts.date === 5 && s.userIgnoredN === NAMES.length, JSON.stringify(s.ignoredParts));
  t('score 209: "skipped" no longer includes what you ignored or dates', s.ignoredN === s.ignoredParts.other, JSON.stringify(s));
}

console.log(`\n2.0.9: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
