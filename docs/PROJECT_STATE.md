# Project state

Updated: 2026-09-29

## Purpose

개인 시장 리서치 웹사이트. 주요 콘텐츠는 데일리 리포트 HTML, 위클리 HTML, 비정기 리서치 HTML, 투자 인사이트, 시장 입문이다. 현재는 낮은 트래픽을 전제로 단순하고 유지보수 쉬운 구조를 우선한다.

## Current stack

My Library is a browser-only dialog reached from More. Supported pages reuse their
loaded posts data. Report pages share the discovery request for posts.json.
Local storage holds up to 200 saved reports and 30 recently viewed report URLs.
Saved entries keep their selected language and reconcile by stable post ID.
A translation option needs an unambiguous pair in the current registry.
Readers can pause or clear their history. The site never sends library records
to the server. Clearing site data or switching browser profiles removes access
to those records.

Report discovery (2026-11-14): report middleware emits visible previous/next
anchors in the initial HTML, in the report's own category and language, ordered
by reportDate then registeredAt. The existing Shadow DOM discovery component
removes that fallback only after its richer navigation renders successfully.
If JavaScript or the posts fetch fails, the initial reading links remain usable.
Uploaded report HTML, canonicals, sitemap dates and ranking policy are unchanged.
This improves initial-HTML link discovery; it does not guarantee Google indexing.
See `INDEXING_AUDIT_2026-11-14.md` for the 56-report investigation.

For a report with a confirmed translation, the initial HTML footer links
directly to the other language's report. The footer and the head use the same
translation group, including the three Market Language lessons and the August 20
Daily paired on 2026-11-23.

MARKET redesign, phase 1 (2026-11-23): `/market/` TODAY and HISTORY (a date
from the calendar) follow the owner's mockup. Page head "11월 23일 한국 증시
마감" with one meta line; a date bar (previous / the date, which opens the
calendar / next, then 최근 마감 · 1W · 1M and 전체 기록); KOSPI and KOSDAQ cards
with the 20-session trend and the day's range; "그날의 요약" (KOSPI move,
breadth, foreign flow, USD/KRW as Hana Bank's posted rate before 15:30, VIX); 한국 시장 (investor flows
with bars and a 당일 / 최근 5거래일 toggle, breadth, turnover · program · basis ·
short selling with the top-5 lists in a disclosure, top 10); and one quote board
per group (해외 증시 · 변동성, 금리 with the KOFIA yields, 환율, 원자재 · 가상자산;
tabs at phone width). Every row keeps its basis, the Global Latest overlay, the
local-holiday and unavailable states. The trend lines come from
`GET /api/market/trend[?end=]` (`functions/api/market/trend.js`: the last 20 final
sessions' closes by json_extract plus the KOFIA yields of those dates; a line is
drawn only when it ends on the session shown). New styles are prefixed `mk-` in
`assets/market-close.css`.

MARKET redesign, phase 2 (2026-11-23): the server-rendered pages share the
phase-1 look. `/market/YYYY-MM-DD/` is built like TODAY from the same helpers in
`functions/_market-date-page.js` (`pageHead`, `indexCard`, `boardRow`,
`flowTable`, `breadthBlock`, `boardCard`): the head, a date bar (previous ·
전체 마감 기록 · next), KOSPI / KOSDAQ cards with the 20-session trend ending on
that session (`loadTrend(db, date)` from `functions/api/market/trend.js`, read
inside the page budget and dropped on failure), 그날의 요약, 한국 시장 (당일 and
최근 5거래일 flows both shown, breadth, turnover · program · basis · short
selling, top 10, KRX sectors and themes) and the four quote boards; the KOFIA
yields are rows of the 금리 board after US 10Y. The archive, sectors and
indicator pages use the same head, and their cards, tables and the 1W / 1M
bodies take the `mk-` card look (`.market-date-page` / `.market-range-dashboard`
rules at the end of the CSS). The mountain hero is gone from every page; its CSS
rules and the three image files were removed on 2026-11-25.

Redesign follow-ups (2026-11-23): TODAY (`assets/market-close.js`) and the session
page (`functions/_market-date-page.js`) draw the same record with two renderers.
`tests/market-render-parity.test.mjs` renders one payload through both and
compares the boards (row order, names, values, changes, trend lines), the index
cards, flows, breadth, stats, the day in brief, the top 10 and the `mk-` classes;
the differences that are on purpose (TODAY's "최근 종가" for a close, TODAY's date
bar and toggles, the session page's sectors card) are listed in that file, so a change
to one side that does not reach the other fails. Board names are the site's own
on both pages (VIX 변동성, 원/100엔, 달러인덱스, 금 선물, 은 선물, 구리 선물 …):
TODAY no longer prefers the record's `name`, which for GOLD was "국제 금" in the
collector's earlier records. Rules
both sides share: a trend line is drawn only when the series has that session's
own value (a series that never moved is a level line at mid height); the breadth
head names the larger side (상승비율 on a day more stocks rose than fell); the
basis tile names the futures contract and its price. The session page waits for
its trend read at most `MARKET_TREND_BUDGET_MS` (1.5 s), not the 5 s page budget.

Price basis (2026-11-23, after a Codex review): a past date opened on TODAY
(`/market/?date=…`) reads exactly like that date's own page, row by row (value and
basis line), and the parity test checks it. The basis of a record figure is the
same on both:
- **Rising and falling stocks** (`market_breadth`): KRX counts limit-up stocks among the rising ones and limit-down stocks among the falling ones.
  - The collector added them once more until 2026-12-23, so stored `rise_count`, `fall_count` and both ratios are too high on days with such stocks (12-23 KOSPI: 684 instead of 682).
  - `normalizeBreadth` (`functions/api/market/_shared.js`) recomputes the four from `rise`, `flat` and `fall` whenever a stored record is read. The stored records are not rewritten.
  - `normalizeStoredPayload` applies this and `normalizeKrwPairs`: a new reader of `payload_json` should call it.
  - Share cards of days with KOSPI limit stocks count as stale (`cardReadingStamp`) and are redrawn on visits, within the daily allowance; the old image serves until then.
- **KRW pairs** (USD/KRW, JPY/KRW, CNY/KRW, EUR/KRW): the record's `close` only.
  - **What the value is:** Hana Bank's posted rate from its last round before 15:30 KST (via Naver Finance).
  - **Labels:** 하나은행 고시 / Hana Bank rate (2026-11-26). It is never called "15:30 매매기준율" or a "15:30 fixing". 기초 데이터 가이드 3편 teaches that the 15:30 rate, the official 매매기준율 and a bank's posted rate are three different numbers.
  - **The move:** `close − previous_close`, the same series on the previous business day.
    - The rule lives in `normalizeKrwPairs` (`functions/api/market/_shared.js`). Every reader of a stored record applies it: `/api/market/latest` and `/date`, the session pages, TODAY's first HTML, the share text and the Telegram caption.
    - The collector's own `change` is a Yahoo quote at capture minus the previous posted rate, two series, so it is not shown.
  - The record's other reading (`current`, read when the record was made, with no time of its own) is not shown as "현재 ○○원".
  - **Global Latest:**
    - Its live Yahoo quote for USD/KRW or JPY/KRW stands in only before that KST day's record exists (`record_covers_session` in `globalLatestItemStatus`).
    - It is labeled 실시간(야후) / Live (Yahoo). Its move is against Yahoo's own previous close.
    - After 16:05 the home strip and TODAY show the record, as the session page does.
  - **USD/KRW from FX Close** (live since 2026-11-26; `contracts/fx_close/`, publisher task `시장지표-원달러1530`):
    - **Source:** the Seoul FX market's 15:30 rate from the Bank of Korea ECOS, stored per day in `market_fx_close` and joined by `applyFxClose` (`functions/api/market/_fx-merge.js`).
    - **Readers that join it:** the API (ETag includes the row), session pages, TODAY's first HTML, archive, `/market/usdkrw/` (ECOS days only, its own basis line, column and guide wording), 1W/1M (only when every session in the window has a row), trend lines, card (redrawn when the row arrives), blog text and Telegram.
    - **With a row:** 15:30 기준가 / 3:30 p.m. rate, its move against the previous ECOS day, source 한국은행 ECOS.
    - **Without a row yet:** 잠정 · 하나은행 고시 (strip: 잠정).
    - **Without FX Close at all:** 하나은행 고시, as above.
- **A figure still trading at capture** (`data_state` intraday: dollar index,
  commodities, crypto): 장중 · 16:10 KST / Intraday · 16:10 KST, the record's own
  capture time (`retrieved_at`, `intradayCaptureTime` in `assets/locale.js`), with
  the date when it differs. Without `retrieved_at` it says 장중 alone; no time is
  guessed. The session page used to call these "종가".
- **A close**: 종가 / Close of its own date; TODAY says 최근 종가 / Recent close.
- **Global Latest rows on TODAY** keep their own basis (장중 and the observation time).
The date bar's period buttons read 5거래일 / 20거래일 (EN 5 sessions / 20 sessions; the
URLs stay `?view=1w|1m`), and 지표별 기록 / Indicator history beside 전체 기록 opens
`/market/archive/#indicators`. Below 1024px the two links take their own row.

Period lines (2026-11-24): in the 5/20-session views each instrument row draws the
period's line just before its figures. `/api/market/range` gives every instrument a
`series`: its value for each session of `window.dates` (`getPeriodValue`, null where
the record has none, never carried forward). The line starts at `baseline_value`,
where the period return starts, and is drawn only when the window ends with a value.
From 761px the names and figures keep their width, so a section's lines stand in one
column; up to 760px, where a row wraps its figures under its name, the line is left
out, as on the phone quote boards. An older cached range answer without `series`
simply has no lines.

