// 2.0.7: OK never makes text "translated", OK on text you marked goes back to Unclear, and the card on underlined text is a setting.
// 2.0.9 changed one rule here, as asked: untranslated text you Ignore leaves the score (shown as the grey slice of the ring); OK still changes nothing.
import { loadNew, sleep, userClick } from './harness.mjs';
import fs from 'fs';

let pass = 0, fail = 0;
const t = (name, cond, extra = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const HTML = fs.readFileSync('test/e2e/site/de-projects.html', 'utf8');
const HOST = 'knowledge-harvestor.artisanscloud.com';
const opts = { type: 'scan', lang: 'de', attrs: true, unsure: true, mode: 'balanced', source: false, live: false };
const scanWith = async (o = {}) => loadNew(HTML, { url: `https://${HOST}/admin/projects` }).call({ ...opts, ...o });

const base = await scanWith();
{
  const r = await scanWith({ ignore: ['Customer Support Hub', 'Inventory Management'] });
  t('OK on untranslated text: it leaves the Untranslated list', r.stats.badN === base.stats.badN - 2 && !r.issues.some((i) => i.text === 'Customer Support Hub'), JSON.stringify(r.stats));
  t('OK on untranslated text: the Translated count does not go up', r.stats.okN === base.stats.okN, `${base.stats.okN} -> ${r.stats.okN}`);
  t('Ignore on untranslated text (2.0.9): it leaves the score, so the percentage goes up', r.score > base.score && r.stats.acceptedN === 2, `${base.score} -> ${r.score}`);
  t('OK on untranslated text: it is counted as ignored instead', r.stats.skipN === base.stats.skipN + 2 && r.stats.scannedN === base.stats.scannedN);
}
{
  const r = await scanWith({ ignore: ['Skill Scout', 'Hire Flow'] });
  t('OK on unclear text: Translated and the percentage stay the same', r.stats.okN === base.stats.okN && r.score === base.score && r.stats.unsureN === base.stats.unsureN - 2, JSON.stringify([base.stats, r.stats]));
}
{
  const r = await scanWith({ ignore: ['Wisight'] });
  t('OK on one name does not change its neighbours ("Wisight Mapping" stays unclear)', r.issues.some((i) => i.text === 'Wisight Mapping' && i.verdict === 'unsure') && r.stats.okN === base.stats.okN);
}
{
  const h = loadNew(HTML, { url: `https://${HOST}/admin/projects` });
  await h.call({ ...opts, ignore: ['Customer Support Hub'] });
  const ex = await h.call({ type: 'export' });
  const row = ex.issues.find((i) => i.text === 'Customer Support Hub');
  t('export: OK\'d text is Ignored with the models\' reading', row?.verdict === 'skip' && /^Ignored by you \(the models read it as untranslated: Looks like English text\)/.test(row.reason), JSON.stringify(row && row.reason));
}

// the card: OK on text you marked undoes the mark (back to Unclear, orange underline); the setting switches the card off
const card = (d) => [...d.documentElement.children].find((e) => e.shadowRoot);
const point = async (h, text) => {
  const d = h.w.document, cell = [...d.querySelectorAll('td div')].find((e) => e.textContent === text);
  d.caretRangeFromPoint = () => { const r = d.createRange(); r.setStart(cell.firstChild, 1); return r; };
  cell.dispatchEvent(new h.w.MouseEvent('mousemove', { bubbles: true, clientX: 40, clientY: 40 }));
  await sleep(80);
  return card(d);
};
{
  const store = { marked: { global: [], sites: { [HOST]: ['Smart Service Analytics'] } } };
  const h = loadNew(HTML, { url: `https://${HOST}/admin/projects`, storage: store, extra: (w) => {
    w.chrome.storage.local.set = async (o) => Object.assign(store, o);
    w.Range.prototype.getClientRects = () => [{ left: 0, right: 1000, top: 0, bottom: 1000 }];
  } });
  const r = await h.call({ ...opts, marked: ['Smart Service Analytics'] });
  t('setup: the marked text is untranslated', r.issues.find((i) => i.text === 'Smart Service Analytics')?.marked);
  const c = await point(h, 'Smart Service Analytics');
  const btns = c ? [...c.shadowRoot.querySelectorAll('button')] : [];
  t('card on marked text: Unmark, Ignore and OK', btns.map((b) => b.textContent).join() === 'Unmark,Ignore,OK', btns.map((b) => b.textContent).join());
  const before = (await h.call({ type: 'status' })).result;
  userClick(h.w, btns.find((b) => b.textContent === 'OK')); await sleep(400);
  const same = (await h.call({ type: 'status' })).result;
  t('card: OK only closes the card (same tab, same counts, nothing saved)', !card(h.w.document) && JSON.stringify(same.stats) === JSON.stringify(before.stats) && same.issues.find((i) => i.text === 'Smart Service Analytics')?.marked && !store.ignore, JSON.stringify(same.stats));
  const c2 = await point(h, 'Smart Service Analytics');
  userClick(h.w, [...c2.shadowRoot.querySelectorAll('button')].find((b) => b.textContent === 'Unmark')); await sleep(400);
  const st = (await h.call({ type: 'status' })).result;
  const it = st.issues.find((i) => i.text === 'Smart Service Analytics');
  t('card on marked text: Unmark moves it back to Unclear', it?.verdict === 'unsure' && !it.marked, JSON.stringify(it));
  t('card on marked text: it is not on the ignore list, and Translated did not go up', !(store.ignore?.sites?.[HOST] || []).length && !store.marked.sites[HOST].length && st.stats.okN === base.stats.okN, JSON.stringify([store, st.stats.okN]));
  const style = [...h.w.document.querySelectorAll('style')].map((s) => s.textContent).join('');
  t('card on marked text: its orange wavy underline is back', [...h.w.CSS.highlights._m.entries()].some(([k, v]) => /-unsure$/.test(k) && [...v.s].some((rg) => rg.startContainer?.textContent === 'Smart Service Analytics' || rg.toString?.() === 'Smart Service Analytics')) && /wavy #e8590c/.test(style));
}
// reported: OK on a red (untranslated) or orange (unclear) word must not unmark it or move it to Ignored
{
  const store = {};
  const h = loadNew(HTML, { url: `https://${HOST}/admin/projects`, storage: store, extra: (w) => {
    w.chrome.storage.local.set = async (o) => Object.assign(store, o);
    w.Range.prototype.getClientRects = () => [{ left: 0, right: 1000, top: 0, bottom: 1000 }];
  } });
  const r0 = await h.call(opts);
  const hl = () => Object.fromEntries([...h.w.CSS.highlights._m.entries()].map(([k, v]) => [k.replace(/^tc2-\w+-/, ''), [...v.s].map((rg) => rg.startContainer.textContent || rg.startContainer.nodeValue)]));
  for (const [word, tab] of [['Customer Support Hub', 'bad'], ['Skill Scout', 'unsure']]) {
    const c = await point(h, word);
    userClick(h.w, [...c.shadowRoot.querySelectorAll('button')].find((b) => b.textContent === 'OK')); await sleep(400);
    const r = (await h.call({ type: 'status' })).result;
    t(`OK on "${word}": the card closes`, !card(h.w.document));
    t(`OK on "${word}": it stays in its tab (${tab}) and keeps its underline`, r.issues.find((i) => i.text === word)?.verdict === tab && (hl()[tab] || []).some((x) => x && x.includes(word)), JSON.stringify(hl()[tab]));
    t(`OK on "${word}": the counts don't change and nothing is saved`, JSON.stringify(r.stats) === JSON.stringify(r0.stats) && !store.ignore && !store.marked, JSON.stringify([r0.stats, r.stats, store]));
  }
  // Ignore is the separate, labelled action; Restore brings it back
  const c = await point(h, 'Customer Support Hub');
  userClick(h.w, [...c.shadowRoot.querySelectorAll('button')].find((b) => b.textContent === 'Ignore')); await sleep(400);
  const r1 = (await h.call({ type: 'status' })).result;
  const ig = (r1.ignored || []).find((i) => i.text === 'Customer Support Hub');
  t('Ignore: the text moves to the Ignored tab, first, marked as yours, with the tab it came from', ig && ig.byUser && ig.was === 'bad' && r1.ignored[0].byUser && !r1.issues.some((i) => i.text === 'Customer Support Hub'), JSON.stringify(ig));
  t('Ignore (2.0.9): the text leaves the score, so the percentage goes up, and it is counted for the grey slice', r1.score > r0.score && r1.stats.acceptedN === (r0.stats.acceptedN || 0) + 1, `${r0.score} -> ${r1.score}`);
  const r2 = await h.call({ ...opts, ignore: [] }); // what Restore does: the text is off the ignore list, then the page is checked again
  t('Restore: back in Untranslated, with the same counts as before', r2.issues.find((i) => i.text === 'Customer Support Hub')?.verdict === 'bad' && JSON.stringify(r2.stats) === JSON.stringify(r0.stats));
}
{
  const h = loadNew(HTML, { url: `https://${HOST}/admin/projects`, extra: (w) => { w.Range.prototype.getClientRects = () => [{ left: 0, right: 1000, top: 0, bottom: 1000 }]; } });
  await h.call({ ...opts, hoverCard: false });
  t('setting off: pointing at underlined text shows no card', !(await point(h, 'Skill Scout')));
  await h.call({ type: 'tc-hovercard', on: true });
  t('setting switched on from the popup: the card shows, without checking again', !!(await point(h, 'Skill Scout')));
  await h.call({ type: 'tc-hovercard', on: false });
  t('setting switched off again: the open card closes and no new one appears', !card(h.w.document) && !(await point(h, 'Hire Flow')));
}

// Untranslated text you ignored is counted in stats.acceptedN, so the panel can show it (the grey slice of the ring) although it is out of the score.
{
  const r = await scanWith({ ignore: ['Customer Support Hub', 'Inventory Management'] });
  t('accepted untranslated: counted in stats.acceptedN', r.stats.acceptedN === 2 && !base.stats.acceptedN, JSON.stringify({ base: base.stats.acceptedN, r: r.stats.acceptedN }));
  const all = r.issues.filter((i) => i.verdict === 'bad').map((i) => i.text);
  const z = await scanWith({ ignore: ['Customer Support Hub', 'Inventory Management', ...all] });
  t('ignored untranslated (2.0.9): with all of it ignored, nothing untranslated is left in the score, and the panel still knows how much was ignored', z.stats.badN === 0 && z.score > base.score && z.score >= 99 && z.stats.acceptedN > 0, JSON.stringify({ score: z.score, badN: z.stats.badN, acceptedN: z.stats.acceptedN }));
}
{
  // a tiny bit of English on a long German page rounds to 100%: it must show 99%, since something is still not translated
  const long = '<html lang="de"><body>' + Array.from({ length: 80 }, (_, i) => `<p>Die Mitarbeiter haben heute die neuen Berichte für das Quartal ${i} sorgfältig geprüft und anschließend an die Abteilungsleitung weitergegeben.</p>`).join('') + '<p>Save changes</p></body></html>';
  const r = await loadNew(long, { url: 'https://example.de/x' }).call({ ...opts, unsure: true });
  t('score: never 100% while something is untranslated', r.stats.badN === 1 && r.score === 99, JSON.stringify({ score: r.score, badN: r.stats.badN }));
  const clean = await loadNew(long.replace('<p>Save changes</p>', ''), { url: 'https://example.de/x' }).call(opts);
  t('score: 100% when nothing is untranslated', clean.stats.badN === 0 && clean.score === 100, JSON.stringify({ score: clean.score, badN: clean.stats.badN }));
}

// ---------- reported: Hindi Project Management page ("Mostly English", counts, Confirmed warnings only, "hi") ----------
{
  const HI = fs.readFileSync('test/e2e/site/hi-projects.html', 'utf8');
  const hiOpts = { type: 'scan', attrs: true, unsure: true, mode: 'strict', source: false, live: false, verify: true, confirmedOnly: true, related: true, hints: true };
  const scanHi = (lang, o = {}) => loadNew(HI, { url: 'https://knowledge-harvestor.artisanscloud.com/admin/project-management/' }).call({ ...hiOpts, lang, ...o });
  const hi = await scanHi('hi'), en = await scanHi('en');
  const codeSkips = (r) => r.ignored.filter((i) => /\p{Script=Devanagari}/u.test(i.text) && /^Code/.test(i.reason)).map((i) => `${i.text} (${i.reason})`);
  // vowel signs and the virama are combining marks: "सेटिंग्स" has no two letters in a row and was set aside as a code
  t('Hindi words are judged, never set aside as codes', !codeSkips(hi).length && !codeSkips(en).length, JSON.stringify([codeSkips(hi), codeSkips(en)]));
  t('Hindi words: translated on a Hindi check, not translated on an English check', hi.stats.okN > en.stats.okN && en.stats.badN > hi.stats.badN
    && en.issues.some((i) => i.text === 'पूर्ण' && i.verdict === 'bad'), JSON.stringify([hi.stats, en.stats]));
  t('Confirmed warnings only: no unconfirmed warning is listed, they are counted under Ignored', !hi.issues.some((i) => /Not confirmed/.test(i.reason || ''))
    && hi.stats.unconfirmedN > 0 && hi.ignored.some((i) => /Not confirmed by a second model/.test(i.reason)), JSON.stringify(hi.issues.filter((i) => /Not confirmed/.test(i.reason || '')).map((i) => i.text)));
  const off = await scanHi('hi', { confirmedOnly: false });
  t('Confirmed warnings only off: nothing is hidden', !off.stats.unconfirmedN && !off.ignored.some((i) => /Not confirmed/.test(i.reason)));
  t('language menu code "hi" is set aside as a language code', hi.ignored.some((i) => i.text === 'hi' && /Language code/.test(i.reason)) && !hi.issues.some((i) => i.text === 'hi'));
  const words = await loadNew('<html lang="en"><body><main><p>यह पृष्ठ हिंदी में है और इसमें कई वाक्य हैं जो अनुवादित हैं।</p><button>Hi</button><button>No</button><a href="#">de</a></main></body></html>').call({ ...hiOpts, lang: 'hi', confirmedOnly: false });
  t('language codes: Title-case words ("Hi", "No") are still judged, other codes are not set aside', !words.ignored.some((i) => /Language code/.test(i.reason)), JSON.stringify(words.ignored));
}

// report pictures: the page script brings a finding into view for the popup's screenshot, then scrolls back
{
  const h = loadNew(HTML, { url: `https://${HOST}/admin/projects` });
  const r = await h.call(opts);
  const id = r.issues.find((i) => i.verdict === 'bad' || i.verdict === 'unsure')?.occ?.[0]?.id;
  const snap = await h.call({ type: 'tc-snap', id });
  t('snapshot: a finding with no size on screen is reported as not visible (no picture)', snap && snap.ok === false && snap.why === 'hidden', JSON.stringify(snap));
  t('snapshot: an unknown finding is reported as gone', (await h.call({ type: 'tc-snap', id: 999999 })).why === 'gone');
  t('snapshot: done answers', (await h.call({ type: 'tc-snap-done' })).ok === true);
}

// a page with more text items than one check reads is reported as partly checked
{
  const scan = (n) => loadNew('<html lang="de"><body>' + '<p>Speichern</p>'.repeat(n) + '</body></html>', { url: 'https://example.de/long' }).call({ type: 'scan', lang: 'de', source: false, live: false });
  const cut = await scan(6001), whole = await scan(20);
  t('limit: a page over 6,000 text items says it was only partly checked', cut.partial === 'Only the first 6,000 text items on this page were checked', JSON.stringify(cut.partial || cut.error));
  t('limit: a small page is a full check', !whole.partial);
}
// live updates never take focus from someone using the page, and a tooltip already read is not opened again
{
  const h = loadNew('<html lang="de"><body><input id="q"><div id="box"><span><button data-state="closed">?</button></span></div></body></html>', { url: 'https://example.de/tips' });
  const d = h.w.document, focused = [];
  const wire = (b, text) => {
    b.addEventListener('focus', () => { focused.push(text); const tip = d.createElement('div'); tip.setAttribute('role', 'tooltip'); tip.id = 'tip-' + text.length; tip.textContent = text; d.body.append(tip); b.setAttribute('aria-describedby', tip.id); });
    b.addEventListener('blur', () => { d.getElementById(b.getAttribute('aria-describedby'))?.remove(); b.removeAttribute('aria-describedby'); });
  };
  const first = 'Save your changes before leaving', second = 'Delete this project and every file in it';
  wire(d.querySelector('button'), first);
  const tipsIn = async () => (await h.call({ type: 'export' })).issues.filter((x) => x.attr === 'tooltip').map((x) => x.text);
  await h.call({ type: 'scan', lang: 'de', attrs: true, unsure: true, source: false, live: true });
  t('tooltips: read during the check', focused.length === 1 && (await tipsIn()).includes(first), JSON.stringify([focused, await tipsIn()]));
  d.querySelector('#q').focus();
  const wrap = d.createElement('div'); wrap.innerHTML = '<button data-state="closed">!</button>'; wire(wrap.firstChild, second);
  d.querySelector('#box').append(d.querySelector('#box span'), wrap); // the old button is rendered again, and a new one appears
  await sleep(1500);
  t('tooltips: typing is not interrupted by a live update', d.activeElement.id === 'q' && focused.length === 1, JSON.stringify([d.activeElement.id, focused]));
  t('tooltips: one already read stays listed without being opened again', (await tipsIn()).includes(first), JSON.stringify(await tipsIn()));
  d.querySelector('#q').blur();
  d.querySelector('#box').append(wrap);
  await sleep(1500);
  t('tooltips: a new one is read once nothing has focus', focused.join() === [first, second].join() && (await tipsIn()).includes(second), JSON.stringify([focused, await tipsIn()]));
  await h.call({ type: 'clear' });
}
// a check that is overtaken by a newer one never writes into the newer one's results
{
  let held = false;
  const h = loadNew('<html lang="de"><body><p>Save your changes before leaving the page</p><input placeholder="Search all of your projects here"><div id="box"></div></body></html>', { url: 'https://example.de/race', extra: (w) => {
    const real = w.chrome.runtime.sendMessage;
    w.chrome.runtime.sendMessage = (m) => { if (m.type === 'tc-pagelang' && !held) { held = true; return sleep(400).then(() => real(m)); } return real(m); };
  } });
  const slow = h.call({ type: 'scan', lang: 'auto', attrs: true, source: false, live: true });
  await sleep(50);
  const fast = h.call({ type: 'scan', lang: 'de', attrs: false, source: false, live: true });
  const [a, b] = await Promise.all([slow, fast]);
  await sleep(100);
  h.w.document.querySelector('#box').innerHTML = '<p>Delete this project and every file in it</p>';
  await sleep(1500);
  const kinds = (await h.call({ type: 'export' })).issues.map((x) => x.kind);
  t('race: the overtaken check says it was replaced', /newer check/.test(a.error || '') && !b.error, JSON.stringify([a.error, b.error]));
  t('race: a later live update still reflects only the newer check', kinds.length === 2 && kinds.every((k) => k === 'text'), JSON.stringify(kinds));
  await h.call({ type: 'clear' });
}
// shadow roots that left the page are let go (no longer watched), and watched again if they come back
{
  const h = loadNew('<html lang="de"><body><div id="box"><div id="host"></div></div></body></html>', { url: 'https://example.de/shadow', extra: (w) => {
    w.document.querySelector('#host').attachShadow({ mode: 'open' }).innerHTML = '<p>Save your changes before leaving the page</p>';
  } });
  const d = h.w.document, host = d.querySelector('#host'), box = d.querySelector('#box');
  await h.call({ type: 'scan', lang: 'de', source: false, live: true });
  host.remove(); await sleep(1500);
  const sent = h.bgCalls.results;
  host.shadowRoot.querySelector('p').textContent = 'Delete this project and every file in it'; await sleep(1500);
  t('memory: a removed shadow root is no longer watched', h.bgCalls.results === sent, `${sent} -> ${h.bgCalls.results}`);
  box.append(host); await sleep(1500);
  host.shadowRoot.querySelector('p').textContent = 'Invite your colleagues to this training session'; await sleep(1500);
  const texts = (await h.call({ type: 'export' })).issues.map((x) => x.text);
  t('memory: a shadow root that comes back is watched again', texts.includes('Invite your colleagues to this training session'), JSON.stringify(texts));
  await h.call({ type: 'clear' });
}
console.log(`\n2.0.7: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
