// The HTML report ("Report" button): one self-contained page, no network, no framework. Presentation only: the popup gathers the data
// (see toReportData in popup.js) and this file turns it into a page. Built into report.js (global TCReport) and loaded by the popup.
//
// Everything that comes from the scanned page (text, context, breadcrumb, selector, why, kind) is untrusted: it only ever reaches the page
// through escapeHtml. Screenshots must be data:image URIs and links http(s) or file, anything else is dropped.
//
// Data shape (renderReport):
//   { siteName, pageUrl, targetLanguage, sourceLanguage?, timestamp, notes?: string[],
//     include?: ['findings', 'review', 'hints', 'skipped'] (the sections to show; default all),
//     findings: Item[], review: Item[], hints: Item[] (format hints), skipped: Item[] }
//   Item: { type, severity: 'broken'|'untranslated'|'review'|'format'|'skip', text, count, why,
//           screenshot?, screenshotNote?, tooltip?, where: [{ kind, breadcrumb, context, selector }] }
//   (context: the surrounding text with the flagged text in [ ]). Wording hints are not part of the report.

/** Word shown in the orange badge for a repeated list entry ("Item 3"). */
export const ITEM_WORD = 'Item';

// ---------- Pure helpers ----------

const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes text for HTML content and for quoted attribute values. */
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => HTML_ESC[c]);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-11-26T10:05:12Z" -> "26 Nov 2026, 13:05 (UTC+03:00)": the time where the report is read, with its offset from UTC (a scan at 13:06 in
 *  Nairobi used to read "10:06 UTC"). Anything that isn't a date is returned as it was. */
export function formatTimestamp(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return String(iso ?? '');
  const p = (n) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset(), sign = off < 0 ? '-' : '+', a = Math.abs(off);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())} (UTC${sign}${p(Math.floor(a / 60))}:${p(a % 60)})`;
}

/** The explanation as shown: a suggested replacement ("…; usually « … »") is never part of the report. */
export const cleanWhy = (why) => String(why ?? '').replace(/;\s*usually\b[\s\S]*$/i, '').trim();

/**
 * Splits "before [match] after". Looks for "[flagged]" first (flagged text can itself contain brackets), then the first "[" and the last "]".
 * Without brackets everything is "before".
 */
export function splitContext(context, flagged) {
  const s = String(context ?? '');
  if (flagged) {
    const at = s.indexOf(`[${flagged}]`);
    if (at >= 0) return { before: s.slice(0, at), match: flagged, after: s.slice(at + flagged.length + 2) };
  }
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a < 0 || b <= a) return { before: s, match: '', after: '' };
  return { before: s.slice(0, a), match: s.slice(a + 1, b), after: s.slice(b + 1) };
}

/** Selector segments split on ">" (not inside [attr="…"], :not(…) or quotes). */
export function splitSelector(sel) {
  const out = [];
  let cur = '', depth = 0, quote = '';
  for (const ch of String(sel ?? '')) {
    if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '[' || ch === '(') depth++;
    else if (ch === ']' || ch === ')') depth = Math.max(0, depth - 1);
    if (ch === '>' && !depth) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(Boolean);
}

/**
 * The longest run of whole segments that every selector starts with, as an array of segments. Every selector keeps at least its last
 * segment as its tail, so a single selector gives all but its last segment, and selectors with nothing in common give [].
 */
export function commonSelectorPrefix(selectors) {
  const lists = [...new Set((selectors || []).filter(Boolean))].map(splitSelector).filter((l) => l.length);
  if (!lists.length) return [];
  let n = Math.min(...lists.map((l) => l.length)) - 1;
  for (let i = 0; i < n; i++) if (lists.some((l) => l[i] !== lists[0][i])) { n = i; break; }
  return lists[0].slice(0, Math.max(0, n));
}

/** { prefix, tail } of one selector against a shared prefix (from commonSelectorPrefix). */
export function selectorParts(sel, prefix) {
  const segs = splitSelector(sel);
  const n = prefix && prefix.length && prefix.length < segs.length && prefix.every((p, i) => p === segs[i]) ? prefix.length : 0;
  return { prefix: n ? segs.slice(0, n).join(' > ') + ' > ' : '', tail: segs.slice(n).join(' > ') };
}

/** The list entry a selector's tail starts in: "div:nth-of-type(26) > p" -> 26, otherwise null. */
export function itemBadge(tail) {
  const first = splitSelector(tail)[0] || '';
  const m = first.match(/^(?:[a-z][\w-]*)?:nth-(?:of-type|child)\((\d+)\)$/i);
  return m ? Number(m[1]) : null;
}

const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
const placesOf = (list) => list.reduce((n, i) => n + (Number(i.count) || 1), 0);
const shortText = (s, n = 80) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const safeHref = (u) => (/^(https?|file):/i.test(String(u ?? '')) ? String(u) : '');
const safeImage = (u) => (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u ?? '')) ? String(u) : '');
const pathOf = (u) => { try { const x = new URL(u); return (x.pathname + x.search + x.hash) || '/'; } catch { return String(u ?? ''); } };

const ISSUE_SECTIONS = ['findings', 'review', 'hints'];
/** The sections to show: data.include, or all four. */
export const includedOf = (data) => new Set(Array.isArray(data.include) ? data.include : [...ISSUE_SECTIONS, 'skipped']);

/** Plain-text checklist of every finding, review item and hint in the included sections ("Copy fix list"). */
export function buildFixList(data) {
  const inc = includedOf(data);
  const items = ISSUE_SECTIONS.filter((k) => inc.has(k)).flatMap((k) => data[k] || []);
  const lines = [`Translation hints — ${data.siteName || ''} ${pathOf(data.pageUrl)} (${String(data.targetLanguage || '').toUpperCase()})`];
  items.forEach((it, k) => {
    const head = `“${shortText(it.text)}”${cleanWhy(it.why) ? ` (${cleanWhy(it.why)})` : ''}`;
    lines.push('', `#${k + 1} ${head}`, `   Text: ${String(it.text ?? '').replace(/\s+/g, ' ').trim()}`);
    for (const w of it.where || []) if (w.selector) lines.push(`   - ${w.selector}`);
  });
  return lines.join('\n');
}

