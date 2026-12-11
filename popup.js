// Chromium's own namespace has everything this extension uses (scripting, sidePanel...). Some browsers also define a partial `browser`
// object, so `browser` is only used when there is no usable `chrome` (Firefox).
const api = globalThis.chrome?.runtime?.id ? globalThis.chrome : (globalThis.browser ?? globalThis.chrome);
const $ = (s) => document.querySelector(s);
const IS_PANEL = document.body.classList.contains('panel');
const LANGS = 'en es fr de it pt nl sv da no fi pl cs sk hu ro bg hr el tr ru uk ar fa he ur hi bn ta te th vi id ms sw ja ko zh ca'.split(' ');
const VIEWS = { bad: '#tabBad', unsure: '#tabUnsure', bug: '#tabBug', word: '#tabWord', fmt: '#tabFmt', skip: '#tabSkip' };
// Ignore-list learning (learn.js, loaded before this file). Missing in very old builds: then Ignore just adds the term, as before.
const L = globalThis.TCLearn || null;
const english = new Intl.DisplayNames(['en'], { type: 'language' });
const nameOf = (c) => { try { return english.of(c) || c; } catch { return c; } };
const isPdfUrl = (u) => /\.pdf([?#]|$)/i.test(u || '');

// Small inline icons (constants, never page text)
const ICON = {
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  skip: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6"/></svg>',
  check: '<svg class="check" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
};
const CHEV = { left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>', right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>' };

let loads = 0; // page loads of the shown tab (side panel)
let tabId = null, tabUrl = '', host = '', isPdf = false, result = null, view = 'bad', cursor = -1;
let ignoredLast = null; // { term, lang }: the last Ignore, offered "All languages" in the note under the score
let autoErr = ''; // the automatic check on this page failed (the page script's message)
let ign = { global: [], sites: {}, langs: {} }, marked = { global: [], sites: {} }, autoSites = [], mem = L ? L.emptyMemory() : null, occAt = new Map(), lastLearned = [];

// ---------- Language picker: "Page's own language", then English name first, e.g. "German (Deutsch)" ----------
{
  const auto = document.createElement('option');
  auto.value = 'auto';
  auto.textContent = 'Page’s own language';
  $('#lang').append(auto);
}
for (const c of LANGS.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b)))) {
  let native = nameOf(c);
  try { native = new Intl.DisplayNames([c], { type: 'language' }).of(c) || native; } catch {}
  const o = document.createElement('option');
  o.value = c;
  o.textContent = native.toLowerCase() === nameOf(c).toLowerCase() ? nameOf(c) : `${nameOf(c)} (${native})`;
  $('#lang').append(o);
}

function setStatus(msg, err = false) { $('#status').textContent = msg; $('#status').className = err ? 'err' : ''; }
const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
const mode = () => document.querySelector('input[name=mode]:checked')?.value || 'balanced';
const storable = () => ({ unclearMarks: 2, lang: $('#lang').value, mode: mode(), attrs: $('#attrs').checked, unsure: $('#unsure').checked, related: $('#related').checked,
  verify: $('#verify').checked, confirmedOnly: $('#confirmed').checked, interfaceOnly: $('#interfaceOnly').checked, live: $('#live').checked, source: $('#source').checked, hints: $('#hints').checked, hoverCard: $('#hoverCard').checked });
const learnedRules = () => (L && mem && mem.on ? L.rulesFor(mem, host) : []);
// Ignore lists (2.0.9): ign.global and ign.sites hold what is ignored in every language (typed in Settings, or "All languages");
// ign.langs[lang] holds, in the same shape, what was ignored while checking in that language, and is only applied to checks in it.
const normLists = (o) => ({ global: Array.isArray(o?.global) ? o.global : [], sites: o?.sites && typeof o.sites === 'object' ? o.sites : {} });
const normIgnore = (o) => ({ ...normLists(o), langs: Object.fromEntries(Object.entries(o?.langs && typeof o.langs === 'object' ? o.langs : {}).map(([l, x]) => [l, normLists(x)])) });
const ignoreLangs = () => {
  const out = {};
  for (const [l, o] of Object.entries(ign.langs)) { const list = [...o.global, ...(o.sites[host] || [])]; if (list.length) out[l] = list; }
  return out;
};
const options = () => ({ ...storable(), ignore: [...ign.global, ...(ign.sites[host] || [])], ignoreLangs: ignoreLangs(), learned: learnedRules(), marked: [...marked.global, ...(marked.sites[host] || [])] });
const save = () => api.storage.local.set({ opts: storable(), ignore: ign, marked, autoSites, ...(mem ? { learn: mem } : {}) });
const send = (msg) => api.tabs.sendMessage(tabId, msg);
// Browser pages (vivaldi:, chrome:, edge:, opera:, about:...) can never be scripted by an extension.
const BROWSER_PAGE = /^(?:chrome|chrome-extension|chrome-search|chrome-untrusted|devtools|edge|brave|opera|vivaldi|about|view-source|extension|moz-extension):/i;
// The popup injects the page script itself when it can. Some Chromium browsers (Vivaldi) don't give the popup `chrome.scripting`, so the
// background worker, which always has it, does the injection instead.
async function ensureInjected() {
  if (BROWSER_PAGE.test(tabUrl)) throw new Error('chrome: browser page');
  const scripting = api.scripting || globalThis.chrome?.scripting;
  if (scripting?.executeScript) return scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  const r = await api.runtime.sendMessage({ type: 'tc-inject', tabId });
  if (!r || r.error) throw new Error(r?.error || 'The extension could not load its page script. Reload the extension and try again.');
  return r;
}

// ---------- Rendering ----------
const rowsNow = () => (result ? (view === 'skip' ? result.ignored || [] : result.issues.filter((i) => i.verdict === view)) : []);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
function chip(icon, text, title, cls = '') {
  const c = el('span', 'chip ' + cls);
  if (icon) c.insertAdjacentHTML('afterbegin', icon);
  c.append(el('span', '', text));
  if (title) c.title = title;
  return c;
}

function likelyWrongTarget() {
  if (!result || result.score == null || result.score > 50 || result.stats.badN < 3) return null;
  const tally = {};
  let total = 0;
  // interface text only: English chat history, AI answers and descriptions (app data) don't make the page's interface English
  for (const i of result.issues) if (i.verdict === 'bad' && !i.data && /^[a-z]{2,3}$/.test(i.detected || '')) { tally[i.detected] = (tally[i.detected] || 0) + i.len; total += i.len; }
  const [top, w] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0] || [];
  if (!top || w / total < 0.7 || top === result.lang || !LANGS.includes(top)) return null;
  // judged against all the checked text, not just the flagged text: English project names on a page that is mostly Hindi
  // are mostly English among the warnings, but the page itself is not mostly English
  const checked = (result.stats.ok || 0) + (result.stats.bad || 0);
  const share = checked ? w / checked : 0;
  if (!(share > 0.5 && w > (result.stats.ok || 0))) return null;
  // the app itself says it is in the target language (its language menu or stored setting): an English page is then untranslated, not a wrong target
  const untranslated = top === 'en' && !!result.appLang && result.appLang === result.lang;
  return { lang: top, share: Math.round(share * 100), untranslated };
}

