var TCReport=(()=>{var y=Object.defineProperty;var V=Object.getOwnPropertyDescriptor;var K=Object.getOwnPropertyNames;var Y=Object.prototype.hasOwnProperty;var Z=(e,t)=>{for(var n in t)y(e,n,{get:t[n],enumerable:!0})},Q=(e,t,n,o)=>{if(t&&typeof t=="object"||typeof t=="function")for(let a of K(t))!Y.call(e,a)&&a!==n&&y(e,a,{get:()=>t[a],enumerable:!(o=V(t,a))||o.enumerable});return e};var X=e=>Q(y({},"__esModule",{value:!0}),e);var ge={};Z(ge,{ITEM_WORD:()=>M,buildFixList:()=>I,cleanWhy:()=>x,commonSelectorPrefix:()=>v,escapeHtml:()=>s,formatTimestamp:()=>z,includeNote:()=>_,includedOf:()=>u,itemBadge:()=>L,renderIssueCard:()=>q,renderLocation:()=>R,renderReport:()=>he,renderSkipped:()=>G,renderStatTiles:()=>H,selectorParts:()=>F,splitContext:()=>T,splitSelector:()=>k});var M="Item",ee={"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"},s=e=>String(e??"").replace(/[&<>"']/g,t=>ee[t]),te=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];function z(e){let t=new Date(e);if(!e||Number.isNaN(t.getTime()))return String(e??"");let n=r=>String(r).padStart(2,"0"),o=-t.getTimezoneOffset(),a=o<0?"-":"+",i=Math.abs(o);return`${t.getDate()} ${te[t.getMonth()]} ${t.getFullYear()}, ${n(t.getHours())}:${n(t.getMinutes())} (UTC${a}${n(Math.floor(i/60))}:${n(i%60)})`}var x=e=>String(e??"").replace(/;\s*usually\b[\s\S]*$/i,"").trim();function T(e,t){let n=String(e??"");if(t){let i=n.indexOf(`[${t}]`);if(i>=0)return{before:n.slice(0,i),match:t,after:n.slice(i+t.length+2)}}let o=n.indexOf("["),a=n.lastIndexOf("]");return o<0||a<=o?{before:n,match:"",after:""}:{before:n.slice(0,o),match:n.slice(o+1,a),after:n.slice(a+1)}}function k(e){let t=[],n="",o=0,a="";for(let i of String(e??"")){if(a){n+=i,i===a&&(a="");continue}if(i==='"'||i==="'"){a=i,n+=i;continue}if(i==="["||i==="("?o++:(i==="]"||i===")")&&(o=Math.max(0,o-1)),i===">"&&!o){t.push(n.trim()),n="";continue}n+=i}return n.trim()&&t.push(n.trim()),t.filter(Boolean)}function v(e){let t=[...new Set((e||[]).filter(Boolean))].map(k).filter(o=>o.length);if(!t.length)return[];let n=Math.min(...t.map(o=>o.length))-1;for(let o=0;o<n;o++)if(t.some(a=>a[o]!==t[0][o])){n=o;break}return t[0].slice(0,Math.max(0,n))}function F(e,t){let n=k(e),o=t&&t.length&&t.length<n.length&&t.every((a,i)=>a===n[i])?t.length:0;return{prefix:o?n.slice(0,o).join(" > ")+" > ":"",tail:n.slice(o).join(" > ")}}function L(e){let n=(k(e)[0]||"").match(/^(?:[a-z][\w-]*)?:nth-(?:of-type|child)\((\d+)\)$/i);return n?Number(n[1]):null}var h=(e,t,n)=>`${e.toLocaleString("en")} ${e===1?t:n}`,S=e=>e.reduce((t,n)=>t+(Number(n.count)||1),0),E=(e,t=80)=>{let n=String(e??"").replace(/\s+/g," ").trim();return n.length>t?n.slice(0,t-1)+"\u2026":n},ne=e=>/^(https?|file):/i.test(String(e??""))?String(e):"",oe=e=>/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(e??""))?String(e):"",j=e=>{try{let t=new URL(e);return t.pathname+t.search+t.hash||"/"}catch{return String(e??"")}},B=["findings","review","hints"],u=e=>new Set(Array.isArray(e.include)?e.include:[...B,"skipped"]);function I(e){let t=u(e),n=B.filter(a=>t.has(a)).flatMap(a=>e[a]||[]),o=[`Translation hints \u2014 ${e.siteName||""} ${j(e.pageUrl)} (${String(e.targetLanguage||"").toUpperCase()})`];return n.forEach((a,i)=>{let r=`\u201C${E(a.text)}\u201D${x(a.why)?` (${x(a.why)})`:""}`;o.push("",`#${i+1} ${r}`,`   Text: ${String(a.text??"").replace(/\s+/g," ").trim()}`);for(let l of a.where||[])l.selector&&o.push(`   - ${l.selector}`)}),o.join(`
`)}var w={copy:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',list:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg>',chevron:'<svg class="ic chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',expand:'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>'},ae={broken:"Broken",untranslated:"Untranslated",review:"Review",format:"Format",skip:"Skipped"},ie={broken:"red",untranslated:"red",review:"amber",format:"blue",skip:"grey"},C=(e,t)=>`<span lang="${s(t)}">${s(e)}</span>`;function O(e,t){let{prefix:n,tail:o}=F(e,t);return`<div class="sel-row"><code class="sel">${n?`<span class="sel-pre">${s(n)}</span>`:""}<span class="sel-tail">${s(o)}</span></code><button type="button" class="btn-copy" data-action="copy" data-selector="${s(e)}" aria-label="Copy CSS selector">${w.copy}<span>Copy</span></button></div>`}var U=(e,t)=>{let n=e?L(F(e,t).tail):null;return n?`<span class="item-badge">${s(M)} ${n}</span>`:""};function R(e,t,n,o){let a=T(e.context,t.text),i=l=>String(l??"").replace(/\s+/g," ").trim(),r=e.context&&i(a.before+a.match+a.after)!==i(t.text);return`<li class="loc">
<div class="loc-head"><span class="kind">${s(e.kind||"text")}</span>${U(e.selector,n)}${e.breadcrumb?`<span class="crumb">${C(e.breadcrumb,o)}</span>`:""}</div>
${r?`<p class="ctx"><span lang="${s(o)}">${s(a.before)}${a.match?`<strong>${s(a.match)}</strong>`:""}${s(a.after)}</span></p>`:""}
${e.selector?O(e.selector,n):""}
</li>`}function q(e,t,n,o,a){let i=ie[e.severity]||"grey",r=Number(e.count)||1,l=`<span class="muted">${s(x(e.why)||e.type||"")}</span>`,c=oe(e.screenshot),p=e.where||[];return`<article class="card issue" id="hint-${t}" data-key="${n}">
<header class="card-head"><span class="idx">#${t}</span><span class="badge ${i}">${s(ae[e.severity]||e.type||"")}</span><h3 class="card-title">${l}</h3><span class="places">${h(r,"place","places")} on the page</span></header>
<div class="card-body">
<div class="col-text"><p class="label">Text on the page</p><p class="page-text">${C(e.text,a)}</p>${e.screenshotNote?`<p class="note">No screenshot: ${s(e.screenshotNote)}</p>`:""}</div>
${c?`<figure class="col-shot"><a href="${c}" target="_blank" rel="noopener"><img src="${c}" loading="lazy" alt="Screenshot of \u201C${s(E(e.text,60))}\u201D on the page"></a><figcaption>Screenshot \xB7 click to enlarge${e.tooltip?" \xB7 tooltip text, the box shows what it belongs to":""}</figcaption></figure>`:""}
</div>
${p.length?`<footer class="card-foot"><p class="label">Where to fix it (${p.length})</p><ol class="locs">${p.map(f=>R(f,e,o,a)).join("")}</ol></footer>`:""}
</article>`}var se=[{id:"findings",title:"Findings",all:"All findings",blurb:"Text left untranslated or broken on the page. Fix these before release.",empty:"No untranslated or broken text found."},{id:"review",title:"Needs review",all:"All items",blurb:"The check couldn\u2019t decide on these. Read each one and judge it by hand.",empty:"Nothing needs a human check."},{id:"hints",title:"Format hints",all:"All hints",blurb:"Dates, numbers or prices written in more than one style on this page.",empty:"No format hints."}],A=e=>x(e.why).replace(/\s*\(.*$/,"")||e.type||"";function re(e,t,n,o,a){let i=e.title;if(!t.length)return`<section class="section is-empty" id="section-${e.id}"><div class="card empty"><h2>${i} <span class="count">(0)</span></h2><p class="muted">${e.empty}</p></div></section>`;let r=new Map;for(let c of t){let p=A(c);r.has(p)||r.set(p,{id:`k${r.size}`,label:p,n:0}),r.get(p).n++}let l=t.length>1&&r.size>1?`<div class="chips" role="group" aria-label="Filter ${s(i.toLowerCase())}"><button type="button" class="chip" data-action="filter" data-key="*" aria-pressed="true">${e.all} <span class="n">${t.length}</span></button>${[...r.values()].map(c=>`<button type="button" class="chip" data-action="filter" data-key="${c.id}" aria-pressed="false">${s(E(c.label,48))} <span class="n">${c.n}</span></button>`).join("")}</div>`:"";return`<section class="section" id="section-${e.id}" data-section>
<div class="section-head"><h2>${i} <span class="count">(<span data-visible>${t.length}</span> of ${t.length})</span></h2><p class="muted">${e.blurb}</p></div>
${l}
${t.map((c,p)=>q(c,n+p,r.get(A(c)).id,o,a)).join(`
`)}
</section>`}function H(e){let t=u(e),n=t.has("findings")?e.findings.length:0,o=t.has("review")?e.review.length:0,a=t.has("hints")?e.hints.length:0,i=e.skipped.length,r=n?"findings":o?"review":a?"hints":"",l=(c,p,f,b,m)=>`<a class="tile${r===c?` top ${m}`:""}" href="#section-${c}"><span class="tile-label"><span class="dot ${m}" aria-hidden="true"></span>${p}</span><span class="tile-n">${f.toLocaleString("en")}</span><span class="tile-desc">${b}</span></a>`;return`<nav class="tiles" aria-label="Summary">
${t.has("findings")?l("findings","Findings",n,"Untranslated or broken text","red"):""}
${t.has("review")?l("review","Needs review",o,"Uncertain, check by hand","amber"):""}
${t.has("hints")?l("hints","Format hints",a,`${h(S(e.hints),"place","places")} on the page`,"blue"):""}
${t.has("skipped")?l("skipped","Skipped",i,`Not problems \xB7 ${S(e.skipped).toLocaleString("en")} on the page`,"grey"):""}
</nav>`}function le(e){let t=u(e),n=t.has("findings")?e.findings.length:0,o=t.has("review")?e.review.length:0,a=t.has("hints")?e.hints.length:0;return n?["red",`${h(n,"problem needs","problems need")} fixing before release.`]:o?["amber",`${h(o,"item needs","items need")} a human check.`]:t.has("findings")?a?["green",`No broken or untranslated text. ${h(a,"format hint is","format hints are")} worth a look before release.`]:["green","All clear."]:["grey",a?`${h(a,"format hint is","format hints are")} worth a look before release.`:"Nothing to report in the sections included."]}var N={findings:"Findings",review:"Needs review",hints:"Format hints",skipped:"Skipped"};function _(e){let t=u(e),n=Object.keys(N).filter(o=>!t.has(o)).map(o=>N[o]);return n.length?`Not included in this report: ${n.join(", ")}.`:""}var P=e=>x(e.why)||"Skipped",pe=e=>P(e).replace(/\s*\(.*$/,"");function G(e,t,n){if(!e.length)return'<section class="section is-empty" id="section-skipped"><div class="card empty"><h2>Skipped <span class="count">(0)</span></h2><p class="muted">Nothing was skipped.</p></div></section>';let o=new Map;for(let i of e){let r=pe(i),l=o.get(r)||{rows:0,occ:0};l.rows++,l.occ+=Number(i.count)||1,o.set(r,l)}let a=e.map((i,r)=>{let l=(i.where||[]).filter(p=>p.selector||p.kind),c=`skip-places-${r+1}`;return`<li class="skip-row">
<div class="skip-line"><span class="skip-text">${C(i.text,n)}</span>${(Number(i.count)||1)>1?`<span class="times">\xD7${Number(i.count)}</span>`:""}<span class="muted skip-why">${s(P(i))}</span>${l.length?`<button type="button" class="link-btn" data-action="toggle" aria-expanded="false" aria-controls="${c}" data-show="Show ${h(l.length,"place","places")}" data-hide="Hide ${h(l.length,"place","places")}">${w.chevron}<span data-label>Show ${h(l.length,"place","places")}</span></button>`:""}</div>
${l.length?`<ul class="skip-places" id="${c}" hidden>${l.map(p=>`<li><div class="loc-head">${U(p.selector,t)}<span class="kind">${s(p.kind||"text")}</span></div>${p.selector?O(p.selector,t):""}</li>`).join("")}</ul>`:""}
</li>`}).join("");return`<section class="section" id="section-skipped">
<div class="card skipped">
<button type="button" class="skip-toggle" data-action="toggle" aria-expanded="false" aria-controls="skip-list" data-show="Show list" data-hide="Hide list"><span class="skip-title"><span class="h2">Skipped <span class="count">(${h(e.length,"text","texts")}, ${S(e).toLocaleString("en")} on the page)</span></span><span class="muted"> \xB7 Not problems, each with its reason</span></span><span class="toggle-label">${w.chevron}<span data-label>Show list</span></span></button>
<div class="reason-chips">${[...o].sort((i,r)=>r[1].rows-i[1].rows).map(([i,r])=>`<span class="reason-chip">${s(i)} \xB7 ${r.rows.toLocaleString("en")}${r.occ>r.rows?` (${r.occ.toLocaleString("en")} on page)`:""}</span>`).join("")}</div>
<ul class="skip-list" id="skip-list" hidden>${a}</ul>
</div>
</section>`}var ce=`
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
`,de=`(function(){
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
})();`;function he(e){let t={findings:[],review:[],hints:[],skipped:[],notes:[],...e},n=String(t.targetLanguage||"").toLowerCase()||"und",o=String(t.sourceLanguage||"en").toUpperCase(),a=u(t),i=B.filter(d=>a.has(d)).flatMap(d=>t[d]),r=v([...i,...t.skipped].flatMap(d=>(d.where||[]).map(g=>g.selector))),l=d=>{let g=[...new Set(d.flatMap($=>($.where||[]).map(W=>W.selector)).filter(Boolean))];return g.length>1?v(g):r},[c,p]=le(t),f=ne(t.pageUrl),b=j(t.pageUrl),m=1,J=se.filter(d=>a.has(d.id)).map(d=>{let g=t[d.id],$=re(d,g,m,l(g),n);return m+=g.length,$}).join(`
`),D=[_(t),...t.notes].filter(Boolean);return`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Translation report \xB7 ${s(t.siteName||b)}</title>
<style>${ce}</style>
</head>
<body>
<header class="top-band"><div class="wrap">
<div><div class="title-row"><h1>Translation report</h1><span class="pill" title="Source \u2192 target language">${s(o)} \u2192 ${s(n.toUpperCase())}</span></div>
<p class="meta">${s(t.siteName||"")}${t.siteName?" \xB7 ":""}${f?`<a href="${s(f)}" target="_blank" rel="noopener noreferrer">${s(b)}</a>`:s(b)} \xB7 Scanned ${s(z(t.timestamp))}</p></div>
${i.length?`<button type="button" class="btn-dark" data-action="copy-fix">${w.list}<span>Copy fix list</span></button>`:""}
</div></header>
<main class="wrap">
<p class="banner ${c}" role="status">${s(p)}</p>
${D.length?`<div class="notes">${D.map(d=>`<p>${s(d)}</p>`).join("")}</div>`:""}
${H(t)}
${J}
${a.has("skipped")?G(t.skipped,l(t.skipped),n):""}
<p class="foot">Generated by Translation Check. Selectors: the shared start is grey, the part that differs is white.</p>
</main>
<pre id="fix-list" hidden>${s(I(t))}</pre>
<script>${de}<\/script>
</body>
</html>`}return X(ge);})();