// ---------- Rendering ----------

const ICON = {
  copy: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
  list: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',
  chevron: '<svg class="ic chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  expand: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>',
};
const BADGE = { broken: 'Broken', untranslated: 'Untranslated', review: 'Review', format: 'Format', skip: 'Skipped' };
const TONE = { broken: 'red', untranslated: 'red', review: 'amber', format: 'blue', skip: 'grey' };

/** Page text, in its own language. */
const pt = (s, lang) => `<span lang="${escapeHtml(lang)}">${escapeHtml(s)}</span>`;

function renderSelector(sel, prefix) {
  const { prefix: pre, tail } = selectorParts(sel, prefix);
  return `<div class="sel-row"><code class="sel">${pre ? `<span class="sel-pre">${escapeHtml(pre)}</span>` : ''}<span class="sel-tail">${escapeHtml(tail)}</span></code>`
    + `<button type="button" class="btn-copy" data-action="copy" data-selector="${escapeHtml(sel)}" aria-label="Copy CSS selector">${ICON.copy}<span>Copy</span></button></div>`;
}

const badgeHtml = (sel, prefix) => { const n = sel ? itemBadge(selectorParts(sel, prefix).tail) : null; return n ? `<span class="item-badge">${escapeHtml(ITEM_WORD)} ${n}</span>` : ''; };

export function renderLocation(w, item, prefix, lang) {
  const ctx = splitContext(w.context, item.text);
  const squash = (x) => String(x ?? '').replace(/\s+/g, ' ').trim();
  const showCtx = w.context && squash(ctx.before + ctx.match + ctx.after) !== squash(item.text); // the same as the text adds nothing
  return `<li class="loc">
<div class="loc-head"><span class="kind">${escapeHtml(w.kind || 'text')}</span>${badgeHtml(w.selector, prefix)}${w.breadcrumb ? `<span class="crumb">${pt(w.breadcrumb, lang)}</span>` : ''}</div>
${showCtx ? `<p class="ctx"><span lang="${escapeHtml(lang)}">${escapeHtml(ctx.before)}${ctx.match ? `<strong>${escapeHtml(ctx.match)}</strong>` : ''}${escapeHtml(ctx.after)}</span></p>` : ''}
${w.selector ? renderSelector(w.selector, prefix) : ''}
</li>`;
}