function renderChips() {
  const box = $('#chips');
  box.replaceChildren();
  const { stats } = result, src = result.source || {};
  if (result.partial) box.append(chip('', result.partial, 'The rest was not checked: the score and the lists cover only this part', 'partial'));
  const au = result.requested === 'auto' ? result.auto || {} : {};
  const how = au.from === 'app' ? `, from the app’s own setting (${au.appFrom || 'language menu'})` : au.from === 'detected' ? `, detected from ${au.share}% of the page’s text` : '';
  box.append(chip(ICON.globe, nameOf(result.lang), `Checked for ${nameOf(result.lang)}${result.requested === 'auto' ? ` (the page’s own language${how})` : ''}`));
  if (au.weak) { // detection alone, with little text behind it: say so, and offer the language list
    const c = chip('', `Detected: ${au.share}% of the text. Not ${nameOf(result.lang)}?`, `The page doesn’t say its language, so it was detected from its text: ${au.share}% of it reads as ${nameOf(result.lang)}. Click to pick the language yourself.`, 'accepted weak');
    c.setAttribute('role', 'button'); c.tabIndex = 0;
    const pick = () => { const i = $('#langInput'); if (i) { i.focus(); i.select?.(); } };
    c.addEventListener('click', pick);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    box.append(c);
  }
  // every text item found is in exactly one of the counts beside the score, so nothing can be skipped unnoticed
  const scanned = stats.scannedN ?? ['okN', 'badN', 'unsureN', 'bugN', 'nameN', 'skipN'].reduce((n, k) => n + (stats[k] || 0), 0);
  if (scanned && result.kind !== 'pdf') box.append(chip('', `${scanned} scanned`, `Every text item on the page is in exactly one of these: translated + untranslated${stats.unsureN ? ' + unclear' : ''}${stats.bugN ? ' + broken' : ''} + ignored = ${scanned}. Wording and format hints are found in that same text, so they don’t add to it. Ignored: names, codes, technical terms, dates and your ignore list (listed with their reason in the CSV).`));
  if (result.kind === 'pdf') box.append(chip(ICON.doc, `PDF · ${src.pages} p.`, 'PDF document'));
  const m = result.models;
  if (m && $('#verify').checked) {
    const n = 2 + (m.cld3 && m.cld3 !== 'off' ? 1 : 0);
    box.append(chip(ICON.shield, `${n} models`, `Warnings double-checked by tinyld${m.cld3 === 'wasm' ? ', CLD3' : m.cld3 === 'chrome' ? ', Chrome’s CLD' : ''} and franc`));
  }
  if (result.live) box.append(chip('', 'Live', 'Updating as the page changes', 'live'));
  if (src.status === 'used') box.append(chip(ICON.link, `Source: ${src.lang && src.lang !== 'x-default' ? nameOf(src.lang.split('-')[0]) : 'default'}`, 'Compared with the source-language version of this page'));
  if (stats.acceptedN) { // untranslated text you ignored (2.0.9): out of the score, the grey slice of the ring
    const one = stats.acceptedN === 1;
    const c = chip('', `${stats.acceptedN} untranslated ignored by you`, `${one ? 'This untranslated text was' : `These ${stats.acceptedN} untranslated texts were`} ignored by you. ${one ? 'It is' : 'They are'} the grey slice of the ring, not in the score, and part of the ${ignoredCount(stats)} ignored. Click to see ${one ? 'it' : 'them'} in the Ignored tab, where you can restore ${one ? 'it' : 'them'}.`, 'accepted');
    c.insertAdjacentHTML('afterbegin', '<i class="dot" aria-hidden="true"></i>');
    c.setAttribute('role', 'button'); c.tabIndex = 0;
    const open = () => { view = 'skip'; cursor = -1; occAt.clear(); render(); };
    c.addEventListener('click', open);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    box.append(c);
  }
  if (stats.unconfirmedN) {
    const c = chip('', `${stats.unconfirmedN} unconfirmed hidden`, `Confirmed warnings only is on: ${stats.unconfirmedN} ${stats.unconfirmedN === 1 ? 'warning' : 'warnings'} that a second model doesn’t back ${stats.unconfirmedN === 1 ? 'is' : 'are'} hidden. They are listed in the Ignored tab. Click to see them.`, 'accepted');
    c.setAttribute('role', 'button'); c.tabIndex = 0;
    const open = () => { view = 'skip'; cursor = -1; occAt.clear(); render(); };
    c.addEventListener('click', open);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    box.append(c);
  }
  // The chips below the score are parts of its counts, not more text. The ignored parts don't overlap: each ignored place is in exactly one
  // (what you ignored, skipped, names, auto-ignored, unconfirmed, app data, dates), and together they make the Ignored count.
  const tot = ignoredCount(stats);
  const userOther = Math.max(0, (stats.userIgnoredN || 0) - (stats.acceptedN || 0));
  if (userOther) { // 2.0.9: what your ignore list hides on this check, so a missing item is explained
    const more = stats.acceptedN ? ' more' : '';
    box.append(chip(ICON.skip, `${userOther}${more} ${userOther === 1 ? 'item' : 'items'} ignored by you`, `Part of the ${tot} ignored: hidden from this ${nameOf(result.lang)} check by your ignore list (Ignore clicks for ${nameOf(result.lang)}, and terms ignored in all languages)${stats.acceptedN ? `, on top of the ${stats.acceptedN} untranslated ignored by you` : ''}. They are listed in the Ignored tab with Restore.`));
  }
  if (stats.ignoredN) box.append(chip(ICON.skip, `${stats.ignoredN} skipped`, `Part of the ${tot} ignored: codes, IDs, numbers with units, technical terms and language names. What you ignored, names and dates have their own chips.`));
  if (stats.nameN) box.append(chip(ICON.user, `${stats.nameN} ${stats.nameN === 1 ? 'name' : 'names'}`, `Part of the ${tot} ignored: people, places and brands read the same in every language, so they were left alone`));
  const dates = stats.ignoredParts ? stats.ignoredParts.date : 0;
  if (dates) box.append(chip(ICON.skip, `${dates} ${dates === 1 ? 'date or time' : 'dates and times'}`, `Part of the ${tot} ignored: dates and times read the same once translated, so they are not judged for language. Their format is checked under Format.`));
  if (stats.assumedN) box.append(chip('', `${stats.assumedN} assumed`, `Part of the ${stats.okN} translated: unclear short strings counted as translated because the rest of the page is. They are listed in the Ignored tab as “Assumed translated”.`));
  if (stats.learnedN) box.append(chip(ICON.skip, `${stats.learnedN} auto-ignored`, `${stats.ignoredParts ? `Part of the ${tot} ignored: s` : 'S'}kipped by rules learned from your Ignore clicks (Settings › Ignore list)`));
  if (stats.dataSkippedN) box.append(chip(ICON.skip, `${stats.dataSkippedN} app data`, 'Interface only is on: chat messages, AI answers and long text in table cells and cards are set aside, out of the score. They are listed in the Ignored tab.'));
  else if (stats.dataN) box.append(chip('', `${stats.dataN} app data`, `Of the checked text, ${stats.dataN} ${stats.dataN === 1 ? 'item looks' : 'items look'} like app data (chat messages, AI answers, long descriptions), not interface text. They count in the score; turn on Settings › Interface only to leave them out.`));
}

// The Ignored count beside the score, and what it is made of (names and skipped have chips; dates, learned rules and hidden warnings may not)
const ignoredCount = (stats) => (stats.nameN || 0) + (stats.skipN || 0);
function ignoredParts(stats) {
  const g = stats.ignoredParts;
  if (g) { // 2.0.9: the page splits the ignored places into parts that add up to the total
    const acc = Math.min(stats.acceptedN || 0, g.user);
    return [[acc, 'untranslated ignored by you'], [g.user - acc, acc ? 'more ignored by you' : 'ignored by you'], [g.other, 'skipped'], [g.name, g.name === 1 ? 'name' : 'names'],
      [g.learned, 'auto-ignored'], [g.unconfirmed, 'unconfirmed hidden'], [g.data, 'app data'], [g.date, g.date === 1 ? 'date or time' : 'dates and times']]
      .filter(([k]) => k).map(([k, l]) => `${k} ${l}`).join(' + ');
  }
  const parts = [[stats.ignoredN, 'skipped'], [stats.nameN, stats.nameN === 1 ? 'name' : 'names'], [stats.learnedN, 'auto-ignored'], [stats.unconfirmedN, 'unconfirmed hidden'], [stats.dataSkippedN, 'app data']];
  const rest = ignoredCount(stats) - parts.reduce((n, [k]) => n + (k || 0), 0);
  if (rest > 0) parts.push([rest, rest === 1 ? 'date or time' : 'dates and times']);
  return rest < 0 ? '' : parts.filter(([k]) => k).map(([k, l]) => `${k} ${l}`).join(' + ');
}

// 2.0.9: the ring is drawn from the counts beside it, one slice per count: translated (green), translated with a wording hint (blue),
// untranslated (red) and untranslated text you ignored (grey). The score is green ÷ (green + blue + red): the grey slice is shown so you
// can see what you set aside, but it is not in the score.
function ringParts(stats) {
  const word = Math.min(stats.wordOkN || 0, stats.okN || 0);
  return [['#arc', Math.max(0, (stats.okN || 0) - word)], ['#arcWord', word], ['#arcBad', stats.badN || 0], ['#arcIgn', stats.acceptedN || 0]];
}
function renderRing(stats, score) {
  const parts = ringParts(stats), total = parts.reduce((n, [, k]) => n + k, 0);
  let start = 0;
  for (const [sel, k] of parts) {
    // a slice that has a count is never drawn thinner than 1% of the ring, so 1 item out of 500 is still visible
    const len = total && k ? Math.max(1, Math.round((k / total) * 1000) / 10) : 0;
    const c = $(sel);
    c.setAttribute('stroke-dasharray', `${len} ${Math.round((100 - len) * 10) / 10}`);
    c.setAttribute('stroke-dashoffset', String(-start));
    start = Math.round((start + len) * 10) / 10;
  }
  const [[, good], [, word], [, bad], [, ign]] = parts;
  const lang = nameOf(result.lang);
  const desc = [`${good} translated`, word && `${word} translated with a wording hint`, `${bad} untranslated`, ign && `${ign} untranslated ignored by you (not in the score)`].filter(Boolean).join(', ');
  $('#ringImg').setAttribute('aria-label', score == null ? 'Nothing to score' : `Score ${score}%: ${desc}`);
  $('#score').title = score == null ? 'Nothing translated or untranslated was found, so there is no score' :
    `Translated share of checked text, in ${lang}: ${good} ÷ (${good}${word ? ` + ${word}` : ''} + ${bad}) = ${score}%, counted in places on the page. `
    + `Green: translated. ${word ? 'Blue: translated, with a wording hint. ' : ''}Red: untranslated. `
    + `${ign ? `Grey: ${ign} untranslated ${ign === 1 ? 'item' : 'items'} you ignored, shown in the ring but not in the score. ` : ''}`
    + 'Unclear, broken and ignored text are left out, and format hints never lower it.';
}

