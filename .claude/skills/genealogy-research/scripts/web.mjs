#!/usr/bin/env node
/**
 * Playwright-based web search, page fetch, Find a Grave, and image capture CLI.
 * Uses local Google Chrome via playwright-core in headless mode.
 *
 * Root/cache: --root=<dir> | $GENEALOGY_ROOT | process.cwd() -> <root>/.cache
 * Playwright resolution: $PLAYWRIGHT_CORE_PATH | local import("playwright-core") | latest ~/.npm/_npx cache.
 *
 * Usage:
 *   node web.mjs search "<query>" [--engine=ecosia|startpage|ddg|brave|auto] [--max=15] [--page=1]
 *   node web.mjs msearch "<q1>" "<q2>" ... [--engine=ecosia] [--max=10]
 *   node web.mjs fetch "<url>" [--wait=1500] [--max=25000] [--links] [--no-cache]
 *   node web.mjs mfetch "<u1>" "<u2>" ... [--wait=1500] [--max=15000]
 *   node web.mjs fg-search --first=".." --last=".." [--location-id="county_705"] [--byear=1900] [--dyear=1980] [--fuzz=5]
 *   node web.mjs fg-memorial "<url-or-id>"
 *   node web.mjs fg-image "<memorial-photo-page-url>" "<image-url>" --out="/path/to/out.jpg"
 */

import fs from "node:fs";
import os from "node:os";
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
const CACHE_DIR = path.join(ROOT, ".cache");
const LOCK_DIR = path.join(os.tmpdir(), "genealogy-browser-locks");
const MAX_CONCURRENT = Number(process.env.GENEALOGY_MAX_BROWSERS || 6);
const VALID_FG_FUZZ = new Set(["1", "3", "5", "10", "25"]);

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(LOCK_DIR, { recursive: true });

async function loadPlaywright() {
  if (process.env.PLAYWRIGHT_CORE_PATH) return import(process.env.PLAYWRIGHT_CORE_PATH);
  try { return await import("playwright-core"); } catch {}
  const npxDir = path.join(os.homedir(), ".npm", "_npx");
  if (fs.existsSync(npxDir)) {
    for (const d of fs.readdirSync(npxDir)) {
      const cand = path.join(npxDir, d, "node_modules", "playwright-core", "index.mjs");
      if (fs.existsSync(cand)) return import(cand);
    }
  }
  // Local addition: fall back to a globally installed playwright-core / playwright.
  const globalModules = path.resolve(path.dirname(process.execPath), "..", "lib", "node_modules");
  for (const rel of ["playwright-core/index.mjs", "playwright/node_modules/playwright-core/index.mjs", "playwright/index.mjs"]) {
    const cand = path.join(globalModules, rel);
    if (fs.existsSync(cand)) return import(cand);
  }
  throw new Error("playwright-core not found. Install playwright-core or set PLAYWRIGHT_CORE_PATH.");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hashKey = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 24);

function readCache(key, ttlMs = 24 * 3600 * 1000) {
  const f = path.join(CACHE_DIR, `${key}.json`);
  try {
    const st = fs.statSync(f);
    if (Date.now() - st.mtimeMs > ttlMs) return null;
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch { return null; }
}
function writeCache(key, data) {
  try { fs.writeFileSync(path.join(CACHE_DIR, `${key}.json`), JSON.stringify(data)); } catch {}
}

function isPidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function acquireSlot(timeoutMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    for (let i = 0; i < MAX_CONCURRENT; i++) {
      const lock = path.join(LOCK_DIR, `slot-${i}.lock`);
      try {
        fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
        return () => { try { fs.unlinkSync(lock); } catch {} };
      } catch {
        try {
          const pid = Number(fs.readFileSync(lock, "utf8").trim());
          const st = fs.statSync(lock);
          if (!pid || !isPidAlive(pid) || Date.now() - st.mtimeMs > 180000) fs.unlinkSync(lock);
        } catch {}
      }
    }
    await sleep(300 + Math.random() * 350);
  }
  throw new Error("Timed out waiting for browser concurrency slot");
}

