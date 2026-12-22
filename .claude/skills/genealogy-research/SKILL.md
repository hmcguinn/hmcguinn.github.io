---
name: genealogy-research
description: Conduct strictly backward-only Ahnentafel genealogy research using parallel subagents, a concurrency-safe local ticket/dependency tracker and message bus, direct archival APIs (1950 U.S. Census, Find a Grave, Trove, GenealogySA, FreeBMD, Poznan Project, Irish Census), an interactive visual pedigree tree website, and a clean distributable zip archive. Use when asked to research someone's family tree, trace ancestors backward, build a sourced genealogy dossier, or package genealogy records for sharing.
---

# Genealogy Research

Produce a rigorously sourced, strictly backward-only **Ahnentafel genealogy** using parallel subagent waves, direct primary-record archives, a local ticket/dependency tracker (`scripts/tk.mjs`), an inter-agent message bus, a Playwright-backed web CLI (`scripts/web.mjs`), and a standalone interactive visual pedigree tree (`scripts/build-site.mjs`).

Resolve all relative paths against this skill's directory (`<SKILL_DIR>`). Read `references/archives-and-gotchas.md` and `references/subagent-brief-templates.md` before launching subagents.

## Core Rules (Non-Negotiable)

1. **Search strictly backward.** List each ancestor's children (names and approximate years from the ancestor's own records) for family reconstruction and disambiguation, and **do not** research children forward (except along the direct ancestor line). If a sibling/child's record is checked strictly to recover a *parent's* maiden name or cemetery lot, cite it solely as a source for the parent.
2. **Stop at cold or low-confidence leaves.** Never guess or attach a same-name person without corroborating links (spouse, children, dates, location, burial, obituary). Mark every terminal leaf `cold` or `low_confidence` and record the **exact evidence needed to warm it** (certificate, census, will, parish register).
3. **Require full ancestor fields.** For every named ancestor, record: full name (& variants), birth date/place, profession/occupation, major life events & migrations (military, residences, church/civic roles), marriages, children (not researched forward), death date/place, burial place (cemetery, plot, Find a Grave ID), parents, sources/citations (exact URLs), contradictions/errors caught, and warming evidence. Missing fields are acceptable and must be marked honestly.
4. **Separate evidence tiers.** Distinguish **Direct evidence** (quote verbatim), **Secondary / indexed**, **Interpretation**, and **Inference**; rate confidence (`high`, `medium`, `low`, `unverified`).
5. **Protect living persons.** Keep living ancestors minimal (no SSNs, phone numbers, emails, or exact current private street addresses).
6. **Respect delegation & model constraints.** Use subagents only when the operator requested/authorized delegation. If the operator pins a model or max-agent count, pass the exact `provider/id` on every child call and stay within the limit. Never access other machines on the network unless explicitly instructed.
7. **One writer per canonical file.** Parallel workers write only to `notes/<worker-id>.md`, append-only ticket notes (`tk.mjs note`), and append-only comms channels (`tk.mjs post`). The parent orchestrator owns canonical `tickets/A-*.json`, `tree.json`, `genealogy.md`, and `tree.html`.

## Workspace Layout

Create a dedicated project directory `<ROOT>` (e.g. `~/Developer/<slug>-genealogy`):

```text
<ROOT>/
├── README.md
├── genealogy.md          # Master report (summary, ASCII tree, highlights, errors caught, warming roadmap)
├── tree.html             # Interactive visual pedigree graph + outline explorer (generated)
├── tree.json             # Structured JSON export + invariants (generated)
├── ancestors.csv         # Spreadsheet-ready export (generated)
├── tickets/              # A-<n>.json + append-only A-<n>.notes/ (Ahnentafel numbering)
├── comms/                # Append-only topic channels (#general, #<surname>, #leads, #conflicts)
├── nodes/                # Compiled canonical dossiers (paternal-line.md, maternal-line.md)
├── notes/                # Raw per-wave subagent reports (w1-..., w2-...)
├── evidence/             # Permanently saved, verified full-res images (portraits/, census/, vital-records/, obituaries-and-clippings/, headstones/)
└── .cache/               # 24h web/FG cache (excluded from distribution)
```

**Ahnentafel numbering:** Proband = `A-1`; father of `A-n` = `A-(2n)`; mother of `A-n` = `A-(2n+1)`. Each parent ticket `dependsOn` its child (`A-4` depends on `A-2`) because backward research proves parents from the child.

## Phase 1: Bootstrap & Verify Environment (1–2 min)

1. Confirm `playwright-core` and local Google Chrome are available (used by `scripts/web.mjs`), and check whether `web_search` extensions exist. If using `researcher`, verify its tools are registered; otherwise use `delegate` (which has `bash`, `read`, `write`).
2. Create `<ROOT>/{tickets,comms,nodes,notes,evidence/{portraits,census,vital-records,obituaries-and-clippings,headstones}}`.
3. Seed `A-1` (proband) plus the user's known starting relatives via `scripts/tk.mjs create`. **Never assume seed clues are error-free** — operators frequently conflate a grandfather with a father or swap grandmothers. Leave uncertain grandparent slots unassigned until Wave 1 verifies them.
4. Set `GENEALOGY_ROOT=<ROOT>` (or pass `--root=<ROOT>` on every script call).

```bash
node <SKILL_DIR>/scripts/tk.mjs --root=<ROOT> create A-1 --title="Jane Doe" --rel="Subject (Proband)" --status=living --conf=high --summary="..."
```

## Phase 2: Wave-Based Parallel Research

Run waves of **4–6 concurrent subagents** (even if the operator allows up to 10, capping browser-heavy workers at 4–6 prevents tripping shared-IP search-engine rate limits). Partition each wave by **distinct surname/region/archive seam** so agents don't hit the same rate-limited endpoint simultaneously.

