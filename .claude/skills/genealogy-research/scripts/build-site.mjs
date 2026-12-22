#!/usr/bin/env node
/**
 * Build interactive visual pedigree tree (tree.html), tree.json, and ancestors.csv
 * from tickets/A-*.json.
 *
 * Includes the horizontal left-to-right pedigree graph (with pure-CSS elbow connectors,
 * drag-to-pan, zoom/fit, dark status-tinted cards, collapsible detail drawer, search
 * with auto-expand, and Outline view toggle), clickable parent/child links, and optional
 * inline archival image previews with a click-to-zoom lightbox.
 *
 * Usage:
 *   node build-site.mjs --root=<dir> --title="Genealogy of Jane Doe" [--out=<dir>] [--clean] [--records-dir=records] [--records-map=records.json]
 */

import fs from "node:fs";
import path from "node:path";

function parseArgs(argv) {
  const flags = {};
  for (const a of argv) {
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq === -1) flags[a.slice(2)] = true;
      else flags[a.slice(2, eq)] = a.slice(eq + 1);
    }
  }
  return flags;
}

const flags = parseArgs(process.argv.slice(2));
const ROOT = path.resolve(flags.root || process.env.GENEALOGY_ROOT || process.cwd());
const OUT = path.resolve(flags.out || ROOT);
const CLEAN = Boolean(flags.clean);
const TITLE = flags.title || "Interactive Family Tree";
const RECORDS_DIR = flags["records-dir"] || "";
const RECORDS_MAP = flags["records-map"] || "";

const TICKETS_DIR = path.join(ROOT, "tickets");
const COMMS_DIR = path.join(ROOT, "comms");
fs.mkdirSync(OUT, { recursive: true });

// Load tickets
const rawTickets = fs.readdirSync(TICKETS_DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => {
    const t = JSON.parse(fs.readFileSync(path.join(TICKETS_DIR, f), "utf8"));
    const nd = path.join(TICKETS_DIR, `${t.id}.notes`);
    t.notes = !CLEAN && fs.existsSync(nd)
      ? fs.readdirSync(nd).filter((x) => x.endsWith(".json")).sort().map((x) => JSON.parse(fs.readFileSync(path.join(nd, x), "utf8")))
      : [];
    return t;
  })
  .sort((a, b) => (a.ahnentafel ?? 1e9) - (b.ahnentafel ?? 1e9));

// Load optional records map (either explicit JSON { "A-26": [{src, caption}] } or auto-scan by A-<n> filename prefix)
const mediaById = new Map();
function addMedia(id, item) {
  if (!mediaById.has(id)) mediaById.set(id, []);
  const arr = mediaById.get(id);
  if (!arr.some((x) => x.src === item.src)) arr.push(item);
}
if (RECORDS_MAP && fs.existsSync(path.resolve(ROOT, RECORDS_MAP))) {
  const m = JSON.parse(fs.readFileSync(path.resolve(ROOT, RECORDS_MAP), "utf8"));
  for (const [id, list] of Object.entries(m)) {
    for (const it of list) addMedia(id, typeof it === "string" ? { src: it, caption: path.basename(it) } : it);
  }
} else if (RECORDS_DIR) {
  const absRec = path.resolve(OUT, RECORDS_DIR);
  if (fs.existsSync(absRec)) {
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else if (/\.(jpe?g|png|webp|gif)$/i.test(ent.name)) {
          const rel = path.relative(OUT, full).split(path.sep).join("/");
          const matches = ent.name.match(/\bA-\d+|\bA\d+(?=-|_|\.)/g) || [];
          const caption = ent.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
          for (const tok of matches) {
            const norm = tok.includes("-") ? tok : `A-${tok.slice(1)}`;
            addMedia(norm, { src: rel, caption });
          }
        }
      }
    };
    walk(absRec);
  }
}