async function withBrowser(fn, { allowImages = false } = {}) {
  const { chromium } = await loadPlaywright();
  const release = await acquireSlot();
  let browser;
  try {
    // Local addition: $GENEALOGY_CHROME_PATH overrides the browser binary, and when Google Chrome
    // is not installed we fall back to Playwright's bundled Chromium.
    const args = ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage"];
    if (process.env.GENEALOGY_CHROME_PATH) {
      browser = await chromium.launch({ headless: true, executablePath: process.env.GENEALOGY_CHROME_PATH, args });
    } else {
      try {
        browser = await chromium.launch({ headless: true, channel: "chrome", args });
      } catch {
        browser = await chromium.launch({ headless: true, args });
      }
    }
    const ctx = await browser.newContext({
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
      viewport: { width: 1280, height: 900 },
      locale: "en-US",
    });
    const page = await ctx.newPage();
    if (!allowImages) {
      await page.route("**/*", (route) => {
        if (["image", "media", "font"].includes(route.request().resourceType())) return route.abort();
        return route.continue();
      });
    }
    return await fn(page, ctx);
  } finally {
    if (browser) await browser.close().catch(() => {});
    release();
  }
}

function decodeDdgUrl(href) {
  try {
    if (href.startsWith("//")) href = "https:" + href;
    return new URL(href).searchParams.get("uddg") || href;
  } catch { return href; }
}

