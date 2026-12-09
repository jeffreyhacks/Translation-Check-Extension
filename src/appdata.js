// App data versus interface text, and the app's own language setting (2.0.9 accuracy review on KH Admin).
// Pure DOM reading: nothing on the page is changed.

// Text in quotes inside an interface string: “…”, „…“, «…», "…" (straight double quotes only around 3+ characters, so inch marks stay).
export const QUOTED = /[“„«]([^”“»]{2,})[”“»]|"([^"]{3,})"/g;

// Containers whose text is content from the app's users or its AI, not interface text: chat messages and answers, rich text, editors.
const DATA_SEL = [
  '[data-message]', '[data-message-id]', '[data-role="message"]', '[data-testid*="message" i]', '[role="log"]', '[aria-live="polite"][class*="chat" i]',
  '[class*="chat-message" i]', '[class*="message-bubble" i]', '[class*="chat-bubble" i]', '[class*="msg-bubble" i]', '[class~="prose"]', '[class*="markdown" i]',
  '[contenteditable="true"]', '[contenteditable=""]',
].join(',');
const CELL_SEL = 'td, [role="cell"], [role="gridcell"]';
const CARD_BODY = /(?:^|[\s_-])(?:card-body|card-content|card__body|description)(?:$|[\s_-])/i;

/** Is the text at `el` app data (a chat message, an AI answer, a long description in a table cell or a card body) rather than interface text? */
export function isAppData(el, text) {
  if (!el || el.nodeType !== 1 || !el.closest) return false;
  if (el.closest(DATA_SEL)) return true;
  const t = (text || '').trim();
  if (t.length <= 120) return false;
  if (el.closest(CELL_SEL)) return true; // a long text in a table cell: a description, a question, an audit detail
  for (let e = el, k = 0; e && k < 4; e = e.parentElement, k++) {
    const cls = typeof e.className === 'string' ? e.className : '';
    if (CARD_BODY.test(cls)) return true;
  }
  return false;
}

// ---------- The app's own language setting ----------
const CODE = /^([a-z]{2,3})(?:[-_][A-Za-z]{2,4})?$/;
const code = (v) => { const m = String(v || '').trim().replace(/^"|"$/g, '').match(CODE); return m ? ({ iw: 'he', in: 'id', nb: 'no', nn: 'no' }[m[1]] || m[1]) : ''; };
const LS_KEYS = ['i18nextLng', 'i18n_language', 'i18nLanguage', 'i18n-language', 'i18n_lang', 'language', 'lang', 'locale', 'appLanguage', 'app-language', 'app_lang',
  'userLanguage', 'user-language', 'selectedLanguage', 'NEXT_LOCALE', 'vue-i18n-locale', 'preferredLanguage', 'uiLanguage'];
const COOKIES = ['i18next', 'NEXT_LOCALE', 'lang', 'language', 'locale', 'django_language', '_locale'];
const KNOWN = new Set(('af ar az be bg bn bs ca cs cy da de el en es et eu fa fi fr ga gl gu he hi hr hu hy id is it ja ka kk km kn ko lt lv mk ml mn mr ms mt my ne nl no pa pl pt ro ru si sk sl sq sr sv sw ta te th tl tr uk ur uz vi zh').split(' '));
const LANGISH = /(?:lang|locale|i18n|language|sprache|bahasa|dil)/i;

/** The interface language the app itself says it uses, when <html lang> doesn't: { lang, from } or null.
 *  Read in this order: a stored setting (localStorage, then a cookie), the lang attribute of the app's root element, the selected item of a
 *  language menu (a select, or a short code on a language button: "🇩🇪 de"). */
export function appLanguage(doc) {
  const win = doc.defaultView;
  try {
    for (const k of LS_KEYS) {
      let v = win.localStorage.getItem(k);
      if (v && v.startsWith('{')) { try { const o = JSON.parse(v); v = o.lang || o.language || o.locale || o.value || ''; } catch (e) { v = ''; } }
      const c = code(v);
      if (c && KNOWN.has(c)) return { lang: c, from: `localStorage “${k}”` };
    }
  } catch (e) { /* storage blocked */ }
  try {
    for (const part of (doc.cookie || '').split(/;\s*/)) {
      const [k, v] = part.split('=');
      if (!COOKIES.includes(k)) continue;
      const c = code(decodeURIComponent(v || ''));
      if (c && KNOWN.has(c)) return { lang: c, from: `cookie “${k}”` };
    }
  } catch (e) { /* no cookies */ }
  for (const sel of ['#root[lang]', '#app[lang]', '#__next[lang]', 'body[lang]', 'main[lang]']) {
    const el = doc.querySelector(sel), c = el && code(el.getAttribute('lang'));
    if (c && KNOWN.has(c)) return { lang: c, from: `lang attribute on ${sel.replace('[lang]', '')}` };
  }
  for (const s of doc.querySelectorAll('select')) {
    if (!LANGISH.test(`${s.name} ${s.id} ${s.getAttribute('aria-label') || ''} ${s.className}`)) continue;
    const c = code(s.value);
    if (c && KNOWN.has(c)) return { lang: c, from: 'language menu' };
  }
  // a language button in the header or navigation: its text is a flag and/or a language code and nothing else
  const found = new Set();
  for (const b of doc.querySelectorAll('header button, nav button, header [role=button], nav [role=button], [aria-haspopup] , button[aria-label]')) {
    const raw = (b.textContent || '').replace(/[\u{1F1E6}-\u{1F1FF}\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}\s]/gu, ' ').trim();
    if (!raw) continue;
    const c = code(raw.toLowerCase());
    if (!c || !KNOWN.has(c) || raw.length > 5) continue;
    const hint = LANGISH.test(`${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''} ${b.className || ''} ${b.id || ''}`) || /[\u{1F1E6}-\u{1F1FF}\u{E000}-\u{F8FF}\u{F0000}-\u{FFFFD}]/u.test(b.textContent || '') || !!b.querySelector('svg, img');
    if (hint) found.add(c);
  }
  if (found.size === 1) return { lang: [...found][0], from: 'language menu' };
  return null;
}