function render() {
  showAuto();
  if (!result) { $('#result').hidden = true; return; }
  $('#result').hidden = false;
  const { stats, score } = result;
  $('#score').textContent = score == null ? '–' : score + '%';
  renderRing(stats, score);
  $('#nOk').textContent = stats.okN;
  $('#nOk').parentElement.title = `Translated: ${stats.okN} ${stats.okN === 1 ? 'place' : 'places'} on the page${stats.assumedN ? `, including ${stats.assumedN} assumed (short strings counted as translated)` : ''}`;
  renderChips();

  const wrong = likelyWrongTarget(), fix = wrong && wrong.lang;
  $('#mismatch').hidden = !fix;
  if (fix && wrong.untranslated) {
    $('#mismatchText').textContent = `Mostly ${nameOf(fix)} (${wrong.share}% of the text), although the app is set to ${nameOf(result.lang)}. This page looks untranslated.`;
    $('#mismatchText').title = `The app’s own language setting (${result.appLangFrom || 'language menu'}) is ${nameOf(result.lang)}, so the ${nameOf(fix)} text is untranslated`;
    $('#mismatchFix').hidden = true;
  } else if (fix) {
    const declared = (result.pageLang || '').toLowerCase().split('-')[0] === fix;
    $('#mismatchText').textContent = `Mostly ${nameOf(fix)} (${wrong.share}% of the text)${declared ? ' — the page’s own language' : ''}. Wrong target?`;
    $('#mismatchText').title = `${wrong.share}% of the checked text looks ${nameOf(fix)}, more than is in ${nameOf(result.lang)}`;
    $('#mismatchFix').hidden = false;
    $('#mismatchFix').textContent = `Check for ${nameOf(fix)}`;
    $('#mismatchFix').onclick = () => { setLang(fix); save().then(() => runScan()); };
  }

  // The summary counts every place on the page; the navigator below counts rows (the same text in several places is one row, ×N).
  const places = { bad: stats.badN, unsure: stats.unsureN, bug: stats.bugN, word: stats.wordN, fmt: stats.fmtN, skip: (stats.nameN || 0) + (stats.skipN || 0) };
  const counts = Object.fromEntries(Object.keys(places).map((k) => [k, k === 'skip' ? (result.ignored || []).length : (result.issues || []).filter((i) => i.verdict === k).length]));
  // a list with nothing in it is hidden, so the summary only shows what was found (Translated and Untranslated always stay)
  $('#tabUnsure').hidden = !stats.unsureN && !counts.unsure;
  $('#tabSkip').hidden = !counts.skip;
  $('#tabBug').hidden = !stats.bugN;
  $('#tabFmt').hidden = !stats.fmtN && !counts.fmt;
  $('#tabWord').hidden = !stats.wordN;
  $('#hintsSep').hidden = $('#tabWord').hidden && $('#tabFmt').hidden; // hints are found in text already counted, so they sit apart
  if ($(VIEWS[view]).hidden) view = 'bad';
  for (const [k, sel] of Object.entries(VIEWS)) {
    $(sel).setAttribute('aria-selected', k === view);
    // (never fewer places than rows; text assumed translated is listed under Ignored too, on top of the ignored places)
    const assumedRows = k === 'skip' ? (result.ignored || []).filter((i) => i.assumed) : [];
    const n = Math.max(places[k] || 0, (counts[k] || 0) - assumedRows.length) + assumedRows.reduce((a, i) => a + (i.count || 1), 0);
    $(sel).querySelector('.n').textContent = n;
    $(sel).dataset.places = n;
    $(sel).title = `${$(sel).dataset.label || ($(sel).dataset.label = $(sel).title)}: ${counts[k] || 0} ${counts[k] === 1 ? 'row' : 'rows'}, ${n} ${n === 1 ? 'place' : 'places'} on the page${k === 'skip' && ignoredParts(stats) ? ` = ${ignoredParts(stats)}` : ''}`;
  }
  $('#legendTip').textContent = $('#hoverCard').checked ? 'Point at underlined text on the page to decide' : 'Decide with the buttons on each row below';

  const list = $('#list');
  list.replaceChildren();
  const rows = rowsNow();
  if (cursor >= rows.length) cursor = -1;
  $('#pos').textContent = `${cursor + 1} / ${rows.length}`;
  $('#prev').disabled = $('#next').disabled = !rows.length;
  if (!rows.length) {
    list.append(el('li', 'empty', { bad: 'Nothing untranslated', unsure: 'Nothing unclear', bug: 'No broken text', word: 'No wording hints', fmt: 'No format hints', skip: 'Nothing ignored' }[view]));
    return;
  }
  rows.forEach((i, idx) => {
    const li = el('li', i.verdict + (idx === cursor ? ' current' : ''));
    const b = el('button');
    const sn = el('span', 'snippet'); sn.append(el('span', 'hl', i.text)); b.append(sn); // page text is always inserted as text, never HTML; .hl marks it like the page does
    // where it is: the copy currently shown, e.g. "button · Navigation › “Settings”"
    const occ = i.occ || [], at = Math.min(occAt.get(i.id) || 0, Math.max(occ.length - 1, 0)), o = occ[at];
    const whereTxt = (o && o.where) || (at === 0 && i.context && [i.context.kind, i.context.path].filter(Boolean).join(' · ')) || '';
    if (whereTxt) b.append(el('span', 'where', whereTxt));
    if (o && (o.before || o.after)) b.append(el('span', 'near', `${o.before ? o.before + ' ' : ''}[ … ]${o.after ? ' ' + o.after : ''}`));
    const meta = el('span', 'meta');
    if ((i.count || 1) > 1) { const c = el('span', 'tag count', `×${i.count}`); c.title = `Appears ${i.count} times on this page — click again to go to the next one`; meta.append(c); }
    const det = i.detected && i.detected.length <= 3 ? nameOf(i.detected) : i.detected;
    if (det) meta.append(el('span', 'tag', det));
    if (i.kind === 'pdf') meta.append(el('span', 'tag', `p.${i.page}${i.pages && i.pages.length > 1 ? ` +${i.pages.length - 1}` : ''}`));
    if (i.kind === 'attr') meta.append(el('span', 'tag', i.attr));
    if (i.votes) { // how the three models voted: red = other language, green = target, grey = abstained
      const agreeBox = el('span', 'agree');
      const pips = el('span', 'pips' + (i.confirmed ? ' confirmed' : ''));
      pips.title = `tinyld: ${i.votes.tinyld} · CLD3: ${i.votes.cld3} · franc: ${i.votes.franc}`;
      for (const k of ['tinyld', 'cld3', 'franc']) pips.append(el('i', 'pip ' + i.votes[k]));
      if (i.confirmed) pips.insertAdjacentHTML('beforeend', ICON.check);
      const n = ['tinyld', 'cld3', 'franc'].filter((k) => i.votes[k] === 'other').length;
      agreeBox.append(pips, el('span', '', `${n}/3`));
      agreeBox.style.marginLeft = 'auto';
      meta.append(agreeBox);
    }
    b.append(meta);
    if (i.reason) b.append(el('span', 'why', i.reason));
    b.title = (i.reason || 'Too short or ambiguous to judge') + (i.marked && i.modelReason ? `\nModels: ${i.modelReason}` : '');
    // a click on the selected row moves on to the next place the same text appears; coming back to a row resumes where you left it
    b.addEventListener('click', () => {
      if (cursor === idx && occ.length > 1) occAt.set(i.id, (at + 1) % occ.length);
      cursor = idx; focusRow(i); render();
    });
    li.append(b);
    if (occ.length > 1 && idx === cursor) { // previous / next copy of this text
      li.classList.add('has-occ');
      const nav = el('div', 'occnav');
      const go = (d) => { occAt.set(i.id, (at + d + occ.length) % occ.length); focusRow(i); render(); };
      const prev = el('button', 'icon sm occ-prev'); prev.innerHTML = CHEV.left; prev.title = 'Previous place with this text'; prev.setAttribute('aria-label', prev.title); prev.addEventListener('click', () => go(-1));
      const next = el('button', 'icon sm occ-next'); next.innerHTML = CHEV.right; next.title = 'Next place with this text'; next.setAttribute('aria-label', next.title); next.addEventListener('click', () => go(1));
      nav.append(prev, el('span', 'occpos', `Copy ${at + 1} of ${occ.length}`), next);
      li.append(nav);
    }
    if (i.verdict === 'skip' && i.byUser) { // ignored by you: restore it to the tab it came from
      const acts = el('div', 'acts');
      const back = { bad: 'Untranslated', unsure: 'Unclear', name: 'the check', skip: 'the check' }[i.was] || 'the check';
      const r = el('button', 'ignore-btn restore-btn', 'Restore');
      r.title = `Take it off the ignore list: back to ${back}`;
      r.addEventListener('click', () => removeIgnore(i.text));
      acts.append(r);
      li.append(acts);
    }
    if ((i.verdict === 'bad' || i.verdict === 'unsure') && i.text.length <= 60) { // one-click "never flag this" / "this is untranslated"
      const acts = el('div', 'acts');
      if (i.verdict === 'unsure') {
        const m = el('button', 'mark-btn', 'Untranslated');
        m.title = (i.count || 1) > 1 ? `Mark as untranslated (all ${i.count} places) and keep listing it there` : 'Mark as untranslated and keep listing it there';
        m.addEventListener('click', () => addMarked(i.text));
        acts.append(m);
      } else if (i.marked) {
        const m = el('button', 'mark-btn', 'Unmark');
        m.title = 'You marked this as untranslated: let the language models judge it again';
        m.addEventListener('click', () => removeMarked(i.text));
        acts.append(m);
      }
      const x = el('button', 'ignore-btn', 'Ignore');
      x.title = (i.count || 1) > 1 ? `Never flag this text (all ${i.count} places)` : 'Never flag this text';
      x.addEventListener('click', () => addIgnore(i.text, i));
      acts.append(x);
      li.append(acts);
    }
    list.append(li);
  });
}