// Compute invariants & stats
const byAhn = new Map(rawTickets.filter((t) => t.ahnentafel).map((t) => [t.ahnentafel, t]));
const byId = new Map(rawTickets.map((t) => [t.id, t]));
const byStatus = {}, byConfidence = {}, byGeneration = {};
const leaves = [], brokenDeps = [];

for (const t of rawTickets) {
  byStatus[t.status] = (byStatus[t.status] || 0) + 1;
  byConfidence[t.confidence] = (byConfidence[t.confidence] || 0) + 1;
  if (t.generation) byGeneration[t.generation] = (byGeneration[t.generation] || 0) + 1;
  for (const d of t.dependsOn || []) {
    if (!byId.has(d)) brokenDeps.push(`${t.id} -> missing ${d}`);
  }
  if (t.ahnentafel && !byAhn.has(t.ahnentafel * 2) && !byAhn.has(t.ahnentafel * 2 + 1)) leaves.push(t);
}

const ancestors = rawTickets.map((t) => {
  const base = {
    id: t.id,
    ahnentafel: t.ahnentafel,
    generation: t.generation,
    relation: t.relation || "",
    title: t.title || t.id,
    status: t.status || "open",
    confidence: t.confidence || "unverified",
    childId: (t.dependsOn && t.dependsOn[0]) || null,
    parentIds: (t.blocks || []).slice().sort((a, b) => Number(a.replace(/\D/g, "") || 1e9) - Number(b.replace(/\D/g, "") || 1e9)),
    summary: t.summary || "",
    warmingEvidenceNeeded: t.warmWith || "",
    updatedAt: t.updatedAt || "",
  };
  const media = mediaById.get(t.id);
  if (media && media.length) base.media = media;
  if (!CLEAN && t.notes.length) base.notes = t.notes;
  return base;
});

const stats = {
  generatedAt: new Date().toISOString(),
  totalNodes: rawTickets.length,
  maxGeneration: Math.max(0, ...rawTickets.map((t) => t.generation || 0)),
  byStatus,
  byConfidence,
  byGeneration,
  terminalLeafCount: leaves.length,
  nonColdLeaves: leaves.filter((l) => !["cold", "low_confidence"].includes(l.status)).map((l) => `${l.id} (${l.status})`),
  brokenDeps,
};

const payload = { stats, ancestors };
if (!CLEAN && fs.existsSync(COMMS_DIR)) {
  const messages = [];
  for (const ch of fs.readdirSync(COMMS_DIR)) {
    const dir = path.join(COMMS_DIR, ch);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      try { messages.push(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))); } catch {}
    }
  }
  messages.sort((a, b) => a.at.localeCompare(b.at));
  payload.messages = messages;
}

const dataDir = CLEAN ? path.join(OUT, "data") : OUT;
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, "tree.json"), JSON.stringify(payload, null, 2) + "\n");

// CSV export
const csvEsc = (v) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvLines = [
  ["ID", "Ahnentafel", "Generation", "Relation", "Name / Title", "Status", "Confidence", "Child ID", "Parent IDs", "Summary", "Warming Evidence Needed"].join(","),
  ...ancestors.map((a) => [a.id, a.ahnentafel ?? "", a.generation ?? "", a.relation, a.title, a.status, a.confidence, a.childId || "", a.parentIds.join(", "), a.summary, a.warmingEvidenceNeeded].map(csvEsc).join(",")),
];
fs.writeFileSync(path.join(dataDir, "ancestors.csv"), csvLines.join("\n") + "\n");