- **Wave 1 (Anchor & Disambiguate):** Verify Generations 1–3 via official obituaries, funeral homes, Find a Grave, and 1950 U.S. Census. Catch any seed-clue conflations immediately and report them to the operator.
- **Waves 2–N (Push Frontier Backward):** Use `tk.mjs ready` to pick open/partial branches. Prefer **direct archives/APIs** (see `references/archives-and-gotchas.md`) over general web search.
  - Check **FamilySearch maintenance banners**; if imminent, batch-grab public `/en/<ID>/<slug>` URLs first (`--wait=5000 --no-cache`).
  - Visually inspect primary documents (1950 census IIIF crops, Find a Grave "Other" death certs/clippings, headstones) using the multimodal `read` tool. Use `scripts/web.mjs fg-image` to save full-resolution public images from a Find a Grave photo page.
  - Immediately copy every verified image to `<ROOT>/evidence/<category>/` with **`A<n>` prefixes** (e.g. `A10-A11-family-1920.jpg`) so `build-site.mjs` auto-attaches them. Verify with `file` that each saved file is a valid image (not an HTML error page).
- **Salvage Timeouts Immediately:** If any worker times out before writing its report, **immediately `resume` its `runId`** using the Salvage-Resume template in `references/subagent-brief-templates.md` (0 new searches, max 4 tool calls, finishes in ~60–110s with zero lost work).
- **Between Waves (Parent):**
  1. Read `tk.mjs inbox` and every completed `notes/w*.md`.
  2. Update `tickets/A-*.json` (use **single quotes** or Node when text contains `$` so bash doesn't expand `$1`!).
  3. Create new parent tickets with `--deps=<child>`.
  4. If an external board sync script exists (e.g. `sync-board.mjs`), run it after updating tickets.
  5. Repeat until every terminal leaf is `cold` or `low_confidence`.

## Phase 3: Compile & Audit

1. Run `build-site.mjs` and verify `nonColdLeaves: []` and `brokenDeps: []`:
   ```bash
   node <SKILL_DIR>/scripts/build-site.mjs --root=<ROOT> --title="Genealogy of Jane Doe" --records-dir=evidence
   ```
2. Launch **2 parallel offline compiler subagents** (`nodes/paternal-line.md` and `nodes/maternal-line.md`; see template in `references/subagent-brief-templates.md`). Have them read **only** local `tree.json` + `notes/*.md`, produce exact Ahnentafel-order profiles with every required field, and include a **Cross-Report Discrepancies** appendix.
3. Patch any typos or stale `warmWith` strings flagged in the discrepancy appendices back into `tickets/A-*.json`, and re-run `build-site.mjs` (and any board sync).
4. Write the master **`<ROOT>/genealogy.md`**: executive summary & coverage table, seed-clue corrections, narrative highlights, full ASCII Ahnentafel tree (`tk.mjs tree`), major discrepancies/errors caught table, prioritized warming roadmap, and directory index.
5. Sanity-check `nodes/*.md` for zero missing `A-*` IDs from `tree.json` and zero leaked SSNs/emails/private living-person details.

## Phase 4: Visual Interactive Website

`scripts/build-site.mjs` generates a standalone offline **`tree.html`** featuring:
- **Horizontal left-to-right pedigree graph (default)** with dark graphite theme, left-border status accents & subtle diagonal gradient tints (`complete`, `partial`, `living`, `low_confidence`, `cold`), pure-CSS rounded elbow connectors, and per-node collapse/expand toggles (`▾`/`▸`).
- **Outline view switcher**, drag-to-pan, zoom (`−` / `% fit` / `+`, `35%`–`175%`), keyboard support (`Escape`, `Enter`/`Space`).
- **Live search & status filter** with match counter, non-match dimming, and auto-expand + scroll to first match.
- **Collapsible detail drawer** with clickable child/parent navigation links, summary, warming evidence, and **auto-attached inline record thumbnails with a click-to-zoom lightbox** (matched by `A<n>` filename prefix in `--records-dir`, or via explicit `--records-map=records.json` mapping `{"A-10": [{"src":"records/census/...jpg","caption":"..."}]}`).

Use `--clean` to emit a distribution-ready `tree.html`, `data/tree.json`, and `data/ancestors.csv` with internal agent notes, comms messages, and assignee fields stripped.

## Phase 5: Package for Distribution (When Requested)

Follow the checklist in `references/subagent-brief-templates.md` §4:
1. Stage into a temporary directory with a single top-level `<slug>/` folder (no tarbombs).
2. Run `build-site.mjs --root=<ROOT> --out=<stage>/<slug> --title="..." --clean --records-dir=records` after copying **only** verified full-res images into `<stage>/<slug>/records/` (plus `records/transcripts/` with clean relevant excerpts only — strip unrelated newspaper boilerplate).
3. Include clean `README.md`, `genealogy.md`, `dossiers/paternal-line.md`, `dossiers/maternal-line.md` (stripped of internal `/Users/...`, `/tmp/`, `notes/w*.md`, model names, and local corpus ledgers), and `records/MANIFEST.md` (listing every included record + a "Notable Exclusions" section).
4. **Exclude** `.cache/`, `tools/`, `comms/`, `notes/`, `tickets/`, thumbnails, duplicates, generic cemetery signs, blocked HTML files, and disputed/false-lead images.
5. Zip with `zip -rq <slug>-YYYY-MM-DD.zip <slug> -x "*.DS_Store" "__MACOSX/*"`, verify with `unzip -tq`, and grep the staging tree to confirm zero leaked local paths, tokens, model names, or SSNs.
