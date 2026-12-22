# Subagent Brief Templates & Sizing Rules

## Concurrency & Budget Rules (Learned from 33-Run Benchmark)
- **Max concurrent browser-heavy agents:** **4–6** (even if the operator permits 10) to avoid saturating shared-IP search-engine rate limits.
- **Pair tool-call caps with `timeoutMs`:**
  - Quick micro-check / 1–2 archives: **12–16 tool calls**, start writing by call 12, `timeoutMs: 360000` (6 min).
  - Standard branch worker: **18–22 tool calls**, start writing by call 17, `timeoutMs: 420000–480000` (7–8 min).
  - Deep multi-archive sweep: **30–35 tool calls**, start writing by call 27, `timeoutMs: 660000` (11 min).
- **Always tell workers to write incremental `tk.mjs note` entries mid-run** so progress is safe even if a timeout hits.
- **Always inherit/pin the exact requested model** (e.g. `model: "<provider>/<model-id>"`) on every child; `resume` automatically preserves it.
- **Prefer `async: false`** inside a single `workflow` call per wave so results return cleanly in one turn, are verified/merged into `tickets/`, and then the next wave fans out.
- **Avoid unescaped double quotes** inside JS workflow string literals (or write the script to a temp file and pass `workflow: "./tools/waveN.js"`).

---

## 1. Research Worker Brief Template

```text
First read `<SKILL_DIR>/references/archives-and-gotchas.md` and run:
  node <SKILL_DIR>/scripts/tk.mjs --root=<ROOT> show <ID1> <ID2>
  node <SKILL_DIR>/scripts/tk.mjs --root=<ROOT> inbox --ch=<CHANNEL> --limit=8

Tools:
- Web/FG CLI: `node <SKILL_DIR>/scripts/web.mjs --root=<ROOT> ...`
- Tickets/Comms: `node <SKILL_DIR>/scripts/tk.mjs --root=<ROOT> ...`

Target(s): <Ahnentafel IDs, known facts, and exact open questions/conflicts>.
Do NOT conflate with: <already-excluded same-name candidates>.

Priority tasks:
1. <Direct archive/API task #1>
2. <Direct archive/API task #2>
3. <Optional 1-gen-back handoff lead if fast & high confidence>

Strict rules:
- Search ONLY backward. Note children of each ancestor (names/years from the ancestor's own records) and do NOT research children forward.
- Prefer direct archives/APIs over general search engines. Use plain-word queries (no heavy quotes/OR on Ecosia/DDG); never trust Bing alone. Respect rate limits and stop immediately on HTTP 429 or 403 responses.
- Copy any verified full-resolution primary images immediately into `<ROOT>/evidence/<category>/A<n>-<slug>.jpg` (never leave only in `/tmp/`), and verify with `file` that it is not a 4.4 KB HTML block page.
- Label **Direct evidence** (quote verbatim + exact URL), **Interpretation**, and **Inference** separately. Rate confidence (`high` / `medium` / `low`).
- Keep living-person info minimal (no SSNs, phone numbers, emails, or exact private street addresses).
- Do NOT access any other machines on the network.

Outputs:
- Log incremental `[finding]` / `[conflict]` / `[gap]` notes via `tk.mjs note <ID> --from=<WORKER_ID> --kind=...` (use single quotes if text contains `$`!).
- Post your top discovery/cross-lead to `#<CHANNEL>` via `tk.mjs post --ch=<CHANNEL> --from=<WORKER_ID> --ref=<ID>`.
- Write full sourced report to `<ROOT>/notes/<WORKER_ID>.md` including exact warming evidence for any cold/partial node.
- Budget: up to <N> tool calls — start writing your report by call <N-4>. Return a concise summary.
```

---

## 2. Salvage-Resume Brief Template (Zero Lost Work on Timeout)

When a worker times out at `timeoutMs` before writing its report, immediately `resume` its `runId` (it finishes in ~60–110s with 0 extra web calls!):

```text
STOP — you timed out before writing your report! Do NOT run any more web searches or fetches right now.
Immediately synthesize EVERYTHING you already discovered and verified into `<ROOT>/notes/<WORKER_ID>.md`
(exact URLs, quotes, Direct evidence vs Inference, confidence ratings, discrepancies, and exact warming evidence for any cold/partial node).
Also run ONE bash command calling `node <SKILL_DIR>/scripts/tk.mjs --root=<ROOT> note` on `<IDs>` (`--from=<WORKER_ID> --kind=finding`)
and `post --ch=<CHANNEL> --from=<WORKER_ID>` with your conclusion.
Maximum 4 tool calls total! Return a concise summary.
```

---

## 3. Dossier Compiler Brief Template (Split Paternal + Maternal)

```text
Compile the complete, publication-grade <Paternal|Maternal> Line Dossier for <PROBAND> into `<ROOT>/nodes/<paternal|maternal>-line.md`.
Do NOT run any web searches — read ONLY `<ROOT>/tree.json` and the <paternal|maternal> wave reports in `<ROOT>/notes/`.
Cover every <paternal|maternal> node in exact ascending Ahnentafel order, plus a clearly labeled Appendix A for unverified/rejected leads and Appendix B for cross-report discrepancies spotted between `tree.json` and wave reports.

For EVERY named ancestor, include a structured table with:
- Full Name (& variants)
- Status / Confidence
- Birth Date & Place
- Profession / Occupation
- Major Life Events & Migrations (military, residences, church/civic roles)
- Marriages (spouse, date, place)
- Children (listed ONLY — note NOT researched forward)
- Death Date & Place
- Burial Place (cemetery, plot, Find a Grave ID)
- Parents (linking Ahnentafel IDs)
- Key Sources & Citations (exact URLs/IDs; Direct vs Secondary vs Inference; do NOT cite internal `notes/w*.md` paths or `/tmp/` paths)
- Contradictions / Errors Caught
- Evidence Needed to Warm / Fill Gaps

Keep living-person info minimal. Never invent dates or citations.
Return word count, node count, and any discrepancies spotted between `tree.json` and wave reports.
```

---

## 4. Distribution Zip Checklist

When packaging for external sharing (into `<slug>-YYYY-MM-DD.zip` with a single top-level `<slug>/` folder):
1. Fix any typos/stale summaries flagged in the dossier discrepancy appendices; regenerate `tree.json`, `ancestors.csv`, and `tree.html` using `build-site.mjs --clean --records-dir=records`.
2. Copy **only** verified full-res images from `evidence/` into `records/` (verify every file with `file`).
   - **Exclude:** `.cache/`, `tools/`, `comms/`, `notes/`, `tickets/`, duplicate copies, thumbnails, gallery screenshots, generic cemetery sign photos, failed/HTML error files, and **any disputed/false-lead images** (list them under "Notable Exclusions" in `records/MANIFEST.md`).
3. Strip internal `/Users/...`, `/tmp/`, model names, token prefixes, `notes/w*.md`, and local corpus lists from `genealogy.md` and `dossiers/*.md`.
4. Include a clean reader-friendly `README.md`, `genealogy.md`, visual `tree.html` (with inline records + lightbox), `data/tree.json`, `data/ancestors.csv`, `dossiers/`, and `records/MANIFEST.md`.
5. Run `unzip -tq <zip>` and `grep -rnE '/Users/|/tmp/|notes/w[0-9]|subagent|tk\.mjs|[0-9]{3}-[0-9]{2}-[0-9]{4}' <staging>/` to verify zero leaks or corruption.
