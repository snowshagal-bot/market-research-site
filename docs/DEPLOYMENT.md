# Deployment and environment

Updated: 2026-08-30

## GitHub

Repository: `snowshagal-bot/market-research-site`

Main branch: `main`

Cloudflare Pages is connected directly to this repository. New commits on the production branch trigger deployment automatically.

The report publisher uses a fine-grained GitHub personal access token scoped to this repository only. The configured permissions are:

- Metadata: Read-only
- Contents: Read and write

The token was created with expiration date `2027-08-09`. Renew/replace it before expiry if the admin publisher is still in use.

Never store the token value in Git, source code, screenshots, issues, or documentation.

## Cloudflare Pages

GA4 `G-L3XBBY93CG` rollout was owner-approved on 2026-10-23 (#177). This ID is public, not a secret. The owner disabled Enhanced measurement and user-provided data capabilities, confirmed in the public Google tag before merge. Preserve the property settings in [`GA4.md`](./GA4.md), which also documents Production Network/Realtime checks. Deployment verification is recorded in PR #177. Preview traffic is deliberately excluded from this property.

Project name: `market-research-site`

Production URL: `https://snowshagal.com`

`www.snowshagal.com` and the former `market-research-site.pages.dev` Production address permanently redirect to the apex custom domain. Branch-specific `*.market-research-site.pages.dev` addresses remain Preview-only.

Current application model:

- static repository files are served by Pages
- `functions/` contains Pages Functions
- Git pushes trigger automatic deployments
- the project does not depend on a frontend framework build

### Administrator custom domain (`admin.snowshagal.com`)

Phase 1A Origin Isolation and Enforcement are complete on the `market-research-site` Pages project.
`admin.snowshagal.com` is the enforced canonical origin for the administrator interface.
Apex `snowshagal.com/admin/*` redirects to `admin.snowshagal.com/admin/*`, and human-admin mutations on apex return HTTP 403.

Browser origin isolation is enforced by the shared hostname policy and exact Origin checks.
All human administration requires server sessions on `admin.snowshagal.com`.

Build command (since 2026-12-17): `node scripts/build-search-shards.mjs || true`, output directory the repository root. It only adds the chunked search index under `data/search-shards/` (docs/PROJECT_STATE.md, Search) and exits 0 even when it cannot build it; the site then searches with the committed body files. Setting it back to `exit 0` is safe. Before that the project used a no-op build command (`exit 0`) for the static repository. If build settings are changed later, confirm the deployed root still serves `index.html`, `assets/`, `data/`, `reports/`, and Pages Functions correctly.

## Cloudflare Secrets

Configured project secrets:

### `GITHUB_TOKEN`

Fine-grained GitHub PAT used only by the authenticated publishing and post-management Functions to write report files and metadata to the repository.

### `ADMIN_KEY`

Legacy project secret preserved in Cloudflare settings for backward compatibility and salt fallback. Human administrator authentication is handled exclusively by server sessions (`AUTH_DB`), role verification, exact Origin, and CSRF tokens on `admin.snowshagal.com`. `ADMIN_KEY` is not used as a human authentication credential.

### `CLOUDFLARE_ACCOUNT_ID`

Account identifier used only by the server-side analytics Function.

### `CLOUDFLARE_ANALYTICS_API_TOKEN`

Read-only API token used by `/api/analytics` to query Cloudflare GraphQL Analytics. Create a custom token with only `Account` → `Account Analytics` → `Read` for the site account. Do not reuse the Browser Rendering token or expose this value in client code.

### `CLOUDFLARE_WEB_ANALYTICS_SITE_TAG`

The Web Analytics site tag for `snowshagal.com`, used server-side to isolate the RUM dataset to this site.

It is the `siteTag` in the Web Analytics dashboard URL (`…/web-analytics/overview?siteTag~in=<site tag>`), 32 hex characters. It is not the `token` in the page's `data-cf-beacon` snippet: that is a different value, and with it every query succeeds with zero rows. When a period comes back empty, `/api/analytics` asks once more without the site tag filter (host `snowshagal.com` only) and, if this host's page loads sit under another tag, returns `diagnostic.code = SITE_TAG_MISMATCH` with the first 8 characters of the configured value and the observed tag; `/admin/analytics/` shows it in the empty state. A secret change takes effect on the next deployment.

### `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (optional)

The Telegram channel post of each Market Close session (`functions/_market-telegram.js`). Without both, nothing is sent and everything else is unchanged.

- `TELEGRAM_BOT_TOKEN`: the bot's token from Telegram's @BotFather. A Secret; it is never logged, stored or returned by any endpoint.
- `TELEGRAM_CHAT_ID`: the channel, as `@channelname` for a public channel or the numeric id (`-100…`) for a private one.

Owner setup, in this order:

1. In Telegram, create the bot with @BotFather and keep the token.
2. Create the channel and add the bot as an administrator with the right to post messages.
3. Cloudflare → Workers & Pages → `market-research-site` → Settings → Variables and Secrets, **Production only**: add both values, then redeploy. Leave Preview without them, so a Preview publish can never post.
4. Open `/admin/market/blog/`: the 텔레그램 채널 card must say 아직 안 올림 (not 설정 안 됨). Press 텔레그램에 올리기 twice to send the latest session as the first test.

Do not commit any secret or environment-variable value.

## Disclosure Monitor dependencies (Draft PR #79)

The disclosure monitor reuses the existing `COMMENTS_DB` binding. Do not create a second D1 database for this feature. Configure Preview and Production independently; the current Draft PR must be exercised in Preview first and must not be merged or scheduled automatically without owner approval.

Required for OpenDART collection:

- Secret `OPENDART_API_KEY`

Required when Gemini analysis is enabled:

- Secret `GEMINI_API_KEY`
- Env `DISCLOSURE_LLM_PROVIDER=gemini`
- Env `DISCLOSURE_LLM_MODEL=gemini-3.5-flash-lite`

Optional fallback when Gemini is busy or fails: Secret `ANTHROPIC_API_KEY` (Claude Haiku 5.5 writes the commentary; see DISCLOSURES.md).

Recommended source and budget env values:

- `DISCLOSURE_SOURCE_PROVIDER=opendart`
- `DISCLOSURE_CORP_CLASSES=Y,K`
- `DISCLOSURE_DART_DAILY_BUDGET=1000`
- `DISCLOSURE_DART_MAX_PAGES_PER_CLASS=10`
- `DISCLOSURE_LOOKBACK_DAYS=7`
- `DISCLOSURE_LLM_DAILY_BUDGET=24`
- `DISCLOSURE_LLM_PER_RUN=2`

Optional future scheduler credential:

- Secret `DISCLOSURE_SYNC_KEY`

Do not use `ADMIN_KEY` for a future scheduler. Scheduler activation is intentionally out of scope. In the current phase, use `/admin/disclosures/` for one manual Preview sync, verify D1 counts, duplicate-free re-sync, rule scores, at most two AI jobs, structured output, DART links and usage counters, then stop. Missing provider secrets must be reported as configuration errors; they are not a reason to place values in Git or client JavaScript.

The Gemini adapter was checked against the official API on 2026-08-30 and uses the `v1beta/interactions` endpoint with structured JSON output for stable model ID `gemini-3.5-flash-lite`. Provider pricing and free-tier policy remain external and changeable; the repository's internal budgets are deliberately lower and configurable.

## Web Analytics dependencies

The `/admin/analytics/` interface is accessed via administrator session on `admin.snowshagal.com`. Server-side `/api/analytics` requires `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ANALYTICS_API_TOKEN`, and `CLOUDFLARE_WEB_ANALYTICS_SITE_TAG` in each Cloudflare Pages environment where live analytics should be queried. Configure Preview and Production separately.

`/api/analytics` first uses GraphQL introspection to verify the current account's `rumPageloadEventsAdaptiveGroups` dataset and available dimensions, metrics, filters, and ordering fields. Every aggregate is filtered by both the configured site tag and the exact Production host `snowshagal.com`, and uses the schema-supported `requestPath_notlike: "/admin/%"` filter so Preview traffic and all `/admin/*` operator activity are excluded before aggregation. The primary trend and rankings also use Cloudflare的 `excludeBots: "Yes"` filter and are labeled Bots excluded. These figures are closer to actual-user traffic, but do not mean that every automated request has been removed. One additional trend alias uses the same date/site/host/admin-path conditions without the bot filter to provide All traffic comparison totals. If a required production, admin-path, or bot filter is unavailable, the endpoint fails closed with `ANALYTICS_SCHEMA_UNSUPPORTED` rather than returning polluted statistics. The response contains only aggregated visits, page views, dates, paths, referers, countries, devices, browsers, and operating systems. It is returned with `private, no-store`; the API token, account ID, and site tag are never returned.

No rows is a normal successful response and renders an empty state. An empty response may carry the site tag diagnostic above; a failed diagnostic query leaves the plain empty state. Missing configuration, unsupported schema, timeout, authentication failure, and Cloudflare query failure are separate error states and must not be converted to zero totals. Preview validation can use mocked GraphQL responses before Preview secrets are configured; the endpoint never writes Analytics data.

## Cloudflare D1

Database name: `market-research-comments`

Pages binding name: `COMMENTS_DB`

The binding has been created/saved in Cloudflare as of 2026-08-09. Cloudflare indicates binding changes take effect on the next deployment, so production comment validation must happen after a new deployment.

### Preview D1 isolation

Production and Preview must use the same binding name, `COMMENTS_DB`, but they must not
point to the same D1 database. The required topology is:

- Production `COMMENTS_DB` -> Production `market-research-comments` D1;
- Preview `COMMENTS_DB` -> an already-existing Preview-only D1 database with a different
  database ID.

Do not copy Production comments, engagement sessions, or Market Close rows into Preview.
Preview may remain empty for comments. If `/api/market/latest` must pass the deployment
smoke, seed only a clearly synthetic Market Close row based on the checked-in
`contracts/market_close/market_close.example.json`, with an operator-visible source such as
`preview-smoke-test`. Do not use a real comment as a fixture.

The schema source of truth remains `db/schema.sql`. The comments and Market Close Functions
also perform the same guarded `CREATE TABLE`/index initialization at runtime; do not create a
second migration system for Preview. Market Close first reads `sqlite_master` once per isolate
and skips those statements when the table, its takeaway columns and its index are already there,
so a cold start right after a deploy sends no DDL writes.

Only publishing requires that init to succeed. Every Market Close read (the `/api/market/*`
GET endpoints, `/market/` session, archive, sectors and history pages, report facts) logs a
failed init and reads anyway, and a missing table then fails the read itself. On 2026-11-23,
about one Production read in ten answered `DB_INIT_FAILED` (API 500, page 503) while the same
database served comments, rates and Global Latest without error. The failure log is one line:
`market close schema init failed[, reading anyway]: <statement> failed: <D1 error> (cause: …)
[<what the sqlite_master probe saw>]`. Look for it in the Pages Functions logs when a market
read fails.

As of 2026-08-29, Preview D1 parity is complete. Preview `COMMENTS_DB` points to
`market-research-comments-preview`, while Production `COMMENTS_DB` continues to point to
`market-research-comments`; the databases are isolated and no Production data was copied.
The Preview database was initialized from `db/schema.sql` and contains `comments`,
`market_close_snapshots`, and `engagement_sessions`.

`POST /api/market/publish` is the sole mutation exception permitted on a branch Preview
hostname matching `*.market-research-site.pages.dev`. It requires `MARKET_PUBLISH_KEY`
(or an authenticated administrator session) and writes only through the Preview `COMMENTS_DB` binding. The bare
`market-research-site.pages.dev` hostname, other Pages projects, localhost, and all existing
report/manage/engagement mutations retain their fail-closed rules. Preview E2E tests must
verify the binding is the isolated Preview database before posting a real dated fixture.

Preview contains one explicit Market Close smoke fixture only: `market_date=1900-01-01`
with `auth_source=preview-smoke-test`. It is not Production market data. On Preview deployment
`34877694`, `/api/market/latest` and comments GET both returned HTTP 200, and the shared
Preview smoke completed 20/20.

If the Preview database is recreated, repeat the isolation procedure: configure the Preview
environment's `COMMENTS_DB` binding to a Preview-only database, verify that its database ID
differs from Production without recording either ID in Git, initialize it from
`db/schema.sql`, copy no Production data, add only the explicit synthetic Market Close
fixture if the read smoke requires one, redeploy, and rerun
`node scripts/smoke-site.mjs --origin <preview-url> --mode preview`. A 503 from either
D1-backed GET endpoint is a failure, not an accepted empty state.

### MARKET freshness and operator alert

`POST /api/market/publish` validates source dates after the JSON Schema check and before any
D1 write. KOSPI/KOSDAQ, FX, commodities and crypto use the snapshot's KRX date; US equity
indices, SOX, VIX and US10Y use the previous completed NYSE session. This intentionally
rejects the observed `2026-08-31` snapshot with `2026-08-27` US data, while accepting
different dates caused by weekends or an exchange holiday.

The exchange calendars are explicit and fail closed outside their configured coverage.
`functions/_trading-calendar.js` is the only calendar (`_freshness.js` imports it) and covers
KRX 2026–2027 and NYSE 2026–2027 holidays plus special sessions. Review the official KRX/KASI
and NYSE calendars and extend that file before the first trading day of a new calendar year
(it must be live in Production before 01-01 KST). KRX closes on Korean public holidays, Labor
Day and its year-end closing day; NYSE early-close sessions remain trading days. The KRX
holidays and special sessions must stay identical to the publisher core
(`snowshagal-market-publisher` `market_dashboard/source_date_policy.py`); change both in the
same cycle and re-check them against KRX's year-end notice for the coming year. A public
holiday can also be added during the year: 2026-07-17 제헌절 became one again in 2026 and was
missing from both lists until November. When KRX announces such a closure, add it to both lists.

Calendar references:

- KRX holiday rules: `https://global.krx.co.kr/contents/GLB/06/0602/0602010201/GLB0602010201T1.jsp`
- KASI 2026 official almanac: `https://astro.kasi.re.kr/life/post/almanac?year=2026`
- KASI 2027 official almanac: `https://astro.kasi.re.kr/life/post/almanac?year=2027`
- NYSE holiday calendar: `https://www.nyse.com/trade/hours-calendars`

Production deployment smoke now requires `/api/market/latest` to match the expected latest
KRX trading day after a 16:30 KST grace period, in addition to HTTP/schema and per-market
source freshness. Preview smoke does not compare its deliberately synthetic `1900-01-01`
fixture with today's market date.

`.github/workflows/market-freshness-alert.yml` runs at 17:00 KST on weekdays and calls the
read-only `scripts/check-market-freshness.mjs`. A stale date, stale source, HTTP/server,
network, timeout or response-validation failure fails the workflow and opens or updates one
operator Issue. A later successful run comments on and closes that Issue. The workflow uses
only GitHub Actions and the public Production API; it has no market credential and performs
no D1 write.

`functions/api/comments.js` reads the database through `env.COMMENTS_DB`.

The API inspects and prepares the comments schema on first use, so a manual schema paste is not required for initial setup. If it finds an incompatible pre-release `comments` table, it preserves that table as `comments_legacy_v1` and then creates the current table and indexes. `db/schema.sql` remains the schema reference.

### Engagement Analytics on the existing D1 binding

Engagement Analytics reuses `COMMENTS_DB`; do not create another database or change the binding name. Its tables are isolated with the `engagement_*` prefix. `POST /api/engagement` safely creates `engagement_sessions` and its `started_at`, `path + started_at`, and `country + started_at` indexes on first use, independently of the comments schema. `db/schema.sql` is the reference definition; no destructive migration or historical backfill is required.

The shared middleware injects `/assets/engagement.js` only into successful public HTML responses on the exact `snowshagal.com` hostname. Preview hosts do not load the tracker, and the write API independently rejects non-Production hostnames. `/admin/*`, `/api/*`, and `/cdn-cgi/*` are excluded. Once the feature reaches Production, the first tracked public page load initializes the table and begins collection; earlier reading-time data does not exist.

Each row represents one temporary page-load UUID and contains only path, connection-location country code, page language, server timestamps, foreground active milliseconds, and maximum scroll percentage. Country comes only from `request.cf.country` (fallback `XX`). The system does not store IP addresses, cookies, names, emails, login data, fingerprints, advertising IDs, persistent visitor IDs, or cross-site identifiers. Country is network location, not nationality.

The tracker sends a heartbeat every 5 minutes while the page is visible (`HEARTBEAT_MS`; it was 30 seconds before 2026-12) and always sends on `visibilitychange`, `blur` and `pagehide`. Ordinary leaves and tab switches therefore keep full reading time; only a tab that crashes or is killed can lose up to 5 minutes. This keeps the tracker well inside the free plan's 100,000 requests and 100,000 D1 row writes per day.

`GET /api/engagement-stats?days=1|7|28` requires an authenticated administrator session (`requireAdmin`), reads the same D1 binding, and returns `private, no-store` aggregates to `/admin/analytics/`.

### Admin announcements on the existing D1 binding

Admin Phase 2 reuses `COMMENTS_DB`; do not create a third database or change the binding name. Operational notices use the isolated `admin_announcements` table and never reuse or mutate the OpenDART `disclosure_filings` entity.

Apply the checked-in idempotent migration to Preview before Preview CRUD validation:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0001_admin_announcements.sql
```

Before a later Production merge, apply the same checked-in migration to the Production database through the migration file, not an ad-hoc dashboard SQL edit:

```bash
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0001_admin_announcements.sql
```

Preview and Production must retain different D1 database IDs. Preview CRUD fixtures must be clearly synthetic and deleted before acceptance completes. The application fails closed with `503 ANNOUNCEMENT_SCHEMA_NOT_READY` when the table is missing; request handlers do not run DDL implicitly.

### Global Latest on the existing D1 binding

Global Latest (`contracts/global_latest/`) is the current observation of twelve global instruments, published independently of the KRX calendar. It is **not** Market Close, the KRX trading-session historical snapshot: it has its own contract (1.0.0), table (`market_global_latest`, one row per instrument) and endpoints (`GET /api/market/global/latest`, `POST /api/market/global/publish`), and it never reads or writes `market_close_snapshots`. It reuses `COMMENTS_DB`, the Market Close write-host policy and `MARKET_PUBLISH_KEY`; no new Secret or binding is required.

Apply the checked-in idempotent migration to the isolated Preview database first:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0002_market_global_latest.sql
```

Only after approval, and before the Production merge, apply the same file to Production:

```bash
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0002_market_global_latest.sql
```

Request handlers never create the table: without it both endpoints answer `503 GLOBAL_LATEST_SCHEMA_NOT_READY`; with an empty table `GET` answers `200` with `items: []`. Preview acceptance uses synthetic items whose `source` is `preview-global-latest-fixture` and deletes them afterwards, on Preview only: `DELETE FROM market_global_latest WHERE json_extract(payload_json, '$.source') = 'preview-global-latest-fixture';`. Status: receiver live (B1), collector publishing to Production every 30 minutes (B2), TODAY overlay on HOME and `/market/` (B3, see `docs/PROJECT_STATE.md`). The overlay needs no Secret, binding or migration beyond B1.

### Domestic Rates on the existing D1 binding

Domestic Rates (`contracts/domestic_rates/`) are the KOFIA final quote yields of each KRX trading day (KTB 3Y, KTB 10Y, corporate AA- 3Y, CD 91-day; afternoon basis 16:00 KST). KOFIA computes them after the day's Market Close record is final, so they are not part of it: own contract (1.0.0), table (`market_domestic_rates`, one row per `market_date`) and endpoints (`POST /api/market/rates/publish`, `GET /api/market/rates/date?date=YYYY-MM-DD|latest`). They never read or write `market_close_snapshots`; pages join the two by date. They reuse `COMMENTS_DB`, the Market Close write-host policy and `MARKET_PUBLISH_KEY`; no new Secret or binding is required.

Apply the checked-in idempotent migration to the isolated Preview database first:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0003_market_domestic_rates.sql
```

Only after approval, and before the Production merge, apply the same file to Production:

```bash
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0003_market_domestic_rates.sql
```

Request handlers never create the table: without it both endpoints answer `503 DOMESTIC_RATES_SCHEMA_NOT_READY`, and public HTML still renders without rates. A Preview acceptance test may publish a real KOFIA day to the Preview endpoint and delete it afterwards, on Preview only: `DELETE FROM market_domestic_rates WHERE market_date = 'YYYY-MM-DD';`. The Preview deployment's `MARKET_PUBLISH_KEY` is not the collector's, so the collector's own key answers 401 there. Status: migration `0003` applied to Preview and Production on 2026-11-22; Production holds the 2026 backfill and the daily task's days.

### Market Funds on the existing D1 binding

Market Funds (`contracts/market_funds/`) are KOFIA FreeSIS stock market funds of each KRX trading day:
- investor deposits;
- margin loans: total, KOSPI, KOSDAQ;
- unpaid margin;
- forced selling and its ratio.

KOFIA publishes a day's figures on a later business day, so they are not part of that day's record. They have their own contract (1.0.0), table (`market_funds`, one row per `market_date`) and endpoints (`POST /api/market/funds/publish`, `GET /api/market/funds/date?date=YYYY-MM-DD|latest`). They reuse `COMMENTS_DB`, the Market Close write-host policy and `MARKET_PUBLISH_KEY`; no new Secret or binding is required.

Apply the checked-in idempotent migration to Preview first, then, after approval and before the Production merge, to Production:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0006_market_funds.sql
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0006_market_funds.sql
```

Request handlers never create the table. Without it:
- both endpoints answer `503 MARKET_FUNDS_SCHEMA_NOT_READY`;
- the pages behave exactly as without funds.

The collector (publisher repository) publishes through its own scheduled task, `시장지표-증시자금`. Its run time follows KOFIA's release time.

Status (2026-11-25):
- Migration `0006` is applied to Preview and Production.
- Production holds the 2026 backfill: 219 days, 2026-01-02..2026-11-24.
- The daily task is not registered yet.

### FX Close on the existing D1 binding

FX Close (`contracts/fx_close/`) is the Seoul FX market's USD/KRW rate at 15:30 KST of each KRX trading day, from the Bank of Korea ECOS (731Y003 / 0000003): the figure the news and Bank of Korea statistics use. ECOS publishes it after the day's Market Close record is final, so it is not part of that record.

It has its own:
- contract (1.0.0);
- table (`market_fx_close`, one row per `market_date`);
- endpoints (`POST /api/market/fx/publish`, `GET /api/market/fx/date?date=YYYY-MM-DD|latest`).

It reuses `COMMENTS_DB`, the Market Close write-host policy and `MARKET_PUBLISH_KEY`. No new Cloudflare Secret or binding is needed. The ECOS API key stays on the collector PC as the user environment variable `ECOS_API_KEY`; never commit it.

Apply the checked-in idempotent migration to Preview first, then, after approval, to Production:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0007_market_fx_close.sql
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0007_market_fx_close.sql
```

Request handlers never create the table. Without it:
- both endpoints answer `503 FX_CLOSE_SCHEMA_NOT_READY`;
- USD/KRW stays the record's Hana Bank rate, labeled 하나은행 고시, everywhere.

Once the table exists, a day without a row reads as 잠정 · 하나은행 고시 until the collector publishes the ECOS value. So run the backfill right after the migration.

The collector (publisher repository) publishes through its own scheduled task, `시장지표-원달러1530`. Its run time follows ECOS's release time.

Status (2026-11-26):
- Migration `0007` is applied to Preview and Production.
- Production holds the backfill: 67 sessions, 2026-08-20..11-26.
- The task is registered: weekdays from 16:00 KST, every 15 minutes for 3 hours (`-StartAt 14:00` ICT, provisional until ECOS's release time is measured).

Market Close cards (`functions/_market-card.js`) keep one 1200×630 JPEG per published session and language in `market_close_cards` and serve it at `/market/YYYY-MM-DD/card.jpg` (the session page's share image). They reuse `COMMENTS_DB`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_BROWSER_RENDERING_TOKEN`; no new Secret or binding is required. Each card is one Browser Rendering screenshot: about two per trading day, two more when the Daily's takeaway arrives after the publish, and up to 20 attempts a day (KST) in all while older sessions are filled on page visits (`CARD_FILL_PER_DAY` in `functions/_market-card.js`; lower it if the cover generator starts hitting Browser Rendering limits). There is no separate backfill job.

Apply the checked-in idempotent migration to the isolated Preview database first:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0004_market_close_cards.sql
```

Only after approval, apply the same file to Production:

```bash
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0004_market_close_cards.sql
```

Request handlers never create the table: without it the card address answers 302 to the standard Market Close image, a publish skips the card, and session pages keep the standard share image. The same holds where the Browser Rendering Secrets are missing (for example a Preview without them). Status: migration `0004` applied to Preview and Production on 2026-11-24; the first cards (2026-11-24, KO and EN) were drawn that day.

Market Close posts (`functions/_market-telegram.js`) keep one row per published session and outside channel in `market_close_posts`, so a session is announced once however often its record is published again. They reuse `COMMENTS_DB`.

Apply the checked-in idempotent migration to the isolated Preview database first, and only after approval to Production:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0005_market_close_posts.sql
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0005_market_close_posts.sql
```

Request handlers never create the table: without it no post is sent and the admin card reports the failure. Status: migration `0005` is **not applied yet**; the channel Secrets are not set.

Public `GET /api/announcements` returns only `publish_state = published`, `audience = all` rows whose UTC exposure window contains the current server time. Admin create/update/delete require an authenticated administrator session, exact Preview or Production admin Origin, and the session CSRF token. No new Secret or environment variable is required.

### Automated OpenDART Daily Sync (`DISCLOSURE_SYNC_KEY`)

- **Daily run (since 2026-12-17)**: Cloudflare Worker `snowshagal-disclosure-cron` (`workers/disclosure-cron/`), Cron Trigger weekdays at 16:05 KST (`5 7 * * MON-FRI` UTC; written with day names because Cloudflare counts weekdays 1 = Sunday, so `1-5` ran Sunday to Thursday and skipped Friday until 2026-12-18). GitHub started the old schedule 2–17 hours late; a Cron Trigger fires on time. The Worker sends `{ cronDay: 'catchup' }` and then `{ cronDay: 'target' }`; the server resolves both dates from its own clock (`cronSyncDate`), so the Worker holds no date logic. Its runs and failures show under the Worker's **Cron events** in the Cloudflare dashboard, not in the GitHub alert issue; a failed day is read again as the next run's catch-up day.
  - Worker bindings: secret `DISCLOSURE_CRON_KEY` (random, generated at deploy, never stored elsewhere) and plain `PUBLIC_ORIGIN=https://snowshagal.com`. `workers.dev` is off; the Worker has no fetch handler.
  - Pages checks the key against its SHA-256 in `DISCLOSURE_CRON_KEY_SHA256` (`functions/api/disclosures/_shared.js`), so Pages needs no new secret. A Pages variable of the same name overrides it. To rotate: upload the Worker with a new key and change the hash in the same release.
  - The Worker file has no imports and is uploaded as is (API `PUT /accounts/{id}/workers/scripts/snowshagal-disclosure-cron`, then `PUT …/schedules`).
- **Workflow (manual only)**: `.github/workflows/disclosure-daily-sync.yml` keeps **Run workflow** for backfills; its schedule was removed so the slot never runs twice.
- **Engine**: `scripts/sync-disclosures.mjs` (manual runs)
- **Secret (manual runs)**: `DISCLOSURE_SYNC_KEY` (must be identically configured in GitHub Actions Repository Secrets and Cloudflare Pages Production secrets)
- **Authentication**: `POST https://snowshagal.com/api/disclosures/sync` with header `x-disclosure-sync-key: <key>`
- **Logical date**: GitHub starts the scheduled run up to eight hours late (observed 21:00–00:09 KST). The script still syncs the date of its 16:05 KST slot, never the date it happens to start on. It sends the window explicitly, so `DISCLOSURE_LOOKBACK_DAYS` no longer affects scheduled runs.
- **Catch-up**: each scheduled or undated run reads the previous KRX trading day through its own date (for example Monday 10-05, a KRX holiday, reads 10-02..10-05). One failed or skipped day therefore comes back with the next passing run. If a year is not in the KRX calendar yet, the previous weekday is used instead. The script sends one sync request per day of that window, so a busy week cannot push the window past the page cap (OpenDART lists newest first, so the oldest filings were the ones cut). A failed day does not stop the other days; the alert issue lists the days that failed.
- **Backfill**: **Run workflow** with `date=YYYY-MM-DD` syncs exactly that day. Date Guard keeps backfilled and catch-up filings `admin_only`; publish them from Admin if wanted.
- **Truncation**: a run whose read hit `DISCLOSURE_DART_MAX_PAGES_PER_CLASS` (`truncated`) fails instead of passing. Because each request is one day, this only happens when a single day has more than 1,000 filings in one class; raise the cap (at most 20) then. Each daily request makes at most classes × pages OpenDART calls (default Y,K × 10 = 20). Calls are reserved in D1 against `DISCLOSURE_DART_DAILY_BUDGET` (default 1,000, clamped below 19,000), which stays under OpenDART's 20,000 calls a day per key.
- **Idempotency**: Existing `upsertFiling()` ensures safe repeated runs (e.g. manual admin sync at 15:55 followed by automated sync at 16:05). Re-reading a day never duplicates a filing and keeps `manual`, `suppressed` and `auto` decisions.
- **Failure Alerting**: Failed runs open or update the GitHub Issue `[Alert] OpenDART daily sync failure` (`<!-- snowshagal-disclosure-sync-alert -->` marker). The issue records the dates still not synced (`<!-- snowshagal-disclosure-sync-pending: … -->`) and the latest failure report. For a Cloudflare-generated error the report also carries `http_status`, `content_type`, `cf_ray` and the allowlisted `cloudflare.*` fields (`error_code`, `ray_id`, …), with the sync key redacted. A passing run closes the issue only when its range covered every pending date. Otherwise it comments what was recovered and what is still missing. An issue opened before date tracking existed is never auto-closed.

### Market calendar sync

- **Workflow**: `.github/workflows/calendar-daily-sync.yml` (16:40 KST weekdays) runs `scripts/sync-calendar.mjs`, which calls `POST /api/calendar/sync` and then `?scope=company-names`.
- **Status codes**: every source answered → `200`; one or more sources failed → `207` with `ok: false` and the failed sources named in the body. Not a 5xx: Cloudflare replaces a 5xx answer from a Function with its own error document when the caller asks for JSON, so the runner only ever saw "Error 502: Bad gateway" and reported `internal` (Dec 2026). The script still reads a 502 body from an older deployment.
- **BEA (PCE dates)**: reads `https://www.bea.gov/news/schedule` (this year's remaining releases) and `/news/schedule/next-year`, committed as one set. After the year's last Personal Income and Outlays release (late December) this year's page lists none; in December and early January that is accepted only if the page is still BEA's Release Schedule page and next year's page parsed. Next year's page failing or being empty (January) is a note, not a failure. The cancel sweep covers only the dates that were read.
- **Failure Alerting**: failed runs open or update the GitHub Issue `[Alert] Market calendar sync failure` (`<!-- snowshagal-calendar-sync-alert -->` marker) with the named sources.

## Report publishing dependencies

For `/admin/` publishing to work, production needs:

- `GITHUB_TOKEN` secret
- `AUTH_DB` binding and active administrator session
- GitHub token still valid and scoped to this repository with Contents read/write permission
- Cloudflare Pages Git integration operational

The publisher writes the report HTML, optional cover image, and both post data files in one Git tree/commit to reduce partial publication states. Cover images are limited to JPG, PNG, or WebP files up to 4MB and are stored separately under `covers/`; original files under `reports/` are not modified to embed the cover.

Publishing accepts only `lang=ko|en`. Korean reports retain the existing `reports/` layout, while English reports are stored below `reports/en/`. Optional translation relationships are stored as `translationGroup` metadata in both synchronized post data files. Legacy records without `lang` remain Korean and are not bulk-rewritten.

All publishing and management operations require an authenticated admin session, matching exact `Origin` (`https://admin.snowshagal.com`), and valid CSRF token. Preview, the former Pages Production hostname, and local validation must never perform a real publish, update, or delete.

`/api/manage` uses the same secrets and repository permissions. It reads `data/posts.json` from the exact current `main` commit, creates one commit containing all requested metadata/report/cover changes, rechecks the branch ref, and updates it with `force: false`. If `main` moves during the operation, the API returns HTTP 409 and the administrator must refresh before retrying. Delete operations are limited to canonical paths under `reports/` and `covers/`.

After a successful update or delete, `/admin/manage/` polls the Production `/data/posts.json` with cache busting for up to about 90 seconds. Updates must match the API-returned post metadata and any new cover must return HTTP 200 before the UI reports deployment complete. Deletes complete only after the post ID disappears. A delayed deployment check remains a successful GitHub save and is presented as a non-error state.

Cloudflare Preview validation must not perform real `/api/manage` mutations. The management client treats branch Preview, the former Pages Production hostname, localhost, IP hosts, and unknown hosts as read-only. The API additionally restricts human-admin mutations to the approved Production hosts and exact matching origins. Use local file previews and mocked API tests on Preview.

### Large report images and Worker CPU

Reports carry most pictures as inline base64. The middleware moves every image of `INLINE_IMAGE_MIN` (150,000) base64 characters or more out of the page (`functions/_report-images.js`). Hashing those images on every view, and reading a whole report again on every `/report-img/` cache miss, was the main source of the Workers free-plan CPU overruns (10 ms per request) in 2026-11 and 2026-12.

`node scripts/extract-report-images.mjs` writes each such image once to `report-images/<hash>.<ext>` (the same 16-hex SHA-256 prefix the `/report-img/` address uses) and lists it in `data/report-images.json` with a fingerprint of its base64 and its intrinsic size. The report files under `reports/` are not changed.

- A report view looks each large image up by that fingerprint and points it at `/report-images/<hash>.<ext>`: no hashing, no base64 decoding.
- Pages serves `/report-images/*` as static files, outside Functions (`_routes.json`), with a one-year immutable `Cache-Control` (`_headers`).
- An existing `/report-img/<hash>.<ext>?r=…` address of a listed image answers one `301` to that file without reading the report.
- An image the list does not hold (a report uploaded or replaced since the script last ran) keeps the old hash path and still works, only slower. The test suite warns about such images but does not fail.

**After publishing or replacing a report with large inline images**, run the script, check `node scripts/extract-report-images.mjs --check`, and commit `report-images/` with `data/report-images.json`. The admin publisher does not run it: a Worker cannot hash a multi-megabyte report within the free CPU limit, and a separate bot commit would race the publisher's `force: false` ref update. Recent Daily reports have no images above the threshold.

`_routes.json` excludes only image folders (`/covers/*`, `/report-images/*`, `/assets/brand/*`, `/assets/social/*`). Scripts, styles and `/data/*` stay on Functions so the admin-host allow-list in the middleware still applies to them. Excluded paths no longer receive the middleware's Preview `X-Robots-Tag` header.

### Market data edge cache and D1 reads

A Pages Function response is never cached at the edge by itself; its `s-maxage` does nothing. Before 2026-12, every market page view and every market API call re-ran its D1 queries, including scans of all of `market_close_snapshots` (the archive, indicator, date and `/market/` pages, `/api/market/dates`) and a `sqlite_master` probe per optional table. With hundreds of sessions that put D1 at 75% of the free plan's 5 million rows read per day.

`functions/_edge-cache.js` keeps those answers in the existing Cloudflare Cache API (named cache `snowshagal-edge-v1`), per hostname and per data center. No binding, table or migration is required.

- Cached: `/market/` date, archive, indicator, sector and flow pages (`edgeCachedResponse`), the `/api/market/*` read APIs, `/api/calendar`, `/api/announcements` and `/api/disclosures/feed` (`edgeCachedGet`), the middleware's initial data for `/market/` and `/` (`edgeCachedValue`), the final-session index shared by the indicator loaders, and the admin disclosure totals.
- Lifetimes (`EDGE_TTL`): APIs and initial data 5 minutes, pages 10 minutes, session pages older than 7 days 6 hours, calendar 10 minutes, admin disclosure totals 1 hour.
- Only `200` GET responses without `Set-Cookie` are stored. Responses carry `X-Edge-Cache: HIT|MISS`; the original `Cache-Control` and `ETag` are kept, so browsers behave as before.
- Every cache key includes a data version kept in the same cache. A successful `POST`/`PUT`/`PATCH`/`DELETE` under `/api/market/`, `/api/admin/`, `/api/disclosures/` or `/api/calendar/` bumps it (`changesCachedData` in the middleware), so the data center that took the write serves fresh data at once. Other data centers show it within the lifetime above (at most 10 minutes for a new session page).
- `functions/_table-check.js` remembers that an optional table exists for the life of the isolate, so the `sqlite_master` probe runs once instead of on every request.
- Without `caches` (unit tests, local tools) every helper calls the handler directly.

Measured locally with 240 sessions (`wrangler pages dev`, rows read per request; after = first miss / later hits within the lifetime): archive 377 → 377 / 0, KOSPI page 329 → 283 / 0, session page 245 → 63 / 0, `/market/` 726 → 544 / 0, home 117 → 69 / 0, `/api/market/dates` 240 → 0, `/api/market/latest` 49 → 0, `/api/announcements` 29 → 0.

To check a page in Production: `curl -sI https://snowshagal.com/market/archive/ | grep -i x-edge-cache` twice; the second answer should be `HIT`.

### Verification after an approved HTML correction

Existing report source edits, deletions and moves fail the ordinary push, PR and local verification. An authorized HTML replacement through the existing admin screen updates one source and synchronizes posts and search in one Git commit. That Git commit does not carry durable evidence of the editor's authorization, so its initial push check may fail.

After reviewing the replacement text and all related data changes, the repository owner can run **Verification Gate** from GitHub Actions on `main`. Enter the full parent commit `editorial_base`, the last correction commit `editorial_head` and the ordered JSON array `editorial_reports`. For each correction supply `{"path":"reports/example.html","before":"<old file SHA-256>","after":"<new file SHA-256>"}`. Hash Git blob bytes, including their original line endings. The commits pin the complete before and after trees, including metadata. Submit one group of consecutive HTML-only correction commits per run.

The dispatch uses the GitHub repository, workflow, branch and owner identity. It verifies each approved transition, report identity and dates, permitted tag synchronization, and the generated posts, search and glossary artifacts. The rest of the checkout still undergoes the ordinary report protection and the full test, syntax and SEO checks. Cover replacements, report deletions and moves, and corrections containing application code remain outside this approval path. The original push run stays in the history. Record both the new dispatch URL and the actual deployed revision in the release evidence.

Search Console should use a Domain property for `snowshagal.com`, verified with its Google-provided DNS TXT record. After verification, submit `sitemap.xml` and inspect the apex homepage. Do not commit a verification token or add it to application secrets.

### Sitemap recovery

`/sitemap.xml` lists the site's pages and published reports. The market section (`/market/`, `/en/market/`) is left out entirely and disallowed in `robots.txt` (2026-12-19) so crawlers spend their visits on reports. Those pages stay public, and readers reach them from reports and the menu. Building the sitemap reads only `data/posts.json`, never D1. It serves complete fresh XML with `X-Sitemap-Source: fresh` and a 300-second public lifetime. A sitemap built within the last hour (`SITEMAP_REUSE_MS`) in the same data center is served again with `X-Sitemap-Source: cached`. A newly published report therefore appears in the sitemap within about an hour. It retains the last complete XML for up to seven days in the Cloudflare Cache API namespace `snowshagal-sitemap-v3`, scoped to each hostname and Cloudflare data center. No binding or migration is required. When a source fails, the handler serves that complete snapshot with `X-Sitemap-Source: last-known-good` and `Cache-Control: no-store`, or returns `503`, `Retry-After: 60`, and `no-store` when no snapshot is available.

After deploying to Preview, compare the URL and locale pairs against the branch's report data, check that a successful request warms the cache, and review `sitemap_generation_failed` and `sitemap_recovered` during a Preview-only outage test.

The root `404.html` is required for Cloudflare Pages to return an actual HTTP 404 instead of using `index.html` as an SPA fallback for unknown paths. Pages Functions middleware must leave redirect and error responses unchanged apart from the existing Preview `X-Robots-Tag` header, with one exception: an existing report's legacy `/reports/<path>.html` address, which Pages answers with its own 308, is upgraded to a single `301` to the extensionless canonical URL `/reports/<path>` with the query string preserved (a missing report keeps its direct 404). A report renamed after publishing is listed in `RENAMED_REPORTS`, and its old address answers one `301` to the new file. Root search-engine verification files are outside `/reports/` and are served with HTTP 200 through `_redirects` 200 rewrites (`yandex_9866f357776964b4.html`, `naver96f43741acd96bcdeb679f22cddc4a80.html`); without the rewrite Pages would 308 them to the extensionless path. Daum Webmaster Tool ownership is a `#DaumWebMasterTool:` comment line at the bottom of the static `robots.txt`; Daum re-reads it on every sign-in, so do not remove it (the PIN used to sign in is the owner's and is not stored in Git). After changing this behavior, verify both a random root path and a random `/reports/` path on Preview before Production deployment.

### Daum Webmaster collection seeds

Authenticated registration for `https://snowshagal.com` was confirmed in Daum
Webmaster on 2026-11-19. Its root-page diagnostics returned HTTP 200, allowed
collection and readable title/description/link data. The partial-block notice
refers to the intentional `/admin/` and `/api/` exclusions; do not unblock them.

The Seed URL forms accepted these submissions, each with `수집요청이 완료되었습니다.`:

- Atom feed (KO): `https://snowshagal.com/rss.xml`
- Atom feed (EN): `https://snowshagal.com/en/rss.xml`
- Sitemap: `https://snowshagal.com/sitemap.xml`

Both feeds were valid XML with 50 current-language entries; the sitemap was valid
XML with 464 URLs at this check. These are snapshot counts, not fixed invariants.
The feeds and sitemap update through the existing publishing flow. Daum supports
Atom and periodically visits registered seeds; acceptance does not prove that
every linked page has been crawled or indexed. See its [Seed URL help](https://cs.daum.net/faq/service/15/category/4118/detail/38543).

Daum document analysis successfully extracted HOME and `basics-data-guide-01-krx-net-buying`.
The new Korean Research No15 returned an access/response error in that tool,
while its public canonical URL answered 200 promptly, including a request using
Daum's documented user-agent. The cause remains unconfirmed; this is neither
evidence that all reports are blocked nor a claim that this report is indexed.
No report source, robots policy, PIN or crawler-security configuration was changed.

### IndexNow (Bing with Naver as a reviewed fallback)

The workflow plans changes from Git using the latest successfully deployed Production main and the journal's last scanned SHA. Reports use each locale's canonical URL, normalized source and meaningful catalog metadata. Tag order, correction timestamps, shared asset version strings and common header or CSS changes do not form content events. The Git scan also covers the Research Tools landing pages and tool content in the initial HTML, plus both H.10 pages when the committed official edition pointer changes. Dated Market sessions (`/market/YYYY-MM-DD/`) are disallowed in robots.txt and are not announced; publishing a Daily announces only the report. D1-only Market or disclosure updates and external-script-only tool changes are outside this detection contract.

The existing Cloudflare check-run waiter confirms success on the exact SHA. A read-only Cloudflare Pages project lookup then verifies that the deployment is the active Production revision for main and the public apex. The Actions job compares the live public HTML to the deployment's unique Pages address, excluding apex-only analytics, engagement, and email-obfuscation markup. Both must serve complete HTML with the same expected canonical, and the public response must be indexable. Reports additionally require the catalog-managed report-shell attribute and must not carry the report fallback's no-store directive. Normal no-cache responses remain eligible. The job rechecks the active deployment after recording the attempt and before each engine request. A rollback to any other deployment halts submission even if main has not moved. H.10 also requires the expected edition in both HTML responses and the current public JSON pointer. A Git-backed deletion needs both responses to return 404/410. A declared move needs permanent redirects to the exact public canonical and a verified destination. Other HTTP responses, stale or incomplete HTML, 429, and temporary network errors leave the entry pending. No administrative or Pages URLs enter a submission payload.

Pushes and scheduled recovery use a single serialized GitHub Actions job and a dedicated GitHub issue body as the durable journal. The cursor and pending entries are written together before processing. Newer deployments replace superseded pending versions and carry forward unaffected pending work. The current Git tree must still support each held or failed intention. A withdrawn redirect is cancelled and a redirect to a different destination is re-evaluated. A Market session entry left from before 2026-12-17 is cancelled. A cancelled queued GitHub run can be recovered by a later run scanning from the saved cursor. The issue stores URL, fingerprint, type, SHA, endpoint, attempts, status, last attempt and next due time. Outstanding records are retained, with up to 256 recent accepted receipts. If the issue reaches the safe size cap, the job halts before sending or advancing the cursor. The repository is public, so the state issue and its revision history are public. The encoded record contains public URLs, content fingerprints, Git SHAs, change types, endpoints, attempt times and counts, statuses, and retry times. Treat compression as storage formatting. Keep credentials and engine response bodies out of the issue, workflow output and Git. Its writes do not trigger a Pages build.

Only Bing receives routine notifications. Its participating network shares submitted URLs, so routine duplicate Naver submissions are unnecessary. The existing public verification key and root key file are retained. Each POST carries one URL so errors are isolated. HTTP 200 is an acceptance receipt and HTTP 202 is recorded separately as key validation pending. Neither means indexed, and IndexNow is not a Google indexing channel. A 429 applies the later of Retry-After and exponential backoff to the endpoint. Temporary failures use a 15-minute initial backoff, capped at 24 hours, and the scheduled recovery runs every four hours when enabled. Eight failed public probes or submission attempts lead to operator review. Non-retryable engine HTTP statuses such as 400, 403 and 422 require review before retrying. An interrupted HTTP request can be accepted by the engine before its receipt is saved. The journal records an in-flight attempt first to delay replay, but exactly-once delivery cannot be guaranteed. [IndexNow protocol](https://www.indexnow.org/documentation) · [FAQ](https://www.indexnow.org/faq) · [Naver Search Advisor](https://searchadvisor.naver.com/guide/indexnow-request)

#### Dry-run and activation

- Preview and local tests use mock engine responses. To audit the committed change list with zero HTTP requests, run `node scripts/indexnow.mjs --dry-run --before <full-base-sha> --after <full-end-sha>` or use Actions → IndexNow → `plan`. Review recent missed URLs individually. The workflow has no whole-sitemap mode.
- Merging and enabling are separate approvals. After merge, confirm the exact workflow merge SHA and its Production deployment, then set that SHA as `INDEXNOW_START_SHA`. Keep it fixed during the disabled interval so the first run scans every later deployed commit. Review the range between the last audited legacy commit and the merge parent against the old per-URL receipts to catch anything missed during the handoff.
- After approval, create a dedicated state issue with the exact initial body `Snowshagal IndexNow state v1: uninitialized` and set `INDEXNOW_STATE_ISSUE` to its issue number. The job uses `contents: read`, `checks: read`, and `issues: write`. Configure an account-scoped Cloudflare **Pages Metadata Read** token (or **Pages Read** if the narrower grant is unavailable) as `INDEXNOW_CLOUDFLARE_READ_TOKEN` in Actions Secrets. The token is used only for the Pages project GET. Keep `INDEXNOW_ENABLED` unset until the state issue, start SHA and first live run are approved.
- Keep historical recovery separate from forward scanning. Produce an explicit reviewed list of canonical URL and current fingerprint pairs from the read-only Git plan and check which versions already have a trustworthy receipt. After separate approval and while the worker is disabled, seed only those exact still-current intentions as pending in the state issue using the existing journal encoder. Preserve the cutover cursor, existing outstanding entries and receipts. Back up the prior body, validate the decoded journal, and run `inspect` before enabling the worker. Use `reconcile` for the approved live run. Do not rewind the cursor to the start of the historical range.
- To pause, unset `INDEXNOW_ENABLED` and wait for or cancel the active job before repairing state. The read-only `inspect` workflow lists outstanding URLs and fingerprints without enabling submission. After resolving the cause, copy only reviewed failed URL and fingerprint pairs into the `retry_entries` JSON array for `retry-failed`. Missing or stale selections fail before sending. Choose `naver` only for the reviewed entries that need the alternate endpoint. For an unreadable cursor, unauthorized edit, deployment mismatch or capacity error, restore the last valid journal and resume from that cursor after checking Production. Keep the old journal body for audit.

## Comment dependencies

For comments to work, production needs:

- `COMMENTS_DB` D1 binding pointing to `market-research-comments`
- a deployment made after the binding was saved
- Pages Functions enabled and `/api/comments` reachable

Guest comment deletion uses the user's deletion password; administrator comment deletion uses session authentication (`requireAdminMutation`).

## Account & Auth Foundation (`AUTH_DB`)

Phase 1B-A replaces browser-side `ADMIN_KEY` entry with opaque server sessions and CSRF tokens on the isolated admin origin `admin.snowshagal.com`.

### Planned / To be provisioned Cloudflare Resources
- D1 Databases:
  - Production: `market-research-auth`
  - Preview: `market-research-auth-preview`
  - **Important**: Production and Preview `AUTH_DB` must point to completely separate D1 databases; never share the same database between environments.
- Binding Name: `AUTH_DB`
- Secret: `AUTH_PEPPER` (required secret of at least 32 cryptographically random bytes for server-side IP hashing)

### Schema Migration
Schema creation is separate from runtime request paths. Runtime functions validate schema readiness and fail closed with `503 AUTH_SCHEMA_NOT_READY` if tables are missing.

To initialize or migrate the database:
```bash
# Preview DB migration
npx wrangler d1 execute market-research-auth-preview --file=migrations/auth/0001_auth_foundation.sql

# Production DB migration
npx wrangler d1 execute market-research-auth --file=migrations/auth/0001_auth_foundation.sql
```

### Operator Bootstrap Workflow
Admin users are created via the local operator CLI with hidden password prompts (no plain passwords or hashes printed to stdout or logs):
```bash
# 1. Run interactive CLI (prompts for email and hidden password, writes SQL to .bootstrap-admin.sql with 0600 permissions)
node scripts/bootstrap-admin.mjs

# 2. Execute generated SQL to bootstrap admin in D1
npx wrangler d1 execute market-research-auth-preview --file=.bootstrap-admin.sql

# 3. Postflight verification: ensure exactly 1 admin user and 1 matching credential row exist
npx wrangler d1 execute market-research-auth-preview --command="SELECT id, email, role, status FROM users WHERE role = 'admin';"
npx wrangler d1 execute market-research-auth-preview --command="SELECT user_id, password_changed_at FROM password_credentials;"

# 4. Remove bootstrap SQL file after verification
rm .bootstrap-admin.sql
```

### Rollback Procedures
If an operator needs to roll back the auth configuration:
1. **Revoke all active sessions**:
   ```sql
   UPDATE sessions SET revoked_at = datetime('now') WHERE revoked_at IS NULL;
   ```
2. **Reset / Remove Admin user (if bootstrap or postflight verification fails)**:
   ```sql
   DELETE FROM users WHERE email_normalized = 'admin@snowshagal.com';
   ```
3. **Database teardown (if unbinding)**:
   Unbind `AUTH_DB` in Cloudflare Pages Settings → Functions → D1 database bindings. When `AUTH_DB` is unbound, all human admin endpoints fail closed with `503 AUTH_NOT_CONFIGURED` while machine endpoints (`MARKET_PUBLISH_KEY`, `DISCLOSURE_SYNC_KEY`) and public features continue operating seamlessly.

## Security rules

- Never expose Secret values in frontend JavaScript.
- Never commit Secret values to this repository.
- Guest comment content must remain plain text at render time.
- Do not allow arbitrary visitor-supplied HTML uploads.
- `/admin/` can accept raw standalone HTML because publishing is an administrator-only workflow.
- If a credential is accidentally exposed, revoke/rotate it rather than merely deleting the visible copy.

## When deployment settings change

After changing a Secret, Binding, Function behavior, or Pages build setting:

1. trigger or wait for a new production deployment;
2. confirm the deployment succeeds;
3. smoke-test the affected endpoint/UI;
4. test both mobile and desktop if the change affects visible UI;
5. update `docs/ROADMAP.md` if a manual step is still pending.

## Production Cloudflare Configuration Safety

운영 중 환경변수 및 Secret 작업 시 다음 14개 규칙을 엄격히 준수한다:

1. **Production env/secret 전체 object replace 금지**: Cloudflare Pages의 환경변수/Secret 설정 시 기존 객체를 통째로 덮어쓰거나 bulk rewrite하지 않는다.
2. **단일 키 변경**: 환경변수 작업은 반드시 필요한 키 하나씩 수정 또는 추가한다.
3. **변경 전 이름 확인**: 작업 전 `docs/PRODUCTION_RUNTIME_ENV.md`의 목록과 대조하여 변수명의 대소문자 및 철자를 확인한다.
4. **Secret 원문 노출 금지**: Secret 원문은 export, log, git, 채팅, 스크린샷, 임시 파일에 일체 남기지 않는다.
5. **Secret 변경 후 새 Production deployment**: Secret을 변경한 후에는 반드시 새 Production deployment를 생성하여 Functions 런타임 바인딩을 갱신한다.
6. **배포 후 runtime-status 확인**: 새 배포 완료 후 `GET https://admin.snowshagal.com/api/admin/runtime-status`를 호출하여 런타임 상태를 확인한다.
7. **Publisher 관련 변경**: `githubTokenConfigured=true`, `githubRepoRead=true`, `githubHttpStatus=200`을 확인한다.
8. **Market 관련 변경**: `marketPublishKeyConfigured=true`를 확인한다.
9. **Cover 관련 변경**: `browserRenderingConfigured=true`를 확인한다.
10. **Disclosure 관련 변경**: `GET /api/disclosures/latest?limit=1`에서 `sourceConfigured=true`, `llmConfigured=true`를 확인한다.
11. **Analytics 관련 변경**: `GET /api/analytics?range=1` 성공(HTTP 200)을 확인한다.
12. **Optional Secret 판정**: `disclosureSyncKeyConfigured=false`는 정상이며 장애로 판정하지 않는다.
13. **작업 분리**: Cloudflare configuration mutation과 application code migration을 동일 작업에서 섞지 않는다.
14. **작업 종료 전 보고**: Production secret/config를 변경하는 작업은 변경 전/후 inventory를 보고한 뒤 종료한다.

## Deployment smoke layers

Repository verification and deployed-site smoke are intentionally separate:

- `node scripts/verify.mjs` is hermetic, local, and read-only. It does not contact
  Production or Preview. Its step 4 is the repository-mode SEO integrity audit
  (`node scripts/audit-seo.mjs`): every public indexable page and report is rendered by the
  real middleware and checked for canonical, title/description, hreflang pairs, JSON-LD,
  referenced image files, indexability, `<html lang>` and the exact sitemap set. A hard
  failure fails verification; length warnings never do.
- `node scripts/audit-seo.mjs --origin=<preview-or-production-url>` runs the same checks over
  HTTP for every sitemap URL (6 concurrent requests), plus legacy `.html` → 301 for every
  report, a missing-report 404 and the two verification files. On a Preview it also requires
  `X-Robots-Tag: noindex, nofollow`. It is a QA command and is not part of CI. `--json`
  prints one machine-readable result object.
- `node scripts/smoke-site.mjs --origin https://snowshagal.com --mode production` performs
  GET-only Production checks.
- `node scripts/smoke-site.mjs --origin <branch-preview-url> --mode preview` runs the same
  checks and additionally requires the existing Preview `X-Robots-Tag: noindex` policy.

The smoke engine loads current `data/posts.json` to select the latest real KO and EN report;
it does not hardcode a report URL. It verifies the two homepages, all ten locale/category
routes, latest Clean report URLs, legacy `.html` 301 redirects and destinations, a
deterministic 404, dynamic sitemap structure/current populated categories, report/home
canonicals, `/api/market/latest`, and comments GET. API numbers and comment counts are not
fixed. No POST, PUT, PATCH, or DELETE request is made.

A report added by the commit being smoked can still answer 404 for a few seconds after
Cloudflare reports the deployment complete: between 2026-08-31 and 10-02, 20 of 80 publish
runs saw that 404 2.1–10.1 s after the check-run completed, while the next request was
already 200. Only the four latest-report checks (Clean URL and legacy `.html` redirect, KO
and EN) therefore ask again after a **404**, every 5 s, within one 90 s window that starts
with the smoke and is shared by all four. Every retry is logged as `RETRY` with the attempt
and `cf-ray`; a check that passed after retrying says so on its `PASS` line. A 404 still
there when the window closes fails with the attempt count, the time waited and the last
`cf-ray`. Any other status (500, 503, 524, a 308 instead of 301, …) fails on the answer it
got, the canonical and redirect checks apply to the eventual answer unchanged, and a 404 on
any other route is never retried. A truly missing report therefore adds at most 90 s to a
failing run.

`.github/workflows/deployment-smoke.yml` runs on `push` to `main` and may also be dispatched
manually from `main`. It does **not** smoke Production immediately after the push. The job
queries GitHub check-runs for the exact `${GITHUB_SHA}` and waits for the check named
`Cloudflare Pages` from the `cloudflare-workers-and-pages` GitHub App to complete with
`conclusion=success`. Polling is bounded to 36 attempts at five-second intervals (about
three minutes). A missing, failed, cancelled, or timed-out Cloudflare check stops the job
before Production smoke begins.

This is the repository's available deployment-completion signal: Cloudflare's GitHub App
reports that the exact main commit finished deploying and exposes its deployment ID. The
public site does not currently expose an independent commit/version marker, so the smoke
cannot prove the served HTML SHA by reading the site itself. If Cloudflare skips the build
and therefore creates no check-run, the workflow fails rather than inspecting the previous
Production and reporting PASS. Automatic rollback is deliberately out of scope.

Disclosure company names (`disclosure_company_names`, see `docs/DISCLOSURES.md`) need the checked-in idempotent migration before the code that reads them ships, because the public feed does not create tables:

```bash
npx wrangler d1 execute market-research-comments-preview --remote --file=migrations/comments/0008_disclosure_company_names.sql
npx wrangler d1 execute market-research-comments --remote --file=migrations/comments/0008_disclosure_company_names.sql
```

Status (2026-12-17): migration `0008` is applied to Preview and Production.