// Embedded HTML payload (never embed raw comms messages in HTML)
const htmlData = JSON.stringify({ stats, ancestors }).replace(/</g, "\\u003c");
const htmlTitle = TITLE.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${htmlTitle}</title>
<style>
  :root { --bg:#101011; --card:#222326; --muted:#acb1ba; --text:#f1f5f9; --border:#393b40; }
  * { box-sizing:border-box; }
  body { margin:0; font:14px/1.5 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--text); display:flex; flex-direction:column; height:100dvh; overflow:hidden; }
  header { padding:14px 22px; border-bottom:1px solid var(--border); background:#17181a; }
  h1 { margin:0 0 6px; font-size:20px; }
  .meta { color:var(--muted); font-size:12px; display:flex; gap:14px; flex-wrap:wrap; }
  .controls { margin-top:10px; display:flex; gap:7px; flex-wrap:wrap; align-items:center; }
  input, select, button { background:var(--card); color:var(--text); border:1px solid var(--border); border-radius:6px; padding:6px 10px; font-size:13px; }
  .controls input { width:220px; min-width:120px; }
  button { cursor:pointer; }
  button:hover { border-color:#64748b; }
  #zoom { display:flex; align-items:center; gap:4px; }
  #scale { min-width:58px; }
  #matches { color:var(--muted); font-size:12px; }
  main { display:flex; flex:1; min-height:0; position:relative; }
  #tree { flex:1; min-width:0; padding:24px; overflow:auto; }
  #detail { position:relative; width:min(400px,100%); border-left:1px solid var(--border); padding:20px; background:#18191c; overflow:auto; overflow-wrap:anywhere; }
  #close { float:right; margin-left:8px; }
  .hidden { display:none !important; }

  /* Outline view */
  ul.branch { list-style:none; margin:0; padding-left:20px; border-left:1px dashed #334155; }
  ul.root { padding-left:0; border-left:none; }
  li.node { margin:4px 0; }
  .row { display:flex; align-items:center; gap:8px; padding:5px 8px; border-radius:6px; cursor:pointer; border:1px solid transparent; }
  .row:hover { background:#222326; border-color:#393b40; }
  .row.active { background:#222326; border-color:#60a5fa; }
  .badge { font-size:11px; padding:1px 6px; border-radius:99px; font-weight:600; text-transform:uppercase; letter-spacing:.03em; }
  .st-complete { background:#14532d; color:#86efac; }
  .st-partial { background:#1e3a5f; color:#93c5fd; }
  .st-cold { background:#27272a; color:#d4d4d8; }
  .st-low_confidence { background:#7c2d12; color:#fdba74; }
  .st-living { background:#581c87; color:#e9d5ff; }
  .st-open, .st-in_progress { background:#3f3f46; color:#e4e4e7; }
  .ahn { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; color:var(--muted); font-size:12px; min-width:44px; }
  .title { font-weight:500; }
  .toggle { font-family:monospace; color:var(--muted); width:14px; text-align:center; user-select:none; }

  /* Horizontal pedigree graph view */
  #tree.graph { cursor:grab; --gap:40px; --line:2px solid #676b70; }
  #tree.dragging { cursor:grabbing; user-select:none; }
  .graph ul.branch { padding:0; border:0; margin:0; width:max-content; }
  .graph li.node { display:flex; position:relative; gap:var(--gap); margin:0; }
  .graph li.node + li.node { margin-top:34px; }
  .graph .row {
    --accent:#a7adb6; --tint:#212225;
    width:268px; height:96px; position:relative; display:block; padding:10px 11px;
    background:linear-gradient(155deg,#212225,var(--tint)); border:1px solid #44464a;
    border-left:4px solid var(--accent); border-radius:5px; font-size:13px; line-height:1.35;
  }
  .graph [data-status="complete"] > .row { --accent:#72bd76; --tint:#242f2b; }
  .graph [data-status="partial"] > .row { --accent:#6babff; --tint:#253042; }
  .graph [data-status="living"] > .row { --accent:#c3a1ef; --tint:#30293b; }
  .graph [data-status="low_confidence"] > .row { --accent:#ffad77; --tint:#382b25; }
  .graph .row:is(:hover,.active,:focus-visible) { outline:2px solid var(--accent); }
  .graph .title, .graph .ahn { font-family:inherit; font-weight:600; font-size:13px; color:inherit; }
  .graph .ahn::after { content:": "; }
  .graph .badge { position:absolute; bottom:10px; left:11px; background:none; padding:0; font-weight:400; text-transform:none; color:#dadee4; letter-spacing:0; font-size:12px; }
  .graph .badge::before { content:""; display:inline-block; width:8px; height:8px; background:var(--accent); border-radius:50%; margin-right:6px; }
  .graph .confidence { display:none; }
  .graph .toggle { position:absolute; bottom:6px; right:6px; width:24px; height:24px; border:1px solid #56595f; border-radius:50%; line-height:21px; font-size:16px; }
  .graph .toggle:hover { background:#47494e; color:white; }
  .graph .toggle.empty { display:none; }
  .graph .pic-dot { position:absolute; top:8px; right:8px; font-size:11px; color:var(--muted); }
  /* Rounded elbow connectors (first parent shares child row; subtree sets elbow height) */
  .graph [data-parent] > li::before, .graph [data-parent] > li + li::after {
    content:""; position:absolute; right:100%; top:47px; width:var(--gap); border-top:var(--line);
  }
  .graph [data-parent] > li:first-child:not(:only-child)::after {
    content:""; position:absolute; top:47px; right:calc(100% + 19px); width:19px;
    height:calc(100% + 26px); border-top:var(--line); border-right:var(--line); border-radius:0 9px 0 0;
  }
  .graph [data-parent] > li + li::before { display:none; }
  .graph [data-parent] > li + li::after { top:39px; height:8px; width:19px; border:0; border-left:var(--line); border-bottom:var(--line); border-radius:0 0 0 9px; }

  /* Detail drawer */
  .sec { margin-top:16px; }
  .sec h3 { font-size:12px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin:0 0 6px; }
  .box { background:var(--card); border:1px solid var(--border); border-radius:8px; padding:10px 12px; white-space:pre-wrap; font-size:13px; }
  .rel-link { color:#93c5fd; text-decoration:none; cursor:pointer; }
  .rel-link:hover { text-decoration:underline; }
  .gallery { display:grid; grid-template-columns:repeat(auto-fill,minmax(140px,1fr)); gap:8px; }
  .gallery figure { margin:0; background:var(--card); border:1px solid var(--border); border-radius:6px; overflow:hidden; cursor:zoom-in; }
  .gallery img { width:100%; height:110px; object-fit:cover; display:block; }
  .gallery figcaption { padding:5px 7px; font-size:11px; color:var(--muted); line-height:1.3; }
  .note { background:var(--card); border-left:3px solid #60a5fa; padding:8px 10px; border-radius:4px; margin-bottom:8px; font-size:12px; white-space:pre-wrap; }
  .note .nh { color:var(--muted); font-size:11px; margin-bottom:4px; }

  /* Lightbox */
  #lightbox { position:fixed; inset:0; background:rgba(0,0,0,.88); z-index:50; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:24px; cursor:zoom-out; }
  #lightbox img { max-width:94vw; max-height:84vh; border-radius:6px; box-shadow:0 12px 40px rgba(0,0,0,.6); }
  #lightbox p { color:#e2e8f0; margin:10px 0 0; font-size:13px; text-align:center; }

  @media (max-width:980px) {
    #detail { position:absolute; right:0; inset-block:0; z-index:2; border-left:1px solid var(--border); }
    header { padding:10px; } h1 { font-size:16px; } #meta { display:none; }
    .controls { margin-top:6px; } .controls input { width:155px; }
    #tree { padding:14px; }
  }
</style>
</head>
<body>
<header>
  <h1>${htmlTitle}</h1>
  <div class="meta" id="meta"></div>
  <div class="controls">
    <select id="view" aria-label="View"><option value="graph">Tree view</option><option value="outline">Outline</option></select>
    <input type="search" id="q" placeholder="Filter by name, place, ID..." />
    <select id="st">
      <option value="">All statuses</option>
      <option value="complete">complete</option>
      <option value="partial">partial</option>
      <option value="cold">cold</option>
      <option value="low_confidence">low_confidence</option>
      <option value="living">living</option>
    </select>
    <button onclick="expandAll(true)">Expand all</button>
    <button onclick="expandAll(false)">Collapse Gen 5+</button>
    <div id="zoom">
      <button onclick="zoomBy(1/1.2)" aria-label="Zoom out">−</button>
      <button id="scale" onclick="fit(true)" title="Fit to width (minimum 35%)"></button>
      <button onclick="zoomBy(1.2)" aria-label="Zoom in">+</button>
    </div>
    <span id="matches" aria-live="polite"></span>
  </div>
</header>
<main>
  <div id="tree" class="graph"></div>
  <aside id="detail" hidden></aside>
</main>
<div id="lightbox" hidden onclick="this.hidden=true"><img id="lb-img" alt="" /><p id="lb-cap"></p></div>
<script>
const DATA = ${htmlData};
const byAhn = new Map(DATA.ancestors.filter(t => t.ahnentafel).map(t => [t.ahnentafel, t]));
const byId = new Map(DATA.ancestors.map(t => [t.id, t]));
const meta = document.getElementById('meta');
meta.innerHTML = [
  'Nodes: <b>' + DATA.stats.totalNodes + '</b>',
  'Generations: <b>1–' + DATA.stats.maxGeneration + '</b>',
  'Complete: <b>' + (DATA.stats.byStatus.complete||0) + '</b>',
  'Partial: <b>' + (DATA.stats.byStatus.partial||0) + '</b>',
  'Cold: <b>' + (DATA.stats.byStatus.cold||0) + '</b>',
  'Low-conf: <b>' + (DATA.stats.byStatus.low_confidence||0) + '</b>',
  'Updated: ' + DATA.stats.generatedAt.slice(0,10)
].map(s => '<span>'+s+'</span>').join('');

function esc(s){return String(s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','"':'&quot;','>':'&gt;'}[c]));}

function buildBranch(n){
  const t = byAhn.get(n);
  if(!t) return '';
  const hasKids = byAhn.has(n*2) || byAhn.has(n*2+1);
  const kidsHtml = hasKids ? '<ul class="branch" data-parent="'+t.id+'">'+buildBranch(n*2)+buildBranch(n*2+1)+'</ul>' : '';
  const pic = (t.media && t.media.length) ? '<span class="pic-dot" title="'+t.media.length+' record image(s)">📷'+t.media.length+'</span>' : '';
  return '<li class="node" data-id="'+t.id+'" data-gen="'+t.generation+'" data-status="'+t.status+'" data-text="'+esc((t.id+' '+t.title+' '+t.summary+' '+t.relation).toLowerCase())+'">' +
    '<div class="row" tabindex="0" role="button" onclick="selectNode(\\''+t.id+'\\', this)">' +
    '<span class="toggle '+(hasKids?'':'empty')+'" title="Toggle parents" onclick="event.stopPropagation();toggleNode(\\''+t.id+'\\',this)">'+(hasKids?'▾':'·')+'</span>' +
    '<span class="ahn">'+t.id+'</span>' +
    '<span class="title">'+esc(t.title)+'</span>' + pic +
    '<span class="badge st-'+t.status+'">'+t.status+'</span>' +
    '<span class="confidence" style="color:var(--muted);font-size:11px">G'+t.generation+' · '+t.confidence+'</span>' +
    '</div>' + kidsHtml + '</li>';
}
document.getElementById('tree').innerHTML = '<ul class="branch root">'+buildBranch(1)+'</ul>';

function toggleNode(id, el){
  const ul = document.querySelector('ul[data-parent="'+id+'"]');
  if(!ul) return;
  ul.classList.toggle('hidden');
  if(el) el.textContent = ul.classList.contains('hidden') ? '▸' : '▾';
}
function revealAndSelect(id){
  const li = document.querySelector('li.node[data-id="'+id+'"]');
  if(!li) return;
  for(let ul=li.parentElement; ul && ul.dataset && ul.dataset.parent; ul=ul.parentElement.parentElement){
    if(ul.classList.contains('hidden')) toggleNode(ul.dataset.parent, ul.parentElement.querySelector(':scope > .row > .toggle'));
  }
  const row = li.querySelector(':scope > .row');
  selectNode(id, row);
  row.scrollIntoView({block:'center', inline:'center', behavior:'smooth'});
}
function expandAll(open){
  document.querySelectorAll('ul.branch[data-parent]').forEach(ul=>{
    const li = ul.closest('li.node');
    const hide = !open && Number(li.dataset.gen) >= 4;
    ul.classList.toggle('hidden', hide);
    const tg = li.querySelector(':scope > .row > .toggle');
    if(tg && tg.textContent !== '·') tg.textContent = hide ? '▸' : '▾';
  });
}
function openLightbox(src, cap){
  document.getElementById('lb-img').src = src;
  document.getElementById('lb-cap').textContent = cap || '';
  document.getElementById('lightbox').hidden = false;
}
function relLink(id){
  const r = byId.get(id);
  if(!r) return esc(id);
  return '<a class="rel-link" onclick="revealAndSelect(\\''+id+'\\')">'+esc(id+' — '+r.title)+'</a>';
}
function selectNode(id, rowEl){
  document.querySelectorAll('.row.active').forEach(r=>r.classList.remove('active'));
  if(rowEl) rowEl.classList.add('active');
  const t = byId.get(id);
  const d = document.getElementById('detail');
  const child = t.childId ? relLink(t.childId) : 'None (proband)';
  const parents = t.parentIds.length ? t.parentIds.map(relLink).join('<br>') : 'None recorded';
  const mediaHtml = (t.media && t.media.length)
    ? '<div class="sec"><h3>Records &amp; Images ('+t.media.length+')</h3><div class="gallery">' +
      t.media.map(m => '<figure onclick="openLightbox(\\''+esc(m.src).replace(/'/g,"\\\\'")+'\\',\\''+esc(m.caption).replace(/'/g,"\\\\'")+'\\')"><img loading="lazy" src="'+esc(m.src)+'" alt="'+esc(m.caption)+'" /><figcaption>'+esc(m.caption)+'</figcaption></figure>').join('') +
      '</div></div>'
    : '';
  const notesHtml = (t.notes && t.notes.length)
    ? '<div class="sec"><h3>Notes ('+t.notes.length+')</h3>' + t.notes.map(n => '<div class="note"><div class="nh">'+esc(n.at.slice(0,19).replace('T',' '))+' · <b>'+esc(n.from)+'</b> · ['+esc(n.kind)+']</div>'+esc(n.body)+'</div>').join('') + '</div>'
    : '';
  d.hidden = false;
  d.scrollTop = 0;
  d.innerHTML = '<button id="close" onclick="closeDetail()" aria-label="Close details">×</button>' +
    '<h2 style="margin:0 0 6px;font-size:17px">'+esc(t.id+': '+t.title)+'</h2>' +
    '<div class="meta"><span>Gen '+t.generation+'</span><span>'+esc(t.relation)+'</span><span class="badge st-'+t.status+'">'+t.status+'</span><span>confidence: <b>'+t.confidence+'</b></span></div>' +
    '<div class="sec"><h3>Relationships</h3><div class="box"><b>Child:</b> '+child+'<br><b>Parents:</b><br>'+parents+'</div></div>' +
    '<div class="sec"><h3>Summary</h3><div class="box">'+esc(t.summary||'—')+'</div></div>' +
    (t.warmingEvidenceNeeded ? '<div class="sec"><h3>Evidence Needed for Future Research</h3><div class="box">'+esc(t.warmingEvidenceNeeded)+'</div></div>' : '') +
    mediaHtml + notesHtml;
}
function applyFilter(){
  const q = document.getElementById('q').value.trim().toLowerCase();
  const st = document.getElementById('st').value;
  const results = [];
  document.querySelectorAll('li.node').forEach(li=>{
    const ok = (!q || li.dataset.text.includes(q)) && (!st || li.dataset.status === st);
    if(ok) results.push(li);
    li.querySelector(':scope > .row').style.opacity = ok ? '1' : '0.22';
  });
  document.getElementById('matches').textContent = (q || st) ? results.length+' matches' : '';
  if(q || st){
    const first = results[0];
    if(!first) return;
    for(let ul=first.parentElement; ul && ul.dataset && ul.dataset.parent; ul=ul.parentElement.parentElement){
      if(ul.classList.contains('hidden')) toggleNode(ul.dataset.parent, ul.parentElement.querySelector(':scope > .row > .toggle'));
    }
    first.querySelector('.row').scrollIntoView({block:'center', inline:'center'});
  } else tree.scrollTo(0,0);
}
document.getElementById('q').addEventListener('input', applyFilter);
document.getElementById('st').addEventListener('change', applyFilter);

const tree = document.getElementById('tree'), root = tree.firstElementChild;
const detail = document.getElementById('detail'), view = document.getElementById('view');
let scale = 1;
function setScale(v){
  scale = Math.min(1.75, Math.max(.35, v));
  root.style.zoom = scale;
  document.getElementById('scale').textContent = Math.round(scale*100)+'%';
}
function fit(fullWidth=false){
  const w = root.getBoundingClientRect().width / scale;
  setScale(Math.max(fullWidth ? .35 : .68, Math.min(1, (tree.clientWidth-50)/w)));
  tree.scrollTo(0,0);
}
function zoomBy(f){
  const old = scale;
  setScale(scale*f);
  tree.scrollTo(tree.scrollLeft*scale/old, tree.scrollTop*scale/old);
}
function closeDetail(){
  detail.hidden = true;
  tree.querySelector('.active')?.classList.remove('active');
}
view.onchange = () => {
  const g = view.value === 'graph';
  tree.classList.toggle('graph', g);
  document.getElementById('zoom').classList.toggle('hidden', !g);
  if(g) fit(); else setScale(1);
  (tree.querySelector('.active') || root.querySelector('.row')).scrollIntoView({block:'nearest', inline:'nearest'});
};
document.addEventListener('keydown', e => {
  if(e.key === 'Escape'){
    if(!document.getElementById('lightbox').hidden) document.getElementById('lightbox').hidden = true;
    else closeDetail();
  }
  if(e.target.matches('.row') && ['Enter',' '].includes(e.key)){ e.preventDefault(); e.target.click(); }
});
let drag;
tree.addEventListener('pointerdown', e => {
  if(view.value !== 'graph' || e.pointerType !== 'mouse' || e.button !== 0) return;
  if(e.target.closest('button, .toggle, a, input, select')) return;
  drag = { x:e.clientX, y:e.clientY, left:tree.scrollLeft, top:tree.scrollTop };
  e.preventDefault();
});
window.addEventListener('pointermove', e => {
  if(!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if(!tree.hasPointerCapture(e.pointerId)){
    if(Math.hypot(dx, dy) < 5) return;
    tree.setPointerCapture(e.pointerId);
    tree.classList.add('dragging');
  }
  tree.scrollTo(drag.left - dx, drag.top - dy);
});
for(const ev of ['pointerup','pointercancel','blur']) window.addEventListener(ev, () => { drag = null; tree.classList.remove('dragging'); });
fit();
</script>
</body>
</html>`;

fs.writeFileSync(path.join(OUT, "tree.html"), html);
console.log(JSON.stringify({ out: OUT, clean: CLEAN, ...stats }, null, 2));