async function focusRow(i) {
  if (result.kind === 'pdf') { // jump to the page in the browser's PDF viewer and copy the snippet for Ctrl+F
    try { await api.tabs.update(tabId, { url: `${tabUrl.split('#')[0]}#page=${i.page}` }); } catch {}
    try { await navigator.clipboard.writeText(i.text.slice(0, 80)); setStatus(`Page ${i.page} · snippet copied, press Ctrl+F to find it`); } catch { setStatus(`Page ${i.page}`); }
    return;
  }
  const occ = i.occ || [], o = occ[Math.min(occAt.get(i.id) || 0, Math.max(occ.length - 1, 0))];
  return send({ type: 'focus', id: o ? o.id : i.id }).catch(() => setStatus('Page changed — check again.', true));
}
function step(d) {
  const rows = rowsNow();
  if (!rows.length) return;
  cursor = (cursor + d + rows.length) % rows.length;
  focusRow(rows[cursor]);
  render();
  $('#list .current')?.scrollIntoView({ block: 'nearest' });
}
for (const [k, sel] of Object.entries(VIEWS)) $(sel).onclick = () => { view = k; cursor = -1; occAt.clear(); render(); };
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);

// ---------- Searchable language picker ----------
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); // "espanol" finds "español"
const picker = (() => {
  const input = $('#langInput'), list = $('#langList'), sel = $('#lang');
  const items = [...sel.options].map((o) => ({ value: o.value, label: o.textContent, hay: fold(`${o.textContent} ${o.value}${o.value === 'auto' ? ' auto page own declared' : ''}`) }));
  let shown = [], active = -1, open = false;
  const sync = () => { input.value = items.find((i) => i.value === sel.value)?.label || ''; };
  function filter(q) {
    const toks = fold(q).split(/\s+/).filter(Boolean);
    if (!toks.length) return items;
    const rank = (it) => { const l = fold(it.label); return l.startsWith(toks[0]) ? 0 : l.split(/[\s(]+/).some((w) => w.startsWith(toks[0])) ? 1 : 2; };
    return items.filter((it) => toks.every((t) => it.hay.includes(t))).sort((a, b) => rank(a) - rank(b));
  }
  function setActive(i) {
    active = i;
    [...list.children].forEach((li, k) => li.classList.toggle('active', k === i));
    const cur = list.children[i];
    if (cur) { input.setAttribute('aria-activedescendant', cur.id); cur.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  }
  function draw(q) {
    shown = filter(q);
    list.replaceChildren();
    if (!shown.length) { list.append(el('li', 'none', 'No matching language')); setActive(-1); return; }
    shown.forEach((it, i) => {
      const li = el('li', '', it.label);
      li.id = 'lang-opt-' + i; li.dataset.value = it.value;
      li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(it.value === sel.value));
      list.append(li);
    });
    setActive(q.trim() ? 0 : Math.max(shown.findIndex((it) => it.value === sel.value), 0));
  }
  function show() { if (open) return; open = true; list.hidden = false; input.setAttribute('aria-expanded', 'true'); document.body.classList.add('picking'); draw(''); }
  function hide() { if (!open) return; open = false; list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); document.body.classList.remove('picking'); sync(); }
  function choose(v) { const changed = sel.value !== v; sel.value = v; hide(); if (changed) sel.dispatchEvent(new Event('change')); }
  input.addEventListener('focus', () => { show(); input.select(); });
  input.addEventListener('click', show);
  input.addEventListener('input', () => { show(); draw(input.value); });
  input.addEventListener('blur', hide);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) show(); else setActive(Math.min(active + 1, shown.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (open) setActive(Math.max(active - 1, 0)); }
    else if (e.key === 'Enter') { if (open && shown[active]) { e.preventDefault(); choose(shown[active].value); } }
    else if (e.key === 'Escape') { if (open) { e.preventDefault(); e.stopPropagation(); hide(); } }
    else if (e.key === 'Tab') hide();
  });
  list.addEventListener('mousedown', (e) => { e.preventDefault(); const li = e.target.closest('li[data-value]'); if (li) choose(li.dataset.value); });
  $('#langBox .chev').addEventListener('mousedown', (e) => { e.preventDefault(); if (open) hide(); else { input.focus(); show(); } });
  return { sync };
})();
function setLang(v) { $('#lang').value = v; picker.sync(); }

// ---------- Scan (web page or PDF) ----------
const loadScript = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.append(s); });

// A local file needs "Allow access to file URLs" AND the optional file:///* host permission. The permission is requested in the click
// itself (see the Check button), because browsers only allow permission requests right after a click; the file is read only once both are
// in place, so no refused read is logged as an error.
async function fetchPdf(url, fileGrant) {
  const get = async () => { const r = await fetch(url, { credentials: 'include' }); if (!r.ok) throw new Error('HTTP ' + r.status); return new Uint8Array(await r.arrayBuffer()); };
  if (/^file:/.test(url)) {
    const allowed = await new Promise((r) => { try { api.extension.isAllowedFileSchemeAccess(r); } catch { r(true); } });
    if (!allowed) throw new Error('Local PDFs need “Allow access to file URLs” turned on for this extension (open the extensions page, then Details).');
    let granted = false;
    try { granted = await (fileGrant || api.permissions.contains({ origins: ['file:///*'] })); } catch {}
    if (!granted) throw new Error('Couldn’t read this local PDF: click Check PDF again and allow the extension to read local files.');
    try { return await get(); } catch { throw new Error('Couldn’t read this local PDF.'); }
  }
  try { return await get(); } catch (e) {
    if (/^https?:/.test(url)) { // ask once for access to this site, then retry
      let granted = false;
      try { granted = await api.permissions.request({ origins: [new URL(url).origin + '/*'] }); } catch {}
      if (granted) { try { return await get(); } catch {} }
    }
    throw new Error('Couldn’t download this PDF (it may need a sign-in or block downloads).');
  }
}

