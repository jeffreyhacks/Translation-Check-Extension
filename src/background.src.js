// Service worker: hosts the language model once for the whole browser (instead of once per tab),
// and sets the toolbar badge.
import { createEngine, norm, groupOf } from './engine.js';
import { createVerifier } from './verify.js';
import { guardShort, HARD } from './guard.js';
import { knownName, nameShape, isLabel } from './names.js';
import { allEnglish, sharedEntirely, englishLike, plainEnglish, mostlyEnglish, ownEntirely, englishWords, hasWordList } from './english.js';
import { targetCompetes } from './engine.js';
import { nonLatinTarget, latinOnly } from './scripts.js';

const api = globalThis.chrome;
const CAPITALISES = new Set(['de', 'lb']); // German capitalises every noun, so a capitalised phrase there says nothing about names
const SCRIPT = /^(Written in |Latin-script text|Identical to the source)/; // a name spelled in another script is still a different script on the page

function cld(text) { // browser's built-in detector, used for languages the bundled model lacks
  return new Promise((resolve) => {
    try {
      const p = api.i18n.detectLanguage(text, resolve);
      if (p && typeof p.then === 'function') p.then(resolve, () => resolve(null));
    } catch (e) { resolve(null); }
  });
}
const engine = createEngine(cld);
const verifier = createVerifier(cld);

async function classify({ lang, texts = [], ctxTexts = [], htmlLang, related, ctx, verify }) {
  const c = ctx ? { ...ctx } : engine.pageContext(ctxTexts, lang, htmlLang);
  c.related = related !== false;
  const verdicts = new Array(texts.length);
  let i = 0;
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (i < texts.length) {
      const k = i++;
      let v = await engine.classify(texts[k], lang, c);
      const kind = v.v !== 'ok' && !SCRIPT.test(v.reason || '') && knownName(texts[k]); // a person, place or brand: not something to translate
      if (kind) { verdicts[k] = { v: 'name', reason: 'Looks like a name', kind }; continue; }
      // English check, every word English ("Executive dashboard", "Session Management"); or every word a word of the target by its own list:
      // the dictionary settles it, so the models are not asked for a second opinion they can't give on two words
      const dictOK = (lang === 'en' && englishLike(texts[k])) || ownEntirely(texts[k], lang);
      if (verify !== false && v.v === 'ok' && !dictOK) {
        // the engine's "fine" is checked by the other two models too (full phrases only); a confident dissent sends it to review
        const r = await verifier.review(texts[k], lang, c.related, c.sources || []);
        if (r) { if (knownName(texts[k])) { verdicts[k] = { v: 'name', reason: 'Looks like a name', kind: knownName(texts[k]) }; continue; } v = r; }
      } else if (verify !== false) v = await verifier.verify(texts[k], lang, v, c.related, { shape: !CAPITALISES.has(lang) && nameShape(texts[k]), sources: c.sources || [] });
      v = guardShort(texts[k], v, lang, c.related);
      v = dictionary(texts[k], v, lang, c.sources || []);
      // On a page in another script, Latin text that merely looks like a name (models disagree, every word capitalised) is listed for a decision
      // ("Wisight Sytems Developer"), not silently counted as a name. Names from the built-in lists were already taken out above.
      if (v.v === 'name' && nonLatinTarget(lang) && latinOnly(texts[k])) v = { v: 'unsure', reason: 'Name or title? Latin letters on a page in another script', votes: v.votes };
      // an unclear text made only of English words must not be cleared later by its section's verdict on a non-English page
      if (v.v === 'unsure' && lang !== 'en' && allEnglish(texts[k])) v = { ...v, enVocab: true };
      // every word also a word of the target language (by its word list: "Status", "Export" on a German page): genuinely shared vocabulary
      if (v.v === 'unsure' && lang !== 'en' && sharedEntirely(texts[k], lang)) v = { ...v, shared: true };
      // an English-only word in it (in the English list, not the target's): never assumed translated by Balanced (see finalize in the page script)
      if (v.v === 'unsure' && lang !== 'en' && latinOnly(texts[k]) && englishWords(texts[k], lang).en >= 1) v = { ...v, enOnly: true };
      // how many of its words are English dictionary words: lets the page tell an English interface label ("Document Repo") from a coined name
      if ((v.v === 'bad' || v.v === 'unsure') && lang !== 'en' && latinOnly(texts[k])) {
        const ws = texts[k].match(/\p{L}[\p{L}\p{M}]*/gu) || [];
        if (ws.length <= 6) v = { ...v, enWords: ws.filter((w) => w.length >= 3 && allEnglish(w)).length };
      }
      // how many models named the detected language: the export names a language one model guessed as "unknown"
      if (v.detected && v.votes && Array.isArray(v.votes.langs) && !v.dictionary) v = { ...v, detectedN: v.votes.langs.filter((l) => l === v.detected || groupOf(l).includes(v.detected)).length };
      verdicts[k] = v.v === 'bad' && isLabel(texts[k]) ? { ...v, label: true } : v; // a warning on plain interface words is not a name, whatever its capitals say
    }
  }));
  return { verdicts, ctx: { sources: c.sources }, models: verifier.status() };
}

