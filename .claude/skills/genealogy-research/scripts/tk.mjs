#!/usr/bin/env node
/**
 * Concurrency-safe local ticket tracker (with dependencies) and
 * agent-to-agent message bus for backward-only genealogy research.
 *
 * Root resolution order: --root=<dir> | $GENEALOGY_ROOT | process.cwd()
 *
 * Concurrency model:
 * - Ticket metadata: tickets/<ID>.json (atomic tmp + rename).
 * - Ticket notes: append-only files in tickets/<ID>.notes/ (never clobber).
 * - Comms messages: append-only files in comms/<channel>/ (never clobber).
 * - Claims: atomic O_EXCL lock files in tickets/.locks/<ID>.lock.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (const a of argv) {
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq === -1) flags[a.slice(2)] = true;
      else flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

const { pos, flags } = parseArgs(process.argv.slice(2));
const ROOT = path.resolve(flags.root || process.env.GENEALOGY_ROOT || process.cwd());
const TICKETS_DIR = path.join(ROOT, "tickets");
const LOCKS_DIR = path.join(TICKETS_DIR, ".locks");
const COMMS_DIR = path.join(ROOT, "comms");

fs.mkdirSync(LOCKS_DIR, { recursive: true });
fs.mkdirSync(COMMS_DIR, { recursive: true });

function uid() {
  return `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
}
function ticketPath(id) { return path.join(TICKETS_DIR, `${id}.json`); }
function notesDir(id) { return path.join(TICKETS_DIR, `${id}.notes`); }

function readTicket(id) {
  const p = ticketPath(id);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null;
}

function writeTicketAtomic(t) {
  t.updatedAt = new Date().toISOString();
  const p = ticketPath(t.id);
  const tmp = `${p}.tmp.${process.pid}.${crypto.randomBytes(3).toString("hex")}`;
  fs.writeFileSync(tmp, JSON.stringify(t, null, 2) + "\n");
  fs.renameSync(tmp, p);
}

function allTickets() {
  return fs.readdirSync(TICKETS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(TICKETS_DIR, f), "utf8")))
    .sort((a, b) => {
      const na = a.ahnentafel ?? 1e9;
      const nb = b.ahnentafel ?? 1e9;
      return na !== nb ? na - nb : String(a.id).localeCompare(String(b.id));
    });
}

function readBody(rest) {
  if (flags.file) return fs.readFileSync(flags.file, "utf8").trim();
  if (rest.length > 0) return rest.join(" ").trim();
  if (!process.stdin.isTTY) return fs.readFileSync(0, "utf8").trim();
  return "";
}

function cmdCreate() {
  const id = pos[1];
  if (!id) throw new Error("Usage: tk create <ID> --title=... [--rel=...] [--gen=N] [--deps=A-1]");
  if (readTicket(id) && !flags.force) throw new Error(`Ticket ${id} already exists (use --force or update)`);
  const ahnMatch = /^A-(\d+)$/.exec(id);
  const ahnentafel = flags.ahn ? Number(flags.ahn) : ahnMatch ? Number(ahnMatch[1]) : null;
  const gen = flags.gen ? Number(flags.gen) : ahnentafel ? Math.floor(Math.log2(ahnentafel)) + 1 : null;
  const deps = flags.deps ? String(flags.deps).split(",").map((s) => s.trim()).filter(Boolean) : [];
  const t = {
    id,
    ahnentafel,
    generation: gen,
    relation: flags.rel || "",
    title: flags.title || id,
    status: flags.status || "open",
    confidence: flags.conf || "unverified",
    dependsOn: deps,
    blocks: [],
    assignee: flags.assignee || null,
    summary: flags.summary || "",
    warmWith: flags.warm || "",
    nodeFile: flags.node || "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  writeTicketAtomic(t);
  for (const d of deps) {
    const dt = readTicket(d);
    if (dt && !dt.blocks.includes(id)) {
      dt.blocks.push(id);
      writeTicketAtomic(dt);
    }
  }
  console.log(`Created ${id}: ${t.title} [${t.status}/${t.confidence}] deps=${deps.join(",") || "none"}`);
}

function cmdUpdate() {
  const id = pos[1];
  const t = readTicket(id);
  if (!t) throw new Error(`Ticket ${id} not found`);
  for (const [k, f] of [["title","title"],["rel","relation"],["status","status"],["conf","confidence"],["summary","summary"],["warm","warmWith"],["node","nodeFile"]]) {
    if (flags[k] !== undefined) t[f] = flags[k];
  }
  if (flags.assignee !== undefined) t.assignee = flags.assignee === "none" ? null : flags.assignee;
  if (flags.deps !== undefined) t.dependsOn = String(flags.deps).split(",").map((s) => s.trim()).filter(Boolean);
  writeTicketAtomic(t);
  console.log(`Updated ${id}: ${t.title} [${t.status}/${t.confidence}]`);
}

function cmdDep() {
  const [, child, dep] = pos;
  const ct = readTicket(child), dt = readTicket(dep);
  if (!ct) throw new Error(`Ticket ${child} not found`);
  if (!dt) throw new Error(`Ticket ${dep} not found`);
  if (!ct.dependsOn.includes(dep)) { ct.dependsOn.push(dep); writeTicketAtomic(ct); }
  if (!dt.blocks.includes(child)) { dt.blocks.push(child); writeTicketAtomic(dt); }
  console.log(`Linked: ${child} depends on ${dep}`);
}

function cmdNote() {
  const id = pos[1];
  if (!id || !readTicket(id)) throw new Error(`Ticket ${id} not found`);
  const from = flags.from || "unknown";
  const kind = flags.kind || "note";
  const body = readBody(pos.slice(2));
  if (!body) throw new Error("Note body is required");
  const dir = notesDir(id);
  fs.mkdirSync(dir, { recursive: true });
  const fname = `${uid()}-${from.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
  fs.writeFileSync(path.join(dir, fname), JSON.stringify({ id: fname, ticket: id, from, kind, at: new Date().toISOString(), body }, null, 2) + "\n");
  console.log(`Added [${kind}] note to ${id} from ${from}`);
}

function cmdShow() {
  const id = pos[1];
  const t = readTicket(id);
  if (!t) throw new Error(`Ticket ${id} not found`);
  console.log(`=== ${t.id}: ${t.title} ===`);
  console.log(`Gen: ${t.generation ?? "-"} | Relation: ${t.relation || "-"} | Status: ${t.status} | Conf: ${t.confidence}`);
  console.log(`Depends on: ${t.dependsOn.join(", ") || "none"} | Blocks: ${t.blocks.join(", ") || "none"} | Assignee: ${t.assignee || "-"}`);
  if (t.summary) console.log(`Summary: ${t.summary}`);
  if (t.warmWith) console.log(`Warm with: ${t.warmWith}`);
  console.log(`Updated: ${t.updatedAt}`);
  const dir = notesDir(id);
  if (fs.existsSync(dir)) {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
    if (files.length) {
      console.log(`\n--- Notes (${files.length}) ---`);
      for (const f of files) {
        const n = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        console.log(`[${n.at}] (${n.kind}) ${n.from}:\n${n.body}\n`);
      }
    }
  }
}

function cmdList() {
  let list = allTickets();
  if (flags.status) { const w = new Set(String(flags.status).split(",")); list = list.filter((t) => w.has(t.status)); }
  if (flags.gen) list = list.filter((t) => String(t.generation) === String(flags.gen));
  console.log(`ID     Gen  Status          Conf        Deps        Title`);
  console.log(`-----  ---  --------------  ----------  ----------  -----`);
  for (const t of list) {
    console.log(`${String(t.id).padEnd(5)}  ${String(t.generation ?? "-").padEnd(3)}  ${String(t.status).padEnd(14)}  ${String(t.confidence).padEnd(10)}  ${(t.dependsOn.join(",") || "-").padEnd(10)}  ${t.title}`);
  }
  console.log(`\nTotal: ${list.length}`);
}

function cmdReady() {
  const byId = new Map(allTickets().map((t) => [t.id, t]));
  const okDep = new Set(["complete", "partial", "living", "in_progress"]);
  const ready = [...byId.values()].filter((t) => ["open", "partial"].includes(t.status) && t.dependsOn.every((d) => okDep.has(byId.get(d)?.status)));
  console.log(`=== Ready tickets (${ready.length}) ===`);
  for (const t of ready) console.log(`- ${t.id} [G${t.generation ?? "?"} ${t.status}/${t.confidence}] ${t.title} (${t.relation})`);
}

function cmdTree() {
  const byAhn = new Map(allTickets().filter((t) => t.ahnentafel).map((t) => [t.ahnentafel, t]));
  const icon = { complete: "✓", partial: "◐", in_progress: "⟳", open: "○", cold: "❄", low_confidence: "?", living: "●" };
  function walk(n, prefix = "", isLast = true) {
    const t = byAhn.get(n);
    if (!t) return;
    const conn = n === 1 ? "" : isLast ? "└── " : "├── ";
    console.log(`${prefix}${conn}${icon[t.status] || "·"} ${t.id} ${t.title} [${t.status}/${t.confidence}]`);
    const next = n === 1 ? "" : prefix + (isLast ? "    " : "│   ");
    const hasF = byAhn.has(n * 2), hasM = byAhn.has(n * 2 + 1);
    if (hasF) walk(n * 2, next, !hasM);
    if (hasM) walk(n * 2 + 1, next, true);
  }
  walk(1);
}

function cmdPost() {
  const ch = (flags.ch || "general").replace(/[^a-zA-Z0-9_-]/g, "_");
  const from = flags.from || "unknown", to = flags.to || "all", ref = flags.ref || "";
  const body = readBody(pos.slice(1));
  if (!body) throw new Error("Message body required");
  const dir = path.join(COMMS_DIR, ch);
  fs.mkdirSync(dir, { recursive: true });
  const fname = `${uid()}-${from.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`;
  fs.writeFileSync(path.join(dir, fname), JSON.stringify({ id: fname, channel: ch, from, to, ref, at: new Date().toISOString(), body }, null, 2) + "\n");
  console.log(`Posted to #${ch} from ${from} (to=${to}${ref ? `, ref=${ref}` : ""})`);
}

function cmdInbox() {
  const chFilter = flags.ch || "all", toFilter = flags.to || null;
  const since = flags.since ? Date.parse(flags.since) : 0, limit = Number(flags.limit || 40);
  const channels = chFilter === "all"
    ? fs.readdirSync(COMMS_DIR).filter((d) => fs.statSync(path.join(COMMS_DIR, d)).isDirectory())
    : [chFilter];
  const msgs = [];
  for (const ch of channels) {
    const dir = path.join(COMMS_DIR, ch);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        if (Date.parse(m.at) < since) continue;
        if (toFilter && m.to !== "all" && m.to !== toFilter) continue;
        msgs.push(m);
      } catch {}
    }
  }
  msgs.sort((a, b) => a.at.localeCompare(b.at));
  const slice = msgs.slice(-limit);
  console.log(`=== Inbox (${slice.length}/${msgs.length} messages) ===`);
  for (const m of slice) {
    console.log(`[${m.at}] #${m.channel} ${m.from} -> ${m.to}${m.ref ? ` [${m.ref}]` : ""}:\n  ${m.body.replace(/\n/g, "\n  ")}`);
  }
}

function cmdClaim() {
  const id = pos[1], by = flags.by || "unknown";
  if (!id || !readTicket(id)) throw new Error(`Ticket ${id} not found`);
  const lock = path.join(LOCKS_DIR, `${id}.lock`);
  try {
    fs.writeFileSync(lock, JSON.stringify({ by, at: new Date().toISOString() }), { flag: "wx" });
    const t = readTicket(id);
    t.assignee = by;
    if (t.status === "open") t.status = "in_progress";
    writeTicketAtomic(t);
    console.log(`Claimed ${id} by ${by}`);
  } catch {
    console.error(`ALREADY CLAIMED: ${id} -> ${fs.readFileSync(lock, "utf8")}`);
    process.exit(2);
  }
}

function cmdRelease() {
  const id = pos[1];
  try { fs.unlinkSync(path.join(LOCKS_DIR, `${id}.lock`)); } catch {}
  const t = readTicket(id);
  if (t) { t.assignee = null; writeTicketAtomic(t); }
  console.log(`Released ${id}`);
}

const cmds = { create: cmdCreate, update: cmdUpdate, dep: cmdDep, note: cmdNote, show: cmdShow, list: cmdList, ready: cmdReady, tree: cmdTree, post: cmdPost, inbox: cmdInbox, claim: cmdClaim, release: cmdRelease };
try {
  const fn = cmds[pos[0]];
  if (!fn) console.log(`Commands: ${Object.keys(cmds).join(", ")} (root: ${ROOT})`);
  else fn();
} catch (e) {
  console.error("ERROR:", e.message);
  process.exit(1);
}