async function runPdf(url, params, fileGrant) {
  await loadScript('vendor/pdf.min.js');
  await loadScript('pdfcheck.js');
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = api.runtime.getURL('vendor/pdf.worker.min.js');
  const data = await fetchPdf(url, fileGrant);
  const res = await window.TCPDF.analyzePdf({
    pdfjs: window.pdfjsLib, data, params, send: (m) => api.runtime.sendMessage(m),
    onProgress: (e) => setStatus(e.stage === 'read' ? `Reading page ${e.page} of ${e.pages}…` : 'Checking text…'),
  });
  if (res.error) throw new Error(res.error);
  return res;
}

async function runScan({ keepView = false, fileGrant } = {}) {
  if (!keepView) { ignoredLast = null; showIgnored(); }
  const btn = $('#scan');
  btn.disabled = true;
  setStatus('Checking…');
  // the side panel follows tab switches: the check stays with the tab and page it was started on
  const at = tabId, url = tabUrl, load = loads, pdf = isPdf, opts = options();
  const gone = () => tabId !== at || loads !== load;
  const drop = () => setStatus(tabId === at ? 'The page changed while it was being checked. Check again.' : '');
  try {
    let res;
    if (pdf) res = await runPdf(url, opts, fileGrant);
    else { await ensureInjected(); if (gone()) return drop(); res = await api.tabs.sendMessage(at, { type: 'scan', ...opts }); }
    if (gone()) return drop();
    if (res?.error) throw new Error(res.error);
    result = res; view = keepView ? view : 'bad'; cursor = -1; occAt.clear(); // after Ignore the person stays on the list they were working in
    if (!pdf) autoErr = ''; // a check that worked replaces an automatic one that failed
    setStatus('');
    renderLangIgnores(); // the checked language comes first in Settings › Ignored in one language
    render();
  } catch (e) {
    if (gone()) return drop();
    result = null; render();
    const m = String(e.message || e);
    setStatus(/Cannot access|extensions gallery|chrome:|activeTab|permission|cannot be scripted/i.test(m) && !isPdf
      ? (IS_PANEL ? 'Click the toolbar icon on this tab once to allow checking it.' : 'This page can’t be checked (browser or store page).')
      : m, true);
  } finally { btn.disabled = false; }
}
$('#scan').onclick = () => {
  // Local PDF: ask for local-file access now, while this is still the click (no-op once granted). Done before any await on purpose.
  let fileGrant;
  if (isPdf && /^file:/.test(tabUrl)) { try { fileGrant = Promise.resolve(api.permissions.request({ origins: ['file:///*'] })).catch(() => false); } catch { fileGrant = Promise.resolve(false); } }
  return runScan({ fileGrant });
};
$('#clear').onclick = async () => { if (!isPdf) { try { await send({ type: 'clear' }); } catch {} } result = null; render(); setStatus(''); };

// ---------- Settings drawer ----------
const MODE_HINT = { relaxed: 'Assumes unclear text is translated. Fewest warnings.', balanced: 'Assumes very short unclear text is translated when the rest of the page is.', strict: 'Lists everything unclear. Most warnings.' };
const showModeHint = () => { $('#modeHint').textContent = MODE_HINT[mode()]; };
document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', showModeHint));
$('#settingsBtn').onclick = () => { const open = $('#settings').hidden; $('#settings').hidden = !open; $('#settingsBtn').setAttribute('aria-expanded', open); };

// ---------- Never-flag lists (this site + all sites), import / export ----------
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const drop = (lists, term) => { lists.global = lists.global.filter((x) => !same(x, term)); for (const h of Object.keys(lists.sites)) lists.sites[h] = lists.sites[h].filter((x) => !same(x, term)); };
// off the ignore lists: the all-language ones, and the given language's (every language's when none is given)
const dropIgnore = (term, lang) => {
  drop(ign, term);
  for (const [l, o] of Object.entries(ign.langs)) if (lang === undefined || l === lang) { drop(o, term); if (!o.global.length && !Object.values(o.sites).some((x) => x.length)) delete ign.langs[l]; }
};
const short = (term) => (term.length > 40 ? term.slice(0, 40) + '…' : term);
const siteList = (o) => (host ? (o.sites[host] = o.sites[host] || []) : o.global);
// "Untranslated" on an unclear item: listed as untranslated on every check of this site (all sites when there is no site), until Unmark.
async function addMarked(term) {
  const list = host ? (marked.sites[host] = marked.sites[host] || []) : marked.global;
  if (!list.some((x) => same(x, term))) list.push(term);
  dropIgnore(term); // the latest decision wins
  syncIgnoreBoxes();
  await save();
  await runScan({ keepView: true });
  setStatus(`“${term.length > 40 ? term.slice(0, 40) + '…' : term}” moved to Untranslated.`);
}
async function removeMarked(term) {
  drop(marked, term);
  syncIgnoreBoxes();
  await save();
  await runScan({ keepView: true });
}
// Restore from the Ignored tab: off the ignore list (this site and all sites; all languages and the language checked), so the next check
// lists it where the models put it. What was ignored for another language only stays ignored there.
async function removeIgnore(term) {
  dropIgnore(term, result?.lang || '');
  syncIgnoreBoxes();
  await save();
  await runScan({ keepView: true });
  setStatus(`“${short(term)}” restored.`);
}
// Ignore: for the language that was checked only (2.0.9). Switching the check to another language lists the text again there.
// With no language known it goes on the all-language list, as before.
async function addIgnore(term, issue) {
  const lang = result?.lang || '';
  const lists = lang ? (ign.langs[lang] = ign.langs[lang] || { global: [], sites: {} }) : ign;
  const list = siteList(lists);
  if (!list.some((x) => same(x, term))) list.push(term);
  drop(marked, term); // the latest decision wins
  ignoredLast = lang ? { term, lang } : null; showIgnored();
  // learning: remember what was ignored and where; three similar Ignores make a rule (see learn.js)
  if (L && mem && mem.on && issue) {
    const r = L.record(mem, { text: term, host, slot: issue.slot || '', lang: result?.lang || '' }); // a rule belongs to the language that was checked
    mem = r.mem; lastLearned = r.learned;
    showLearned();
    renderLearned();
  }
  syncIgnoreBoxes();
  await save();
  runScan({ keepView: true });
}
function showIgnored() {
  $('#ignoreNote').hidden = !ignoredLast;
  if (ignoredLast) $('#ignoreText').textContent = `“${short(ignoredLast.term)}” ignored in ${nameOf(ignoredLast.lang)} only.`;
}
// "All languages": a brand or product name that must never be translated is ignored whatever language the page is checked in
async function ignoreInAllLanguages(term) {
  dropIgnore(term);
  const list = siteList(ign);
  if (!list.some((x) => same(x, term))) list.push(term);
  ignoredLast = null; showIgnored();
  syncIgnoreBoxes();
  await save();
  setStatus(`“${short(term)}” ignored in all languages.`);
  runScan({ keepView: true });
}
$('#ignoreAll').onclick = () => { if (ignoredLast) ignoreInAllLanguages(ignoredLast.term); };
function showLearned() {
  $('#learnNote').hidden = !lastLearned.length;
  if (!lastLearned.length) return;
  $('#learnText').textContent = `Learned: skipping ${lastLearned.map((r) => L.describeRule(r, host)).join('; ')}.`;
}
$('#learnUndo').onclick = async () => {
  for (const r of lastLearned) mem = L.reject(mem, r);
  lastLearned = []; showLearned(); renderLearned();
  await save();
  runScan({ keepView: true });
};
function renderLearned() {
  const box = $('#learnedList');
  box.replaceChildren();
  if (!L || !mem) { box.hidden = true; return; }
  $('#learn').checked = mem.on;
  const rules = mem.rules.filter((r) => r.scope === '*' || r.scope === host);
  if (!rules.length) { box.append(el('li', 'empty', mem.on ? 'Nothing learned for this site yet' : 'Learning is off')); return; }
  for (const r of rules) {
    const li = el('li');
    li.append(el('span', '', L.describeRule(r, host)));
    const x = el('button', '', 'Remove');
    x.title = 'Stop skipping these and don’t learn this again';
    x.addEventListener('click', async () => { mem = L.reject(mem, r); renderLearned(); await save(); });
    li.append(x);
    box.append(li);
  }
}
$('#learn').addEventListener('change', async () => { if (mem) { mem = { ...mem, on: $('#learn').checked }; renderLearned(); await save(); } });
function syncIgnoreBoxes() {
  $('#ignoreGlobal').value = ign.global.join('\n');
  $('#ignoreSite').value = (ign.sites[host] || []).join('\n');
  renderLangIgnores();
  $('#markedSite').value = (marked.sites[host] || []).join('\n');
  $('#markedGlobal').value = marked.global.join('\n');
}
// Settings › Ignored in one language: grouped by language (this site and all sites), each with Remove and "All languages"
function renderLangIgnores() {
  const box = $('#ignoreLangList');
  if (!box) return;
  box.replaceChildren();
  const langs = Object.keys(ign.langs).filter((l) => ign.langs[l].global.length || (ign.langs[l].sites[host] || []).length)
    .sort((a, b) => (a === result?.lang ? -1 : b === result?.lang ? 1 : nameOf(a).localeCompare(nameOf(b))));
  if (!langs.length) { box.append(el('li', 'empty', 'Nothing ignored in one language only for this site')); return; }
  for (const l of langs) {
    const o = ign.langs[l];
    box.append(el('li', 'lang-head', nameOf(l)));
    for (const [term, where] of [...(o.sites[host] || []).map((x) => [x, 'this site']), ...o.global.map((x) => [x, 'all sites'])]) {
      const li = el('li');
      li.append(el('span', '', `${term} (${where})`));
      const all = el('button', '', 'All languages');
      all.title = 'Ignore it in every language (brand and product names)';
      all.addEventListener('click', () => ignoreInAllLanguages(term));
      const x = el('button', '', 'Remove');
      x.title = `List it again on ${nameOf(l)} checks`;
      x.addEventListener('click', async () => { dropIgnore(term, l); syncIgnoreBoxes(); await save(); setStatus(`“${short(term)}” is no longer ignored in ${nameOf(l)}.`); if (result && result.lang === l) runScan({ keepView: true }); });
      li.append(all, x);
      box.append(li);
    }
  }
}
$('#ignoreGlobal').addEventListener('change', () => { ign.global = lines($('#ignoreGlobal').value); save(); });
$('#ignoreSite').addEventListener('change', () => { if (host) { ign.sites[host] = lines($('#ignoreSite').value); save(); } });
$('#markedSite').addEventListener('change', () => { if (host) { marked.sites[host] = lines($('#markedSite').value); save(); } });
$('#markedGlobal').addEventListener('change', () => { marked.global = lines($('#markedGlobal').value); save(); });