export function renderIssueCard(item, n, key, prefix, lang) {
  const tone = TONE[item.severity] || 'grey';
  const places = Number(item.count) || 1;
  const title = `<span class="muted">${escapeHtml(cleanWhy(item.why) || item.type || '')}</span>`;
  const img = safeImage(item.screenshot);
  const where = (item.where || []);
  return `<article class="card issue" id="hint-${n}" data-key="${key}">
<header class="card-head"><span class="idx">#${n}</span><span class="badge ${tone}">${escapeHtml(BADGE[item.severity] || item.type || '')}</span><h3 class="card-title">${title}</h3><span class="places">${plural(places, 'place', 'places')} on the page</span></header>
<div class="card-body">
<div class="col-text"><p class="label">Text on the page</p><p class="page-text">${pt(item.text, lang)}</p>${item.screenshotNote ? `<p class="note">No screenshot: ${escapeHtml(item.screenshotNote)}</p>` : ''}</div>
${img ? `<figure class="col-shot"><a href="${img}" target="_blank" rel="noopener"><img src="${img}" loading="lazy" alt="Screenshot of “${escapeHtml(shortText(item.text, 60))}” on the page"></a><figcaption>Screenshot · click to enlarge${item.tooltip ? ' · tooltip text, the box shows what it belongs to' : ''}</figcaption></figure>` : ''}
</div>
${where.length ? `<footer class="card-foot"><p class="label">Where to fix it (${where.length})</p><ol class="locs">${where.map((w) => renderLocation(w, item, prefix, lang)).join('')}</ol></footer>` : ''}
</article>`;
}