async function searchEcosia(page, query, max = 15, pageNum = 1) {
  const p = pageNum > 1 ? `&p=${pageNum - 1}` : "";
  await page.goto(`https://www.ecosia.org/search?q=${encodeURIComponent(query)}${p}`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForTimeout(1600);
  const body = (await page.textContent("body")) || "";
  if (/unusual traffic|captcha/i.test(body)) return { blocked: true, engine: "ecosia", results: [] };
  const results = await page.evaluate((maxN) => {
    const out = [], seen = new Set();
    for (const r of document.querySelectorAll('[data-test-id="mainline-result-web"], article.result, .result')) {
      const a = r.querySelector("h2 a, a.result__link");
      if (!a || !a.href.startsWith("http") || a.href.includes("ecosia.org") || seen.has(a.href)) continue;
      seen.add(a.href);
      const d = r.querySelector('[data-test-id="result-description"], .result__snippet, p');
      out.push({ title: (a.textContent || "").replace(/\s+/g, " ").trim(), url: a.href, snippet: d ? (d.textContent || "").replace(/\s+/g, " ").trim() : "" });
      if (out.length >= maxN) break;
    }
    return out;
  }, max);
  return { blocked: false, engine: "ecosia", results };
}

async function searchStartpage(page, query, max = 15, pageNum = 1) {
  await page.goto(`https://www.startpage.com/do/search?query=${encodeURIComponent(query)}&cat=web&language=english&page=${pageNum}`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForTimeout(1800);
  const body = (await page.textContent("body")) || "";
  if (/unusual traffic|verify you are human/i.test(body) || page.url().includes("captcha")) return { blocked: true, engine: "startpage", results: [] };
  const results = await page.evaluate((maxN) => {
    const out = [], seen = new Set();
    for (const r of document.querySelectorAll(".result")) {
      const a = r.querySelector("a.result-title, a.result-link");
      if (!a) continue;
      let href = a.href || "";
      if (!href.startsWith("http") || href.includes("startpage.com/clev")) {
        const alt = r.querySelector("a.wgl-display-url, a[href^='http']:not([href*='startpage.com'])");
        if (alt) href = alt.href; else continue;
      }
      if (seen.has(href)) continue;
      seen.add(href);
      const d = r.querySelector("p.description");
      out.push({ title: (a.textContent || "").replace(/\s+/g, " ").trim(), url: href, snippet: d ? (d.textContent || "").replace(/\s+/g, " ").trim() : "" });
      if (out.length >= maxN) break;
    }
    return out;
  }, max);
  return { blocked: false, engine: "startpage", results };
}

async function searchDDG(page, query, max = 15) {
  await page.goto(`https://html.duckduckgo.com/html/?kl=us-en&q=${encodeURIComponent(query)}`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForTimeout(1000);
  const body = (await page.textContent("body")) || "";
  if (body.includes("Unfortunately, bots use DuckDuckGo") || body.includes("anomaly-modal")) return { blocked: true, engine: "ddg", results: [] };
  const results = await page.evaluate((maxN) => {
    const out = [], seen = new Set();
    for (const n of document.querySelectorAll(".result, .results_links")) {
      const a = n.querySelector(".result__a");
      if (!a) continue;
      const href = a.getAttribute("href") || "";
      if (!href || seen.has(href)) continue;
      seen.add(href);
      const s = n.querySelector(".result__snippet");
      out.push({ title: (a.textContent || "").trim(), url: href, snippet: s ? (s.textContent || "").replace(/\s+/g, " ").trim() : "" });
      if (out.length >= maxN) break;
    }
    return out;
  }, max);
  for (const r of results) r.url = decodeDdgUrl(r.url);
  return { blocked: false, engine: "ddg", results };
}

async function searchBrave(page, query, max = 15) {
  await page.goto(`https://search.brave.com/search?q=${encodeURIComponent(query)}&source=web`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForTimeout(2200);
  const body = (await page.textContent("body")) || "";
  if (/verify you are human|captcha/i.test(body)) return { blocked: true, engine: "brave", results: [] };
  const results = await page.evaluate((maxN) => {
    const out = [];
    for (const el of document.querySelectorAll('[data-type="web"]')) {
      const a = el.querySelector('a[href^="http"]');
      if (!a || a.href.includes("search.brave.com")) continue;
      const t = el.querySelector(".title, .snippet-title") || a;
      const d = el.querySelector(".snippet-description, .content");
      out.push({ title: (t.textContent || "").replace(/\s+/g, " ").trim(), url: a.href, snippet: d ? (d.textContent || "").replace(/\s+/g, " ").trim() : "" });
      if (out.length >= maxN) break;
    }
    return out;
  }, max);
  return { blocked: false, engine: "brave", results };
}

async function runSearch(page, query, engine = "ecosia", max = 15, noCache = false, pageNum = 1) {
  const key = hashKey(`search:${engine}:${max}:${pageNum}:${query}`);
  if (!noCache) { const c = readCache(key); if (c) return c; }
  const order = engine === "auto" ? ["ecosia", "startpage", "ddg", "brave"] : [engine];
  const fns = { ecosia: searchEcosia, startpage: searchStartpage, ddg: searchDDG, brave: searchBrave };
  let last = { blocked: false, engine: order[0], results: [] };
  for (const eng of order) {
    if (!fns[eng]) throw new Error(`Unsupported engine: ${eng}`);
    try {
      const res = await fns[eng](page, query, max, pageNum);
      last = res;
      if (!res.blocked && res.results.length > 0) { writeCache(key, res); return res; }
    } catch (e) { last = { blocked: true, engine: eng, error: e.message, results: [] }; }
    await sleep(400);
  }
  return last;
}

async function runFetch(page, url, { wait = 1500, max = 25000, links = false, noCache = false } = {}) {
  const key = hashKey(`fetch:${links}:${url}`);
  if (!noCache) { const c = readCache(key); if (c) return { ...c, text: c.text.slice(0, max) }; }
  const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
  const status = resp ? resp.status() : 0;
  await page.waitForTimeout(wait);
  const data = await page.evaluate((wantLinks) => {
    const title = document.title || "";
    const outLinks = [];
    if (wantLinks) {
      const seen = new Set();
      for (const a of document.querySelectorAll("a[href]")) {
        const label = (a.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
        if (a.href.startsWith("http") && label && !seen.has(a.href)) { seen.add(a.href); outLinks.push({ label, href: a.href }); }
      }
    }
    let text = "";
    if (document.body) {
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll("script,style,noscript,svg,iframe,nav,footer").forEach((el) => el.remove());
      text = (clone.innerText || clone.textContent || "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    }
    return { title, text, links: outLinks.slice(0, 200) };
  }, links);
  const res = { url, finalUrl: page.url(), status, ...data };
  if (status >= 200 && status < 400 && !/Attention Required|Just a moment/i.test(data.title)) writeCache(key, res);
  return { ...res, text: res.text.slice(0, max) };
}

async function runFgSearch(page, opts) {
  const params = new URLSearchParams();
  if (opts.first) params.set("firstname", opts.first);
  if (opts.middle) params.set("middlename", opts.middle);
  if (opts.last) params.set("lastname", opts.last);
  if (opts["location-id"]) params.set("locationId", opts["location-id"]);
  else if (opts.loc) {
    console.error("WARN: Find a Grave ignores plain --loc text; prefer --location-id=county_705|state_16|country_10.");
    params.set("location", opts.loc);
  }
  const fuzz = String(opts.fuzz || "5");
  if (!VALID_FG_FUZZ.has(fuzz)) throw new Error(`Invalid Find a Grave --fuzz=${fuzz}; valid values are 1, 3, 5, 10, 25.`);
  if (opts.byear) { params.set("birthyear", opts.byear); params.set("birthyearfilter", fuzz); }
  if (opts.dyear) { params.set("deathyear", opts.dyear); params.set("deathyearfilter", fuzz); }
  if (opts.maiden) params.set("includeMaidenName", "true");
  params.set("orderby", "r");
  const url = `https://www.findagrave.com/memorial/search?${params.toString()}`;
  const key = hashKey(`fg-search:${url}`);
  if (!opts.noCache) { const c = readCache(key); if (c) return c; }
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForTimeout(2500);
  const title = await page.title();
  const data = await page.evaluate(() => {
    const items = [];
    for (const row of document.querySelectorAll(".memorial-item, [id^='sr-']")) {
      const a = row.querySelector("a.memorial-item-link, a[href*='/memorial/']");
      if (a) items.push({ url: a.href, text: (row.innerText || "").replace(/\s+/g, " ").trim() });
    }
    const h = document.querySelector(".search-results-count, h1");
    return { heading: h ? (h.textContent || "").replace(/\s+/g, " ").trim() : "", items: items.slice(0, 25) };
  });
  const res = { url, title, ...data };
  if (!title.includes("Attention Required")) writeCache(key, res);
  return res;
}

function printSearch(q, res) {
  console.log(`=== SEARCH [${res.engine}] "${q}" (${res.results.length} results${res.blocked ? ", BLOCKED" : ""}) ===`);
  if (res.error) console.log(`ERROR: ${res.error}`);
  res.results.forEach((r, i) => {
    console.log(`${i + 1}. ${r.title}\n   URL: ${r.url}${r.snippet ? `\n   ${r.snippet}` : ""}`);
  });
  console.log("");
}

async function main() {
  const cmd = pos[0];
  if (!cmd) {
    console.error("Commands: search, msearch, fetch, mfetch, fg-search, fg-memorial, fg-image");
    process.exit(1);
  }
  const noCache = Boolean(flags["no-cache"]);
  if (cmd === "fg-image") {
    const [, photoPage, imgUrl] = pos;
    const out = flags.out;
    if (!photoPage || !imgUrl || !out) throw new Error("Usage: web fg-image <memorial-photo-page-url> <image-url> --out=<file>");
    await withBrowser(async (page) => {
      await page.goto(photoPage, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForTimeout(2000);
      const resp = await page.goto(imgUrl, { waitUntil: "load", timeout: 25000, referer: photoPage });
      if (!resp || resp.status() >= 400) throw new Error(`HTTP ${resp ? resp.status() : 0} fetching ${imgUrl}`);
      const ct = (resp.headers()["content-type"] || "").toLowerCase();
      if (!ct.startsWith("image/")) throw new Error(`Expected image/*, got content-type: ${ct}`);
      const buf = await resp.body();
      fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
      fs.writeFileSync(out, buf);
      console.log(`Saved ${buf.length} bytes (${ct}) -> ${out}`);
    }, { allowImages: true });
    return;
  }

  await withBrowser(async (page) => {
    if (cmd === "search") {
      const res = await runSearch(page, pos[1], flags.engine || "ecosia", Number(flags.max || 15), noCache, Number(flags.page || 1));
      flags.json ? console.log(JSON.stringify(res, null, 2)) : printSearch(pos[1], res);
    } else if (cmd === "msearch") {
      const out = [];
      for (const q of pos.slice(1)) {
        const res = await runSearch(page, q, flags.engine || "ecosia", Number(flags.max || 10), noCache, Number(flags.page || 1));
        out.push({ query: q, ...res });
        if (!flags.json) printSearch(q, res);
        await sleep(350);
      }
      if (flags.json) console.log(JSON.stringify(out, null, 2));
    } else if (cmd === "fetch") {
      const r = await runFetch(page, pos[1], { wait: Number(flags.wait || 1500), max: Number(flags.max || 25000), links: Boolean(flags.links), noCache });
      console.log(`=== FETCH [${r.status}] ${r.finalUrl} ===\nTITLE: ${r.title}\n\n${r.text}`);
      if (flags.links && r.links.length) console.log("\n=== LINKS ===\n" + r.links.map((l) => `- ${l.label} -> ${l.href}`).join("\n"));
    } else if (cmd === "mfetch") {
      for (const u of pos.slice(1)) {
        try {
          const r = await runFetch(page, u, { wait: Number(flags.wait || 1500), max: Number(flags.max || 15000), links: Boolean(flags.links), noCache });
          console.log(`=== FETCH [${r.status}] ${r.finalUrl} ===\nTITLE: ${r.title}\n\n${r.text}\n`);
          if (flags.links && r.links.length) console.log("--- LINKS ---\n" + r.links.slice(0, 60).map((l) => `- ${l.label} -> ${l.href}`).join("\n"));
        } catch (e) { console.log(`=== FETCH ERROR ${u}: ${e.message} ===`); }
        console.log("\n========================================\n");
      }
    } else if (cmd === "fg-search") {
      const r = await runFgSearch(page, { ...flags, noCache });
      console.log(`=== FG SEARCH: ${r.url} ===\nTITLE: ${r.title}\nHEADING: ${r.heading}\n`);
      r.items.forEach((it, i) => console.log(`${i + 1}. ${it.text}\n   ${it.url}`));
    } else if (cmd === "fg-memorial") {
      const u = pos[1].startsWith("http") ? pos[1] : `https://www.findagrave.com/memorial/${pos[1]}`;
      const r = await runFetch(page, u, { wait: 2000, max: 30000, links: true, noCache });
      const fam = r.links.filter((l) => l.href.includes("/memorial/") || l.href.includes("/cemetery/")).slice(0, 60);
      console.log(`=== FG MEMORIAL [${r.status}] ${r.finalUrl} ===\nTITLE: ${r.title}\n\n${r.text}`);
      if (fam.length) console.log("\n=== FAMILY/CEMETERY LINKS ===\n" + fam.map((l) => `- ${l.label} -> ${l.href}`).join("\n"));
    } else {
      throw new Error(`Unknown command: ${cmd}`);
    }
  });
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