function download(name, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$('#expIgnore').onclick = () => download('translation-check-ignore-list.json', 'application/json', JSON.stringify({ version: 2, ...ign, learned: mem ? mem.rules : [], marked }, null, 2));
$('#impIgnore').onclick = () => $('#impFile').click();
$('#impFile').addEventListener('change', async () => {
  try {
    const d = JSON.parse(await $('#impFile').files[0].text());
    const clean = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()) : []);
    const merge = (into, from) => {
      into.global = [...new Set([...into.global, ...clean(from.global)])];
      for (const [h, l] of Object.entries(from.sites || {})) into.sites[h] = [...new Set([...(into.sites[h] || []), ...clean(l)])];
    };
    merge(ign, d);
    for (const [l, o] of Object.entries(d.langs && typeof d.langs === 'object' ? d.langs : {})) { // files exported since 2.0.9: ignored per language
      if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]+)?$/.test(l) || !o || typeof o !== 'object') continue;
      merge(ign.langs[l] = ign.langs[l] || { global: [], sites: {} }, o);
    }
    if (d.marked && typeof d.marked === 'object') { // files exported since "Mark untranslated" also carry the marked texts
      marked.global = [...new Set([...marked.global, ...clean(d.marked.global)])];
      for (const [h, l] of Object.entries(d.marked.sites || {})) marked.sites[h] = [...new Set([...(marked.sites[h] || []), ...clean(l)])];
    }
    if (L && mem && Array.isArray(d.learned)) { // version 2 files also carry learned rules
      const have = new Set(mem.rules.map((r) => `${r.type}|${r.scope}|${r.value}`));
      mem = L.loadMemory({ ...mem, rules: [...mem.rules, ...d.learned.filter((r) => r && !have.has(`${r.type}|${r.scope}|${r.value}`))] });
      renderLearned();
    }
    syncIgnoreBoxes(); await save(); setStatus('Ignore list imported.');
  } catch { setStatus('That file isn’t a valid ignore list.', true); }
  $('#impFile').value = '';
});

