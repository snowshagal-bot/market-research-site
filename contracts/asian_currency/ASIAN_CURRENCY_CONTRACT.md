# Asian Currency Comparison data contract

Schema 1 and methodology 1 cover daily New York noon buying rates for cable transfers, quoted as local currency units per one US dollar. The Board of Governors publishes the preceding week’s business-day observations together, normally Monday 16:15 America/New_York, with federal-holiday deferral to the next business day. The elapsed age of an observation differs from publication latency. The collector stores the official calendar date separately from the scheduled time and its own UTC collection timestamp. The country tables provide the latest available vintage. [H.10 methods](https://www.federalreserve.gov/releases/h10/about.htm) · [schedule](https://www.federalreserve.gov/releases/h10/) · [reuse](https://www.federalreserve.gov/disclaimer.htm)

|Currency|Official series ID|Country table|Unit|
|---|---|---|---|
|KRW|H10/H10/RXI_N.B.KO|[South Korea](https://www.federalreserve.gov/releases/h10/hist/dat00_ko.htm)|KRW/USD|
|JPY|H10/H10/RXI_N.B.JA|[Japan](https://www.federalreserve.gov/releases/h10/hist/dat00_ja.htm)|JPY/USD|
|TWD|H10/H10/RXI_N.B.TA|[Taiwan](https://www.federalreserve.gov/releases/h10/hist/dat00_ta.htm)|TWD/USD|

Country HTML is the configured path. The Board announced retirement of DDP packages on March 31, 2027 and removal of DDP pages on July 1, 2027. The rollout notice also describes release-page XML and migration to FRED. The collector checks the country and exact quote unit before parsing. Any future fallback needs a separate identity, units, rights and overlap check. [Board notice](https://www.federalreserve.gov/releases/h10/)

## Published files

- `current.json` contains the hash of the current edition. Revalidate on each use across page loads. The site uses a page-session promise cache. A reload checks the current pointer.
- `v/<sha256>.json` is the edition. It contains schema and methodology, ordered series IDs, sources and units, observation/publication frequencies, actual official release date, scheduled time, UTC retrieval time, first/last common and latest source dates, counts, a hash of the normalized observations, three hashes of the original HTTP bodies, ordered historical chunk references, a recent chunk reference and optional correction metadata. Its filename is the SHA-256 of the file bytes, including the terminating LF.
- `rows/<sha256>.json` contains ascending non-overlapping arrays `[date, KRW, JPY, TWD]`. Positive decimal strings preserve source precision. `null` means official ND. The numeric sentinel `0` means a missing source row, never a quote. Weekends are outside the daily scaffold. History is divided by year outside a trailing 400-calendar-day chunk.
- Corrections store prior edition, date, currency, prior and current quote, and detection time. The enclosing edition path identifies the new edition. Source revision time and reason remain unknown when the feed supplies no event metadata. An existing valid quote becoming ND, a vanished row or mixed official dates stops promotion. Unchanged normalized data and metadata keep their existing version even if HTML markup or retrieval timestamps differ.

Each collection writes immutable referenced objects first and replaces the current pointer with one filesystem rename. Publish the complete Git tree in one Pages deploy. A lock prevents concurrent writes. After interruption, verify the old pointer and confirm no collector is running before clearing a stranded `.collector-lock` directory. Never copy incremental files straight into an active serving directory. A failed collection cannot supersede the last successful version.

## Meaning and display

For source rate S, `100 × [S(start)/S(end) − 1]` is the change in the currency’s US-dollar value, and `100 × S(start)/S(t)` is the normalized index. Compute relative gaps from unrounded fractions and round half up at display precision. Endpoints require common data. Mid-period gaps break the lines. Quote direction, costs and non-causal interpretation appear in the pages. Default uses the latest common observation and the common day on or before seven days prior. Month-based periods clamp to the target month-end and use the first valid date on or after the resulting target. Custom dates require an exact match and can be equal.

Fragments `#m=1&from=YYYY-MM-DD&to=YYYY-MM-DD` use the current edition. Appending `&data=<hash>` selects that edition exclusively. Only the bare KO and EN URLs appear in the sitemap, with their own canonicals. Fragments stay local to the browser. Arbitrary query variants declare the bare canonical.

## Operating and retaining editions

Run `node scripts/collect-asian-currency.mjs --schedule-plan` to inspect the next slots in the current New York calendar week. Without `--write`, a manual collection validates and prints the proposed result. To stage on the Preview branch run `node scripts/collect-asian-currency.mjs --write --output data/asian-currency-comparison`, then `node scripts/build-asian-currency-pages.mjs`. Review version and corrections, run Gate and publish as a single branch change. `--scheduled` is designed for a local poll every 15 minutes. It attempts at 16:15, 16:45, then the next business day at 16:15 ET. After a successful official edition, the remaining slots skip acquisition. Run only one invocation per slot. Manual collection can recheck same-edition corrections. Preview work requires no Windows task installation.

The current operating proposal is to preserve 13 weekly vintages plus versions that matter to published citations, reviewing the asset inventory quarterly. The collector retains all written past objects until deliberate maintenance. Prune only unreferenced row chunks after the pointer/edition review and keep a Git restore path. Archived chunks are reused across editions when bytes agree. No long-term availability guarantee attaches to a citation. A missing archived edition yields an explicit error and a link to the current one.

The data files are Pages assets behind existing host-policy middleware. That path keeps the admin hostname allowlist effective. There are no D1 accesses or visitor requests to the Fed. The current pointer sets max-age 0 with revalidation. Version JSON and row objects set one year, immutable. The client derives waiting status when the scheduled release is due and current data still has an earlier publication date. Waiting status changes on the clock without altering the edition or its HTTP representation. The initial HTML shows the packaged last good edition.
