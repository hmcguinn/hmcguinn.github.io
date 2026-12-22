# Genealogy Archives, APIs & Hard-Won Gotchas

Give this file to every research subagent (or paste the relevant regional sections) so agents hit direct primary archives first instead of burning turns on rate-limited search engines.

## 1. General Search & Environment Gotchas
- **Check host IP geolocation:** If the host IP is in the UK/EU, many US newspapers (e.g. *Chicago Tribune*), regional US library databases, and some Australian state BDM portals return HTTP 403 geo-blocks. Always include state/country (`Illinois`, `USA`, `South Australia`) in web search queries so local-IP results don't dominate.
- **Avoid heavy quotes & `OR` on Ecosia/DDG:** They frequently return 0 results or bot blocks. Use clean plain-word queries and pass a single `--engine=ecosia` or `--engine=startpage` so misses don't waste 4× time cycling blocked engines.
- **Never trust Bing alone:** Flagged IPs receive spoofed single-word results (e.g. Wikipedia "John" instead of "John Smith Springfield").
- **Prefer direct archives over general search engines:** Running 4–6 parallel agents against Ecosia/Startpage/DDG trips shared-IP rate limits quickly. Direct APIs (NARA 1950, Find a Grave, Trove, GenealogySA, FreeBMD, Poznan Project, Irish Census API, Archive.org) are vastly faster and cleaner.
- **Verify every downloaded image with `file`:** Failed or blocked requests can return small (~4 KB) HTML files disguised as `.jpg`. Always verify `content-type: image/*` or `file` before archiving.
- **Save verified images immediately to `<root>/evidence/`** (organized in `portraits/`, `census/`, `vital-records/`, `obituaries-and-clippings/`, `headstones/`), naming them with `A<n>` prefixes (e.g. `A10-A11-1920-family.jpg`) so `build-site.mjs` auto-attaches them. Do **not** leave originals only in `/tmp/`.
- **Shell quoting with `$`:** When calling `tk.mjs create/update` with dollar amounts (e.g. `$1,900/yr`), use **single quotes** or a Node script — bash double quotes silently expand `$1` to empty (`900/yr`).
- **Don't blindly trust seed clues:** Operators frequently conflate adjacent generations (e.g. calling a grandfather the father) or swap grandparents. Verify Generation 1–3 links first via official obituaries/censuses.
- **Watch for census age understatement:** Adults (especially women) routinely shaved 2–4 years off their age in federal censuses. Do not discard a matching candidate over a 2–3 year age gap; check spouse/children/address instead.
- **Watch for date-format swaps:** `MM/DD` vs `DD/MM` (e.g. `03/04/1880` vs `04/03/1880`) and 1-month/1-day offsets (`7` vs `27`, `Sep` vs `Oct`) are common between markers, obituaries, and online trees. Prefer contemporary primary records over Ancestry `/genealogy/records/` tree-aggregated stubs.

## 2. United States
- **NARA 1950 U.S. Census JSON API (free, works with `curl`!):**
  - Search: `https://1950census.archives.gov/api/search?state=IL&county=Cook&name=Smith&page=1`
  - **Independent/major-city county names:** Large cities are often indexed as `county=City, County` (e.g. `county=Chicago, Cook` vs. suburbs `county=Cook`). Space-separated `name` tokens use OR logic — filter in code.
  - **IIIF visual inspection:** Download high-res crops via `https://1950census.archives.gov/iiif/2/<encoded_path>/<x>,<y>,<w>,<h>/full/0/default.jpg` and read them visually with the `read` tool!
  - **Always read Sample Lines** (bottom of the sheet) when an ancestor falls on a sample line — yields parents' birthplaces, 1949 residence, education, weeks worked, and income. (Note items 34–38 apply only to the last sample line on the sheet, e.g. line 28.)
  - **OCR misses:** Automated handwriting OCR often misses short surnames or cursive given names. Look up the street address first (from 1940 census, draft card, or obit) to locate the exact ED directly.