// Dictionary evidence that overrides what the models make of a short text (2.0.9 accuracy review on KH Admin; see english.js):
const langName = (l) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(l) || l; } catch (e) { return l; } };
const wordCount = (t) => (t.match(/\p{L}[\p{L}\p{M}'’-]*/gu) || []).length;
function dictionary(text, v, lang, sources) {
  if (v.v === 'bug' || v.v === 'name') return v;
  const hard = v.v === 'bad' && HARD.test(v.reason || '');
  // English check: every word is English. A short phrase like "Executive dashboard" is not Galician because two models said so.
  if (lang === 'en') return v.v === 'unsure' && englishLike(text) ? { v: 'ok', reason: 'English words', votes: v.votes, via: 'dictionary' } : v;
  // every word is a word of the target language by its own list ("Log masuk", "Aktif", "Dil", "Projek / sesi")
  if ((v.v === 'unsure' || (v.v === 'bad' && !hard) || (hard && v.detected === 'en')) && ownEntirely(text, lang)) {
    return { v: 'ok', reason: `Words of ${langName(lang)} (word list)`, votes: v.votes, via: 'dictionary' };
  }
  // plain English wording: never left to the models' scattered guesses, and never assumed translated ("Employees", "Active", "Continue", "Reviewer")
  const englishBad = v.v === 'bad' && v.detected === 'en';
  if (!englishBad && (v.v !== 'ok' || (!v.confirmed && wordCount(text) <= 4)) && plainEnglish(text, lang)) {
    return { ...v, v: 'bad', detected: 'en', reason: 'Looks like English text: every word is everyday English', confirmed: true, dictionary: true };
  }
  // a template left in English with a translated word in it ("Manage active mitarbeiter, send new invitations, and track pending requests")
  if (!englishBad && v.v !== 'bad' && mostlyEnglish(text, lang)) {
    return { ...v, v: 'bad', detected: 'en', reason: 'Looks like English text: most of its words are English', confirmed: true, dictionary: true };
  }
  // A short text the models place in another language that is not on the page, with no English word in it: on a page in a language with a
  // word list, correct labels look like this to the models ("Projektmanagement" French, "Ontologie sperren" Dutch). If tinyld, asked head to
  // head, still finds the target in every word, it is the target; otherwise it is listed for review, not reported as untranslated.
  if (v.v === 'bad' && !hard && v.detected && v.detected !== 'en' && hasWordList(lang) && wordCount(text) <= 3 && !sources.includes(v.detected) &&
      englishWords(text, lang).en === 0 && !allEnglish(text)) {
    const n = wordCount(text), c = targetCompetes(text, lang, v.detected);
    if (c >= n) return { v: 'ok', reason: `${langName(lang)} by a head-to-head reading of every word`, votes: v.votes, via: 'dictionary' };
    // with no word that reads as the target either ("Eliminar todo" on a German page), the models stand; a single word with letters the named
    // language hardly uses ("Projektmanagement" as French: k) goes to review
    const romance = ['fr', 'es', 'it', 'pt', 'ca', 'gl', 'ro'].includes(v.detected);
    if (c === 0 && !(n === 1 && romance && /[kw]/i.test(text))) return v;
    return { v: 'unsure', reason: `Needs review: two language models read ${langName(v.detected)}, but it has no English word and ${langName(v.detected)} is not used elsewhere on the page`, votes: v.votes, review: true, lean: v.detected, via: 'dictionary' };
  }
  return v;
}

// "Page's own language". Many apps switch the interface language without updating <html lang>, which then keeps saying "en".
// English is where untranslated text comes from, so the two directions differ:
//   - the page declares English (or nothing) but most of its longer text is another language (50%+): it is a translation in progress,
//     check it in that language (its English leftovers are what the check is for);
//   - the page declares another language: keep it, even if much of the page is still English (that English is the untranslated part),
//     unless the declared language is essentially absent (under 10%) and another one clearly dominates (60%+): a stale lang attribute.
// The app's own language setting (a stored setting, a language menu: see appdata.js) comes before both when <html lang> says English or nothing:
// many apps never update it (KH keeps lang="en" in every language), and on a page of short labels detection alone guessed Hungarian for German.
function pageLanguage(texts, declaredRaw, appRaw = '', appFrom = '') {
  const declared = declaredRaw ? norm(declaredRaw) : '';
  const app = appRaw ? norm(appRaw) : '';
  const { tally, total } = engine.shares(texts);
  const g = (l) => groupOf(l)[0];
  const ranked = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const topOther = ranked.find(([l]) => l !== 'en');
  const declaredShare = declared ? Object.entries(tally).filter(([l]) => g(l) === g(declared)).reduce((a, [, v]) => a + v, 0) : 0;
  let lang = declared;
  if (total >= 60) {
    if ((!declared || declared === 'en') && topOther && topOther[1] >= 0.5) lang = topOther[0];
    else if (declared && declared !== 'en' && top && declaredShare < 0.1 && top[1] >= 0.6 && g(top[0]) !== g(declared)) lang = top[0];
  }
  if (!lang && top && total >= 60 && top[1] >= 0.4) lang = top[0]; // no lang attribute: the page's own text, when there is enough of it
  let from = lang && lang === declared ? 'declared' : lang ? 'detected' : '';
  if (app && app !== 'en' && (!declared || declared === 'en')) { lang = app; from = 'app'; }
  const share = top ? Math.round(top[1] * 100) : 0;
  return { lang, declared, detected: top ? top[0] : '', share, declaredShare: Math.round(declaredShare * 100), from, app, appFrom,
    // detection decided on its own with under 70% of the text behind it: shown with a way to pick the language instead
    weak: from === 'detected' && share < 70 };
}

// ---------- Sites checked automatically ----------
// The popup saves the site list and asks Chrome for the site's permission. Chrome's permission prompt can close the popup, so the page script
// is registered here, whenever the list or the granted permissions change, instead of in the popup.
let syncing = Promise.resolve();
const syncAuto = () => (syncing = syncing.then(doSyncAuto, doSyncAuto));
async function doSyncAuto() {
  try {
    const { autoSites = [] } = await api.storage.local.get('autoSites');
    const existing = await api.scripting.getRegisteredContentScripts();
    const wanted = new Map();
    for (const host of autoSites) {
      const matches = [];
      for (const scheme of ['http', 'https']) {
        const origin = `${scheme}://${host}/*`;
        try { if (await api.permissions.contains({ origins: [origin] })) matches.push(origin); } catch (e) { /* not a valid host */ }
      }
      if (matches.length) wanted.set('auto-' + host, matches);
    }
    const stale = existing.filter((x) => x.id.startsWith('auto-') && !wanted.has(x.id)).map((x) => x.id);
    if (stale.length) await api.scripting.unregisterContentScripts({ ids: stale });
    for (const [id, matches] of wanted) {
      const cur = existing.find((x) => x.id === id);
      if (cur && cur.matches.join() === matches.join()) continue;
      if (cur) await api.scripting.unregisterContentScripts({ ids: [id] });
      await api.scripting.registerContentScripts([{ id, matches, js: ['content.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
    }
  } catch (e) { /* tried again on the next change */ }
}
api.permissions?.onAdded?.addListener(syncAuto);
api.permissions?.onRemoved?.addListener(syncAuto);
api.storage?.onChanged?.addListener((changes, area) => { if (area === 'local' && changes.autoSites) syncAuto(); });
api.runtime.onStartup?.addListener(syncAuto);
api.runtime.onInstalled?.addListener(syncAuto);

api.runtime.onMessage.addListener((msg, sender, send) => {
  if (msg?.type === 'tc-inject') { // the popup can't inject the page script itself in some browsers (Vivaldi); the worker always can
    api.scripting.executeScript({ target: { tabId: msg.tabId }, files: ['content.js'] })
      .then(() => send({ ok: true }), (e) => send({ error: String(e && e.message ? e.message : e) }));
    return true;
  }
  if (msg?.type === 'tc-sync-auto') {
    syncAuto().then(() => send({ ok: true }));
    return true;
  }
  if (msg?.type === 'tc-classify') {
    classify(msg).then(send, (e) => send({ error: String(e) }));
    return true;
  }
  if (msg?.type === 'tc-pagelang') { // "Page's own language": the declared language, unless the page's text is clearly in another one
    send(pageLanguage(msg.texts || [], msg.declared || '', msg.app || '', msg.appFrom || ''));
    return false;
  }
  if (msg?.type === 'tc-dominant') { // language of a document that doesn't declare one (PDFs)
    send({ lang: engine.dominant(msg.texts || []) });
    return false;
  }
  if (msg?.type === 'tc-badge' && sender.tab?.id != null) {
    const n = msg.count | 0;
    api.action.setBadgeBackgroundColor({ tabId: sender.tab.id, color: '#d7263d' });
    api.action.setBadgeText({ tabId: sender.tab.id, text: n > 0 ? (n > 99 ? '99+' : String(n)) : '' });
    send({ ok: true });
  }
  return false;
});
