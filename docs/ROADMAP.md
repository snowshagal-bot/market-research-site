# Roadmap

Updated: 2026-11-29

This roadmap records implementation order, completed capabilities, and operational priorities, not a promise to build every future idea. Keep the current site small and stable until real traffic, indexing, and operational needs justify added complexity.

## Current Stage & Next Action

The core site architecture, bilingual structure, SEO/clean URLs, category discovery, analytics, and publishing pipeline are fully implemented and running in Production. Admin Origin Isolation (Phase 1A) is enforced on `admin.snowshagal.com`.

### Next action

- **Home front page and menu (2026-12-27, PR #336 merged, Production)**. Mockup A is applied to the header, the phone bar and both homepages (see [PROJECT_STATE.md](PROJECT_STATE.md#home-front-page-2026-12-27) and [UI_RULES.md](UI_RULES.md)). Checked in Production in the built-in Chromium: the header is identical on 15 Korean pages at 1366px and 390px, with no horizontal overflow and no failed request. A follow-up fixed the English phone header, which was 80px instead of 56px at 400px and narrower because the English fold rule also applied to phones. The same follow-up removed a 4px horizontal overflow on the English home between 1100px and about 1120px, caused by the data band's longest names. Still open:
  A density pass followed on the owner's request (takeaway above the figures, the KRX close named once in the heading, no rules between rows, a text link to Market, four latest reports on PC, a number-only index, title before cover on phones, a full-width archive list). It is merged and in Production (2026-12-28, PR #340, which also carried #339: a move that rounds to zero shows no arrow). Checked in Production: both languages at seven widths from 360px to 1366px, with no horizontal overflow. The checks ran over a holiday weekend, when four of the five rows shared the KRX close; an ordinary trading evening, when USD/KRW, US 10Y and Gold each keep their own basis line, has not been looked at with real data.
  1. Owner review on a real phone and in Safari.
  2. Confirm the English tagline `Not stock picks. How to read the market.`
  3. Later stages, not started: moving the archive list to its own address, and splitting the 452 KB MaruBuri file by Unicode range if the home headline is slow to appear on phones.
- **Report description order (2026-12-23)**. The page description is now the first of the upload's `report-seo-description`, `description` and `report-summary`, then the site's own text (see [PROJECT_STATE.md](PROJECT_STATE.md)). It is computed per request, so published reports change with the deploy and no stored data is rewritten. Merging waits for the owner's review of the changed-report list. After the deploy, check basics 38 (KO, EN), basics 25 and data guide 09 in Production.
- **Worker CPU (2026-12-16)**. Large report images are served as static files from `report-images/` (see [DEPLOYMENT.md](DEPLOYMENT.md#large-report-images-and-worker-cpu)), `_routes.json` keeps image folders off Functions, and the sitemap is reused for an hour. Manual steps after the owner-approved Production deploy: watch the Pages Functions CPU chart and the daily CPU-limit emails; run `node scripts/extract-report-images.mjs` after publishing a report with large inline images. If the largest Research reports still exceed 10 ms, the next step is an edge cache of the finished report HTML. The D1 rows-read warning (2026-12-16, 75%) is not addressed here.
- **GA4 UTM attribution (2026-12-14)**. `functions/_ga4.js` now keeps only `utm_source` / `utm_medium` / `utm_campaign` / `utm_content` / `utm_term` in `page_location`. Manual step after the owner-approved Production deploy: run the UTM check in [`GA4.md`](GA4.md) (After deployment, step 3) and confirm `qa_test / qa` in GA4 Realtime.
- **Phase 4D**. The bilingual Asian Currency Comparison is in Production. The [H.10 Draft publication runner](H10_PUBLICATION.md) is prepared for separate approval and the first real scheduled run. Production merge and deployment still require owner review. [H.10 data contract](../contracts/asian_currency/ASIAN_CURRENCY_CONTRACT.md)
- **Phase 4B**. The bilingual KRW to USD Investment Return Calculator is in Production. The owner-approved editorial correction Verification Gate [#857](https://github.com/snowshagal-bot/market-research-site/actions/runs/46377233986) passed.

- **Phase 3E**. My Library is a browser-only feature delivered through the existing locale asset. Its storage contracts are covered by the Verification Gate and the standalone browser checks. Follow-ups remain the native iOS/Android checks, cover thumbnails, No.10's original contents rail and long-term Worker CPU/TTFB.
- **Phase 3D**. Content-type search, report reading controls and brand copy are running in Production. Each language's report-body search shard is about 2 MB in compressed transfer. Review search index scaling and smaller downloads under a separate approval.
- **Phase 3C**. Market and supporting data pages are running in Production.
- **Phase 3A and 3B**. Running in Production at `6b51b5982092caf11b976dee0ae0a125126b93e2`. Follow-up cover work includes responsive thumbnails, `srcset` and `sizes`, generation at publish or build time, and slow-network and Safari verification.
- **SEO Phase 2C SSR, crawling and engagement**. Deployed to Production at `a2ef3b7edc233d2c873a79b4826653e643c03af4`. See [the verification report](SEO_REMEDIATION_PHASE_2C.md).
- **SEO Phase 2B resource and server work**. Production deployed at `4fdd4a6cc8cd83c681d4331fbee4e8a0999191f0`. The scoped Browser TTL rule is `24e6e1cdd9254182b655ed16b7997b93`.
- **SEO Phase 2A internal links and locales**. Production deployed at `ced50a72b8c6f15fdaa4de1a14580613fa3bc9a9`. See [the local validation report](SEO_REMEDIATION_PHASE_2A.md).

- **USD/KRW: one definition across the site (기초 데이터 가이드 3편, 2026-11-27)**.
  3편 teaches that the Seoul FX market's 15:30 rate, the official 매매기준율 (Seoul Money Brokerage)
  and a bank's posted rate are three different numbers. The site's KRW pairs are Hana Bank's posted
  rate from its last round before 15:30 KST (Naver Finance).
  - **Plan B, done in code 2026-11-26:**
    - honest labels everywhere (하나은행 고시 / Hana Bank rate, never "15:30 매매기준율");
    - one move on every page (close − previous close, `normalizeKrwPairs`);
    - the home strip's live Yahoo quote only before that day's record, labeled 실시간(야후).
  - **Plan A, live in Production since 2026-11-26:** USD/KRW is ECOS 731Y003/0000003 「원/달러(종가 15:30)」, the figure the news and Bank of Korea statistics use.
    - **Done 2026-11-26** (owner "배포 진행해"):
      - publisher #25 merged (749da07); core `fcc15d6c` installed (backup `core.pre-fx-close-20261126.exe` = `1b236f7d`);
      - migration `0007` applied to Preview and Production;
      - website #277 merged (20d017b);
      - backfill of 67 sessions, 2026-08-20..11-26 (`--fx-close-backfill`);
      - task `시장지표-원달러1530` registered: weekdays from 16:00 KST, every 15 minutes for 3 hours.
    - **Production checks:**
      - 11-20 1,336.2, 11-23 1,345.9 (+9.70) and 11-24 1,342.4 match ECOS;
      - 10-06 reads −7.0 against 10-02, the previous session, not ECOS's holiday row;
      - home strip "15:30 기준가";
      - `/market/usdkrw/` lists ECOS days.
    - **Remaining:**
      - The ECOS release time is measured on 11-27; re-register the task with `-StartAt` if it is late.
      - A day reads 잠정 · 하나은행 고시 between the 16:05 KST record and the task's first run after ECOS publishes.
      - An ECOS revision older than the 5-session sync window needs a backfill. Remove the day from `data/fx_close/state.json` first, because backfill skips held days.
  - **Link (prepared 2026-11-26, merged once 3편 is live):** "이 숫자는 몇 시 값인가 → 환율 숫자 읽는 법" under `/market/usdkrw/`'s basis line, under the USD/KRW summary note and the FX board on TODAY and every session page (EN pages → the `_EN` edition). The address lives in `assets/locale.js` `usdkrwGuide`; the home strip has none (each strip card is itself a link).

- **Market Funds: KOFIA deposits, margin loans, forced selling (live in Production since 2026-11-25)**:
  investor deposits, margin loans (total, KOSPI, KOSDAQ), unpaid margin and forced selling of each
  KRX trading day from KOFIA FreeSIS, published by KOFIA a business day later. They are a dataset
  of their own (`contracts/market_funds/`, table `market_funds`), joined by date on `/market/`, the
  session pages and `/market/deposits/`, `margin-loans`, `forced-selling`.
  Done 2026-11-25:
  - migration `0006` (Preview, Production);
  - website #265 merged (6bf82ab) and publisher #22 merged (a0811b4);
  - core `43bf8144` installed, backup `core.pre-market-funds-20261125.exe` (`7c429e77`);
  - backfill: 219 days, 2026-01-02..2026-11-24;
  - Production checks: TODAY card "2026.11.24 기준", the session card, six history pages 200, six sitemap URLs.
  - Task `시장지표-증시자금` registered 2026-11-26.
    - KOFIA posted 11-25 on 11-26 between 14:50 and 15:10 KST, so the task runs weekdays 15:30–18:30 KST, every 30 minutes (`-StartAt 13:30` ICT).
    - Its first run published 11-25.
  Remaining:
  - The owner submits the six new URLs in GSC and Naver.

- **Domestic Rates: KOFIA yields (live in Production since 2026-11-22)**: KTB 3Y and 10Y,
  corporate AA- 3Y and CD 91-day, the KOFIA final quote yields of the 16:00 KST basis, as a
  dataset of their own (`contracts/domestic_rates/`, table `market_domestic_rates`), joined to the
  session by date on `/market/`, the session pages and `/market/ktb3y/`, `ktb10y`, `corpaa3y`,
  `cd91`. Done:
  - migration `0003` applied to the Preview and Production D1;
  - website #234 (99eb126) and publisher #16 (a6fa9d1) merged;
  - core `e5a79ca6` installed (the previous `c9e4c471` kept as `core.pre-domestic-rates-20261122.exe`),
    then replaced the same day by `25d00e83` (publisher main c320192, which adds the 2026-07-17
    KRX closure below; `e5a79ca6` kept as `core.pre-krx0717-20261122.exe`), and that afternoon by
    `5467ba4a` (publisher main dd028db, which adds VKOSPI below; `25d00e83` kept as
    `core.pre-vkospi-20261122.exe`), and that night by `21b5b4c8` (publisher main 8df33e4,
    which adds the Asian indices below; `5467ba4a` kept as `core.pre-asia-20261122.exe`), and on
    2026-11-24 by `7c429e77` (publisher main 3aec963, which adds the stock rankings below and the
    late futures slots; `21b5b4c8` kept as `core.pre-rankings-20261124.exe`);
  - task `시장지표-국내금리` registered (weekdays 16:20–18:20 KST, every 15 minutes);
  - backfill 2026-01-02..2026-11-20 published: 217 days, KOFIA had no rows for 2026-07-17.
  Remaining:
  - Check the first scheduled run on 2026-11-23: KOFIA's afternoon values should appear shortly
    after 16:00 KST and the 16:20 run should publish that day (`logs\domestic_rates.log`).
  - Owner: submit the four pages (KO and EN) in GSC and Naver.
  - Rollback: disable the task. If the core must go back, restore `core.pre-asia-20261122.exe`
    together with `config\markets.pre-asia-20261122.json` (everything except the Asian indices),
    `core.pre-vkospi-20261122.exe` together with `config\markets.pre-vkospi-20261122.json`
    (also without VKOSPI),
    `core.pre-krx0717-20261122.exe` (Domestic Rates without the 07-17 fix; same older config) or
    `core.pre-domestic-rates-20261122.exe` (before Domestic Rates).
    Stored days can stay; the pages read them only.

- **KRX 2026-07-17 제헌절 closure (done 2026-11-22)**: 제헌절 became a public holiday again in
  2026 and KRX closed that Friday, but both KRX 2026 lists missed it. Website #236 (8b827df) and
  publisher #17 (c320192) add it: 17 holidays, 244 trading days. Production `/api/calendar`
  shows 07-17 as a KRX holiday; core `25d00e83` was installed with it (its backfill skips 07-17),
  and the current `21b5b4c8` keeps it.
  A holiday added during a year goes into both lists together (`docs/DEPLOYMENT.md`).

- **VKOSPI (installed 2026-11-22; first value 2026-11-23)**: KRX's 코스피 200 변동성지수 beside VIX, as one more
  optional code of contract 1.2.0 (`rates_fx_volatility.VKOSPI`, kind `krxvol`, page `/market/vkospi/`).
  The collector reads it from KRX Index (`index.krx.co.kr`, 파생상품지수, the same OTP flow as the
  업종·테마 collection) after 16:00 KST; the value is the 15:45 KST derivatives close of the session.
  It is SOFT: a failure lists it in `global_indicators.unavailable` and never blocks the final.
  Forward only: Market Close records are frozen, so days before the install have no VKOSPI.
  Done (in this order, because the receiver rejects unknown keys):
  - website #239 merged (a539e97); main gate and deployment smoke passed (f4a2593);
  - publisher #18 merged (dd028db); 572 tests pass;
  - core `5467ba4a` installed 2026-11-22 14:39 ICT together with `dist\config\markets.json`
    `bf75fcc8` (the installed core reads that file, not the bundled one). Backups:
    `core.pre-vkospi-20261122.exe` (`25d00e83`) and `config\markets.pre-vkospi-20261122.json`.
    Task Scheduler was not changed.
  Remaining:
  - 2026-11-23, the first trading day: check that KRX Index had the final row when the same-day
    export ran (around 16:05 KST), then `/market/`, that day's session page and `/market/vkospi/`;
  - owner: submit `/market/vkospi/` and `/en/market/vkospi/` in GSC and Naver.
  Rollback: restore both pre-vkospi backups together (core and config; this also removes the
  Asian indices, installed later); the website can stay, since VKOSPI is optional.

- **Market Close card (live 2026-11-24, #258)**: the session's share image at
  `/market/YYYY-MM-DD/card.jpg` (1200×630, owner's choice), drawn from the published record and used as
  the session page's `og:image`. Migration `0004` is applied to Preview and Production. The
  2026-11-24 cards (KO, EN) exist; the first automatic drawing at publish time is 2026-11-25.
  Telegram posting is the entry below.
  - **Takeaway line and past sessions (this PR)**: the card now carries the day's takeaway (record
    line, else the Daily's, same language). A Daily published after the record makes the card stale;
    the next visit to the latest session's page redraws it. Older sessions are filled when their page
    is visited, at most 20 attempts a day and one a minute, so about 230 cards take two weeks or more,
    led by the pages that get visited. No migration, Secret or owner step.
    After merge, check: the next Daily's card shows its line (open `/market/<date>/` once after the
    Daily deploy, then the card), and the card rows grow by about 20 a day:
    `npx -y wrangler d1 execute market-research-comments --remote --json --command "SELECT COUNT(*) AS n, SUM(status='ready') AS ready FROM market_close_cards"`.

- **Telegram channel post (code only; not active)**: each Market Close session posted once to a
  Telegram channel, the card with a short caption, right after today's final record is published.
  Manual steps left, all the owner's (see `docs/DEPLOYMENT.md`, `TELEGRAM_BOT_TOKEN`):
  1. create the bot (@BotFather) and the channel, and make the bot a channel administrator;
  2. approve migration `0005_market_close_posts.sql` (Preview, then Production);
  3. set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in Cloudflare for Production only, and redeploy;
  4. on `/admin/market/blog/`, press 텔레그램에 올리기 twice to send the first post as the test.
  Not checked: a real post. No bot exists yet, so the Telegram side is covered only by tests with a
  stand-in. Until steps 2 and 3 are done the site behaves exactly as before.

- **Blog copy screen (`/admin/market/blog/`)**: the session as a title, a plain-text body and a tag
  line to paste into the Naver blog, with the card image to copy or save. Nothing is posted
  automatically and nothing is saved. No migration, no new Secret or setting.
  After merge, owner check on `admin.snowshagal.com` (needs the admin login): the page loads the latest
  session, the card shows, and one real paste into the blog editor keeps the line breaks and takes
  the image. The paste into Naver's editor could not be tested from here (Naver is blocked in every
  tool), so if the image paste fails there, use **파일로 저장** and upload it as a photo.

- **Stock rankings (proposal 6; installed 2026-11-24, first values expected 2026-11-25)**: `stock_rankings`, an optional SOFT
  section of contract 1.2.0: per KRX market the top five gainers, losers and stocks by trading
  value, and the count of stocks at a new 52-week high/low (stocks only, no ETF/ETN). Source:
  Naver's ranking lists saved by the regular snapshot task in 15:35~15:39 KST (from 15:40 NXT
  after-market trades change them; the 2026-11-23 live check found them still settling at
  15:31~15:34, so the 15:32 and 15:34 runs skip them). The 16:05 export carries the section only
  when the last two captures agree and every listed stock matches its KRX 15:30 bar close and
  volume, else `unavailable`. Pages: one full-width card in the Korean market section on TODAY and session
  pages (after the market-cap card), the 52-week counts labelled as Naver's intraday count (owner).
  Forward only.
  Rolled out 2026-11-24 (owner approval): website #243 (c264510), then publisher #20 (3aec963);
  core `7c429e77` built from it (657 tests) and installed 18:25 ICT. `dist\config\markets.json`
  (`591e1db9`) and Task Scheduler are unchanged: the existing 15:36 and 15:38 KST regular snapshot
  runs are the two in-window captures. Rollback: restore `core.pre-rankings-20261124.exe`
  (`21b5b4c8`); the site shows no card for a record without the section's status.
  Still to check: the first live record on 2026-11-25 (two captures agree, bar check passes,
  card on TODAY and `/market/2026-11-25/`).

- **Asian indices (installed 2026-11-22; first values 2026-11-23)**: 닛케이225 (`^N225`), 상해종합 (`000001.SS`) and 대만 가권
  (`^TWII`) as optional `indices` codes of contract 1.2.0 (NIKKEI225, SHANGHAI, TAIEX; kind `asia`;
  pages `/market/nikkei225/`, `/market/shanghai/`, `/market/taiex/`), a row under the major indices.
  Each value is the latest local regular-session close on or before the KRX date. Yahoo has every
  close before the 16:05 KST export (Tokyo 15:30, Taipei 14:30 KST; Shanghai 16:00 KST, its final
  print seen at 16:00:29). The collector accepts the day's close only after Yahoo's last trade time
  passes the local close, else unavailable (never the older close). A local holiday carries the
  previous close with its date; the receiver accepts up to 14 days back. SOFT, forward only.
  No JPX/SSE/TWSE holiday calendars are kept.
  Done (in this order, because the receiver rejects unknown keys):
  - website #241 merged (0a147eb); main gate and deployment smoke passed; 1582 tests;
  - publisher #19 merged (8df33e4); 612 tests pass;
  - core `21b5b4c8` installed 2026-11-22 23:27 ICT together with `dist\config\markets.json`
    `591e1db9` (the `bf75fcc8` config plus three `market_close_only` lines). Backups:
    `core.pre-asia-20261122.exe` (`5467ba4a`) and `config\markets.pre-asia-20261122.json`
    (`bf75fcc8`). Task Scheduler was not changed. The new core's first scheduled run (GlobalLatest,
    23:30 ICT) returned 0 and published 7 items.
  Remaining:
  - 2026-11-23, the first trading day: check that SHANGHAI made the same-day export (its final
    print reaches Yahoo around 16:00:30 KST); NIKKEI225 should carry the 11-20 close (Japanese
    holiday) with 현지 휴장; then `/market/`, that day's session page and the three pages;
  - owner: submit the six pages (KO and EN) in GSC and Naver.
  Rollback: restore both pre-asia backups together (core and config); the website can stay,
  since the three are optional.

- **Seven more Market Close indicators (2026-11-21)**: copper (COMEX `HG=F`), Brent, silver,
  natural gas, CNY/KRW, EUR/KRW and USD/JPY as optional codes of contract 1.2.0. Website #233
  and publisher #14 are merged and the core is installed (2026-11-21); the first export carrying
  them is 2026-11-23. Then check `/market/`, that day's `/market/{date}/`, and that
  `/market/copper/` and the others answer 200 and appear in the sitemap, and submit the new URLs
  in GSC and Naver (Naver needs manual crawl requests).

- **KRX 2027 calendar (website, Draft PR, 2026-11-19)**: `functions/_trading-calendar.js`
  now carries the publisher core's KRX 2027 list (publisher #9: 16 weekday closures, 245
  trading days) and the 2027-01-04 10:00 delayed opening (publisher #11, provisional there).
  Without it every 2027 KRX date throws `calendar is not configured`, so `/api/market/latest`
  sends no expected date, the calendar shows KRX 2027 as pending and Market Close freshness
  cannot run. Owner steps: re-check the list and the 01-04 opening time against KRX's
  year-end notice, keep the website and core lists identical, and merge so Production has it
  before 2027-01-01 KST (with the core's #9/#11 build installed by 12-30).
  Calendar overhaul (2026-11-21): the 2027 list is marked provisional
  (`CALENDAR_PROVISIONAL_YEARS.KRX` in `functions/_trading-calendar.js`), so `/api/calendar`
  sends `marketProvisional.krx` and every KRX 2027 calendar view carries a KO/EN note that the
  holidays follow the government calendar and that the year-end closing day and the first
  session's opening time wait for KRX's notice. Owner step after that notice: fix the list if
  it differs, then remove 2027 from `CALENDAR_PROVISIONAL_YEARS.KRX` (the note disappears).
  An option expiry without a clock now reads `종일` / `All day` instead of `시간 미정`.

- **Bing review (2026-11-19)**: Webmaster's seven short-description examples
  motivated clearer copy for the corresponding routes and locale counterparts
  (12 routes total). English HOME and the 2026-11-18 English Research No14 are
  already reported indexed. Existing IndexNow deliveries succeed. After the
  metadata deployment and a new crawl, recheck recommendations; request acceptance
  and a clean technical audit do not guarantee indexing or ranking. Decorative
  empty-ALT notices are retained as an intentional accessibility choice.

- **Report indexing investigation (2026-11-14)**: all 56 sampled report URLs pass
  HTTP/canonical/robots/sitemap/category-link checks. Initial-HTML previous/next
  anchors now supplement the JS discovery component (109 links into the sample).
  Verification: 1,505 tests, Preview smoke 20/20, desktop/mobile and failed-fetch
  fallback checks. PR #215 records deployment and final HTTP checks. Remaining:
  compare a small important-URL sample's crawl/index status after Google's next
  visits. Do not repeat daily requests as a speed tactic.
  See `INDEXING_AUDIT_2026-11-14.md`; a discovery improvement is not an indexing guarantee.

- **IndexNow reliability**: Review the historical dry-run and Draft Preview.
  Production activation requires a dedicated GitHub issue, approved cursor,
  Cloudflare Pages read credential, and explicit workflow enablement. Review
  the first receipts in Bing Webmaster Tools. See the IndexNow section of
  [DEPLOYMENT.md](DEPLOYMENT.md) for rollback and retry operations.

- **Calendar rollout finalization (2026-10-25)**: all 31 active tracked companies
  now have official English names. Bounded batches completed 8+8+8+7; the ordinary
  full workflow then passed (nine calendar sources and a zero-request name pass),
  closing its failure alert. Browser month reads now bypass old HTTP cache while
  the existing per-page Map still deduplicates filter/month reuse. See the cache
  follow-up PR for the final exact-SHA deployment, live KO/EN UI verification and
  screenshots; earlier rollout details remain in #180 and #182–#185.

- **Calendar company-code provenance (2026-10-25)**: a read-only comparison found
  18 seeded company codes disagreeing with their latest stored official filings,
  plus one tracked company with no registered code. Name lookups now prefer the
  latest official filing code, still validate the returned stock code and preserve
  registered metadata/manual names. An indexed stock/receipt lookup avoids full
  scans. Record complete initial name coverage in the rollout PR.

- **Calendar Workers/provider request compatibility (2026-10-25)**: runtime/D1 diagnostics
  identified name fetches failing before HTTP because Workers does not implement
  Fetch `redirect: error`. Use `manual` and reject non-2xx responses, preserving
  the no-redirect policy. A credential-free Workers Preview probe also confirmed
  missing User-Agent causes a 302 to OpenDART `/error1.html`; the existing disclosure
  collector's User-Agent returns API JSON and is now used for names. After deployment,
  reset only today's failed name-attempt
  markers whose company English name is still blank, then run bounded backfills.
  Record final coverage and ordinary sync recovery in the follow-up PR.

- **Calendar name-sync isolation (2026-10-25, follow-up rollout)**: #180 is
  deployed and its exact-SHA Production smoke passed. Initial full sync attempts
  returned Cloudflare `origin_bad_gateway` (502) before names were stored. The
  workflow now runs names in an independent request even after a full-run failure,
  with an optional `company-names` dispatch scope for initial backfill. Record
  collection coverage and full-run recovery in the follow-up PR; a name-only run
  must not close an outstanding full-calendar collection alert.

- **Calendar improvements (2026-10-25, owner-approved rollout — #180)**:
  official English company names are filled by the existing calendar sync (up to
  eight per run). KO/EN month/market/type selections persist across language
  changes. The grid and a new upcoming agenda share event-type filters and the
  existing monthly payload; the agenda includes today onward in the selected
  month with KST times, expandable remaining entries and day-detail links.
  The 2026-10-24 Investment Insights pair's English tags were reordered to match
  its Korean counterpart; tag membership and uploaded report HTML are unchanged.
  Full repository verification passes (1,419 tests). Preview KO/EN filters,
  language/month preservation and day-detail links were checked at 390px and
  1280px without overflow. See PR #180 for the exact-SHA Cloudflare deployment,
  Production smoke, initial English-name backfill through the existing workflow,
  and live KO/EN verification results.

- **GA4 public-site measurement (2026-10-23, owner-approved rollout — #177)**: the common response layer adds `G-L3XBBY93CG` to successful KO/EN public HTML and future reports. All 1,396 tests, syntax/invariant checks and the SEO audit pass. The owner disabled Enhanced measurement and Allow user-provided data capabilities; the public Google tag configuration was rechecked before merge. Deployment and real collection verification are recorded in PR #177; preserve the settings in `docs/GA4.md`.

- **Investment Insights naming (2026-10-19, deployment pending)**: public KO `투자 인사이트` / EN `Investment Insights` labels are synchronized across navigation, HOME, category pages, report shell, footer, SEO and admin. Internal `note` and `/notes/` URLs stay unchanged; old and new upload labels both work. KO/EN mobile (390px iframe) and desktop (1280px iframe) checked without page overflow. Verification: 1,385/1,387 tests pass; the unchanged main data already fails summary-line-break and duplicate-translation-group checks. Changed JS syntax, whitespace and SEO audit pass. Resolve or review those existing data failures before Production deployment.

- **Homepage editorial refresh (Preview review pending, 2026-10-12)**: KO/EN research-desk watercolor, explicit instrument basis dates, shared post-driven latest Daily and reading guide, restrained report list, mobile two-row market strip. Verify the branch Preview on desktop/mobile and light/dark before owner review. No Production merge or data write is part of this change.

1. **Google Search Console Domain property confirmation & Sitemap monitoring**:
   - Verify `snowshagal.com` DNS Domain-property in Google Search Console.
   - Confirm `/sitemap.xml` coverage, indexing status, and crawl rates for KO/EN homepages, category landings, and published reports.
   - Run Search Console / Naver Search Advisor URL inspection on legacy report `.html` URLs, which now 301 to the canonical address (SEO Phase 1, #138).
2. **SEO title optimization (D) — observation first, not scheduled for implementation**:
   - The Daily / Weekly `<title>` format (KO and EN) stays unchanged.
   - Owner decision 2026-10-06: a Research, Note or Basics post may carry its author's own search title (`seoTitle`, read from the report `<title>` at publish and confirmed in the admin form). After deployment, check 시장 입문 7편 KO/EN (backfilled) shows `{seoTitle} | Snowshagal`; 7편's chosen share image still has to be uploaded in `/admin/manage/` (its file was never in the repository).
   - First observe how search engines index and show reports after the metadata cycle (C #154, B2 #155): Search Console impressions, CTR and queries, plus manual SERP checks and URL inspection of representative reports.
   - Only then decide whether a title-format experiment is justified.
3. **Observe real visitor traffic & reading engagement**:
   - Accumulate baseline data across `/admin/analytics/` (Cloudflare Web Analytics: Visits, Page views, referrers, devices, connection countries; and Privacy-minimal Engagement Analytics: active reading time, scroll depth, session completion).
4. **Operational stabilization**:
   - Defer large feature additions; focus on publishing rhythm and monitor for real friction in day-to-day writing and report management.

### Open follow-ups

- **Search asset capacity** — The Phase 3 audit measured the source search index at
  13,412,010 bytes against the Pages single-asset limit of 26,214,400 bytes. Review
  capacity around 500 reports or when the source reaches 20 MiB, whichever comes
  first. Evaluate keeping the Git source outside the deployed assets while
  preserving publishing, corrections, search regeneration and rollback.
- **Sitemap growth** — Re-measure the cost of repeated translation-group lookups
  around 500 reports. Bring the review forward if resource failures recur and
  request-level evidence links them to sitemap generation.
- **Schema initialization** — Keep existing production migrations on their usual
  schedule. New analytics endpoints should read already-migrated tables and leave
  schema creation and alteration to migrations.
- **Worker headroom** — The audit counted 392 resource-limit outcomes in the
  preceding 24 hours, all before the final Phase 3 deployment. The 15-minute
  post-deploy sample recorded 543 successes, two disconnects and zero Worker
  errors. Continue monitoring live request outcomes, CPU and TTFB by route and
  deployment to see whether the earlier failures recur.
- **D — SEO `<title>` format**: observation pending (Next action 2).
- **#150** — discoverability of horizontally scrolling UI on mobile (one common rule, not shorter labels).
- **#152** — authenticated Preview Admin environment (Preview `AUTH_PEPPER` and admin account).
- **Report vs MARKET count (612 vs 611)** — investigation on hold.
- **Daily SEO description time horizon** — content semantics, not a confirmed defect: a Daily with a Market Close states the day's investor flows and then the report's own line, which can speak on a different time scale (2026-09-30: the day's foreign net selling, then a month-scale foreign-selling line from the cover).

### Recently completed (Production)

- **Keyword-first search titles (2026-11-16)**: 96 `seoTitle` values (all Research and Note posts, Basics 1–6, KO and EN) now lead with the searched company, indicator or term before the headline; report pages, cards and URLs are unchanged. The admin publish and manage hints state the rule. The IndexNow push run announces the changed URLs; check GSC CTR for these pages after 3–4 weeks.
- **Report metadata correctness — B1 (#151), C (#154), B2 (#155), Production complete 2026-10-01**:
  - **B1 — forward metadata correctness**: a newly published report's description is its own `meta[name="description"]` or blank, never a category sentence (the closed list in `assets/report-metadata.js`, also enforced by `/api/publish` and `/api/manage`); the summary and the Daily one-liner are read from their marked places (hero `.quote`, `.dcv-one .oc` / `.dcv-ol`); cover title rows are no longer run together; the publish form shows where each value came from.
  - **C — historical stored metadata normalized**: the owner-approved manifest was applied by `scripts/backfill-report-metadata.mjs` (compare-and-swap, regenerated through the canonical build). As of deployment the Production corpus stores no category-boilerplate description; Daily hero-quote summaries and `.dcv-one .oc` takeaways were backfilled; 5 run-together titles were respaced; one stray Markdown `**` was removed. Later publishes are covered by B1.
  - **B2 — display + SEO description contract**: one editorial blurb (`assets/locale.js` `editorialBlurb()`: summary → description → none, never subtitle or takeaway) for HOME latest cards, the Latest Research slide, category cards and rows, the calendar preview and Related Reading; HOME archive rows show an explicit subtitle only, and their server HTML equals what `assets/site.js` renders, so the list no longer changes on hydration. `reportDescription()` is Market Close facts, else the blurb as written, else a factual date · category · title line: no generic Snowshagal sentence, no `?.` / `..`, and one text for meta, Open Graph, X and JSON-LD (also the Atom feed summaries). The SEO `<title>` format and the search contract (#147) are unchanged.
- **Search loading — report bodies on the first query (#147, merged a230365)**: opening the search dialog loads only `search-index-meta.js`; the first non-empty query or tag chip requests this locale's body shard once, and its arrival re-runs the box's current query only while the dialog is open. The browser meta drops `typeLabel`, `registeredAt` and `coverImage`; `data/search-index.json` stays because publish/manage rebuild the index from it. Production checked on KO/EN desktop/mobile: no search request on page load, meta only on open, own-locale body once on the first query, none on later queries or reopen, results identical to the previous code, metadata search intact when the body fails. Supersedes #130 (closed).
- **Global Latest B3 — HOME + MARKET TODAY overlay (#145, merged 43b1eb7)**: on TODAY views only (HOME strip, `/market/` TODAY, KO/EN) fresh Global Latest replaces a global instrument's displayed figures per item as a view projection; HISTORY / 1W / 1M never use it, no payload is rewritten, KOSPI/KOSDAQ are never overlaid. Production HOME raw HTML carries the per-card basis lines.
- **Global Latest B1/B2 — receiver and collector**: B1 (#144, merged ba789ca) adds `contracts/global_latest/` 1.0.0, `market_global_latest` (migration `0002`), `POST /api/market/global/publish` and `GET /api/market/global/latest`. B2 (publisher repo) collects every 30 minutes (Task `시장지표-GlobalLatest`); Production `/api/market/global/latest` is receiving its observations.
- **Market UX Phase A — KRX non-trading day state (#143)**: `krxSessionStatus(now)` in `functions/_trading-calendar.js` (the only holiday source) feeds the `x-krx-session` header; HOME and MARKET TODAY show the closed state on holidays and weekends, freshness untouched. Production checked on Chuseok Eve (closed state KO/EN, zero first-load API requests) and after the holidays (2026-09-28 final served as TODAY; header `trading`, no closed line in the HOME raw HTML).
- **SEO Phase 3 — search integrity audit & regression gate (#141)**: `scripts/audit-seo.mjs` audits the whole public indexable corpus and runs as `verify.mjs` step 4/5; `--origin=` audits a Preview or Production over HTTP. Repository, Preview and Production audits PASS with 0 hard errors.
- **SEO hotfix — report `<html lang>` from post metadata (#140)**: the middleware sets `<html lang>` from the matched post.
- **SEO Phase 2 — homepage initial HTML (#139)**: `/` and `/en/` ship Latest Research, the active notice and the TODAY strip in the raw HTML; `site.js` reuses the server data from a JSON bootstrap. Zero first-load `/api/market/latest` and `/api/announcements` requests; TTFB unchanged.
- **SEO Phase 1 — report canonical URL consolidation (#138)**: an existing report's `/reports/<path>.html` answers one `301` to the extensionless canonical URL; missing reports keep a direct 404; the Naver and Yandex verification files answer 200. Search-engine URL inspection is still open (Next action 1).
- **Market Close contract 1.2.0 (#137, merged f8ae7ca)**: the publish API/validator accepts `1.0.1`, `1.1.0` and `1.2.0`, older payloads unchanged. In `1.2.0`, HARD sections (INDEX, TOP10, TURNOVER, INVESTOR, PROGRAM, SHORT, FUTURES) gate `final` and SOFT sections are declared in `section_status` and carried empty, never stale. Production serves `1.2.0` finals, including 2026-09-23 and 2026-09-28.
- **Admin Phase 2 announcements (#90)**: session-authenticated CRUD at `/admin/market/announcements/` over a dedicated `admin_announcements` table on `COMMENTS_DB`; public `/api/announcements` exposes only active all-audience notices (HOME carousels and the MARKET notice section).
- **MARKET publish reliability (#91)**: final payloads with stale source dates fail closed; `.github/workflows/market-freshness-alert.yml` compares Production `market_date` with the expected KRX session on weekdays and opens/closes one operator Issue. Publisher process changes stay in the private `snowshagal-market-publisher` repository.
- **OpenDART Disclosure Watchlist & MARKET Public Feed (#79, #81) and daily sync (#92)**: Watchlist admin, selective High/Critical same-day public feed with a minimal DTO, isolated AI/location errors; `.github/workflows/disclosure-daily-sync.yml` runs weekdays at 16:05 KST with an auto-closing failure Issue.
- **Preview D1 parity & deployment-aware smoke (#74)**: Preview `COMMENTS_DB` is the isolated `market-research-comments-preview`; Production smoke waits for Cloudflare's success check on the exact main SHA. Authenticated Market Close writes are allowed only on branch Preview hosts against that isolated D1.


## Near-term Priorities

Focus on operational observation and incremental refinement rather than new product features:

### 1. Search Indexing & Discovery
- Monitor Search Console indexing coverage, canonical resolution, and search appearance for both Korean and English reports.
- Validate that all newly published reports are smoothly indexed with extensionless Clean URLs.

### 2. Traffic & Engagement Data Accumulation
- Observe real visitor behavior across desktop and mobile devices without tracking personal data or adding intrusive scripts.
- Track which categories and reports attract meaningful active reading time and deep scroll engagement.

### 3. Publishing Workflow Refinement (Friction-Driven Only)

- Cover thumbnails (`covers/<id>-450.webp`) are generated at publish time by the admin browser and backfilled for existing posts by `scripts/build-cover-thumbnails.mjs`. The homepage cards and the category landings' featured cards both choose between the thumbnail and the original from `coverThumbnail` with layout-measured `sizes`. The first featured card's cover — the landings' largest contentful paint — is `loading="eager"` so it is requested with the stylesheets rather than after them; the second stays lazy. Still open, only if measured worthwhile: the five legacy PNG covers (1.4–2.6MB each) are served in full wherever the original is chosen.
Refine `/admin/` and `/admin/manage/` only when recurring operational pain points are observed:
- Clearer duplicate-file / existing-slug warnings at publish time;
- Potential manual slug or filename customization if needed for future reports;
- Standardized metadata support in incoming HTML report templates (`report-title`, `report-date`, `report-type`, `report-summary`, `report-subtitle`);
- Parser adjustments for evolving chart or table formats.
- *Guardrail*: Preserve the current lightweight GitHub-backed publisher; do not replace it with a heavyweight CMS.

### 4. Distribution Channel Strategy
- Use external platforms (X/Twitter, Tistory, newsletters, social links) as distribution channels that route readers back to canonical `snowshagal.com` report URLs.
- Automated cross-posting remains low priority; prioritize editorial quality and direct link sharing.

## Completed Milestones

### Repository Verification & CI Gate (2026-08)
- **Repository Verification Automation & CI Safety Gate** (PR #72): Created official single verification entry point (`node scripts/verify.mjs`) running all Node test suites, comprehensive JS/MJS syntax validation via `node --check`, and repository invariant checks. Added `.github/workflows/verify.yml` for automated CI on pull requests and pushes without requiring branch protection that would interfere with direct admin publishing.
- **Naver Search Advisor Verification** (PR #71): Integrated Naver Search Advisor site ownership verification file (`naver96f43741acd96bcdeb679f22cddc4a80.html`) at domain root.
- **Daum Webmaster Tool Verification**: Added the Daum ownership key line (`#DaumWebMasterTool:…`) to the static `robots.txt`; after Production deploy, the owner signs in with the site URL + PIN and the sitemap is submitted.
- **Google Structured Data / JSON-LD Foundation** (PR #70): Implemented SSR JSON-LD structured data following Google 2026 guidelines, providing `WebSite` and `Organization` on root homepage, `BreadcrumbList` on 10 category landings, and `Article` + `Organization` + `BreadcrumbList` on published reports.

### Category Landing & Public Navigation Redesign (2026-08)
- **Category Landing UX Revamp** (PR #66): Converted `/daily/`, `/weekly/`, `/research/`, `/basics/`, and `/notes/` (and `/en/...`) from raw archive lists into an editorial layout featuring **Latest 3 Featured Cards** + a quiet **Previous Reports Archive** list. Total post counts <= 3 automatically hide the archive section to prevent empty boxes.
- **Mobile Horizontal Swipe Carousel** (PR #66): Implemented CSS native scroll-snap horizontal carousel (~85% card width with clear swipe affordance) and compact 2-column internal card layout on mobile (`<=680px`), eliminating text clipping and page-level overflow.
- **Canonical Public Navigation** (PR #66, #68): Added explicit `홈 / Home` navigation item before Market across desktop `main-nav` and mobile `mobile-quick-nav`. All global category links now route directly to canonical landing pages (`/daily/`, etc.), while preserving `?category=` for in-page filtering and legacy bookmark compatibility.
- **SSR / CSR Card Parity** (PR #66): Synchronized server-side HTML generation (`functions/_seo.js`) and client rendering (`category-landing.js`, `site.js`) to render identical metadata, tags, summaries, reading times, and Clean URLs without layout shifts.

### Routing, Caching & Resilience Infrastructure (2026-08)
- **Internal Clean URL Consistency** (PR #65): Converted all internal report links across homepages, category landings, search results, previous/next bars, and related reading to canonical extensionless Clean URLs (`/reports/...`), while legacy `.html` requests redirect via HTTP 308. Physical `.html` paths remain safely preserved in `data/posts.json`.
- **Search Index & Dynamic Data Freshness** (PR #64): Enforced strict `Cache-Control: no-cache, no-store, must-revalidate` in `_headers` for dynamic data artifacts (`posts.json`, `posts.js`, `search-index*.js`, `market-summary.js`), preventing stale CDN/browser caching after new report publications.
- **Publishing Concurrency & Atomic Snapshot** (PR #63): Added snapshot-atomic publishing in `functions/api/publish.js`, detecting repository state changes before Git ref updates and returning HTTP 409 conflict errors to prevent silent overwrites.
- **Automated Content-Hash Asset Versioning** (PR #62): Implemented automated content-hash stamping (`scripts/stamp-asset-versions.mjs`) for mutable CSS/JS assets (`?v=<hash>`), eliminating stale asset caching during production deployments.

### Homepage Brand & Content Presentation (2026-08)
- **Compact Brand Hero & 2-Slide Editorial Carousel** (PR #61, #62): Evolved homepage header from previous iterations into a compact brand hero featuring a 2-slide manual carousel (PR #61: Slide 01 Snowshagal brand mission, scaled owl icon, and action labels; PR #62: Slide 02 latest Research highlight refinement and automated asset hashing integration).
- **TODAY Market Close Strip & Takeaway Pipeline** (PR #49, #54, #55, #56, #60, #67): Integrated D1-backed Market Close summary (`/api/market/latest`), dynamic TODAY strip, and published daily takeaway management in `/admin/manage/`.

### Internal Discovery UX (2026-08)
- **Previous / Next Navigation & Related Reading** (PR #59): Added isolated bottom navigation to all reports in `assets/report-shell.js`, providing chronologically adjacent report links and contextually relevant recommendations based on shared topic tags and category.

### Atom Feeds & Global Footer (2026-09)
- **Global Editorial Footer** (PR #104): one canonical `siteFooter` across every public surface, synced into the static pages and injected into reports by the middleware.
- **Atom Feeds Phase 2** (PR #105, Production): `/rss.xml` and `/en/rss.xml` Atom 1.0 feeds from `data/posts.json` through the site's own canonical URL, description and language helpers; registration-based `published`/`updated`; XML-safe text; one discovery `<link>` per public page from a single helper; footer FOLLOW → RSS. Email subscription deliberately excluded.

### SEO Foundation & Public Shells (2026-08)
- **SEO Foundation** (PR #57): Server-rendered crawlable report anchors, 10 static KO/EN category landing shells, dynamic metadata generation (`<title>`, `<meta name="description">`), self-canonicals, reciprocal `hreflang` for translation pairs, dynamic `sitemap.xml`, and crawler-friendly `robots.txt`.
- **Explicit 404 Handling**: Root `404.html` with `X-Robots-Tag: noindex` prevents Cloudflare Pages SPA fallback on missing routes.
- **Bilingual Structure (KO/EN)**: Dedicated `/en/` and `/en/about/` shells, language isolation for archive/search/filters, and `translationGroup` pair linkages.
- **Favicon Set & Share Cards** (PR #50, #53): Multi-size favicon/manifest suite and 1200x630 share card generator at publish time (`covers/share/`).

### Analytics & Privacy (2026-08)
- **Lightweight Admin Web Analytics**: Authenticated `/admin/analytics/` reading Cloudflare Web Analytics GraphQL RUM dataset for Visits, Page views, referrers, countries, and devices.
- **Privacy-Minimal Engagement Analytics**: Independent page-load reading session tracking via `assets/engagement.js` and D1 database `market-research-comments`, measuring active reading time and maximum scroll depth with zero persistent visitor identification.

### V1 Baseline & Core Features (2026-08)
- **Report Reading Time & Canonical Topic Tags** (PR #44, #48): Weighted DOM reading time calculation with category adjustments, canonical tag registry (`data/tags.json` / `data/tags.js`), and tag filtering.
- **Full-Text Tiered Search Index** (PR #47, #52): Sharded search index (`search-index-meta.js`, `search-index-body-ko.js`, `search-index-body-en.js`) with Git blob reading for large index files.
- **Social Sharing Section** (PR #51): Shadow DOM report share bar supporting native OS share sheet and desktop copy/social links.
- **Post Management Flow** (PR #10, #11): `/admin/manage/` supporting post metadata editing, HTML/cover replacement, exact-title deletion confirmation, and deployment polling.
- **Guest Comments System**: D1-backed salt-and-hash PBKDF2 guest comment system with rate limiting and responsive Shadow DOM UI.

## Maintenance / When Needed

- **Comment Moderation & Spam Protection**: Monitor guest comments; add lightweight moderation or rate-limit tightening only if real spam or abusive content appears.
- **D1 Database Maintenance**: Periodic review of comment and engagement storage metrics.
- **Market summary table (optional)**: If D1 reads approach the free limit again even with the edge cache, precompute the per-session index and indicator series into a small summary table written at publish time, so a cache miss reads a constant number of rows. This needs a new D1 table and the owner's approval.

## Later, When Traffic Justifies It

- **Community Discussion Layer**: Separate data model from owner reports (`community_posts`, `comments`); do not store user-submitted posts as raw HTML.
- **Market Indicators**: Optional free/delayed index indicators (KOSPI, KOSDAQ, Nasdaq, USD/KRW). Never introduce paid real-time market data subscriptions.
- **International Expansion**: Publish English reports via authenticated translation pairing as translations become ready; avoid bulk machine translation.

## Explicit Non-priorities Now

- User membership / login / accounts
- Paid subscriptions / paywalls / donations
- Large frontend framework migration (preserve static HTML + Pages Functions)
- Paid real-time market data feeds
- Public view counters, ranking systems, or competitive popularity UI (internal analytics remain available in `/admin/analytics/`)
- Automated Tistory cross-posting
- Email subscription, subscriber storage or newsletter providers (Atom feeds only)
- Unnecessary CMS or backend rewrite

## Architecture Guardrails

- **Static HTML + Cloudflare Pages Functions**: Keep the foundation simple, fast, and serverless.
- **Preserve Report Integrity**: Never bulk-modify uploaded HTML files in `reports/`. Use the shared `report-shell.js` and middleware for common UI layers.
- **Isolated Feature Additions**: Implement new features as small, independent, isolated layers rather than rewriting core infrastructure.
- **Friction-Driven Evolution**: Refactor or extend publisher/admin tools only when concrete operational friction is identified.
- **Fail-Closed Deployment Detection**: Production smoke must wait for Cloudflare's success check on the exact main SHA. If that signal is absent or times out, fail without testing the previous Production. Repository verification remains network-free.