// ---------- Export (CSV / HTML report) ----------
// (an apostrophe keeps page text that starts like a formula, "=…" or "+…", from being run by the spreadsheet that opens the file)
const csvCell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r＝＋－＠]/, "'$&").replace(/"/g, '""')}"`;
const LABEL = { bad: 'Not translated', unsure: 'Needs review', bug: 'Broken text', word: 'Wording hint', fmt: 'Format hint', skip: 'Ignored' };
// A warning hidden by "Confirmed warnings only" is not a decision that the text is fine: it is listed as "Needs review", not as Ignored.
const typeOf = (i) => (i.verdict === 'skip' && i.unconfirmed ? 'Needs review' : LABEL[i.verdict]);
// One line per field: several locations are separated by " | ", never by a line break (a line break inside a field splits the row in text
// editors and breaks some spreadsheet imports).
const flat = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
const SEP = ' | ';
const places = (i) => (i.occurrences || []).map((o) => flat([o.where, o.selector].filter(Boolean).join(' — '))).join(SEP);
const contexts = (i) => (i.occurrences && i.occurrences.length ? i.occurrences.map((o) => flat(o.where) || where(i)).join(SEP) : flat(i.context ? [i.context.kind, i.context.path].filter(Boolean).join(' · ') : ''));
const nearText = (i) => {
  const occ = (i.occurrences || []).filter((o) => o.before || o.after);
  if (occ.length) return occ.map((o) => flat(`${o.before} [${i.text}] ${o.after}`)).join(SEP);
  const c = i.context;
  return c && c.path ? flat(`[${i.text}] in ${c.path}`) : flat(`[${i.text}]`); // nothing around it on the page: say where it sits instead
};
// what kind of element the text is in (tab, heading, table cell, badge, button, placeholder…), or the PDF page
const where = (i) => (i.kind === 'pdf' ? `page ${i.pages && i.pages.length > 1 ? i.pages.join(', ') : i.page}` : i.kind === 'attr' ? (i.context?.kind || i.attr + ' attribute') : (i.context?.kind || i.occurrences?.[0]?.where?.split(' · ')[0] || 'text'));
// the detected language with how many models named it ("en (2/3 models)"); a language only one model guessed is "unknown", not a fact
// (English found by the dictionary is named as such: "en (dictionary)")
const detectedOf = (i) => {
  if (i.verdict === 'bug' || i.verdict === 'fmt' || i.verdict === 'word' || i.verdict === 'skip') return 'n/a';
  if (!i.detected) return 'unknown';
  if (i.dictionary) return `${i.detected} (dictionary)`;
  if (i.detectedN == null) return i.detected;
  return i.detectedN >= 2 ? `${i.detected} (${i.detectedN}/3 models)` : 'unknown';
};
// for text you marked as untranslated, the models' own reading is kept next to your mark
const reasonOf = (i) => flat(i.marked && i.modelReason ? `${i.reason}; models: ${i.modelReason}` : i.reason || (i.verdict === 'unsure' ? 'Too short or ambiguous to judge' : ''));
const agree = (i) => (i.votes ? `${['tinyld', 'cld3', 'franc'].filter((k) => i.votes[k] === 'other').length}/3 models${i.confirmed ? ' (confirmed)' : ''}` : '');

async function getExport() {
  const d = result && result.kind === 'pdf'
    ? { url: tabUrl, title: 'PDF document', lang: result.lang, generated: new Date().toISOString(), issues: result.allIssues.map((i) => ({ ...i, selector: '' })) }
    : await send({ type: 'export' });
  if (!d || !d.issues.length) throw new Error('Nothing to export yet — run a check first.');
  return d;
}
$('#expCsv').onclick = async () => {
  try {
    const d = await getExport();
    // new columns go at the end, so existing spreadsheets and scripts that read the first eight keep working
    const head = ['type', 'text', 'reason', 'detected language', 'model agreement', 'where', 'selector', 'document', 'occurrences', 'context', 'surrounding text', 'all locations'];
    const rows = d.issues.map((i) => [typeOf(i), flat(i.text), reasonOf(i), detectedOf(i), agree(i) || 'n/a', where(i), i.selector || 'n/a', d.url,
      i.count || 1, contexts(i), nearText(i), places(i)]);
    download('translation-issues.csv', 'text/csv', '\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n'));
  } catch (e) { setStatus(e.message, true); }
};
// ---------- Pictures in the report: each finding cropped from a screenshot of the page, with the text boxed in its colour ----------
// Chrome allows two screenshots a second, so a long list is capped; the page is scrolled back to where it was afterwards.
const SNAP_MAX = 40, SNAP_GAP = 550, SNAP_PAD = { x: 90, y: 50 }, SNAP_MIN_W = 440, SNAP_OUT_W = 760;
const SNAP_COLOR = { bad: '#d7263d', unsure: '#f08a24', bug: '#7b2cbf', fmt: '#0f9d8a', word: '#3b5bdb' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const snapId = (i) => (i.occ && i.occ[0] ? i.occ[0].id : i.id);
async function cropShot(dataUrl, at, color) {
  const img = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const k = img.width / at.vw; // screenshot pixels per CSS pixel (screen scaling and page zoom included)
  const r = at.rect;
  let w = Math.max(r.w + 2 * SNAP_PAD.x, SNAP_MIN_W), h = r.h + 2 * SNAP_PAD.y;
  let x = r.x + r.w / 2 - w / 2, y = r.y - SNAP_PAD.y;
  w = Math.min(w, at.vw); h = Math.min(h, at.vh);
  x = Math.max(0, Math.min(x, at.vw - w)); y = Math.max(0, Math.min(y, at.vh - h));
  const kh = img.height / at.vh; // (the same, unless the screenshot is missing a bar at the bottom)
  if (kh < k) { h = Math.min(h, img.height / k); y = Math.max(0, Math.min(y, img.height / k - h)); }
  const out = Math.min(1, SNAP_OUT_W / (w * k)) * k; // output pixels per CSS pixel
  const c = document.createElement('canvas');
  c.width = Math.round(w * out); c.height = Math.round(h * out);
  const g = c.getContext('2d');
  g.drawImage(img, x * k, y * k, w * k, h * k, 0, 0, c.width, c.height);
  const bx = (r.x - x - 4) * out, by = (r.y - y - 3) * out, bw = (r.w + 8) * out, bh = (r.h + 6) * out;
  g.fillStyle = color + '22'; g.fillRect(bx, by, bw, bh);
  g.strokeStyle = color; g.lineWidth = Math.max(2, 2.5 * out / k * Math.min(k, 2)); g.strokeRect(bx, by, bw, bh);
  return c.toDataURL('image/jpeg', 0.85);
}
async function takePictures(issues, target) {
  const pics = new Map(), want = issues.filter((i) => SNAP_COLOR[i.verdict]);
  const todo = want.slice(0, SNAP_MAX);
  let note = want.length > todo.length ? `Pictures of the first ${todo.length} of ${want.length} findings.` : '';
  if (!todo.length || result?.kind === 'pdf') return { pics, note: result?.kind === 'pdf' ? 'No pictures for PDF documents.' : note };
  let windowId, url;
  try { ({ windowId, url } = await api.tabs.get(target)); } catch {}
  // a screenshot is of whatever the window is showing, so it is only taken (and only kept) while that is still the checked page
  const showing = async () => {
    const t = await api.tabs.get(target).catch(() => null);
    if (!t || !t.active || t.windowId !== windowId || t.url !== url) throw new Error('the checked tab was no longer showing.');
  };
  let last = 0;
  try {
    for (const [n, i] of todo.entries()) {
      setStatus(`Taking pictures for the report… ${n + 1} / ${todo.length}`);
      let at = null;
      try { at = await api.tabs.sendMessage(target, { type: 'tc-snap', id: snapId(i) }); } catch {}
      if (!at || !at.ok) { pics.set(i, { why: at?.why === 'hidden' ? 'Not visible on the page (hidden, or in a closed menu or tab)' : 'No longer on the page' }); continue; }
      await wait(Math.max(150, SNAP_GAP - (Date.now() - last))); // let the page paint after scrolling, and stay under Chrome's limit
      last = Date.now();
      await showing();
      const shot = await api.tabs.captureVisibleTab(windowId, { format: 'png' });
      await showing();
      pics.set(i, { src: await cropShot(shot, at, SNAP_COLOR[i.verdict]), tooltip: at.tooltip });
    }
  } catch (e) {
    note = `Pictures stopped: ${String(e.message || e).replace(/[.\s]+$/, '')}. Open the extension from its toolbar button on the page, then download the report again.`;
  } finally {
    try { await api.tabs.sendMessage(target, { type: 'tc-snap-done' }); } catch {}
  }
  return { pics, note };
}

// The report puts what needs work first: findings (untranslated and broken text), then what needs a person's decision ("Needs review": unclear
// text, models that disagree, warnings hidden as unconfirmed), then wording and format hints, and last, collapsed, everything that was skipped
// with its reason (names, codes, numbers with units, your ignore list…). Skipped text is not a problem, so the header counts it apart.
// The page itself is drawn by report.js (TCReport.renderReport); this part only turns the scan into its data.
const sectionOf = (i) => (i.verdict === 'bad' || i.verdict === 'bug' ? 'find' : i.verdict === 'unsure' || (i.verdict === 'skip' && i.unconfirmed) ? 'review' : i.verdict === 'word' || i.verdict === 'fmt' ? 'hint' : 'skip');
// the same place listed twice (one tooltip read from two attributes) is one place
const uniqOcc = (i) => { const seen = new Set(); return (i.occurrences || []).filter((o) => { const k = [o.where, o.selector, o.before, o.after].join('\u0001'); if (seen.has(k)) return false; seen.add(k); return true; }); };
const SEVERITY = { bad: 'untranslated', bug: 'broken', unsure: 'review', word: 'wording', fmt: 'format', skip: 'skip' };
function reportItem(i, pics) {
  const p = pics.get(i);
  const occ = uniqOcc(i);
  // "tooltip · Header › Start" -> kind "tooltip", breadcrumb "Header › Start"
  const loc = (o) => { const w = flat(o.where || where(i)); const at = w.indexOf(' · ');
    return { kind: at > 0 ? w.slice(0, at) : w || where(i), breadcrumb: at > 0 ? w.slice(at + 3) : '',
      context: o.before || o.after ? flat(`${o.before || ''} [${i.text}] ${o.after || ''}`) : '', selector: o.selector || '' }; };
  const detail = [i.detected && i.verdict !== 'skip' && i.verdict !== 'word' && i.verdict !== 'fmt' ? `(${i.detected})` : '', agree(i)].filter(Boolean).join(' · ');
  return {
    type: typeOf(i), severity: i.verdict === 'skip' && i.unconfirmed ? 'review' : SEVERITY[i.verdict] || 'skip', text: String(i.text ?? ''), count: i.count || 1,
    why: [reasonOf(i), detail].filter(Boolean).join(' '), flaggedPhrase: i.flaggedPhrase, sourcePhrase: i.sourcePhrase,
    screenshot: p?.src || '', screenshotNote: p && !p.src ? p.why : '', tooltip: !!p?.tooltip,
    where: occ.length ? occ.map(loc) : [{ kind: where(i), breadcrumb: flat(i.context?.path || ''), context: '', selector: i.selector || '' }],
  };
}
function toReportData(d, by, pics, notes, include) {
  let siteName = '';
  try { siteName = new URL(d.url).hostname; } catch {}
  const src = d.source && d.source.status === 'used' && d.source.lang ? d.source.lang.split('-')[0] : 'en';
  const items = (list) => list.map((i) => reportItem(i, pics));
  return { siteName: result?.kind === 'pdf' ? siteName || 'PDF document' : siteName, pageUrl: d.url, targetLanguage: d.lang, sourceLanguage: src,
    timestamp: d.generated, notes, include, findings: items(by.find), review: items(by.review), hints: items(by.hint), skipped: items(by.skip) };
}

// Report: the button opens a short list of the sections to include (remembered); wording hints are never part of the report, only the
// sections chosen are, and pictures are taken only for the cards in them.
const REPORT_SECTIONS = ['findings', 'review', 'hints', 'skipped'];
const incBoxes = () => [...document.querySelectorAll('#reportPick input[data-inc]')];
const reportInclude = () => incBoxes().filter((b) => b.checked).map((b) => b.dataset.inc);
const showPick = (open) => { $('#reportPick').hidden = !open; $('#expHtml').setAttribute('aria-expanded', String(open)); };
for (const b of incBoxes()) b.onchange = () => { $('#expGo').disabled = !reportInclude().length; api.storage.local.set({ reportInclude: reportInclude() }); };
api.storage.local.get('reportInclude').then((d) => {
  if (!Array.isArray(d?.reportInclude)) return;
  for (const b of incBoxes()) b.checked = d.reportInclude.includes(b.dataset.inc);
  $('#expGo').disabled = !reportInclude().length;
}).catch(() => {});
$('#expHtml').onclick = () => showPick($('#reportPick').hidden);
$('#expCancel').onclick = () => showPick(false);

$('#expGo').onclick = async () => {
  const btn = $('#expGo');
  if (btn.disabled) return;
  const include = REPORT_SECTIONS.filter((k) => reportInclude().includes(k));
  if (!include.length) return;
  btn.disabled = true;
  try {
    const R = globalThis.TCReport;
    if (!R) throw new Error('The report page couldn’t load (report.js is missing). Reinstall the extension.');
    const target = tabId; // the side panel follows tab switches; the pictures stay with the exported tab
    const d = await getExport();
    const by = { find: [], review: [], hint: [], skip: [] };
    for (const i of d.issues) if (i.verdict !== 'word') by[sectionOf(i)].push(i); // wording hints stay in the popup only
    const want = [include.includes('findings') ? by.find : [], include.includes('review') ? by.review : [], include.includes('hints') ? by.hint : []].flat();
    const { pics, note } = await takePictures(want, target);
    const shots = [...pics.values()].filter((p) => p.src).length;
    const picNote = note || (!want.length ? 'No pictures: nothing was found to show.' : '');
    const notes = [result?.partial ? `${result.partial}.` : '', picNote];
    download('translation-report.html', 'text/html', R.renderReport(toReportData(d, by, pics, notes, include)));
    showPick(false);
    setStatus(shots ? `Report downloaded with ${shots} ${shots === 1 ? 'picture' : 'pictures'}.` : 'Report downloaded.');
  } catch (e) { setStatus(e.message, true); } finally { btn.disabled = !reportInclude().length; }
};

// ---------- Auto-check a site (optional permission requested only for that site) ----------
// Chrome's permission prompt can close this popup, so the choice is saved first and the background worker registers the page script
// once the permission arrives. Only origins that the manifest lists as optional can be requested: one per scheme, never "*://".
const hostOrigins = (schemes) => schemes.map((sc) => `${sc}://${host}/*`);
$('#auto').addEventListener('change', async (e) => {
  const on = e.target.checked, before = [...autoSites];
  try {
    if (on) {
      const scheme = tabUrl.split(':')[0];
      if (!host || !/^https?$/.test(scheme)) throw new Error('this page type can’t be checked automatically');
      autoSites = [...new Set([...autoSites, host])];
      // 2.0.9: the permission is asked for first, while this is still the click. Saving the list first (an await) used up the click, and the
      // browser then refused the prompt ("This function must be called during a user gesture"; always in Firefox), so auto check never started.
      // The list is saved right after the request has started: the prompt can close this popup, and the worker registers the page script
      // once the permission arrives.
      const asked = Promise.resolve(api.permissions.request({ origins: hostOrigins([scheme]) }));
      const saved = save();
      const granted = await asked;
      await saved;
      if (!granted) { autoSites = before; await save(); e.target.checked = false; showAuto(); setStatus('Auto check is off: the site permission wasn’t given.'); return; }
    } else {
      autoSites = autoSites.filter((h) => h !== host);
      await save();
      for (const o of hostOrigins(['http', 'https'])) { try { await api.permissions.remove({ origins: [o] }); } catch {} }
    }
    try { await api.runtime.sendMessage({ type: 'tc-sync-auto' }); } catch {}
    showAuto();
    if (on) setStatus('Auto check is on: this site is checked each time a page loads, starting with the next load.');
  } catch (err) {
    autoSites = before; try { await save(); } catch {}
    e.target.checked = !on; showAuto();
    console.error('[Translation Check] auto check could not be changed:', err); // the full error, for debugging
    setStatus(on ? 'Couldn’t turn on auto check for this site. Try again, or use Check page.' : 'Couldn’t turn off auto check for this site. Try again.', true);
  }
});
// The line under "Check … automatically": whether it is on, and when this page was last checked (or that the automatic check failed).
function showAuto() {
  const d = $('#autoState');
  if (!d) return;
  const on = $('#auto').checked;
  d.classList.toggle('err', on && !!autoErr);
  if (!on) { d.textContent = $('#auto').disabled ? 'Not available on this page' : 'Off. Runs when the site loads'; return; }
  if (autoErr) { d.textContent = 'On. Auto check couldn’t check this page. Try Check page.'; return; }
  const at = result && result.kind !== 'pdf' && result.checkedAt;
  d.textContent = at ? `On. Last checked at ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'On. Runs when a page of this site loads';
}

for (const id of ['lang', 'attrs', 'unsure', 'related', 'verify', 'confirmed', 'interfaceOnly', 'live', 'source', 'hints', 'hoverCard']) $('#' + id).addEventListener('change', save);
// the card on underlined text is switched on or off on the checked page right away, without checking it again
$('#hoverCard').addEventListener('change', () => { if (result && result.kind !== 'pdf') send({ type: 'tc-hovercard', on: $('#hoverCard').checked }).catch(() => {}); if (result) render(); });
document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', save));
$('#hints').addEventListener('change', render);
$('#verify').addEventListener('change', render);

// ---------- Tabs, side panel, live updates ----------
async function refreshTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id; tabUrl = tab?.url || '';
  try { host = new URL(tabUrl).hostname; } catch { host = ''; }
  isPdf = isPdfUrl(tabUrl);
  $('#scanLabel').textContent = isPdf ? 'Check PDF' : 'Check page';
  $('#scanIcon').innerHTML = isPdf ? '<path d="M6 3h8l4 4v14H6z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14 3v4h4" fill="none" stroke="currentColor" stroke-width="1.8"/>' : '<path d="M7 5l12 7-12 7z"/>';
  $('#hostName').textContent = host || 'site';
  $('#auto').disabled = !/^https?:/.test(tabUrl) || isPdf;
  let allowed = true;
  try { if (/^https?:/.test(tabUrl)) allowed = await api.permissions.contains({ origins: hostOrigins([tabUrl.split(':')[0]]) }); } catch {}
  $('#auto').checked = !!host && autoSites.includes(host) && allowed;
  autoErr = ''; showAuto();
  $('#ignoreSite').disabled = !host; $('#markedSite').disabled = !host;
  syncIgnoreBoxes();
  lastLearned = []; showLearned(); renderLearned();
  ignoredLast = null; showIgnored();
  result = null; cursor = -1; render();
  if (isPdf) return; // PDFs are checked on demand
  try { // restore results if this page was already checked
    const s = await send({ type: 'status' });
    if (s?.result) { result = s.result; setLang(result.requested || result.lang); render(); }
    if (s?.autoError && $('#auto').checked) { autoErr = s.autoError; showAuto(); } // the full error is in the page's console
  } catch {}
}

// Decisions made on the page (the card on underlined text) are saved by the page script: keep this window's copy of the lists in step.
api.storage.onChanged?.addListener((ch, area) => {
  if (area !== 'local') return;
  if (ch.ignore?.newValue) ign = normIgnore(ch.ignore.newValue);
  if (ch.marked?.newValue) marked = { global: ch.marked.newValue.global || [], sites: ch.marked.newValue.sites || {} };
  if (ch.ignore || ch.marked) syncIgnoreBoxes();
});
api.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'tc-result' && sender.tab?.id === tabId) { result = msg.result; render(); }
});
if (IS_PANEL) {
  api.tabs.onActivated.addListener(() => refreshTab());
  api.tabs.onUpdated.addListener((id, info) => { if (id === tabId && info.status === 'loading') { loads++; result = null; render(); } });
}
if (api.sidePanel && !IS_PANEL) {
  $('#openPanel').hidden = false;
  $('#openPanel').onclick = async () => { try { await api.sidePanel.open({ tabId }); window.close(); } catch (e) { setStatus('Could not open the side panel.', true); } };
}

(async () => {
  const d = await api.storage.local.get(['opts', 'ignore', 'autoSites', 'learn', 'marked']);
  autoSites = d.autoSites || [];
  if (L) mem = L.loadMemory(d.learn);
  ign = normIgnore(d.ignore || { global: d.opts?.ignore || [], sites: {} });
  marked = { global: d.marked?.global || [], sites: d.marked?.sites || {} };
  const o = d.opts || {};
  setLang(o.lang || 'auto');
  const m = document.querySelector(`input[name=mode][value=${o.mode || 'balanced'}]`); if (m) m.checked = true;
  if (o.unclearMarks !== 2) o.unsure = true; // 2.0.6: unclear text is underlined in orange by default (switched on once for existing settings)
  for (const [k, id] of [['attrs', 'attrs'], ['unsure', 'unsure'], ['related', 'related'], ['verify', 'verify'], ['confirmedOnly', 'confirmed'], ['interfaceOnly', 'interfaceOnly'], ['live', 'live'], ['source', 'source'], ['hints', 'hints'], ['hoverCard', 'hoverCard']]) if (k in o) $('#' + id).checked = !!o[k];
  showModeHint();
  if (d.opts && o.unclearMarks !== 2) save(); // keep the switched-on setting for automatic checks too
  await refreshTab();
})();