Internal links (2026-11-23): four sets of links tie the market pages, the
reports and the glossary together. All are in the first HTML; none edits a
report file.
- **Footer** (`functions/_footer.js`, on every page): 날짜별 마감 기록
  (`/market/archive/`, which lists every session page and every indicator page),
  업종·테마 (`/market/sectors/`), 투자자별 수급 (`/market/investor-flows/`) and 용어 사전 (`/basics/glossary/`).
  Under 팔로우 it links RSS, LinkedIn and Threads (`SOCIAL_PROFILES` in `_footer.js`, also the
  site's `sameAs` in structured data). After changing
  the footer run `node scripts/sync-static-footers.mjs`.
- **Home strip**: each of the five figures links to its history page
  (`/market/kospi/`, `kosdaq`, `usdkrw`, `us10y`, `gold`), in the shipped
  placeholder, the server's first HTML (`_home-initial.js`) and `site.js`.
- **Daily report → its session page**: when the final Market Close of the
  report's date is published, the server's reading nav (`reportMarketSessionLink`
  in `functions/_seo.js`) carries a link to `/market/YYYY-MM-DD/`;
  `assets/report-shell.js` reads it from that nav and shows it at the top of the
  "previous / next / related" block that replaces the nav. No close, no link.
- **Glossary terms**: every glossary entry has an id (`glossaryTermId`:
  `#term-베이시스`, `#term-program-trading`). On TODAY and the session pages the
  labels 시장 폭, 프로그램 순매수, 베이시스 and 공매도 비중 link to their entries
  (`.mk-term`, dotted underline). The glossary is built from the reports, so a
  term can disappear with its reports; the link then opens the glossary at the top.

Market Close reads (2026-11-23): a failed schema init (the `sqlite_master`
probe or the guarded DDL) no longer turns a read into an error. API reads and
`/market/` pages log it and query the table anyway; publishing still refuses
until the schema is confirmed. Before this, about one Production read in ten
answered `DB_INIT_FAILED` / 503. See `DEPLOYMENT.md` for the log line.

Initial HTML string fallback (2026-11-19): generated latest/archive markup is
inserted with a replacement callback, preserving literal dollar amounts such
as `$1tn` in report titles instead of interpreting them as regex captures and
duplicating container tags. The same applies to everything the fallback adds
before `</head>` or `</body>` (report SEO tags and reading links, the home
bootstrap with the notice, category hreflang links, the engagement script), so
`$&`, `$'`, `` $` `` and `$$` in titles, notices or tags stay literal too. The
Cloudflare HTMLRewriter path is unchanged.

Calendar improvements (2026-10-25, owner-approved rollout in #180): the existing daily
calendar sync fills blank `disclosure_watchlist.corp_name_en` from OpenDART's
official company overview `corp_name_eng`. `functions/api/disclosures/_company-names.js`
runs in its own authenticated invocation, at most eight requests per pass, charged
to the shared OpenDART daily budget. The latest official filing's company code
takes precedence over stale seeded codes; the registered code remains a fallback
and is never overwritten. `idx_disclosure_stock_receipt` avoids scanning the
filings table for each company. Successful names are reused; administrator-entered
names are preserved. Failed/empty lookups rotate and retry at most once per KST
day. The existing API, initial HTML, grid and day detail already read this field,
so existing events gain the name without fetching their filings again and public
page requests never call OpenDART. If no official name is available, the existing
Korean-name fallback remains. No machine translation or hard-coded name list.
Company lookups use the disclosure collector's User-Agent and `redirect: manual`.
An isolated Workers Preview probe confirmed that omitting User-Agent returns a
302 to OpenDART `/error1.html`, while the collector header returns the API JSON.
The weekday workflow runs the ordinary calendar request and then a separate
`?scope=company-names` request even if the calendar request fails. The dispatcher
also offers a name-only backfill mode. Both use the same production/auth/budget
guards; name-only success cannot close an alert about a failed full-calendar run.
The shared `pageLanguagePath()` also keeps Calendar's KO/EN switch on the matching
calendar page with valid `year`, `month`, `market` and `kind` filters, instead of routing
the reader to HOME. Other query parameters are not copied.

The monthly calendar now has a KO/EN event-type selector (economic/policy,
earnings, corporate, derivatives expiry, holidays/hours) and an upcoming agenda
below the grid. `assets/calendar-view.js` is the shared, read-only projection for
SSR and browser rendering: only the selected month's dates on/after `serverDate`
(Seoul) are listed, cancelled events are omitted, high-importance events lead
within a date, and every event beyond the first eight is reachable in a native
disclosure. Agenda dates open the matching day detail. Market/type selections
apply together and persist through language/history navigation. No new API calls,
storage, external services or changes to the Market/report pipelines. An event
store outage stays distinguishable from a quiet month.
The first monthly API read bypasses browser HTTP cache (`cache: no-store`) so
stored name updates, cancellations and `serverDate` cannot be replaced by an
older browser response during hydration. The per-page month Map still deduplicates
month revisits and filter changes; the public API's cache contract is unchanged.

GA4 integration is approved for rollout (2026-10-23, #177): `functions/_ga4.js` adds the official async gtag.js tag `G-L3XBBY93CG` through the public HTML middleware, including future reports. Private/Preview traffic is excluded. The owner disabled Enhanced measurement and user-provided data capabilities, verified against the public Google tag before merge. See `docs/GA4.md` for privacy limits and the required property settings; deployment verification is recorded in PR #177. Existing Cloudflare and engagement analytics remain separate.

- Source: GitHub repository `snowshagal-bot/market-research-site`
- Hosting: Cloudflare Pages
- Production URL: `https://snowshagal.com`
- Frontend: static HTML/CSS/vanilla JavaScript
- Server-side features: Cloudflare Pages Functions
- Comments & Market Close storage: Cloudflare D1 database `market-research-comments` (`COMMENTS_DB`)
- Account & Auth storage: Cloudflare D1 database `market-research-auth` (`AUTH_DB`, Phase 1B-A prepared)
- Framework: Vanilla JS / HTML / CSS / Cloudflare Pages Functions

## Admin origin isolation & Account Foundation (Phase 1 complete)

The administrator surface is enforced on `https://admin.snowshagal.com`. Apex `snowshagal.com/admin/*`
routes return HTTP 307 redirects to `admin.snowshagal.com/admin/*`, and human-admin mutation requests on apex are blocked (403 `ADMIN_HOST_BLOCKED`).

Phase 1B-A introduced the account foundation (`users`, `password_credentials`, `sessions`, `auth_rate_limits`, `audit_events`), PBKDF2-HMAC-SHA256 authentication, `__Host-snowshagal-admin-session` HttpOnly cookie sessions, CSRF token verification, rate limiting, and `/admin/login/` UI. Human admin operations no longer require or expose `ADMIN_KEY` in the browser. Unbound `AUTH_DB` safely fails closed with 503 `AUTH_NOT_CONFIGURED`.

## Admin announcements (Phase 2, Production — #90)

Admin page: `/admin/market/announcements/`
Admin API: `/api/admin/announcements`
Public API: `/api/announcements`

Operational notices are stored in the dedicated `admin_announcements` table on `COMMENTS_DB`; they are not OpenDART filings and do not alter `disclosure_filings`, its collection pipeline, or the existing MARKET disclosure DTO. The admin API reuses the Phase 1 session, admin role, exact-Origin, and CSRF guards for create/update/delete. Actor IDs and timestamps live on the row, while create/update/delete actions also append to the existing `AUTH_DB.audit_events` table.

The canonical stored state is `publish_state = draft|published` plus UTC `exposure_start_at` and nullable `exposure_end_at`. `Scheduled`, `Published`, and `Expired` are derived at read time rather than persisted. Admin datetime inputs are explicitly KST wall time and are converted to UTC before submission. Until a member/group system exists, group-targeted rows remain admin-visible but the public API exposes only `audience = all` rows that are inside their active exposure window.

The Korean MARKET page adds a compact operational-notice section before the existing numbered OpenDART disclosure section. The Phase 1 Section 11 markup, `/api/disclosures/feed` request, detail expansion, DART links, and AI explanation contract remain intact.

## Public information architecture

### Home front page (2026-12-27)

The home first screen and the public header were rebuilt from the owner-approved mockup A. This section replaces the layout described in the two older sections below; their notes on data selection, SSR parity and basis dates still hold.

- **Header** (`scripts/editorial-header.mjs`, `assets/editorial-shell.css`): five menus (Market, Insights, Research, Basics, Daily & Weekly) with panels, the tagline `종목 추천 대신, 시장을 읽는 법`, and a five-tab phone bar (Home, Market, Insights, Basics, More) whose More tab opens a sheet. `node scripts/stamp-asset-versions.mjs` writes the header into every static and category page. The Research Tools pages take the tagline from the same file: after a header or CSS change run the stamp, then `node scripts/build-asian-currency-pages.mjs`, then the stamp again.
- **Home markup** (`index.html`, `en/index.html`): `div.home-front` holds the `today-strip` section (same element ids as before, so `site.js` and `functions/_home-initial.js` fill it unchanged) and `#home-edition`. In the strip the order is heading, today's takeaway, the figures, the link to Market, the source note; `#today-strip-basis` after the date holds the basis the heading speaks for (`shareStripBasis` in `assets/locale.js`, used by both renderers). The archive list, filters and calendar below are one full-width column (the side category index and its `renderArchiveIndex` code were removed on 2026-12-27), and `#archive-heading` is the target of "Find a report".
- **Renderer** (`assets/home-editorial.js`): `renderEdition(posts, lang, now)` returns the featured carousel, the latest tabs, the Market data band, the latest Weekly and the category index. The middleware and the browser call the same function, so the first HTML already holds all of it. `now` (the server's request time, else the browser clock) only decides whether a `PINNED_FEATURED` report is still held first (see `docs/UI_RULES.md`). `init(host)` wires the tabs, the carousel and the title fitting; it starts no timer.
- **Styles** (`assets/home-front.css`, tracked in `scripts/asset-versions.mjs`): the three-column grid, the ledger restyle of the strip, the carousel and the two `@font-face` rules. It is loaded last, after `assets/home-v2.css` (which still styles the archive list and the base of the strip) and `assets/editorial-shell.css`, and its rules are scoped to `.home-front`, except the few at the end for the archive section's spacing.
- **Fonts** (`assets/fonts/`): `MaruBuri-Bold.woff2` (452 KB) and `SourceSerif4-latin.woff2` (122 KB), unmodified, `font-display: swap`, cached for a year by `_headers`. A replacement font must use a new file name.
- **Strip labels**: `TODAY_STRIP_ITEMS` (`assets/site.js`) and `STRIP_ITEMS` (`functions/_home-initial.js`) carry a label per language.
- **My Library**: the save button now follows the "Read the report" link of each featured slide (`assets/locale.js`).

### Homepage editorial refresh (2026-10-12; four-report follow-up 2026-10-13)

The follow-up four-report homepage layout (2026-10-13) keeps the approved watercolor first slide, adds Investment Insights to its shortcuts, and uses the second slide for the newest same-locale Daily, Weekly, Investment Insights and occasional Research. Each compact card uses the post's actual cover thumbnail and canonical report URL. The latest-reports grid also has four categories, while the separate Daily/reading-guide block was removed as redundant. Both initial HTML and browser hydration select from current `posts.json` metadata; newly published KO/EN reports require no homepage title or image edit.

The two locale homepages use the approved research-desk watercolor (new versioned filenames; old artwork retained), encoded as 1944×810 / 960×400 WebP. `assets/home-editorial.css` scopes the typography, four-report hero, border-led latest cards and mobile two-row market strip to HOME. The manual carousel and announcement slide remain available.

First paint (2026-11-24): the brand slide is shown without a fade. `.hero-slide.active` alone carries no animation; `heroFade` plays only under `.hero-slides[data-hero-moved]`, which `site.js` sets on the first real move of the carousel. Before this, every home visit faded slide 1 in from opacity 0 and Chrome counted the hero image as LCP only after the 0.2 s fade (measured: LCP 200 ms after first paint on Production, 0–32 ms after the change). Cloudflare Web Analytics (7 days to 11-24): LCP p75 2.39 s, TTFB 55% / element render delay 44% of it; most poor LCPs were the Market mountain image, removed on 11-23.

`assets/home-editorial.js` renders the first three category cards for the second hero slide from same-locale post metadata through the shared `editorialBlurb` policy; the existing Research card keeps its hydration contract. The server and browser call the same renderer, so it needs no extra fetch, stored summary or publishing input. No sample market commentary or sample values are shipped.

Every valid Market Close instrument now shows its own basis date even when no Global Latest item overlays it. Overlay eligibility, stale/holiday states, takeaway date matching and the emergency fallback are unchanged. Global reference indicators are visually separated from the two KRX indices.

Locale structure:

- Korean is the default at `/`; English uses `/en/` on the same domain.
- `/about/` and `/en/about/` are matching locale shells.
- the shared `assets/locale.js` treats posts without `lang` as Korean, filters homepage data by `ko` or `en`, preserves category queries across explicit language switches, and resolves optional `translationGroup` counterparts;
- browser language never redirects visitors automatically; `site-language` is written only after an explicit KO/EN choice and is read only on `/` to restore an English choice while preserving `?category=`;
- English can remain empty without mixing Korean posts into its carousel, latest cards, archive, counts, or search.

Whether the KRX trades today is kept apart from Market Close freshness. `krxSessionStatus(now)` in `functions/_trading-calendar.js` (the only holiday list) returns the Seoul date, `trading` / `holiday` / `weekend`, the KO/EN holiday name and the last trading date; `/api/market/latest` sends it in the `x-krx-session` header (percent-encoded JSON, beside `x-market-expected-date`; body, ETag and caching unchanged). `assets/locale.js` parses it and words it (`krxSessionDisplay`) for both the homepage strip — server-rendered by `functions/_home-initial.js` and repainted by `assets/site.js` from the bootstrap — and a TODAY-only line on MARKET (`sessionNotice` in `assets/market-close.js`). A holiday after a published close is not stale; a stale close on a holiday shows the closed line and the existing stale/outage notice together. HISTORY, 1W and 1M never show it.

Global Latest is a second, separate market data channel: the current observation of twelve global instruments (NASDAQ, DOW, SP500, SOX, VIX, US10Y, USDKRW, JPYKRW, DXY, WTI, GOLD, BITCOIN), independent of the KRX calendar, where Market Close stays the KRX trading-session historical snapshot. `functions/api/market/global/` holds the only instrument list, the 1.0.0 contract validation (`contracts/global_latest/`), and `POST /api/market/global/publish` / `GET /api/market/global/latest` over the `market_global_latest` table (migration `0002`, no runtime DDL). Each instrument's stored observation only moves forward in `as_of`; a valid publish updates the newer items and skips older ones; an invalid one writes nothing. GET returns the stored rows with their own timestamps (plus `x-global-latest-served-at`, the instant the body was read) and does not judge freshness. **Status: B1 receiver merged (#144, Production table live); B2 collector live in Production since 2026-09-26** (core task `시장지표-GlobalLatest`, every 30 minutes, Yahoo only, `final_close` for the US indices and US10Y only, never VIX).

**Domestic Rates (KOFIA yields). Status: merged (#234, 99eb126) and live in Production since 2026-11-22.** Migration `0003` is applied to Preview and Production. Publisher #16 is merged; the installed core (`7c429e77` since 2026-11-24, publisher main 3aec963 with the 2026-07-17 KRX closure, VKOSPI, the Asian indices and the stock rankings) publishes through the task `시장지표-국내금리` (weekdays 16:20–18:20 KST, every 15 minutes). The backfill 2026-01-02..2026-11-20 stored 217 days. The KOFIA final quote yields (금융투자협회 최종호가수익률) of each KRX trading day — KTB 3Y and 10Y, corporate AA- 3Y, CD 91-day — are a third market data channel. KOFIA's afternoon basis is 16:00 KST, after the Market Close record is final (16:05 KST) and frozen, so they cannot be part of it. `functions/api/market/rates/` holds the only instrument list, the 1.0.0 contract validation (`contracts/domestic_rates/`: KRX trading day, not after today, read after `market_date` + `basis_time` KST, `change_bp` = (value − previous) × 100) and `POST /api/market/rates/publish` / `GET /api/market/rates/date` over `market_domestic_rates` (one row per date, migration `0003`, no runtime DDL). A day is created, unchanged for the same figures, or updated only by figures read later (a KOFIA correction). The pages join it by date: `/market/` TODAY requests `?date=latest` beside the Market Close and HISTORY requests that date (each at most 2.5 s, failure leaves it out), and shows the record's own day as section 4 "국내 금리" (later sections move down one); session pages render it as their own numbered section; four history pages (see below). Without the table or the day, every page is as before.

**Market Funds (KOFIA FreeSIS). Status: live in Production since 2026-11-25.**
- Website #265 merged (6bf82ab); publisher #22 merged (a0811b4).
- Migration `0006` applied to Preview and Production.
- Core `43bf8144` installed. The previous `7c429e77` is kept as `core.pre-market-funds-20261125.exe`.
- The 2026 backfill stored 219 days (2026-01-02..2026-11-24).
- The daily task `시장지표-증시자금` is not registered yet. Its time waits for KOFIA's measured release hour.
- `previous_date` is KOFIA's previous row, checked only as a weekday 1–14 days earlier: KOFIA also posts the KRX year-end closure (12-31), and 2026-01-02's previous row is 2025-12-31.
- **What it is:** a fourth market data channel, KOFIA's stock market funds of each KRX trading day:
  - investor deposits (투자자예탁금);
  - margin loans (신용거래융자) in total and by KOSPI and KOSDAQ;
  - unpaid margin (위탁매매 미수금);
  - forced selling (반대매매) and its ratio to the previous day's unpaid margin.
  KOFIA publishes a day's figures on a later business day, so they cannot be part of that day's frozen record.
- **Server:** `functions/api/market/funds/` holds the only instrument list and the 1.0.0 contract validation (`contracts/market_funds/`). It checks:
  - a KRX trading day, not after today;
  - `previous_date` a trading day 1–14 days earlier;
  - read after 15:30 KST of `market_date`;
  - whole KRW millions;
  - credit total = KOSPI + KOSDAQ within 2;
  - ratio = forced selling ÷ previous unpaid × 100 within 0.051.
  It serves `POST /api/market/funds/publish` and `GET /api/market/funds/date` over `market_funds` (one row per date, migration `0006`, no runtime DDL). Writes follow the Domestic Rates rules: created, unchanged, or updated only by figures read later.
- **Card:** a "증시 자금 / Market Funds" card after the session stats and the top 10, built once by `MARKET_LOCALE.marketFundsCard` in `assets/locale.js` so both renderers draw the same HTML.
  - A session page shows its own day only.
  - TODAY shows the newest stored day up to the record's date (normally the previous session), at most 10 days older, with its date in the card note.
  - HISTORY (`?date=`) shows that date's day only.
- **History pages:** three, `/market/deposits/`, `/market/margin-loans/`, `/market/forced-selling/` (kind `funds`).
- **Without the table or the day,** every page is as before.

**Global Latest overlay (B3). Status: merged (#145, 43b1eb7), Production.** Market Close stays the base of every market view; on TODAY views only — the homepage strip (`/`, `/en/`) and `/market/` TODAY (KO/EN) — a global instrument's displayed figures may come from Global Latest as a view projection. No payload is rewritten and nothing is stored. HISTORY, 1W and 1M never read or apply it.

- Policy: `assets/locale.js` `globalLatestOverlay(items, payload, now)` (pure; shared by the server and both page scripts). An item is used only when it is well formed (finite positive value/previous close, change and change_pct consistent with them, strict ISO timestamps, `as_of ≤ retrieved_at`, `source_date` within a day of `as_of`), `as_of` is not in the future (5-minute skew), it is fresh **by `as_of`** (intraday: US indices/VIX/US10Y and BITCOIN 60 min, FX/DXY/WTI/GOLD 90 min; `final_close`: only NASDAQ/DOW/SP500/SOX/VIX/US10Y, up to 4 days; VIX since 2026-11, when the collector began publishing its official close stamped after its own 15:15 CT session end), and it is newer than the snapshot's own figure (`as_of` after that item's `retrieved_at`). Anything else keeps the snapshot figure, per item. KOSPI and KOSDAQ are not Global Latest codes and can never be overlaid.
- Clock: the homepage is judged once at the request's time in `functions/_home-initial.js`; the bootstrap (`globalLatest: { items, judgedAt }`, strip codes only) lets `site.js` reach the same figures with no request. `/market/` TODAY judges at `max(browser clock, x-global-latest-served-at)`, so a browser clock running behind cannot make an old value look current.
- HOME: USD/KRW, US 10Y and GOLD may be overlaid. Every valid card carries a small basis line — KRX `9/23 · 종가`, Global Latest `9/25 · 장중` / `9/25 · 종가`, a snapshot figure kept `9/23 · 마감 시점` (captured with the KRX close) or `9/22 · 종가` (a completed close). The editorial refresh keeps these basis lines visible even without an overlay. The heading date stays the KRX close.
- MARKET TODAY: Market Close and Global Latest are requested together (Global Latest at most once per TODAY load, never on a direct HISTORY/1W/1M entry, never waited for more than 2.5 s). An overlaid card shows the observation's value, change, previous close and `source_date · 장중/종가` (intraday adds `as_of` in KST); the snapshot's 15:30 fixing and open/high/low are omitted there. KRX cards and every KRX section are the snapshot, unchanged. `render()` applies the overlay only when passed by the TODAY load and only while the mode is TODAY; each load takes a token so a slow TODAY response can never paint over HISTORY.
- Failure: a Global Latest timeout, error, malformed body or missing item leaves exactly the Market Close view.
- Tests: `tests/global-latest-overlay.test.mjs` (policy, MARKET TODAY/HISTORY/1W/1M, KO/EN), the B3 cases in `tests/home-initial-ssr.test.mjs` (SSR/hydration parity, zero first-load requests), fixtures in `tests/helpers/global-latest-fixtures.mjs`.

`/market/` and `/en/market/` are the Market Close pages. They read the published close from
`GET /api/market/latest`, which serves the newest row of the D1-backed `market_close` table.
The record is uploaded through `/admin/market/` against the JSON Schema in
`contracts/market_close/`. Authenticated Market Close writes are allowed on branch Preview
hosts only because their `COMMENTS_DB` is isolated; the bare Pages hostname and unrelated
Preview hosts remain blocked, and all non-Market mutation APIs keep their existing policy.

**Session pages (owner request 2026-10-28, value-up plan A).** Every final Market Close row also has its own page,
`/market/YYYY-MM-DD/` and `/en/market/YYYY-MM-DD/`. `/market/archive/` and `/en/market/archive/` list every session by month.
- `functions/market/[[path]].js` and `functions/en/market/[[path]].js` hand these paths to `functions/_market-date-page.js`; every other `/market/` path goes on to the static site.
- The page is the `/market/` shell with its head rewritten for the session and `<main>` rendered on the server, numbers included.
  - Head: title, description, canonical, KO/EN `hreflang`, Open Graph, and a WebPage + BreadcrumbList JSON-LD.
  - Sections: indices, daily and 5-session investor flows, rates/FX and commodities, breadth, stock rankings (when the record has them), every KRX sector and theme, top 10 by market cap, and short selling.
- **Market Close card** (live since 2026-11-24, #258; migration `0004` applied): `/market/YYYY-MM-DD/card.jpg` and `/en/market/YYYY-MM-DD/card.jpg`, a 1200×630 picture of the session (KOSPI headline, the day's one-line takeaway when there is one, both indices, KOSPI investor flows, the USD/KRW fixing, KOSPI breadth and turnover; a missing figure leaves its place out). The takeaway follows the home page's rule: the record's own line (`takeaway_ko`/`takeaway_en`, saved on `/admin/market/`), else the same day's Daily `takeaway` in the same language from `data/posts.json`, else none; two lines at most, a longer line ends in an ellipsis. `functions/_market-card.js` builds the card as HTML from the published record, captures it once with Cloudflare Browser Rendering (`/browser-rendering/screenshot`, the account API and Secrets the cover generator uses) and stores the JPEG in D1 (`market_close_cards`, keyed by date and language, with the card design, record version and takeaway it was drawn from: `source_key` = `CARD_VERSION:generated_at`, plus `#hash` of the line when the card has one). Drawn after a final record is published (`context.waitUntil` in `/api/market/publish`, both languages); a request for the **latest** session's card that finds none, or a visit to the latest session's page whose card is missing or stale (another record version, or a Daily takeaway that came out after the publish), starts one more attempt, at most once per ten minutes per card (the first attempts on 2026-11-24 failed and the next one succeeded, so a failed drawing must not wait for someone to open the image address). A visit to an **older** session's page whose card is missing or stale starts a *fill*: the same drawing, but only while the day's allowance lasts (`CARD_FILL_PER_DAY` = 20 attempts per KST day, every card attempt counted, failed ones too) and at least a minute after any other attempt, all checked in the one claiming statement. That keeps the Browser Rendering allowance the cover generator needs, and fills the past sessions people and crawlers actually open first. The Telegram post looks up the card by record version alone (with or without a line). The session page's `og:image`/`twitter:image` point to the card (with `?v=`) once it exists, and to the standard Market Close image until then; the card address itself answers 302 to that image when there is no card. Handlers never create the table: without it everything behaves as before.
- **Blog copy screen** (`/admin/market/blog/`): a published session as a Korean post to paste into a blog — a title, a plain-text body and a tag line in fields the owner can edit before copying, beside the session's Korean card with **이미지 복사** (the JPEG redrawn as PNG for the clipboard) and **파일로 저장**. `functions/_market-share-text.js` builds the text and `GET /api/market/share?date=` serves it (the latest final session without a date, plus the last 30 final dates for the page's list). Same rule as the card: only figures of the record's own 15:30 regular session (both indices, KOSPI and KOSDAQ investor net buying, the USD/KRW fixing, KOSPI breadth and turnover), and a missing figure leaves its line out. The one-line read is the line saved with the record, or else the Korean Daily report's `takeaway`; the Daily report's address is added when that day has one. Plain text on purpose: an editor keeps line breaks from a paste and rewrites pasted HTML in its own way. Read-only: nothing is saved and nothing is posted anywhere (Naver has no posting API for this; the owner pastes). The admin host serves the card address (`/market/YYYY-MM-DD/card.jpg`) and nothing else under `/market/`, because the Admin CSP loads images from its own origin only; the page asks with `redirect: 'manual'`, so the card's 302 to the standard image counts as "no card". For the latest session that request starts the same background drawing as on the public site.
- **Telegram channel post** (not active: inert until the owner sets `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` and migration `0005` is applied): `functions/_market-telegram.js` announces a session once in a Telegram channel — the Korean card as a photo with a short caption (`marketChannelCaption` in `functions/_market-share-text.js`: both closes, KOSPI net buying, the USD/KRW fixing, the line saved with the record, the session page's address; at most 1,024 characters, plain text), or the caption alone as a message when the card of that record version is not there. `/api/market/publish` starts it for a final record of **today's** session (KST) through `context.waitUntil`: it waits for the card drawing the same publish started, at most 22 seconds, then posts; publishing an older record again announces nothing. `market_close_posts` (one row per session and channel) makes it once per session: a sent session is never posted again, and a failed attempt may be retried after ten minutes. The 텔레그램 채널 card on `/admin/market/blog/` shows the state (`GET /api/admin/market-telegram`, administrator session) and can post any published session (`POST`, admin Origin and CSRF token; the button needs a second press, and may retry at once after a failure). Failures keep Telegram's own short reason (for example `Bad Request: chat not found`). The bot token appears only in the request address inside that module: it is not logged, stored or returned.
- **Stock rankings** (proposal 6; website #243 and publisher #20 merged, core `7c429e77` installed 2026-11-24, first values expected 2026-11-25): `stock_rankings`, an optional SOFT section of contract 1.2.0 with its own `section_status.stock_rankings`. Per market (KOSPI, KOSDAQ) the top five gainers, losers and stocks by trading value, and how many stocks set a 52-week high or low that day (Naver's intraday count, labelled as such beside the numbers; owner chose to keep it, 2026-11-23); stocks only (ETFs and ETNs out, preferred shares in). The collector saves Naver's ranking lists only in 15:35~15:39 KST (CSAT day 16:35~16:39): from 15:40 NXT after-market and after-hours trades move them, and the 2026-11-23 live check showed them still settling at 15:31~15:34. The export carries the section only when the last two captures agree and every listed stock matches its KRX 15:30 bar close and volume. The receiver re-checks rank order, sort direction, signs, duplicates and the date (`validateStockRankings` in `functions/api/market/_shared.js`). TODAY and session pages show it as one full-width card, 등락률 · 거래대금 상위 종목 / Top Movers & Most Traded (`mk-rankings-card`), in the Korean market section after the stats and market-cap cards (before the sectors card on session pages); the two renderers produce the same body (`tests/market-stock-rankings.test.mjs`). A record made before it shows no card, an unavailable one a one-line note.
  - The dashboard script is not loaded, so nothing repaints the page.
  - Classes come from `assets/market-close.css`.
- Titles lead with the full date and the KOSPI close, then name the data: `2026년 10월 28일 코스피 종가 6,012.44(+6.63%) · 투자자별 매매동향·환율 | Snowshagal`. The Daily report title for the same day leads with the editorial close, so the two read differently.
- Missing or non-final dates, and impossible dates, get the site 404. A path without the trailing slash gets a 301 to the slash form.
- D1 has 5 s. After that the page answers a no-store 503 with `Retry-After` instead of hanging.
- `sitemap.xml` lists no market page (2026-12-19; until then it listed the `/market/` hub). The live SEO audit still accepts these URLs if a sitemap lists them.
- `robots.txt` disallows the whole market section (`/market/`, `/en/market/`, 2026-12-19; dated sessions only since 2026-12-17) so crawlers spend their visits on reports. Readers still open every market page from reports, the menu and the archive. The collector's publish API under `/api/market/` is not affected. Cloudflare WAF custom rules (managed in the dashboard, not in this repository) also block known bots and Exa on these paths. One exception since 2026-12-28: `ChatGPT-User` (a page fetch made when a person asks ChatGPT, not a crawl) passes the known-bots rule; search engine crawlers and the scraper rules are unchanged.
- `robots.txt` disallows `/api/comments` (2026-12-19): Googlebot's page rendering fetched it on every report (about 18% of its requests in the week to 12-19). Comments still load for readers.
- `/market/` links to the archive, and to the shown session's page once the script renders. `assets/locale.js` keeps the same address when switching KO/EN.
- **Sector & theme rankings (plan B)**: `/market/sectors/` and `/en/market/sectors/`.
  - Every KRX sector and theme index from the newest session, ranked by change.
  - Top and bottom five, plus the full list, over the last 5 and 20 published sessions. These use `aggregateKrxGroups`, the dashboard's 1W/1M rule; only complete windows are ranked.
  - The page answers 404 when the newest session carries no sectors.
  - Linked from `/market/`, each session page and the archive; not listed in the sitemap.
  - The figures are index price moves, not investor flows, and the page says so.
  - English names for all 85 stored KRX sector/theme index codes live in `assets/locale.js` (`KRX_GROUP_NAMES`, `krxGroupName`), used by the English session, sectors and 1W/1M views. `tests/krx-group-names.test.mjs` checks the list.
- **Investor flows**: `/market/investor-flows/` and `/en/market/investor-flows/` (2026-11-26).
  - Net buying by foreign, institutional and retail investors, from the final Market Close rows' `krx_investor_trading`. Nothing new is collected.
  - The page shows:
    - the newest session, including the KOSPI 200 futures row;
    - the last five published sessions day by day, for KOSPI and KOSDAQ, with a total;
    - the month so far;
    - foreign net buying by month;
    - a reading guide written like `INDICATOR_GUIDES` (`FLOWS_GUIDE`).
  - Sums add published sessions only. Each month counts its KRX trading days with `functions/_trading-calendar.js`, from the 1st (or, in the first month on record, from the first record) to its last record. A month missing a record shows "published / KRX trading days", so it is never passed off as KRX's own monthly total. A session without a figure is left out, and a sum over a missing cell is shown as `--`.
  - The page answers 404 when the newest final session has no KOSPI foreign figure.
  - Linked from:
    - the footer (`node scripts/sync-static-footers.mjs`);
    - the links under TODAY (static shell and `assets/market-close.js`);
    - each session page and the archive.
  - Listed in the sitemap and allowed by `scripts/audit-seo.mjs`.
- **Indicator daily histories**: `/market/{slug}/` and `/en/market/{slug}/` for the 32 instruments in `functions/_market-indicators.js` (slug = code in lower case: kospi, kosdaq, nasdaq, dow, sp500, nikkei225, shanghai, taiex, sox, vix, vkospi, us10y, ktb3y, ktb10y, corpaa3y, cd91, usdkrw, jpykrw, cnykrw, eurkrw, dxy, usdjpy, wti, brent, natgas, gold, silver, bitcoin; COMEX_COPPER is `copper`).
  - The three `funds` ones (DEPOSITS `deposits`, CREDIT `margin-loans`, FORCED_SALE `forced-selling`, kind `funds`) read Market Funds the same way:
    - amounts in 조원/억원 (KRW tn/bn);
    - changes against the previous trading day KOFIA's table carries, as an amount and in %;
    - listed once a day is stored (`loadMarketFundCodes`).
    Slugs may contain hyphens (`parseMarketPagePath`).
  - The four `domestic` ones (KTB3Y, KTB10Y, CORPAA3Y, CD91, kind `kofia`) read Domestic Rates, not Market Close rows: the KOFIA yield of every stored KRX trading day (a backfill may predate the records), changes in bp against KOFIA's previous-day value, and a date links to its session page only when a final record exists. They are listed (sitemap, archive, related links) once a day is stored (`loadDomesticRateCodes`).
  - The seven added on 2026-11-21 (CNYKRW, EURKRW, USDJPY, BRENT, NATGAS, SILVER, COMEX_COPPER) are `optional`: contract 1.2.0 lists them in `properties` but not `required`, so records made before them lack the keys. A page, its sitemap entry, its archive and related links appear only once a final record has its value (`availableIndicatorCodes`, from one `json_extract` column of their closes); dashboard and session cards link them only beside a value.
  - VKOSPI (website #239 and publisher #18, live since 2026-11-22; first value 2026-11-23; kind `krxvol`, beside VIX in `rates_fx_volatility`) is optional the same way. It is KRX's 코스피 200 변동성지수: the derivatives-session close (15:45 KST, from KOSPI 200 options) of the session itself, read by the collector from KRX Index after 16:00 KST. Its page shows the KRX close with the day's high and low, changed against KRX's previous close.
  - The Asian indices (website #241 and publisher #19, live since 2026-11-22; first values 2026-11-23; kind `asia`, after SP500 in `indices`: NIKKEI225 `^N225`, SHANGHAI `000001.SS`, TAIEX `^TWII`) are optional the same way. Each value is the local regular-session close (Tokyo 15:30, Shanghai 15:00 = 16:00 KST, Taipei 13:30 = 14:30 KST) of the latest local session that ended on or before the KRX date, dated that session. No local calendars are kept: a local holiday carries the previous close with its own date (cards add 현지 휴장 / Local holiday), and the receiver accepts a `source_date` from 14 days before the KRX date up to it (`LOCAL_SESSION_MAX_LAG_DAYS` in `_freshness.js`). History pages list each local session once, like the U.S. ones. Shanghai close source (2026-11-25): SSE runs a closing call auction 14:57–15:00 CST and Yahoo confirms its close only around 16:20 KST, after the 16:05 record, so the collector (publisher `fix/shanghai-close-fallback`) takes the same session's close from Tencent Securities' real-time quote (`텐센트 증권 실시간 시세 · sh000001`) when Yahoo has not confirmed it: same date, quoted at or after 15:01 CST, and Tencent's previous close equal to Yahoo's previous session. The session page and TODAY then list Tencent Securities among the sources, and the Shanghai history page names both.
  - Server-rendered in `functions/_market-date-page.js` from the same final D1 rows (one `json_extract` per page); nothing new is collected.
  - **Guides** (`INDICATOR_GUIDES`, 2026-11-26: KOSPI (#268), then KOSDAQ, VKOSPI, USD/KRW and investor deposits, then margin loans and forced selling). Only hand-written pages for indicators people search for get one; never every indicator. A guided page adds:
    - **At the top:** the newest session's one-line takeaway. The source is the record's own line, else the same day's Daily, by the share card's rule (`cardTakeaway`). It links that session's full record and its Daily report. The three Market Funds pages (deposits, margin loans, forced selling) have no such block: KOFIA publishes a day later, so its newest day is not the session's. The forced-selling guide says that KOFIA's figure counts sales against unpaid settlement balances (미수) only, not margin-loan collateral, as 시장 입문 20편 does.
    - **After the chart:** an "about" section ("코스피란" / "What is the KOSPI?" and so on). The USD/KRW guide says, in 3편's terms, that its value is neither the 15:30 rate nor the official 매매기준율, but Hana Bank's posted rate (은행 고시 매매기준율) from its last round before 15:30. Its paragraphs link glossary terms with `[[text|term]]`. Related Market Basics reads are named by Korean post id, and the English page links their translations.
    - A test checks that every linked term exists in that language's glossary, and that every read resolves.
    - The line and the posts fail soft: without them, the block still links the session.
  - Each page: the latest value, 1-week / 1-month / since-start changes, record high and low, a line chart (SVG plot, HTML labels, a native hover per day), and every value by month linking to the session record.
  - What a value is depends on `kind`: `krx` KRX close; `krxvol` the KRX derivatives close (VKOSPI); `asia` an Asian index's local close dated by its local session, listed once; `us` the U.S. close dated by its U.S. session (`source_date`), listed once even when two records carry it; `fx` (USD, JPY, CNY, EUR against KRW) the 15:30 Hana Bank reference rate, changed against the previous fixing (not the payload's live-quote change); `snapshot` (DXY, USD/JPY, WTI, Brent, natural gas, gold, silver, copper, Bitcoin) the quote when the record was made, changed against the previous record because the provider's previous close is a settlement. Commodity pages name their unit (per barrel, MMBtu, troy ounce, pound).
  - Linked from every dashboard and session card name, the 1W/1M rows, and the archive's "지표별 일별 기록" list (`#indicators`); not listed in the sitemap. D1 budget 5 s, then 503; no data 404.

## Atom feeds (Phase 2, Production — #105)

Two Atom 1.0 feeds carry the published reports, one per language, at the addresses readers
expect: `/rss.xml` (Korean) and `/en/rss.xml` (English). Both are Pages Functions
(`functions/rss.xml.js`, `functions/en/rss.xml.js`) over one module, `functions/_feed.js`,
and follow the sitemap's shape: `loadPosts()` → XML → `cache-control: public, max-age=300`,
with a fail-closed `503 text/plain` / `no-store` that exposes nothing when `posts.json`
cannot be read. The content type is `application/atom+xml; charset=utf-8`; there is no
RSS 2.0 variant, no per-category feed and no full-article body.

- Items: `reports/*.html` posts split by `postLanguage(post)` (no `lang` → Korean), at most 50
  per feed. `id` and `link` are the canonical `reportSiteUrl()` address without `.html`;
  `category term` is the post type; `summary type="text"` is `reportDescription()` prefixed
  with `기준일 YYYY-MM-DD ·` / `Report date YYYY-MM-DD ·` when the post has a report date.
- Dates are the site's clock, not the market's: `published` is `registeredAt`, else
  `registeredDate` read as `YYYY-MM-DDT00:00:00+09:00`; a post with neither is skipped rather
  than dated from `reportDate`. `updated` is a valid `updatedAt`, otherwise `published`, and
  never earlier than it. Entries sort by `published` DESC with a canonical-URL tie-break, so
  the order is the same for every request; the feed's own `updated` is the newest entry's, and
  an empty feed carries a fixed constant — request time never enters the document.
- Text goes through `xmlText()`: the five XML characters are escaped and the characters XML 1.0
  forbids (C0/C1 controls, U+FFFE/FFFF, lone surrogates) are removed. No CDATA, no raw HTML.
- Discovery: every public page's `<head>` carries exactly one
  `<link rel="alternate" type="application/atom+xml" title="Snowshagal (KO|EN)" href=…>` from the
  single helper `feedDiscoveryTag(lang)` — stamped into the hand-written pages by
  `scripts/sync-static-feed-links.mjs` (idempotent; runs at the end of
  `scripts/sync-static-footers.mjs`), written by `scripts/build-category-pages.mjs` for the
  category landings, and appended by `functions/_middleware.js` for reports, which also removes
  any Atom link an uploaded report brought along. `hreflang` alternates are untouched. Admin
  pages and API routes carry no feed link.
- The global footer has a fourth group, 팔로우 / Follow, whose only link is the language's feed
  (`<a href="/rss.xml" type="application/atom+xml">RSS</a>`). On ≤768px the groups form the 2-column
  grid Reports/Market, Follow/Site. No email placeholder.
- Excluded on purpose: email subscription, subscriber storage, newsletter providers, category
  feeds, RSS 2.0, feed bodies with article HTML, and any change to `sitemap.xml` or `robots.txt`.

## Deployment verification

Repository and deployment verification are separate by design. `scripts/verify.mjs` remains
the hermetic repository gate and never requests a deployed website. `scripts/smoke-site.mjs`
is a Node built-in-fetch smoke engine for GET-only Production or Preview validation. It
selects current report URLs from `data/posts.json`, checks the public locale/category/report
surface, redirect/404/sitemap/canonical behavior, and validates the public Market/comments
read contracts without pinning changing values or requiring any comment to exist.

`.github/workflows/deployment-smoke.yml` is the post-deployment detection layer. On a main
push it waits, with a three-minute bound, for the exact commit SHA's `Cloudflare Pages`
check-run from Cloudflare's GitHub App to report success. Only then does it run the
Production smoke. A missing or timed-out check fails closed, so an older Production cannot
be inspected and reported as the new commit. There is no automatic rollback.

Market verification additionally checks explicit 2026–2027 KRX/NYSE calendars, the expected
latest KRX trading date after 16:30 KST, and per-market source dates. The read-only
`market-freshness-alert.yml` schedule runs at 17:00 KST on weekdays and maintains one GitHub
Issue while Production MARKET remains stale or otherwise unverifiable. Calendar coverage
must be extended before a new trading year; an unknown year (now 2028) fails closed. KRX 2027
(16 weekday closures and the 2027-01-04 10:00 delayed opening) is the publisher core's list,
copied as is; the two lists change together.

Market `meta.generated_at` is a collector refresh stamp and may carry the collector PC's
offset (for example `+07:00`) with microseconds. Stored values, the API, and the schema are
untouched; the public UI formats it only through `MARKET_LOCALE.formatDataUpdated` in
`assets/locale.js`, which pins the display to `Asia/Seoul` (`데이터 갱신 · 9월 15일 21:52 KST`
/ `Data updated · Sep 15, 21:52 KST`, year shown only when it differs from the current KST
year) and returns `null` for missing or malformed input so the page prints `--`. It is a
"data updated" line, distinct from `market_date` and from the `15:30 KST` regular-session
basis notice; it never decides the Market date or stale state.

Report `<title>` and meta description are generated for search intent while the H1 keeps
the editorial headline. `functions/_report-facts.js` reads the published Market Close row for
the report's date (D1 `market_close_snapshots`, final snapshots only; the page waits at most
`REPORT_FACTS_TIME_BUDGET_MS` = 2 s, after which the title is written without numbers) and `functions/_seo.js`
writes Daily titles as `{M월 D일} 코스피 {close} · 코스닥 {close} 마감 | 외국인·기관 수급 | Snowshagal`
(`{Mon D} KOSPI {close} · KOSDAQ {close} Close & Flows | Snowshagal`;
the flows segment only when the row has a foreign or institutional net flow, owner request
2026-10-25 after GSC showed date + 코스피·코스닥 + 마감 + 외국인·기관 수급 queries; the KO
description labels the flow sentence `수급:`), Weekly titles as
`코스피 주간 {pct} · {tag labels} | {Mon–Fri period} | Snowshagal`, and Research titles
topic-first (`{title} | {tag labels} 리서치 | Snowshagal`). A Research, Note or Basics post may
carry its own search title (`seoTitle` in `data/posts.json`, owner decision 2026-10-06): the
admin publisher fills it from the report's `<title>`, without what follows the headline about
Snowshagal (a bare `| Snowshagal`, a series label such as `| Snowshagal 투자 인사이트 NO.31`, and a
date written after that label), and the editor confirms or edits it before publishing; the page
`<title>` is then `{seoTitle} | Snowshagal`. A `<title>` that is only the headline plus that
suffix is kept as the headline (since 2026-11-12), so new posts read `{headline} | Snowshagal` like
the 52 titles normalized that day, which had read `… | Snowshagal 투자 인사이트 NO.31 | Snowshagal`.
Posts published before 2026-10-06 without a `seoTitle` keep the dated category rule.
Writing rule (owner decision 2026-11-16, after GSC showed impressions but almost no clicks on
hook-only titles): a search title leads with the words a reader would type (the company,
indicator or term), then a colon and the headline, e.g. `외국인 순매도 국적별 분석: 214조원, 누가 팔았나`
or `마진콜·반대매매 뜻: 급락은 어떻게 더 큰 급락을 만드는가`; no new claim or number that the report
does not carry. The admin hint says so. That day 96 stored titles (every Research and Note post
and Basics 1–6, KO and EN) were rewritten this way; Basics 7 onward already followed it, so every
Research, Note and Basics post now has a `seoTitle`.
The rule (`SEO_TITLE_TYPES`, `seoTitleText`) lives in `assets/report-metadata.js` and is applied
by `/api/publish`, `/api/manage` and `postSeoTitle()` in `functions/_seo.js`. A Daily or a Weekly
never takes one, in Korean or in English: an English Daily gets the English close-based title
from the same Market Close row, so a translated report needs no `<title>` of its own. A description is
first the uploaded file's own (`report-seo-description`, `description`, then the opening of
`report-summary`; see the middleware section below). What follows is the site's text for an upload
with none of the three. Daily descriptions carry the KOSPI and
KOSDAQ close with change, foreign/institution net flows, then the row takeaway, post takeaway
or summary; Weekly descriptions carry the week's move and tag themes, then the post's summary
only (never its description, which repeats the week's numbers). Without a published close a
description is the editorial blurb as written (`summary`, else `description`; never `subtitle`
or `takeaway`), else a factual line — report date, public category name, title
(`2026년 8월 29일 시장 입문 — {title}` / `Aug 29, 2026 Market Basics — {title}`) — with no
generic claim. Sentences keep their own closing punctuation (`sentence()`), so a title ending in
`?` or `.` is never followed by another full stop. The secondary fact prefers a foreign net flow of at least 5,000억, then a KOSDAQ
move of at least 1.5%, then a flow of at least 1,000억, then the KOSDAQ close. The Weekly move
is measured only between the exact KRX sessions from `functions/_trading-calendar.js` (the
session before the Mon–Fri period and the period's last session); if either row is missing or
the year has no calendar, the title carries no number. A date without
a published close gets a dated title with no numbers; nothing is scraped from the
report HTML at request time (a `seoTitle` is read once, at publish, and stored). `/market/` keeps a data-page title (`오늘 한국 증시 현황 · 코스피·코스닥 마감, 수급, 원달러
환율`, worded for the "오늘 한국 증시 현황" queries seen in Naver Search Advisor, owner request
2026-10-25) so it does not compete with dated Daily pages. og:title, twitter:title, canonical,
hreflang and the JSON-LD headline are unchanged; the JSON-LD description matches the meta tag.

`/market/` and `/en/market/` (TODAY) also put the newest final session's dashboard into the HTTP response (2026-11-26).
- **Builder.** `functions/_initial-html.js` (`marketTodayEdits`) fills `#market-dashboard-view` using the session page's renderer (`renderMarketDateMain(…, { dashboardOnly: true })`), and sets `data-ssr-date`. Market funds follow TODAY's rule (`fundsMaxAgeDays: 10`).
- **Before this, crawlers that do not run scripts saw placeholder cards with no figures.**
- **The script still draws TODAY over it,** adding Global Latest, the phone board tabs and the flow toggle. It leaves the server's figures undimmed while it loads.
- **Not covered:** `?date=` and `?view=` views, and missing or failing D1, keep the static shell.
- **Measured on a slow-4G, 4×-CPU phone profile:**
  - the figures appear at about 1.4 s instead of 2.1–2.3 s;
  - first paint moves from about 0.7 s to about 1.45 s, because the HTML grows from 28 KB to about 85 KB;
  - CLS stays 0.

`/disclosures/`, `/en/disclosures/`, `/calendar/` and `/en/calendar/` render their core content
into the HTTP response. `functions/api/disclosures/_feed-data.js` (`loadDisclosureFeed`) and
`functions/_calendar-data.js` (`loadCalendarMonth`) hold the data selection that
`/api/disclosures/feed` and `/api/calendar` return, and `functions/_initial-html.js` renders the
same markup `assets/disclosures.js` and `assets/calendar.js` render, called from
`functions/_middleware.js` for identical HTML to every visitor. Disclosures follow the feed rules
(latest published, non-superseded date; `?date=`, `?all=1`; five cards, empty state). The calendar
uses the Seoul month from `functions/_trading-calendar.js` unless `?year=` (2020–2030), `?month=`
and `?market=` say otherwise; an event-store failure keeps the exchange calendar with the
unavailable notice. The page scripts keep the server-rendered content on their first load and on a
failed first fetch (`data-ssr-key`, `data-ssr-year`/`data-ssr-month`), and the calendar script takes
its default month from the server. Any SSR failure, or data slower than 1.5 s, serves the static
shell unchanged. HTML cache headers are the static `public, max-age=0, must-revalidate`.

The two homepages (`/`, `/en/`) also render their hero and TODAY strip into the HTTP response
(`functions/_home-initial.js`, called from the middleware after the existing card/archive SSR):
the Latest Research slide (the locale's newest `research` post, sorted by `assets/locale.js`),
the active notice (items[0] of the `/api/announcements` handler, carousel total 3 with it and 2
without) and the TODAY strip (the `/api/market/latest` handler's payload and
`x-market-expected-date`, stale/transparency copy from `locale.js` `marketCloseAvailability`,
takeaway D1 → same-date same-locale Daily → hidden; USD/KRW, US 10Y and GOLD overlaid from the
`/api/market/global/latest` handler when fresh — see "Global Latest overlay (B3)"). Market, notice
and Global Latest are read in parallel within 1.5 s and fail independently; a failed or slow source is left to `assets/site.js`, which fetches it
as before (static `data/market-summary.js` stays the failure-only fallback). What the server
rendered is passed in `<script id="home-initial-data" type="application/json">` (only the strip
fields and the notice title/content/dates), and `site.js` paints from it without requesting either
API again. `tests/home-initial-ssr.test.mjs` runs `site.js` on the same data and requires the same
visible output before and after JavaScript.
`tests/fixtures/initial-html-api-golden.json` pins the API bodies captured before the refactor.

Preview Functions must use the same `COMMENTS_DB` binding name as Production while pointing
to a different Preview-only D1 database. This parity is complete: Preview uses
`market-research-comments-preview`, Production uses `market-research-comments`, and no
Production data was copied. The Preview schema is initialized, with one clearly marked
`1900-01-01` / `preview-smoke-test` Market Close fixture used only for read verification.
Preview Market and comments GET both return HTTP 200, and the shared Preview smoke passes
20/20.

Main categories:

- `daily` → 데일리
- `weekly` → 위클리
- `research` → 리서치
- `note` → 투자 인사이트 / Investment Insights
- `basics` → 시장 입문 / Market Basics

Each category also has a landing route in both locales:

- Korean: `/daily/`, `/weekly/`, `/research/`, `/basics/`, `/notes/`
- English: `/en/daily/`, `/en/weekly/`, `/en/research/`, `/en/basics/`, `/en/notes/`

Indexability follows current locale content in `data/posts.json`: an empty locale route returns `X-Robots-Tag: noindex, follow`, stays out of the sitemap and crawlable category navigation, and is not declared as an `hreflang` counterpart. Publishing the first post restores all four automatically. The existing homepage `?category=` filters remain supported for bookmarks and in-page archive controls. Primary homepage category links lead to the landing URLs, and both surfaces consume the same current post data.

Bing metadata review (2026-11-19): Daily, Market Basics and Investment Insights
landings, Calendar, Market and the date archive now describe their actual scope
and reading/filtering features more explicitly in both locales (12 routes).
Meta, Open Graph, X and JSON-LD use matching descriptions. The Market description
does not promise a fixed 16:05 update on special-hours trading days. Uploaded
report bodies and report metadata rules are unchanged. Bing's empty-ALT notices
on decorative logos and covers with adjacent titles do not justify replacing
valid `alt=""` with repetitive search text.

The homepage supports category filtering and search. Its opening surface is now a fixed Snowshagal brand hero rather than a post carousel. The hero keeps the brand promise stable while three concise Daily / Weekly / Research entry points lead to their category landing pages. `basics` and `note` remain available in the shared navigation, filters, and archive, and legacy `?category=` URLs remain functional.

`/about/` and `/en/about/` carry a written introduction and a contact section. They are
indexable, declare their own title, description, Open Graph and X metadata, and appear in
the sitemap with reciprocal `hreflang`. Preview stays non-indexable through the shared
middleware's `X-Robots-Tag` header rather than a meta tag.

The concise KO/EN About copy (2026-11-16) identifies Snowshagal as a personal research
archive about Korean markets, explains its use of public disclosures, statistics and
brokerage research, and invites questions/error reports through the existing email.
Source/date clarity and separating facts from forecasts/interpretation are stated as
editorial aims, not a claim of formal review. No author credentials, affiliation,
investment track record or unestablished correction policy is asserted.

2026-11-17 the About pages gained three sections between About and Contact, stating only
what the site already does: **What we publish** (the five categories with links, the
date-is-data-date rule, the English edition as an adaptation), **Data sources** (Market:
KRX regular-session close, no close record when it cannot be confirmed, overseas quotes
with their own as-of time, the same four sources the Market page lists; Disclosures:
OpenDART; Calendar: Fed, BLS, BEA, Bank of Korea and company filings; Reports: filings,
official statistics, brokerage research) and **Disclaimer**. The About section also says
the site is written by a single editor under a pen name.

2026-11-17 (later): the Organization node carries `sameAs` with the editor's LinkedIn and
Threads profiles (`SOCIAL_PROFILES` in `functions/_seo.js`). The static homepage JSON-LD
repeats the same node, and both About pages link the same addresses in a Follow section
(`rel="me"`); `tests/structured-data.test.mjs` keeps all three equal.

The same change filled `description` for 21 early posts (Market Basics episodes 1–6 and
the July–August weeklies, KO and EN) that had none and fell back to "date — category —
title". Each line is written from the report's own lead and figures, within the
180-character description limit, and the search index was rebuilt from them.

The homepage opens with the brand hero, then a TODAY strip summarising the latest market
close. `/api/market/latest` is the source of truth for both the strip's numbers and its
market date; `data/market-summary.js` is a fallback used only when that request fails, and
it also holds the editorial one-liner. The markup ships a neutral placeholder and the strip
is painted exactly once, after the request settles, so a past session is never shown while
the request is in flight. A payload that does not resolve all five items is rejected whole
rather than topped up, and the one-liner links strictly by `reportDate === displayed
marketDate`: with no matching daily report it falls back to Market Close instead of opening
another day's report. Freshness is never judged by the browser's clock or a client-side
calendar: `/api/market/latest` adds an `x-market-expected-date` response header (body
unchanged) from `expectedPublishedKrxTradingDate` in `functions/_trading-calendar.js`, i.e.
today once its `publishEligibleMinutes` (16:05 KST, CSAT 17:05) has passed, otherwise the
previous trading date. When `market_date` equals it, HOME shows `TODAY · <date>` and MARKET
its normal hero. When `market_date` is older, HOME shows `마지막 검증 완료 · 9월 15일` /
`LAST VERIFIED CLOSE · SEP 15` with a notice naming the expected session (`9월 16일 Market
Close 데이터셋은 검증 미완료로 제공하지 않습니다.` / `The Sep 16 Market Close dataset is
unavailable pending validation.`), and the MARKET TODAY hero shows the same badge and notice
(`assets/locale.js` `marketCloseAvailability`). Weekends, holidays and the hours before
16:05 expect the previous session, so they stay on TODAY; without the header nothing changes.

The homepage also provides:

- an original watercolor hero asset with separate desktop and mobile composition rules
- a fixed Korean hero headline and supporting copy, with a matching English-language hero on `/en/`
- post-driven latest DAILY, WEEKLY, and RESEARCH cards using the current localized `posts` data
- optional post cover images through `coverImage`, with a restrained CSS fallback when no cover exists
- a 450px WebP thumbnail beside every cover (`covers/<id>-450.webp`), recorded in `posts.json` as `coverThumbnail` only when the file was actually committed. The homepage latest cards and the hero featured cover render from that field alone: with it they offer `srcset="…-450.webp 450w, <original> 900w"` with layout-measured `sizes` (`(max-width: 760px) 30vw, 112px` for cards, `(max-width: 760px) 140px, 220px` for the hero), so a 112px card downloads the small file and only a 3× desktop hero takes the original; without it they are the plain original `<img>`, never a guessed `-450` path (a missing srcset candidate is a broken image, not a fallback to `src`). The report page, share cards and social images never reference a thumbnail. Category landings' featured cards (`categoryFeaturedCards` on the server, `assets/category-landing.js` in the browser) use the same field and the same two files with their own `sizes`, `CATEGORY_FEATURED_COVER_SIZES`: the card paints the cover with `object-fit: contain` inside a 16:10 box (16:9 up to 680px), so the painted width — 123–149px on a phone, 146px at 768, 235px once the grid caps at 1180px — is what `sizes` states, not the box width. The first featured card's cover is the landing's largest contentful paint, so it alone is `loading="eager"` (`coverImageMarkup(post, sizes, { loading: 'eager' })`; every other cover, including the second card and the homepage cards, keeps the lazy default) — lazy, the browser only requested it after all seven stylesheets had arrived and laid out. The box, the contain fit and the card geometry are unchanged. `node scripts/build-cover-thumbnails.mjs` regenerates missing or stale thumbnails with the same Chrome-canvas WebP 0.9 encoding the covers use and brings the `coverThumbnail` records into line with the files on disk, rebuilding `posts.js` and the search index when they change.
- the existing report archive, URL category filtering, and report-date sorting
- a paged archive: 20 rows render at a time behind a `더 보기` / `Show more` control that
  names how many remain. Changing category, year, month or tag, resetting the filters, or
  navigating back restarts the window
- a calendar view for `daily` and `weekly`, plus year, month and tag filters
- topic tags from `data/tags.json`, rendered in the reader's language
- reading time per report, computed at publish time
- a one-column archive list (the five-category index beside it was removed on 2026-12-27; the front page's own category index replaces it)

## Market glossary (value-up plan C)

`/basics/glossary/` and `/en/basics/glossary/` gather the terms the reports already explain in their tooltips.

**Markups read.** `span.term > span.tip` and `button.term[data-tip]`.

**Where the terms live.**
- `functions/_glossary.js` extracts each report's terms (`extractGlossaryTerms`) and keeps them on its search index entry as `glossaryTerms`.
- The publisher, the post manager (when the HTML is replaced) and `scripts/build-search-index.mjs` all set that field.
- `searchIndexArtifacts` writes `data/glossary.json` (one report per line) beside the other index files, so publishing, replacing or deleting a report updates the glossary with no extra step or request.

**The page.**
- The static pages (`basics/glossary/index.html`, `en/basics/glossary/index.html`) are filled at request time by `functions/{,en/}basics/[[path]].js` from `data/posts.json` and `data/glossary.json`.
- If either file cannot be read, the static page goes out with its own short note.
- `/basics/` and everything else under it is untouched.

**Choosing a definition.**
1. A Market Basics episode's tooltip.
2. Otherwise, the most repeated tooltip that names no particular day, used in at least two reports.
3. Otherwise the term is left out.

Spellings that differ only by case merge. Each term links to up to three reports, Market Basics first, then newest.

**Links and checks.** The `/basics/` landing links to the page; the sitemap lists it KO/EN; `locale.js` switches language in place. `tests/glossary.test.mjs` requires every search index entry's terms to match its report HTML. Report HTML is only read.

## Search

A global dialog on every public shell. Every report body is indexed in full, deliberately:
a keyword deep inside a long report must stay findable, so `bodyText` is never truncated.
That makes the combined index roughly 4.3MB (135 reports), so it is published in tiers by
`functions/api/_search-index.js`:

- `data/search-index-meta.js` (~53KB, ~11KB gzip) — only the fields the search dialog reads
  (`SEARCH_META_FIELDS`: id, lang, category, title, subtitle, date, summary, tags,
  readingMinutes, url). Loaded when the dialog opens and enough to answer title, tag and
  summary queries immediately.
- `data/search-index-body-ko.js` / `-en.js` (~2.2MB / ~2.0MB raw) — report bodies, one shard
  per locale. Requested by the first non-empty query or tag chip, never by opening the dialog,
  and at most once per page (a failed load is not retried; metadata search keeps working).
  When a shard lands the search re-runs with the input's value at that moment, and only while
  the dialog is open, so body-only matches join then. A reader never downloads the other
  locale's bodies.
- `data/search-index.json` — the canonical full artifact, including `typeLabel`,
  `registeredAt`, `coverImage` and every `bodyText`. Read back from Git by the publisher and
  the post manager as the input they rebuild the index from, never shipped to the browser.

`scripts/build-search-index.mjs`, `functions/api/publish.js` and `functions/api/manage.js`
all emit that set through the shared serializer, so the three writers cannot drift apart.

**Chunked body index (2026-12-17).** The body file made the first typed query download
~2.5MB. Cloudflare Pages now runs `node scripts/build-search-shards.mjs || true` as its build
command, which writes `data/search-shards/` (not committed, `.gitignore`d) from
`data/search-index.json` for each deployment (`scripts/search-shards.mjs`):

- `manifest-<lang>.js` — report ids, glossary entries and publication dates, plus the
  metadata revision (~33KB gzip). Requested by the first non-empty query.
- `v/<lang>/<revision>/s/<bucket>.js` — 512 slices of the term index. Each holds every
  suffix of every lowercased whitespace token whose first two characters hash to that
  bucket, with the reports that contain it, and a per-character table for one-character
  words. A query word needs one slice (median ~6KB gzip); "the body contains w" is exactly
  "a stored suffix starts with w", so results are the same as `body.includes(word)`.
- `v/<lang>/<revision>/b/<doc>.js` — one report body, requested only to show a body-only
  match's snippet: the first eight at once, eight more as the list is scrolled to its end.
  Until it lands the result shows its summary.

The slices are immutable (long cache, revision in the path) and skip Pages Functions
(`_routes.json`), so a search adds no Function invocation, D1 read or Worker CPU. A
manifest that is missing or names another revision than the metadata makes the dialog use
the body file above, which the publisher still writes. The build script never fails the
build. `tests/search-shards.test.mjs` holds both paths to identical results.
Scoring weights title over tags over summary over body. If the index cannot be fetched the
dialog falls back to the post data already on the page.

## Report publishing flow

Admin page: `/admin/`

1. User drops a standalone HTML report into the admin page.
2. `assets/admin.js` reads the file locally and attempts to infer category, report date, title, subtitle, description, summary and (Daily only) the TODAY one-liner, each only from a place the report marks as that field and each shown with its source beside the field (`docs/DAILY_REPORT_METADATA.md`). The description is the report's own `meta[name="description"]` or blank — never a category sentence: those are listed once in `assets/report-metadata.js`, which the admin page loads and `/api/publish` / `/api/manage` import, so the server refuses to store one whichever client sent it. Report-date detection accepts explicit metadata, year-first numeric dates, and natural English dates such as `August 4, 2026`; an unrecognized date remains blank for manual confirmation instead of defaulting silently to the current day. The five report categories remain visible as keyboard-accessible radio chips; automatic detection selects an initial value and the administrator can override it before publishing.
   The report date is read in this order: `meta[name="report-date"]`, `article:published_time` / JSON-LD `datePublished`, a date in the file name (`20261104_…` or `2026-11-04_…`), a byline (`발행 2026.11.04`, `Published Nov. 4, 2026`), then the first date in the title or the opening HTML. A date later than tomorrow is never taken (NO.25 was once read as 2027-01-03, a date its description quotes); with nothing else the field stays empty for the administrator.
   Before publishing, the page fetches `/admin/` and compares its `admin.js?v=` stamp with the one this tab loaded; if they differ the publish stops and asks for a reload, because a tab left open across a deploy reads titles and dates with its old code (the 11-03 K-beauty title was published that way, rows run together). A page that cannot be read or names no stamp does not block.
3. The administrator chooses Korean (default) or English and may optionally connect an opposite-language post as its translation pair. The list comes from `/data/posts.js` when the page opens and is read again from `/data/posts.json` whenever a report is chosen, so a report published since (in this tab or another) can be paired; an empty or failed answer keeps the list the page has. A pair holds one post per language (#126): a report that already has its partner in the language being published is listed as `이미 English 짝 있음` (or `한국어`) and cannot be chosen, and `/api/publish` rejects such a pair (`PAIR_LANGUAGE_TAKEN`, naming the post already there). On 2026-11-11 the 11-11 EN Daily was paired with the 11-10 KO Daily that way and took its date (fixed in #209). Selecting a pair copies its `reportDate` into the form. Both the browser and `/api/publish` reject a paired submission whose date differs from its counterpart. A pair also carries one tag list in one order (the Verification Gate compares them exactly): `/api/publish` stores the pair's tags in the pair's order when the submitted set matches and rejects a different set (`PAIR_TAG_MISMATCH`), and a tag edit in `/api/manage` is applied to the other-language post in the same commit (`translationPartners`, `pairAlignedTags` in `functions/_tags.js`).
4. Title extraction prefers report metadata/HTML content such as `meta[name="report-title"]`, the cover title (`.cv-h1`, the Daily cover's `.dcv-h1`, `.cv-title`, `.cover-title`), `h1`, generic title class, and finally document title/file name. A cover that sets its title on two rows (a `<br>`, or a child its stylesheet makes a block: the `COVER_ROWS` list) is read with the rows apart; styling inside a word is left as it reads.
5. An optional cover can be reviewed locally with the homepage's actual `cover` / `center top` crop at PC 1280, mobile 430, and mobile 360 before publishing. The preview uses a temporary browser object URL and does not upload the image. The admin can also generate a 900×1350 cover once at publish time from the uploaded HTML. The publish screen (`assets/cover-generator.js`) and `/api/generate-cover` decide in the same order: `<meta name="report-cover-mode" content="first-screen">` (a report without a cover of its own, e.g. the Daily from 2026-11-11) captures the top 480×720 of the page at deviceScaleFactor 2 and fills 900×1350 edge to edge with no padding band; then `report-cover-selector` metadata; then conservative first-page heuristics. A restrained Canvas template stands in only when nothing can be captured or the capture fails, and the publish screen then says, in the warning colour, what was tried and why (error code, HTTP status, Cloudflare status, time limit); authentication and configuration errors still fail without a template. Browser Rendering calls time out at 40 s. A `.cv` that also holds the opening text (`.cv` → `.cv-in` → `.cv-low`, Insight NO.56 on 2026-12-04) is captured by its cover part `.cv-in` only, at a 680 px viewport, stretched to at least 2:3. A successful capture whose height-to-width ratio is more than 15% away from 2:3 is flagged on the publish screen in the warning colour. See `docs/DAILY_REPORT_METADATA.md`. The generated file enters the same preview/upload path as a manual cover, which remains available.
6. User can review/edit the extracted publishing metadata before publishing (the one-liner is read-only there; `/admin/manage/` edits it after publishing). The search title (Research / Note / Basics only) is read from the report's `<title>` minus the brand, series label and any date after them (kept even when that leaves just the headline), and switched off for Daily and Weekly. An optional share image (1200×630) can be chosen instead of the card composed from the cover: `SHARE_CARD.prepareShareImage` keeps a 1200×630 JPEG byte for byte and draws anything else to fill the card, and the form names the file the report's own `og:image` points to so the editor can pick the same one. `summary` is an optional homepage hero teaser, separate from `description`; 2–3 sentences or about 90–140 characters is recommended.
7. `/api/publish` authenticates with `ADMIN_KEY` and uses `GITHUB_TOKEN` server-side. It accepts only `ko` or `en`; Korean reports keep `reports/`, while English reports are written under `reports/en/`.
8. An optional JPG/PNG/WebP cover image can be uploaded separately from the report HTML.
9. A single Git commit updates the report HTML, optional `covers/` asset, `data/posts.json`, and `data/posts.js`.
10. When a cover is uploaded, the admin browser also composes its 450px WebP thumbnail (`SHARE_CARD.renderCoverThumbnail`, beside the 1200×630 share card) and sends it as `coverThumbnail`; `/api/publish` commits it as `covers/<id>-450.webp`. `/api/manage` does the same on cover replacement and removes the thumbnail on cover removal and on post deletion, deleting only a thumbnail it has confirmed exists in the repository. A thumbnail that could not be composed is not fatal: the homepage cards then use the original cover.
10. Cloudflare Pages automatically deploys the new Git commit.
11. Admin UI polls `data/posts.json` until the new post appears, then stays on `/admin/` with a completion overlay. `다음 리포트 등록` reloads the current Admin URL so the latest post and translation-pair candidates are loaded into a fully reset form; the report and locale/category confirmation links open in new tabs. A polling timeout remains a successful publish state with the same actions and never redirects automatically.

The publisher and post manager read repository JSON through the Git blob API when a file is too large for the GitHub Contents API to return inline. This keeps the growing full-text search index publishable beyond the Contents API's 1MB inline-content limit. The blob is read raw (`Accept: application/vnd.github.raw+json`), and each search index file is serialized only when it is written (`searchIndexArtifactWriters` in `functions/api/_search-index.js`), so one copy is in memory at a time: on 2026-11-16, with the index at 10.9MB, base64 reads and all files serialized at once took a publish past the Worker memory limit (Cloudflare 1102, shown as "게시 실패 (503)"). The change roughly halved the publish's memory floor in a local run with Production data, and the written files are byte-identical.

They write the same way. Every file in a publish or an edit — the report HTML, `data/posts.json`, `data/posts.js` and the four search index artifacts — is created as its own Git blob first, and the tree names it by hash. A tree that inlined the contents instead grew with the archive: by 2026-09 a single publish request carried over 6MB before the report itself, and an edge between Cloudflare and GitHub refused it with an opaque `error code: 520` that reached the admin with no indication of which call had failed. Requests that Git addresses by content hash — blobs, trees, commits — are retried on such a failure; a branch reference update is not, because moving it twice is not the same as moving it once. A GitHub error now records the endpoint and status alongside whatever the upstream said.

The publishing UI now warns before the final confirmation when no optional homepage cover is selected. Publishing without a cover remains supported and uses the homepage fallback cover.
Publish failures remain visible without clearing the selected report or metadata. An invalid administrator key is identified explicitly, marked on the key field, and can be corrected before retrying.

## Existing post management

Admin page: `/admin/manage/`

The management page extends the existing static admin and GitHub-backed publishing architecture without introducing a CMS or database:

- loads and sorts the canonical `data/posts.json` list, with title/URL search and category filters;
- displays each post's language, treating legacy missing `lang` as Korean, and shows but does not edit `translationGroup`;
- edits category, report date, title, search title (Research / Note / Basics; cleared when a post becomes Daily or Weekly), subtitle, description, and optional homepage summary while preserving post ID, public URL, registration fields, and legacy-import state;
- keeps, replaces (a chosen 1200×630 image), or — for a chosen image only — returns to the automatic share card; a chosen image is marked `shareCardSource: "custom"` and is left alone when the cover is replaced or removed;
- optionally replaces standalone report HTML at its existing `reports/` path;
- keeps, replaces, or removes the optional homepage cover with the same PC/mobile crop preview used by the homepage;
- requires a confirmation prompt plus exact-title entry before deletion;
- uses authenticated `/api/manage` updates that create one Git commit for synchronized metadata and any report/cover changes;
- checks the exact `main` SHA again before updating the ref and returns a conflict instead of force-pushing when the repository changes;
- refuses to delete report or cover paths outside the managed `reports/` and `covers/` directories.
- keeps the editor unchanged after a successful mutation, shows a centered completion overlay, and polls the Production `data/posts.json` plus any updated cover until Cloudflare reflects the commit;
- redirects to the homepage after confirmed deployment, while allowing the administrator to cancel the redirect and reload the latest management list.

Cloudflare Preview hosts disable actual update/delete actions in the client. In Phase 1A Compatibility Mode, `/api/manage` accepts authenticated mutations on `admin.snowshagal.com` and the legacy `snowshagal.com` path only when the explicit `Origin` exactly matches that approved host. Preview validation must use list, form, sandboxed local HTML/cover preview, and mocked API tests only.

## Admin Web Analytics

Admin page: `/admin/analytics/`

The lightweight analytics dashboard reuses the existing `ADMIN_KEY` and `mrs-admin-key` session storage convention. Its authenticated `/api/analytics` Pages Function reads the account-scoped Cloudflare Web Analytics `rumPageloadEventsAdaptiveGroups` dataset through GraphQL and sends only aggregate results to the browser. The Function discovers and validates the current GraphQL schema before building its query, uses the site tag to isolate `snowshagal.com`, applies a timeout, and returns private/no-store responses.

The UI offers today, 7-day, and 28-day views for Visits, Page views, trend, top paths, referers, connection-location countries, device types, browsers, and operating systems. An empty dataset is a successful empty state; configuration, schema, timeout, and upstream failures remain visible errors rather than fake zeroes. Country copy explicitly describes connection location, not nationality.

### Engagement Analytics

The local Phase 2C candidate starts measured scroll at zero and records movement following scroll input. Back-forward cache restoration continues the same page-load session. The verification report records the measurement transition and the limits of bot classification. [Phase 2C verification](SEO_REMEDIATION_PHASE_2C.md)

The same `/admin/analytics/` page also contains an independent `읽기 행동 / Engagement` section. `/assets/engagement.js` creates one temporary UUID per public page load, counts only foreground active time, retains the maximum scroll depth, and sends changed values at roughly 30-second intervals plus a final background/page-hide update. `functions/_middleware.js` injects the deferred tracker into successful public HTML only when the request hostname is exactly `snowshagal.com`; Preview hosts and `/admin/*`, `/api/*`, and `/cdn-cgi/*` are never tracked.

`POST /api/engagement` validates and UPSERTs one row per page-load session into `engagement_sessions`. `GET /api/engagement-stats?days=1|7|28` reuses `ADMIN_KEY`, returns private/no-store aggregates, and maps report paths to titles using `data/posts.json` where possible. Reading sessions are tracker page loads, not people or Cloudflare Visits. The dashboard reports average and median active time, average maximum scroll, reading/scroll thresholds, and page/country breakdowns. Collection starts only after Production deployment; no historical backfill is inferred.

The tracker stores no IP address, cookie, name, email, login data, fingerprint, advertising ID, persistent visitor ID, or cross-site identifier. Country is supplied only by the server-side `request.cf.country` connection location (or `XX`), and does not represent nationality.

## OpenDART Disclosure Monitor & MARKET Public Feed (PR #79)

Admin page: `/admin/disclosures/`
Public feed: `/market/` and `/en/market/` (Section 11) via `GET /api/disclosures/feed`

The disclosure architecture is cleanly decoupled across collection, curation, public display, and AI explanation layers:

- **Admin Collection & Curation**:
  - `functions/api/disclosures/_source.js`: OpenDART adapter collecting all daily market disclosures (`Y, K`) safely bounded by page caps and daily request quotas.
  - `functions/api/disclosures/watchlist.js` & `disclosure_watchlist` table: Dynamic watchlist management (pre-seeded with 30 core Korean market leaders) editable in admin without redeployment.
  - `functions/api/disclosures/publish.js`: Manual toggle to publish any disclosure to MARKET (`manual`) or unpublish (`admin_only`).
  - Auto-publish rule: Filings with `is_watchlist = 1` AND `rule_score >= 7` (High/Critical) AND `rcept_dt === KST today` (Date Guard) are automatically published (`publish_status = 'auto'`) to the public MARKET feed; past lookback filings, catch-up and backfill dates, and routine filings (`score < 7`) remain `admin_only`. The only exception is the machine's scheduled run (`x-disclosure-sync-key` and `scheduled: true`): its "today" is the 16:05 KST schedule slot date the server computes from its own clock (`scheduledSyncDate`), so a run GitHub starts after midnight still publishes its own day. A request can never choose that date.
- **Public MARKET Feed**:
  - `functions/api/disclosures/feed.js`: Public, fast-loading, cache-controlled (`Cache-Control: public, max-age=30, s-maxage=60`) endpoint serving only published items with a minimal whitelisted DTO (`rceptNo`, `priority`, `fact`, `ai`). Operational fields are strictly withheld.
  - `assets/market-close.js` & `assets/market-close.css`: Renders Section 11 `DISCLOSURE · 오늘의 주요 공시` with separate Fact Box (official DART metadata, title, date, correction badge) and AI Insight Box (`해설 보기 ▾`), expandable list, and responsive layout down to 360px without horizontal overflow.
- **Reader-Facing AI Explanation Layer**:
  - `functions/api/disclosures/_llm.js`: Gemini 3.5 Flash-Lite structured output providing reader-facing explanation (`summary`, `what_it_means`, `watch_points`, `impact`, `importance`, `limitation`). Metadataless number generation (`key_figures`) is omitted to ensure zero hallucination risk. Decoupled from internal report preparation.
  - Failure Isolation: AI or location errors log cleanly as `ai_status = 'error'` and never crash OpenDART sync, D1 storage, or public feed rendering.


Important date semantics:

- `reportDate`: date the report itself belongs to / was authored or issued.
- `registeredDate`, `registeredAt`: date/time the report was added to the website.
- Archive sorting uses `reportDate` first, then registration time as a tiebreaker.

## Report rendering and shared shell

Files under `reports/` are standalone HTML documents that may contain their own CSS, JavaScript, interactions, embedded images, tooltips, fold/unfold behavior, and animations.

`functions/_middleware.js` intercepts HTML responses under `/reports/` and injects `/assets/report-shell.js`. It also writes the top bar's 52 px spacer (`REPORT_NAV_SPACER`, `#mrs-nav-spacer`) as the first child of `<body>` in the first HTML, and the shell reuses that node (2026-11-24). Before this the shell created the spacer when it ran at the end of the body, so a visitor without the script cached saw the report paint and then drop 52 px: Cloudflare Web Analytics recorded CLS 0.11–1.33 on report pages from that drop. Keep the spacer height equal to `BAR_H` in `report-shell.js`.

Large inline images (2026-11-26, `functions/_report-images.js`). Uploaded reports carried their pictures as base64 `data:` URIs: 74% of all report bytes, up to 2.8 MB per file. The middleware now moves each `<img>` whose base64 is at least 150,000 characters (about 110 KB; 220 images in 183 of 365 reports) to `/report-img/<hash>.<ext>?r=<report path>`, in both the HTMLRewriter path and the string fallback. `functions/report-img/[file].js` finds that image again in the report file by its SHA-256 prefix, and serves the bytes with `public, max-age=31536000, immutable` (and the edge cache). The report files stay as uploaded. Smaller images stay inline: on Note 13 a few-hundred-KB report with its cover inside painted sooner than with a separate request. Hints never override the report: `decoding="async"`; `fetchpriority="high"` on the document's first `<img>`; `loading="lazy"` from the fourth moved image; the intrinsic ratio as `--mrs-ar`, applied by a zero-specificity `:where()` rule in the head, because an inline `aspect-ratio` changed image heights in Research NO.10 on phones. Measured on a slow-4G, 4×-CPU phone profile: 08-24 Daily first paint 3.9 s → 0.7 s, LCP 3.9 → 3.6 s; Research NO.10 parsed to the end in 3.6 s instead of 15.3 s; layouts identical to Production at 390 and 1280 px.

The middleware also stops a report's Google Fonts stylesheet from holding back the first paint (2026-11-25). Each `<link rel="stylesheet">` to `fonts.googleapis.com/css` or `/css2` becomes `rel="preload" as="style"`, which turns itself into the stylesheet on load. A `<noscript>` copy follows it. A link with its own `media` or `disabled` attribute is left alone. Both the HTMLRewriter path and the string fallback do this (`isGoogleFontsStylesheet`, `deferFontStylesheets`).

Why: 86 reports link Korean families. Their css2 response is about 90 KB gzipped (about 420 KB, 670 `@font-face` rules). With a slow-4G, 4×-CPU phone profile, a page stayed blank about a second while it downloaded.

Measured on the Preview against Production, same profile:
- Note 13 KO: first paint 2.2–2.4 s → 0.3 s, LCP → 1.1 s.
- Safe Haven Insight: LCP 2.2–2.4 s → 1.6 s.
- CLS unchanged on mobile; desktop Note 13 rose from 0 to 0.006.

The URLs already ask for `display=swap`, so the text started in the fallback font before this change too.

The same middleware injects canonical `snowshagal.com` metadata into published report responses and marks non-Production hosts `noindex, nofollow` by response header. It generates the report `<title>` from the real report date, category, and editorial title, or from the post's stored search title (see above). The report's own `<title>`, description, Open Graph, X and `application/ld+json` blocks are removed so each appears exactly once: the site's JSON-LD (Article + BreadcrumbList) is the only structured data on a report page. The description is `reportDescription()` (see the report `<title>` / description rules above): the uploaded file's own words when it has them, else Market Close facts for a Daily or Weekly that has them, otherwise the editorial blurb as written, otherwise the factual date · category · title line; meta, Open Graph, X and JSON-LD all carry that one text, and whatever pieces exist are used so it is never empty. It adds `hreflang` only when both sides of an explicit `translationGroup` exist, so untranslated reports never point to invented English pages. English pages also carry `<meta http-equiv="content-language" content="en-us">`, which Bing weighs above `hreflang`: `reportSeoTags()` writes it on English reports, and the static `/en/` pages hold it in their own head (the `/en/market/` date pages inherit it from the shell).

Since 2026-11-17 the middleware also reads metas from the uploaded file's own `<head>` as it streams (HTMLRewriter handlers; `reportHeadMeta()` on the string path), and writes the site's head tags at `</head>`, after them:
- `report-seo-title` becomes the `<title>` exactly as written (it already ends in ` | Snowshagal`; nothing is added). Any category.
- The meta, Open Graph, X and JSON-LD description is the first of these that is present and not blank (owner decision 2026-12-23, KO and EN, every category):
  1. `report-seo-description`, as written;
  2. `description`, as written. A category default sentence (`assets/report-metadata.js`) does not count;
  3. the opening of `report-summary`, cut at 180 characters;
  4. the site's own text: Market Close numbers, the stored blurb, or the factual line.
- 1 and 2 are never cut. They are read from the file at request time, so a report whose file has them does not show a `description` edited in `/admin/manage/`; change the file instead. The stored value still feeds cards, search and the Atom feed.
- `report-takeaway`, when none of the first three exists, opens a Daily or Weekly description, with the Market Close numbers after it.
- og:title, twitter:title and the JSON-LD headline stay the H1. Uploads with none of these metas render as before.

JSON-LD `datePublished` is the upload time in Korean time (`2026-11-18T16:42:05+09:00`) when `registeredAt` falls within three days of the report date and the post is not a legacy import; otherwise it stays the plain report date. `dateModified` is the last `/admin/manage/` save (`updatedAt`) when later, else the same as `datePublished`. A report uploaded again is a new upload, so both move with it. The head repeats them as `article:published_time` / `article:modified_time` (any `article:published_time` the upload carried is dropped), because Daum otherwise dated pages from the first date-like text in the body, such as a 2006 Fed decision quoted in a note.

For the homepage and category landings, the middleware reads the current `data/posts.json` asset and places real report `<a href>` elements in the HTML response before client JavaScript runs. `assets/site.js` and `assets/category-landing.js` then render the interactive views from `data/posts.js`, preserving search, filters, list/calendar modes, and category browsing without duplicating post data. Static KO/EN category shells keep self-canonicals, while locale alternates, navigation exposure and sitemap inclusion are generated only for populated locale categories. The data-driven `/sitemap.xml` lists eligible locale/category pages and current published reports. `/robots.txt` allows public crawling and excludes administrator/API routes.

The repository root also contains a non-indexable `404.html`. Its presence disables Cloudflare Pages' homepage SPA fallback for unknown paths, so missing public and report URLs return HTTP 404. The shared middleware preserves redirects and error statuses without injecting the report shell or report SEO metadata. The canonical public report URL is extensionless (`/reports/<path>`); canonical, hreflang, sitemap, JSON-LD and every internal link use it, and an existing report's `/reports/<path>.html` answers one `301` to it with the query string preserved (`legacyReportHtmlRedirect` in `functions/_middleware.js`). A report whose file is renamed after publishing is listed in `RENAMED_REPORTS` in the same file, so its old address (with or without `.html`) answers one `301` to the new one; the first entry is Market Basics 14 KO, renamed from its Hangul file name to `reports/basics-14-subsidiary-ipo.html` (2026-11-03). `data/posts.json` keeps the raw `.html` file path for publishing and file operations. A report page's final `<html lang>` is its matched post's `lang` (the URL decides only when no post matches), set by the middleware so an uploaded file written with the wrong `lang` is served correctly without editing it.

`assets/report-shell.js` currently provides:

- a share section between the report body and the comments
- fixed shared navigation bar
- active category state
- guest comment UI
- Korean/English common navigation and comment copy based on the report locale
- a KO/EN report switch that opens the matching `translationGroup` report when present and otherwise falls back to the target-language homepage
- Shadow DOM isolation to reduce style collision with report HTML

The share section shares one canonical URL, never the address bar. A coarse pointer with no
hover gets `navigator.share` and the operating system sheet, which is how Instagram,
KakaoTalk and other apps are reached; everything else gets a popover with Copy Link, X,
Facebook and LinkedIn. The routing decision reads `matchMedia`, never a user agent. No
Instagram deep link and no Kakao SDK or app key exist in the codebase. Cancelling a share
is not reported as a failure, and copy falls back from the async clipboard to `execCommand`
and finally to a selectable field holding the URL.

The shared navigation is fixed at the top and inserts spacing so it does not cover the original report. Public links are `데일리 / 위클리 / 리서치 / 투자 인사이트 / 시장 입문 / 소개`.

## Icons, social cards and report metadata

`favicon.ico` (16/32/48), `favicon-32x32.png`, `apple-touch-icon.png` and `site.webmanifest`
are generated from the existing owl artwork on the brand ivory ground. Browsers request
`/favicon.ico` from the origin root when a document declares no icon, which already covers
uploaded reports; the shared middleware also appends the full set to report heads, so no
report HTML is edited. The manifest declares `display: browser` and there is no service
worker — this is not a PWA.

Two 1200x630 JPEGs live in `assets/social/`: `snowshagal-home.jpg` for the homepages, About
and every report, and `market-close-share.jpg` for the Market Close pages. Market keeps its
PNG/WebP hero on screen and points crawlers only at the share JPEG, so on-screen art and
crawler art are separate.

Report covers are 900x1350 portrait, and a 1.91:1 unfurl keeps only the middle third of
them — measured on five representative covers, four lost their title outright. So
`og:image` and `twitter:image` (`summary_large_image`) carry one 1200x630 landscape card per
report, stored at `covers/share/<id>.jpg` and trusted only at that path (`reportCardPath`):
either composed in the admin browser from the cover, or a finished image the editor chose
(`shareCardSource: "custom"`, checked server-side as a 1200x630 JPEG by
`functions/_share-image.js`). Without one the brand card is used. An image path written in the
report HTML's own `og:image` is never served; the editor uploads that file in the admin form
instead. No X handle is claimed: `twitter:site` and `twitter:creator` are omitted rather than
guessed.

## Comments feature

Status: complete and validated in production on desktop and mobile.

Relevant files:

- `assets/report-shell.js` — guest comment UI
- `functions/api/comments.js` — GET/POST/DELETE API
- `db/schema.sql` — schema reference

Current behavior:

- no membership required
- nickname + comment + deletion password
- comment body is inserted with `textContent`, not raw HTML
- deletion password is salted and hashed using PBKDF2/SHA-256 with 100,000 iterations before storage
- `password_hash` stores the algorithm and iteration count as `pbkdf2-sha256$<iterations>$<hash>` so future KDF changes do not invalidate existing comments
- soft delete via `deleted_at`
- same-origin check for write/delete requests
- honeypot field for simple bot filtering
- per-IP-hash rate limit: 5 comments / 10 minutes
- API auto-creates the D1 table/indexes on first use if they do not exist
- if an incompatible pre-release `comments` table exists, the API preserves it as `comments_legacy_v1` before creating the current schema
- mobile: comment composer is collapsed by default and opened with `댓글 쓰기`
- desktop: composer is visible by default

Production validation completed on 2026-08-10:

- desktop comment creation succeeded and persisted after refresh
- wrong deletion passwords were rejected and the correct password deleted the comment
- mobile comment creation and deletion succeeded
- report layouts remained stable on both mobile and desktop

## V1 baseline polish

Status: complete and deployed to production on 2026-08-10.

The v1 polish pass confirmed and stabilized:

- synchronized light/dark theme state, controls, and browser theme color on the homepage and admin page
- site-controlled dark mode for the shared report navigation and comments without recoloring original report content
- WCAG AA-oriented light-mode text contrast for common site UI
- visible keyboard focus treatment and accessible selected/current category semantics
- explicit accessible names for guest comment fields
- responsive layouts at 360px, 430px, and 1280px, including horizontal overflow and fixed/sticky UI checks
- representative daily, weekly, and research report layouts with their original HTML unchanged

The current v1 baseline is now in normal operation. There is no predetermined next feature; the next task should be chosen only when actual production use reveals a concrete inconvenience, defect, or maintenance need.

## Key files

- `index.html` — homepage shell and category/search markup
- `about/index.html` / `en/about/index.html` — indexable About pages with introduction and contact
- `assets/site.css` — main site visual styles
- `assets/home-v2.css` — Snowshagal hero, responsive artwork, latest-card, and archive layout
- `assets/category-state.css` — category state styles
- `assets/site.js` — homepage category filtering, TODAY strip, paged archive, calendar, search dialog, theme/menu behavior
- `assets/category-landing.js` / `assets/category-landing.css` — shared KO/EN category archive rendering and presentation
- `assets/locale.js` — shared locale copy, legacy-language normalization, filtering, URL, and translation-pair helpers, and `editorialBlurb()` (summary → description → none), the card/preview copy rule shared by the server renderers and the page scripts
- `assets/language.css` — restrained desktop/mobile language selector styling
- `en/index.html` — English homepage shell
- `market/index.html` / `en/market/index.html` — Market Close pages
- `functions/_market-date-page.js` (+ `functions/market/[[path]].js`, `functions/en/market/[[path]].js`) — server-rendered Market Close session pages and the session archive
- `assets/market-close.js` / `assets/market-close.css` — Market Close rendering
- `functions/api/market/latest.js` / `publish.js` / `_shared.js` — D1-backed Market Close read, authenticated publish, shared validation
- `functions/api/market/_freshness.js` — KRX/NYSE calendars, source-date and Production freshness rules
- `scripts/check-market-freshness.mjs` / `.github/workflows/market-freshness-alert.yml` — read-only scheduled MARKET health alert
- `contracts/market_close/` — Market Close JSON Schema, example payload and data contract
- `admin/market/index.html` / `assets/admin-market.js` — Market Close upload UI
- `admin/market/announcements/index.html` / `assets/admin-announcements.js` / `assets/admin-announcements.css` — session-authenticated operational notice CRUD UI
- `admin/market/blog/index.html` / `assets/admin-market-blog.js` / `assets/admin-market-blog.css` — blog copy screen: a session's title, body, tags and card image to paste
- `functions/_market-share-text.js` / `functions/api/market/share.js` — the session as a plain-text Korean post, and its read-only API
- `functions/_market-telegram.js` / `functions/api/admin/market-telegram.js` / `migrations/comments/0005_market_close_posts.sql` — the session's Telegram channel post (once per session), its admin state/post API and its table
- `functions/api/admin/announcements.js` / `functions/api/announcements.js` / `functions/_announcements.js` — admin CRUD, public active-window projection, validation and status calculation
- `migrations/comments/0001_admin_announcements.sql` — idempotent `COMMENTS_DB` announcement migration
- `migrations/comments/0002_market_global_latest.sql` — idempotent Global Latest table (`market_global_latest`)
- `functions/api/market/global/` — Global Latest contract validation, publish and read endpoints
- `migrations/comments/0003_market_domestic_rates.sql` — idempotent Domestic Rates table (`market_domestic_rates`)
- `functions/api/market/rates/` — Domestic Rates (KOFIA yields) contract validation, publish and read endpoints, page loaders
- `contracts/domestic_rates/` — Domestic Rates JSON Schema, example and contract
- `migrations/comments/0006_market_funds.sql` — idempotent Market Funds table (`market_funds`)
- `functions/api/market/funds/` — Market Funds (KOFIA FreeSIS deposits, margin loans, forced selling) contract validation, publish and read endpoints, page loaders
- `contracts/market_funds/` — Market Funds JSON Schema, example and contract
- `data/market-summary.js` — fallback data and editorial one-liner for the homepage TODAY strip
- `data/tags.json` / `data/tags.js` — canonical topic tag registry
  - **Groups.** Every tag sits in one of five groups, which only the admin tag picker shows: 시장 `market`, 업종 `sector`, 매크로·자산 `macro`, 기업·정책 `company-policy`, 국가·지역 `region`. Country and region names go in `region`.
  - **Group required.** The admin new-tag dialog has no preset group, so a group must be chosen. Before 2026-12-05 it defaulted to 시장, which put most custom tags there.
  - **Duplicate check.** Duplicate labels are checked with spacing ignored (`normalizeLabelKey`), so `시장입문` is the existing `시장 입문`. The check runs on the server, in the admin and in the gate.
  - **2026-12-05 cleanup.**
    - Merged `pharma-stocks` → `biotech-healthcare`, `data-center` → `cloud-datacenter` and `corporate-bond` → `credit-bonds`. The tag ids were replaced in the posts and search-index files.
    - Regrouped 15 custom tags and fixed several labels (공매 → 공매도, 래버리지 → 레버리지 and others).
  - **Tag ids and addresses.** A post stores tag ids, and the home archive's tag address is `?tag=<id>` (KO `/`, EN `/en/`). An id is made from the English label when the tag is created and does not follow a later label edit. There are no tag pages, so the sitemap, the feeds and the structured data carry no tag address.
  - **Renaming an id** (2026-12-29):
    1. Change the key in `data/tags.json`.
    2. Replace the id in the `tags` of `data/posts.json` and `data/search-index.json`.
    3. Write `data/posts.js`, `data/tags.js` (`generateTagsJs`) and the search index files (`searchIndexArtifacts`) from them. The metadata revision changes with the ids, so the files are not edited by hand.
    4. Add the old id to `RENAMED_TAG_IDS` in `assets/site.js`. An old address then opens the tag under its current id and shows the current id in the address bar. A tag created under the old id later takes that address back.
  - **2026-12-29 renames.** 배당: `allocation` / Allocation → `dividends` / Dividends (4 KO and 4 EN posts). 무상증자: `bonus-issue-of-shares` / Bonus issue of shares → `bonus-issues` / Bonus Issues (1 KO and 1 EN post). 블록딜 / Block Deals (`block-deals`, 기업·정책) was added when 시장 입문 41편 was published.
  - **2026-12-31 rename.** 반대매매: `margin-call` / Margin Call → `forced-sale` / Forced Sale (1 KO post, 시장 입문 2026-12-31).
- `scripts/build-search-index.mjs` — builds the search index and syncs reading time
- `scripts/backfill-report-metadata.mjs` / `scripts/backfill-report-metadata.manifest.json` — one-off historical metadata backfill (PR C, applied in Production): compare-and-swap against the owner-approved manifest, regenerated through the canonical build; a rerun is a no-op
- `functions/api/_search-index.js` — shared search index serializer used by the build script, publisher and manager
- `data/search-index.json` — canonical full index; `data/search-index-meta.js` and `data/search-index-body-{ko,en}.js` are the browser tiers
- `data/posts.json` — canonical post metadata used by publishing flow and deployment checks
- `data/posts.js` — browser-consumable post data
- `admin/index.html` — report publishing admin UI
- `assets/admin.js` — local HTML parsing, client-only cover crop preview, publish flow, deployment polling
- `functions/api/publish.js` — authenticated server-side publisher using GitHub API
- `assets/report-metadata.js` — the closed list of category default sentences that `assets/admin.js`, `/api/publish` and `/api/manage` refuse to store as a description
- `admin/manage/index.html` — existing-post search, edit, cover/HTML replacement, and deletion UI
- `assets/admin-manage.js` / `assets/admin-manage.css` — post-management client flow and responsive presentation
- `functions/api/manage.js` — authenticated atomic update/delete commits with ref-conflict protection
- `admin/analytics/index.html` / `assets/admin-analytics.js` / `assets/admin-analytics.css` — authenticated lightweight Cloudflare Web Analytics dashboard
- `functions/api/analytics.js` — authenticated, schema-discovered GraphQL Analytics aggregation endpoint
- `assets/engagement.js` / `functions/api/engagement.js` / `functions/api/engagement-stats.js` — privacy-minimal Production-only reading-session tracker, D1 writer, and authenticated aggregate endpoint
- `functions/api/_engagement.js` — shared Engagement schema, validation, date-range, and aggregation helpers
- `functions/_feed.js` — Atom 1.0 feed document, dates, XML sanitizer, response and the one discovery `<link>` helper
- `functions/rss.xml.js` / `functions/en/rss.xml.js` — the KO/EN feed routes
- `scripts/static-public-pages.mjs` — the hand-written public page list shared by the footer and feed-link sync scripts
- `scripts/sync-static-feed-links.mjs` — idempotent feed discovery `<link>` stamp for the hand-written public pages
- `functions/_author-box.js` — the author box (`작성` / `Written by`) the middleware puts right after every published report's body, KO and EN. All of its wording and CSS live in this file; the report count is read from the post list per request. It makes no claim of a team, experts or credentials, because `/about/` says one editor writes the site. The Article JSON-LD `author.url` points at the same About page.
- `functions/_footer.js` — canonical single source of truth for global editorial footer markup (`siteFooter`) and scoped report CSS (`footerCss`)
- `functions/_middleware.js` — injects crawlable homepage/category report links, the shared report shell, global editorial footer and CSS, favicon set and report SEO, and marks non-Production hosts noindex; repository internals that ship with the Pages output (`/docs/`, `/scripts/`, `/tests/`, `/.github/`, `/db/`, `/migrations/`, `AGENTS.md`, `README.md`, `.gitignore`) answer with the site 404 page (`isRepoInternalPath`; `/contracts/` stays public for the market schema)
- `functions/_seo.js` — canonical URLs, category metadata, report title/description, crawlable discovery markup, hreflang, sitemap, social constants, and footer re-exports
- `scripts/verify.mjs` — single official repository verification gate running all test suites, JS/MJS syntax validation, integrity invariants, and the repository-mode SEO integrity audit. Its `git diff --check` steps ignore whitespace inside `reports/` (uploaded originals are published as written), but conflict markers fail everywhere.
- `scripts/audit-seo.mjs` — corpus-wide SEO integrity audit (repository mode in `verify.mjs`; `--origin=` live mode for Preview/Production QA)
- `.github/workflows/verify.yml` — lightweight GitHub Actions CI running `node scripts/verify.mjs` and `git diff --check` on pull requests and main pushes
- `.github/workflows/deployment-smoke.yml` — waits for the exact main SHA's Cloudflare Pages success check before GET-only Production smoke
- `scripts/smoke-site.mjs` — shared Production/Preview deployed-site smoke engine using current post data; latest-report checks re-ask a 404 every 5 s within one shared 90 s propagation window
- `scripts/wait-for-cloudflare-deployment.mjs` — bounded GitHub check-run poller that prevents pre-deployment Production PASS
- `scripts/build-category-pages.mjs` — regenerates the ten static KO/EN category landing shells from shared metadata
- `scripts/sync-static-footers.mjs` — synchronizes canonical `siteFooter` markup across all static public HTML pages, rebuilds category pages and re-stamps feed discovery links
- `favicon.ico` / `favicon-32x32.png` / `apple-touch-icon.png` / `site.webmanifest` — icon set
- `assets/social/` — 1200x630 social cards
- `assets/report-shell.js` — isolated navigation, share section and comments UI for report pages
- `functions/api/comments.js` — D1-backed guest comment API
- `admin/disclosures/index.html` / `functions/api/disclosures/` — authenticated OpenDART disclosure monitor, deterministic triage, D1 storage and optional swappable LLM analysis
- `docs/DISCLOSURES.md` — provider, budget, failure, concurrency and activation contract for the disclosure monitor
- `covers/` — optional separately stored homepage cover assets created by the publisher
- `reports/` — uploaded standalone report HTML files

## Current constraints / deliberate non-features

- No paid membership or account system yet.
- No popular-post ranking or view counter.
- No automated Tistory cross-posting; Tistory can link back to the site.
- Market ticker is not currently a priority. Free/delayed data may be added later; paid market data is not required.
- `snowshagal.com` is the sole Production and SEO canonical origin; Pages Preview subdomains are development-only.
- No major framework migration planned unless the current architecture becomes a real blocker.
- Report bodies are indexed in full. Truncating `bodyText` to shrink the index would remove a
  working feature and is covered by a test.
- Share targets are Copy Link, X, Facebook and LinkedIn plus the operating system sheet. No
  Instagram deep link and no Kakao SDK, app key or custom scheme.
- Per-report social cards are not generated. Social Card v2 remains a candidate, not a plan.
- Existing Korean report URLs are not renamed; only future reports could take ASCII slugs.
- Feeds are Atom only. No email subscription, subscriber table or newsletter provider; the footer
  FOLLOW group carries RSS and nothing else until a real audience asks for more.

## Known operational principle

A UI change is not complete until both mobile and desktop are checked. The project previously exposed real regressions when a mobile-oriented shared navigation change rendered incorrectly on desktop, so this rule is mandatory rather than optional.