const SECTIONS = [
  { id: 'findings', title: 'Findings', all: 'All findings', blurb: 'Text left untranslated or broken on the page. Fix these before release.', empty: 'No untranslated or broken text found.' },
  { id: 'review', title: 'Needs review', all: 'All items', blurb: 'The check couldn’t decide on these. Read each one and judge it by hand.', empty: 'Nothing needs a human check.' },
  { id: 'hints', title: 'Format hints', all: 'All hints', blurb: 'Dates, numbers or prices written in more than one style on this page.', empty: 'No format hints.' },
];
const chipKey = (i) => cleanWhy(i.why).replace(/\s*\(.*$/, '') || i.type || '';

function renderSection(s, list, startAt, prefix, lang) {
  const title = s.title;
  if (!list.length) return `<section class="section is-empty" id="section-${s.id}"><div class="card empty"><h2>${title} <span class="count">(0)</span></h2><p class="muted">${s.empty}</p></div></section>`;
  const keys = new Map();
  for (const i of list) { const k = chipKey(i); if (!keys.has(k)) keys.set(k, { id: `k${keys.size}`, label: k, n: 0 }); keys.get(k).n++; }
  const chips = list.length > 1 && keys.size > 1
    ? `<div class="chips" role="group" aria-label="Filter ${escapeHtml(title.toLowerCase())}"><button type="button" class="chip" data-action="filter" data-key="*" aria-pressed="true">${s.all} <span class="n">${list.length}</span></button>${[...keys.values()].map((k) => `<button type="button" class="chip" data-action="filter" data-key="${k.id}" aria-pressed="false">${escapeHtml(shortText(k.label, 48))} <span class="n">${k.n}</span></button>`).join('')}</div>`
    : '';
  return `<section class="section" id="section-${s.id}" data-section>
<div class="section-head"><h2>${title} <span class="count">(<span data-visible>${list.length}</span> of ${list.length})</span></h2><p class="muted">${s.blurb}</p></div>
${chips}
${list.map((i, k) => renderIssueCard(i, startAt + k, keys.get(chipKey(i)).id, prefix, lang)).join('\n')}
</section>`;
}

export function renderStatTiles(data) {
  const inc = includedOf(data);
  const f = inc.has('findings') ? data.findings.length : 0, r = inc.has('review') ? data.review.length : 0, h = inc.has('hints') ? data.hints.length : 0, s = data.skipped.length;
  const top = f ? 'findings' : r ? 'review' : h ? 'hints' : '';
  const tile = (id, label, n, desc, tone) => `<a class="tile${top === id ? ` top ${tone}` : ''}" href="#section-${id}"><span class="tile-label"><span class="dot ${tone}" aria-hidden="true"></span>${label}</span><span class="tile-n">${n.toLocaleString('en')}</span><span class="tile-desc">${desc}</span></a>`;
  return `<nav class="tiles" aria-label="Summary">
${inc.has('findings') ? tile('findings', 'Findings', f, 'Untranslated or broken text', 'red') : ''}
${inc.has('review') ? tile('review', 'Needs review', r, 'Uncertain, check by hand', 'amber') : ''}
${inc.has('hints') ? tile('hints', 'Format hints', h, `${plural(placesOf(data.hints), 'place', 'places')} on the page`, 'blue') : ''}
${inc.has('skipped') ? tile('skipped', 'Skipped', s, `Not problems · ${placesOf(data.skipped).toLocaleString('en')} on the page`, 'grey') : ''}
</nav>`;
}

// The banner sums up the sections in the report only; a left-out section is never counted as clear.
function statusBanner(data) {
  const inc = includedOf(data);
  const f = inc.has('findings') ? data.findings.length : 0, r = inc.has('review') ? data.review.length : 0, h = inc.has('hints') ? data.hints.length : 0;
  if (f) return ['red', `${plural(f, 'problem needs', 'problems need')} fixing before release.`];
  if (r) return ['amber', `${plural(r, 'item needs', 'items need')} a human check.`];
  if (!inc.has('findings')) return ['grey', h ? `${plural(h, 'format hint is', 'format hints are')} worth a look before release.` : 'Nothing to report in the sections included.'];
  if (h) return ['green', `No broken or untranslated text. ${plural(h, 'format hint is', 'format hints are')} worth a look before release.`];
  return ['green', 'All clear.'];
}
const SECTION_NAME = { findings: 'Findings', review: 'Needs review', hints: 'Format hints', skipped: 'Skipped' };
/** "Not included in this report: Needs review, Skipped." when sections were left out. */
export function includeNote(data) {
  const inc = includedOf(data);
  const out = Object.keys(SECTION_NAME).filter((k) => !inc.has(k)).map((k) => SECTION_NAME[k]);
  return out.length ? `Not included in this report: ${out.join(', ')}.` : '';
}

const reasonOfSkip = (i) => cleanWhy(i.why) || 'Skipped';
const reasonGroup = (i) => reasonOfSkip(i).replace(/\s*\(.*$/, '');

export function renderSkipped(list, prefix, lang) {
  if (!list.length) return `<section class="section is-empty" id="section-skipped"><div class="card empty"><h2>Skipped <span class="count">(0)</span></h2><p class="muted">Nothing was skipped.</p></div></section>`;
  const groups = new Map();
  for (const i of list) { const k = reasonGroup(i); const g = groups.get(k) || { rows: 0, occ: 0 }; g.rows++; g.occ += Number(i.count) || 1; groups.set(k, g); }
  const rows = list.map((i, k) => {
    const where = (i.where || []).filter((w) => w.selector || w.kind);
    const id = `skip-places-${k + 1}`;
    return `<li class="skip-row">
<div class="skip-line"><span class="skip-text">${pt(i.text, lang)}</span>${(Number(i.count) || 1) > 1 ? `<span class="times">×${Number(i.count)}</span>` : ''}<span class="muted skip-why">${escapeHtml(reasonOfSkip(i))}</span>${where.length ? `<button type="button" class="link-btn" data-action="toggle" aria-expanded="false" aria-controls="${id}" data-show="Show ${plural(where.length, 'place', 'places')}" data-hide="Hide ${plural(where.length, 'place', 'places')}">${ICON.chevron}<span data-label>Show ${plural(where.length, 'place', 'places')}</span></button>` : ''}</div>
${where.length ? `<ul class="skip-places" id="${id}" hidden>${where.map((w) => `<li><div class="loc-head">${badgeHtml(w.selector, prefix)}<span class="kind">${escapeHtml(w.kind || 'text')}</span></div>${w.selector ? renderSelector(w.selector, prefix) : ''}</li>`).join('')}</ul>` : ''}
</li>`;
  }).join('');
  return `<section class="section" id="section-skipped">
<div class="card skipped">
<button type="button" class="skip-toggle" data-action="toggle" aria-expanded="false" aria-controls="skip-list" data-show="Show list" data-hide="Hide list"><span class="skip-title"><span class="h2">Skipped <span class="count">(${plural(list.length, 'text', 'texts')}, ${placesOf(list).toLocaleString('en')} on the page)</span></span><span class="muted"> · Not problems, each with its reason</span></span><span class="toggle-label">${ICON.chevron}<span data-label>Show list</span></span></button>
<div class="reason-chips">${[...groups].sort((a, b) => b[1].rows - a[1].rows).map(([k, g]) => `<span class="reason-chip">${escapeHtml(k)} · ${g.rows.toLocaleString('en')}${g.occ > g.rows ? ` (${g.occ.toLocaleString('en')} on page)` : ''}</span>`).join('')}</div>
<ul class="skip-list" id="skip-list" hidden>${rows}</ul>
</div>
</section>`;
}

const CSS = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:#F4F5F7;color:#111827;font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-variant-numeric:tabular-nums}
code,.mono,.idx,.kind,.times{font-family:ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace}
a{color:#1D4ED8}
h1,h2,h3,p{margin:0}
.wrap{max-width:1200px;margin:0 auto;padding:0 24px}
.muted{color:#4B5563}
[hidden]{display:none!important}
:focus-visible{outline:2px solid #1D4ED8;outline-offset:2px}
.ic{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}

.top-band{background:#fff;border-bottom:1px solid #E5E7EB}
.top-band .wrap{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;padding-top:24px;padding-bottom:20px}
.title-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
h1{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.01em}
.pill{font:500 12px/20px ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace;padding:0 8px;border-radius:10px;background:#F3F4F6;color:#374151;border:1px solid #E5E7EB}
.meta{margin-top:4px;color:#4B5563;overflow-wrap:anywhere}
.meta a{color:#1D4ED8;text-decoration:none}
.meta a:hover{text-decoration:underline}
.btn-dark{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 16px;border:0;border-radius:8px;background:#111827;color:#fff;font-family:inherit;font-size:14px;font-weight:500;line-height:1;cursor:pointer;transition:background-color .15s ease}
.btn-dark:hover{background:#1F2937}

.banner{margin-top:24px;padding:12px 16px;border-radius:12px;border:1px solid;font-weight:500}
.banner.red{background:#FEF3F2;border-color:#FECDCA;color:#912018}
.banner.amber{background:#FFFAEB;border-color:#FEDF89;color:#93370D}
.banner.green{background:#ECFDF3;border-color:#ABEFC6;color:#05603A}
.banner.grey{background:#fff;border-color:#E5E7EB;color:#111827}
.notes{margin-top:8px;color:#4B5563;font-size:13px}
.notes p+p{margin-top:2px}

.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:16px}
.tile{display:flex;flex-direction:column;gap:4px;padding:16px 20px;background:#fff;border:1px solid #E5E7EB;border-radius:12px;color:inherit;text-decoration:none;transition:border-color .15s ease}
.tile:hover{border-color:#D1D5DB}
.tile.top{border-width:2px;padding:15px 19px}
.tile.top.red{border-color:#D92D20}.tile.top.amber{border-color:#DC6803}.tile.top.blue{border-color:#1D4ED8}
.tile-label{display:flex;align-items:center;gap:8px;font-weight:500}
.tile-n{font-size:30px;line-height:36px;font-weight:600}
.tile-desc{color:#4B5563;font-size:13px}
.dot{width:8px;height:8px;border-radius:50%;flex:none}
.dot.red{background:#D92D20}.dot.amber{background:#DC6803}.dot.blue{background:#1D4ED8}.dot.grey{background:#98A2B3}

.section{margin-top:40px}
.section.is-empty+.section.is-empty{margin-top:16px}
.section-head{margin-bottom:12px}
h2,.h2{font-size:20px;line-height:28px;font-weight:600}
h2 .count,.h2 .count{color:#4B5563;font-weight:400}
.section-head p{margin-top:2px}
.card{background:#fff;border:1px solid #E5E7EB;border-radius:12px}
.card.empty{padding:16px 20px;display:flex;gap:8px 12px;align-items:baseline;flex-wrap:wrap}
.card.empty h2{font-size:16px;line-height:24px}

.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.chip{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:0 12px;border-radius:16px;border:1px solid #D1D5DB;background:#fff;color:#111827;font:inherit;font-size:13px;cursor:pointer;transition:background-color .15s ease,border-color .15s ease,color .15s ease}
.chip:hover{border-color:#9CA3AF}
.chip .n{color:#4B5563}
.chip[aria-pressed="true"]{background:#111827;border-color:#111827;color:#fff}
.chip[aria-pressed="true"] .n{color:#D1D5DB}

.issue{margin-top:12px;overflow:hidden;scroll-margin-top:16px;transition:box-shadow .2s ease}
.issue.flash{box-shadow:0 0 0 3px #1D4ED8}
.card-head{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;padding:10px 20px;background:#FAFAFB;border-bottom:1px solid #E5E7EB}
.idx{color:#4B5563;font-size:13px}
.badge{font-size:12px;line-height:20px;font-weight:500;padding:0 8px;border-radius:6px}
.badge.red{background:#FEF3F2;color:#B42318}.badge.amber{background:#FFFAEB;color:#B54708}.badge.blue{background:#EFF4FF;color:#1D4ED8}.badge.grey{background:#F3F4F6;color:#374151}
.card-title{flex:1 1 240px;min-width:0;font-size:15px;line-height:22px;font-weight:400;overflow-wrap:anywhere}
.places{color:#4B5563;font-size:13px;margin-left:auto;white-space:nowrap}
.card-body{display:flex;flex-wrap:wrap;gap:20px;padding:20px}
.col-text{flex:1 1 320px;min-width:0}
.label{font-size:12px;line-height:16px;font-weight:500;color:#4B5563;margin-bottom:6px}
.page-text{font-size:17px;line-height:26px;overflow-wrap:anywhere}
.note{margin-top:8px;font-size:13px;color:#4B5563}
.col-shot{flex:0 1 380px;max-width:380px;min-width:0;margin:0}
.col-shot a{display:block;border:1px solid #E5E7EB;border-radius:8px;overflow:hidden;line-height:0}
.col-shot img{display:block;width:100%;height:auto}
.col-shot figcaption{margin-top:6px;font-size:12px;color:#4B5563}
.card-foot{border-top:1px solid #E5E7EB;padding:16px 20px 20px}
.locs{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:16px}
.loc{min-width:0}
.loc-head{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px}
.kind{font-size:12px;line-height:20px;padding:0 8px;border-radius:10px;background:#F3F4F6;color:#374151}
.item-badge{font-size:12px;line-height:20px;font-weight:500;padding:0 8px;border-radius:6px;background:#FEF6EE;color:#93370D}
.crumb{color:#4B5563;font-size:13px;overflow-wrap:anywhere;min-width:0}
.ctx{margin-top:6px;overflow-wrap:anywhere}
.ctx strong{font-weight:600;text-decoration:underline;text-decoration-color:#F79009;text-decoration-thickness:2px;text-underline-offset:3px}
.sel-row{display:flex;gap:8px;align-items:stretch;margin-top:8px;min-width:0}
.sel{flex:1;min-width:0;display:block;overflow-x:auto;white-space:nowrap;background:#0F172A;color:#fff;border-radius:8px;padding:12px 14px;font-size:13px;line-height:20px}
.sel-pre{color:#94A3B8}
.sel-tail{color:#fff;font-weight:600}
.btn-copy{flex:none;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 14px;border-radius:8px;border:1px solid #D1D5DB;background:#fff;color:#111827;font:inherit;font-size:13px;font-weight:500;cursor:pointer;transition:background-color .15s ease,border-color .15s ease}
.btn-copy:hover{background:#F9FAFB;border-color:#9CA3AF}
.btn-copy.done{border-color:#ABEFC6;background:#ECFDF3;color:#05603A}

.skipped{overflow:hidden}
.skip-toggle{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;background:none;border:0;font:inherit;color:inherit;text-align:left;cursor:pointer}
.skip-toggle:hover{background:#FAFAFB}
.skip-title{min-width:0}
.toggle-label,.link-btn{display:inline-flex;align-items:center;gap:6px;color:#1D4ED8;font-weight:500;white-space:nowrap}
.chev{transition:transform .15s ease}
[aria-expanded="true"] .chev{transform:rotate(180deg)}
.reason-chips{display:flex;flex-wrap:wrap;gap:8px;padding:0 20px 16px}
.reason-chip{font-size:13px;line-height:20px;padding:4px 10px;border-radius:14px;background:#F3F4F6;color:#374151}
.skip-list{list-style:none;margin:0;padding:0;border-top:1px solid #E5E7EB}
.skip-row{padding:10px 20px;border-bottom:1px solid #F3F4F6}
.skip-row:last-child{border-bottom:0}
.skip-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}
.skip-text{font-weight:600;overflow-wrap:anywhere;min-width:0}
.times{color:#4B5563;font-size:13px}
.skip-why{font-size:13px;flex:1 1 200px;min-width:0}
.link-btn{background:none;border:0;padding:4px 0;font:inherit;font-size:13px;cursor:pointer}
.skip-places{list-style:none;margin:8px 0 4px;padding:0 0 0 12px;border-left:2px solid #E5E7EB;display:flex;flex-direction:column;gap:12px}
.skip-places .sel-row{margin-top:6px}

.foot{margin:40px 0 48px;color:#4B5563;font-size:12px}

@media (max-width:600px){
  .wrap{padding:0 16px}
  .top-band .wrap{padding-top:20px;padding-bottom:16px}
  .tiles{grid-template-columns:1fr}
  .card-head,.card-body,.card-foot{padding-left:16px;padding-right:16px}
  .places{margin-left:0}
  .col-shot{flex-basis:100%;max-width:100%}
  .skip-toggle{flex-direction:column;align-items:flex-start}
}
@media print{
  body{background:#fff}
  .btn-dark,.btn-copy,.chips,.link-btn,.toggle-label{display:none!important}
  .issue[hidden],.skip-list[hidden],.skip-places[hidden]{display:block!important}
  .card,.tile,.skip-row{break-inside:avoid}
  .section-head,.chips{break-after:avoid}
  .sel{white-space:pre-wrap;overflow-wrap:anywhere}
  .section{margin-top:24px}
  a{text-decoration:none}
}
`;

// The page's script: no page data in it; it reads what it needs from data-* attributes. Kept small, one delegated listener.
const SCRIPT = `(function(){
function copyText(t){
  if(navigator.clipboard&&window.isSecureContext!==false){return navigator.clipboard.writeText(t).catch(function(){return fallback(t)})}
  return Promise.resolve(fallback(t));
}
function fallback(t){var a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();try{document.execCommand('copy')}finally{a.remove()}}
function flashLabel(b,text){var s=b.querySelector('span');if(!s)return;var old=b.dataset.label||s.textContent;b.dataset.label=old;s.textContent=text;b.classList.add('done');clearTimeout(b._t);b._t=setTimeout(function(){s.textContent=old;b.classList.remove('done')},1500)}
document.addEventListener('click',function(e){
  var b=e.target.closest('button[data-action]');if(!b)return;
  var a=b.dataset.action;
  if(a==='copy'){copyText(b.dataset.selector||'').then(function(){flashLabel(b,'Copied')})}
  else if(a==='copy-fix'){var p=document.getElementById('fix-list');copyText(p?p.textContent:'').then(function(){flashLabel(b,'Copied')})}
  else if(a==='filter'){
    var sec=b.closest('[data-section]'),k=b.dataset.key,n=0;
    sec.querySelectorAll('.chip').forEach(function(c){c.setAttribute('aria-pressed',String(c===b))});
    sec.querySelectorAll('.issue').forEach(function(c){var show=k==='*'||c.dataset.key===k;c.hidden=!show;if(show)n++});
    var v=sec.querySelector('[data-visible]');if(v)v.textContent=n;
  }
  else if(a==='toggle'){
    var el=document.getElementById(b.getAttribute('aria-controls'));if(!el)return;
    var open=b.getAttribute('aria-expanded')!=='true';b.setAttribute('aria-expanded',String(open));el.hidden=!open;
    var l=b.querySelector('[data-label]');if(l)l.textContent=open?b.dataset.hide:b.dataset.show;
  }
});
function goTo(){
  var id=decodeURIComponent(location.hash.slice(1));if(!/^hint-\\d+$/.test(id))return;
  var c=document.getElementById(id);if(!c)return;
  if(c.hidden){var all=c.closest('[data-section]').querySelector('.chip[data-key="*"]');if(all)all.click()}
  c.scrollIntoView({block:'start'});c.classList.add('flash');setTimeout(function(){c.classList.remove('flash')},1600);
}
window.addEventListener('hashchange',goTo);goTo();
})();`;

/** The whole report page as one string. */
export function renderReport(input) {
  const data = { findings: [], review: [], hints: [], skipped: [], notes: [], ...input };
  const lang = String(data.targetLanguage || '').toLowerCase() || 'und';
  const src = String(data.sourceLanguage || 'en').toUpperCase();
  const inc = includedOf(data);
  const all = ISSUE_SECTIONS.filter((k) => inc.has(k)).flatMap((k) => data[k]);
  // prefix per section, so the bold tail starts where that section's elements differ; a section with one place uses the whole report's
  const reportPrefix = commonSelectorPrefix([...all, ...data.skipped].flatMap((i) => (i.where || []).map((w) => w.selector)));
  const prefixFor = (list) => { const sels = [...new Set(list.flatMap((i) => (i.where || []).map((w) => w.selector)).filter(Boolean))]; return sels.length > 1 ? commonSelectorPrefix(sels) : reportPrefix; };
  const [tone, message] = statusBanner(data);
  const href = safeHref(data.pageUrl);
  const path = pathOf(data.pageUrl);
  let n = 1;
  const sections = SECTIONS.filter((s) => inc.has(s.id)).map((s) => { const list = data[s.id]; const html = renderSection(s, list, n, prefixFor(list), lang); n += list.length; return html; }).join('\n');
  const notes = [includeNote(data), ...data.notes].filter(Boolean);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Translation report · ${escapeHtml(data.siteName || path)}</title>
<style>${CSS}</style>
</head>
<body>
<header class="top-band"><div class="wrap">
<div><div class="title-row"><h1>Translation report</h1><span class="pill" title="Source → target language">${escapeHtml(src)} → ${escapeHtml(lang.toUpperCase())}</span></div>
<p class="meta">${escapeHtml(data.siteName || '')}${data.siteName ? ' · ' : ''}${href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(path)}</a>` : escapeHtml(path)} · Scanned ${escapeHtml(formatTimestamp(data.timestamp))}</p></div>
${all.length ? `<button type="button" class="btn-dark" data-action="copy-fix">${ICON.list}<span>Copy fix list</span></button>` : ''}
</div></header>
<main class="wrap">
<p class="banner ${tone}" role="status">${escapeHtml(message)}</p>
${notes.length ? `<div class="notes">${notes.map((t) => `<p>${escapeHtml(t)}</p>`).join('')}</div>` : ''}
${renderStatTiles(data)}
${sections}
${inc.has('skipped') ? renderSkipped(data.skipped, prefixFor(data.skipped), lang) : ''}
<p class="foot">Generated by Translation Check. Selectors: the shared start is grey, the part that differs is white.</p>
</main>
<pre id="fix-list" hidden>${escapeHtml(buildFixList(data))}</pre>
<script>${SCRIPT}</script>
</body>
</html>`;
}