- **Find a Grave:**
  - Plain `location=` text is **ignored**! Always use `locationId=` (e.g. `county_705` Cook IL, `state_16` IL, `state_19` KY, `state_40` PA, `country_10` Australia) or cemetery search `/cemetery/<id>/memorial-search?lastName=...`.
  - Valid `birthyearfilter` / `deathyearfilter` (`--fuzz`) values are **ONLY `1, 3, 5, 10, 25`**.
  - Direct bare-`curl` image fetches may be rejected (HTTP 403); use `node scripts/web.mjs fg-image "<memorial>/photo" "<image-url>" --out=...` to load the public image from its memorial photo page like a normal browser.
  - Always inspect uploaded **"Other"** photos — contributors often attach full-res death certificates, newspaper clippings, and church register scans! (And verify they're genuine primary records, not typed family-tree handouts.)
  - Always check headstone inscriptions against user-typed headers and check **duplicate photos** (`cmp -s`).
- **FamilySearch Ancestors (`ancestors.familysearch.org`):**
  - Public logged-out URL is `/en/<ID>/<slug>` (use `--wait=5000 --no-cache`). Do **NOT** use `/en/tree/person/<ID>`, which redirects to login.
  - Watch for scheduled maintenance banners (often Mondays `07:00 UTC` for ~3 hours) and batch-grab needed `/en/<ID>/<slug>` pages immediately if a banner is active.
  - Ignore auto-standardization artifacts (where a county name is matched to an unrelated hamlet, a township becomes a cemetery name, or a city is mapped to the wrong state) and watch for impossible parent dates or bogus military records attached to the wrong century.
- **Newspapers.com:**
  - Subscription-based archive (full pages and OCR require a subscription). Public search results can indicate which newspaper issue and page contain a name, which is useful for logging exact citations as warming leads — always label page-level search hits as *unverified leads* until a human with a subscription or library access reads the clipping verbatim.
- **Public NUMIDENT cutoff:** NARA/FS public NUMIDENT (`1936–2007`) only covers deaths through **2007** — don't waste time searching it for deaths ≥2008 (use SSDI, death certificates, or naturalization petitions instead).
- **VA Nationwide Gravesite Locator (`gravelocator.cem.va.gov/ngl/`):** Primarily indexes national/state/tribal cemeteries and private-cemetery graves with VA-furnished markers from **1997 onward**; pre-1997 private burials are usually absent.
- **Chicago Catholic Cemeteries:** Live URL is `catholiccemeterieschicago.org/locate-a-loved-one/` (requires email for a 15-min session link; old `/Burial-Search` is 404). *Chicago Sun-Times* Legacy (`legacy.suntimes.com`) works even when *Chicago Tribune* 403s from UK IPs.
- **County histories & local sites:** Internet Archive (`archive.org`) has searchable 19th-century county histories ("mugbooks") and published will abstracts — rich migration clues, **but** always cross-check ages/dates against primary records (mugbooks frequently slip by 1–5 years or transpose in-laws). Controlled-digital-lending titles return 403 on inside-book search. Older static county genealogy sites may require a full Chrome User-Agent to avoid HTTP 406.

## 3. Australia & New Zealand
- **Trove (`trove.nla.gov.au`):**
  - Free Australian digitized newspaper archive (may show a brief browser verification screen on first load).
  - **Extract ALL `.zone` elements** (plus `document.body.innerText`) — a single `.zone` only captures column 1 of multi-column pages!
  - **NEVER repeat `l-decade=`** in one URL (Trove drops earlier decades!). Also, `l-year=` is **ignored** unless paired with a single `l-decade=` (e.g. `l-decade=192&l-year=1920`).
  - **In-copyright articles** (post-~1954) cannot be displayed online, though they remain indexed in search; record exact publication/date/article citations as warming leads for library access.
  - Watch for cross-notice boundaries on huge Family Notices pages (e.g. `...Mary. JONES...` spanning two adjacent notices).
- **GenealogySA (`genealogysa.org.au/resources/online-database-search`):**
  - Free tier shows exact counts and indexed rows across 26 databases, with some detail fields restricted to members. Cross-referencing matching **Marriage Book/Page** citations across both surnames confirms indexed pairs.
  - Note Birth Registrations end **1928**; uses `year_from` + `accuracy` (`+/-Years`), not `year_to`; rejects blank-surname queries.
- **Victoria BDM (`my.rio.bdm.vic.gov.au/efamily-history/-`):** Free, HTTP 200; wildcard trailing `*` matches common historical abbreviations (e.g. `William*` / `Wm`, `Elizabeth*` / `Eliz`).
- **WA BDM (`wa.gov.au/organisation/department-of-justice/online-index-search-tool`):** Angular Material SPA with uppercase tabs (`BIRTHS (1841-1925)`, `MARRIAGES (1841-1950)`). Scrape `table.mat-table.pi-table` (NOT the form layout `table.pi-year-table`).
- **Ryerson Index (`ryersonindex.org/search.php`):** 10M+ Australian death/funeral notices. Accept/dismiss the consent banner normally when opening in a browser. **Caution:** short given-name queries perform substring matches (e.g. `search_gn=Ann` matches `Hannah`/`Joanne`) — use full given names or filter strictly.
- **WWI AIF / NAA:** **UNSW AIF Project** (`aif.adfa.edu.au`) is free & structured. On **NAA RecordSearch**, digitized public service files are offered through both PDF download and the built-in web image viewer.

## 4. United Kingdom & Ireland
- **FreeBMD (`freebmd.org.uk/cgi/search.pl`):** England & Wales civil registration 1837–1992 (check `>99%` completeness; supports Soundex).
- **UK Probate Search (`probatesearch.service.gov.uk`):** Free post-1996 digital & pre-1995 image calendar; OR-matches first-name tokens, so filter strictly.
- **Census of Ireland (1901, 1911 & 1926):** Legacy `census.nationalarchives.ie` may time out. Use the live public JSON APIs directly:
  - 1901/1911: `https://api-census.nationalarchives.ie/census/query` (`firstname`, `limit=500`, exact match)
  - 1926 (26 counties): `https://c26-api.nationalarchives.ie/api/census/query_c26a` (`first_name`)
  - *Tip:* To catch compound given names (e.g. `Mary Ann`, `John William`), fetch all records of that surname in the integer age window and filter in Python.
- **IrishGenealogy.ie (`irishgenealogy.ie/search/`):** Use `curl` (older macOS Python 3.9 LibreSSL fails TLS handshake).

## 5. Poland & Prussia / Germany
- **Prussian civil registration (*Standesamt* / USC) began 1 October 1874.** Earlier records exist only in church registers (Catholic/Evangelical/Jewish).
- **Poznan Project (`poznan-project.psnc.pl`):** Excellent for 1800–1899 Posen marriages (`POST /getresults.php`). Unpack `js/place_selector_data.js` to get exact `parish_id` values (important when two different counties share the same parish name!).
- **Geneteka (`geneteka.genealodzy.pl`):** Automated requests may receive synthetic placeholder rows rather than real index entries. Always verify results manually in a regular browser or consult official state archive scans instead.
- **PTG PomGenBaza (`ptg.gda.pl`):** Covers West Prussia/Pomerania (check its parish dropdown first — many Evangelical parishes are not indexed).
- **BASIA (`basia.famula.pl`):** Covers Poznań/Kalisz/Konin/Gniezno/Leszno archives (check parish coverage before treating 0 hits as negative).
- **Genealogia w Archiwach (`genealogiawarchiwach.pl`):** Vaadin 7 SPA for northern Polish state archive scans. Close `.v-window-closebox` modal first; plain-text search often returns 0 — use `Browse Teams (PRADZIAD)` + `town/city` FilterSelect autocomplete. Note many digitized Evangelical units have `date: no data`, hiding them from year filters!
- **`westpreussen.de`:** Live catalog is at `/pages/forschungshilfen/kirchenbuecher.php` and `ortsverzeichnis.php` — check here first before browsing scans to confirm whether an archive actually holds the target year!
- **German place-name note:** On FamilySearch, collection titles begin with the **place name** (e.g. a title starting with `"Wedding."` refers to the Berlin district *Berlin-Wedding*, not a marriage record!).
