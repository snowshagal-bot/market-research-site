# Search index sharding and cutover

Phase 4D.2B for [issue #285](https://github.com/snowshagal-bot/market-research-site/issues/285) runs on a Draft PR and Cloudflare Preview. This branch contains both search formats. The compatibility measurements below set the limits of that arrangement.

## Format and publication

- The canonical manifest records ID order, canonical bucket files, locale body references and locale search details. SHA-256 covers each canonical file and the manifest. A reader checks file bytes, ID membership, order, and catalogue identity and metadata before accepting the reconstructed rows.
- The deterministic UTF-8 ID hash selects one of 16 canonical buckets and one of four body buckets per locale. Within a bucket, IDs sort by code-unit order. Overflow splits at record boundaries, targeting 2 MiB for canonical and 8 MiB for body files. An individual record can occupy a larger file up to 20 MiB. An over-limit input fails the operation before the ref advances. Neither the extractor nor ranking changed.
- Existing v2 metadata remains the first request. Part zero carries the immutable body and details references. The current locale's first nonempty query loads these files with Subresource Integrity. Metadata matches are available during loading. On error they retain the incomplete-search status and retry reloads metadata. Full results and glossary entries are disclosed together only after all required references and report IDs match.
- On a manifest-enabled tree, the administrator publisher and manager stage the report, catalogue, tags, legacy output and affected v3 artifacts against the same parent SHA. A tag change on a translation includes its partner ID. Unchanged v3 shards keep their existing Git blobs. Obsolete v3 paths are deleted from the new tree. The manifest does not exist on the current Production tree, whose publisher and search continue to use legacy files. The local generator uses the same format when a manifest exists or when run with `--sharded`. `--artifacts-only --sharded` derives both formats from the existing index without extracting reports again.
- The Git writer uses the existing base-tree/commit/non-force ref update. Aborted file writes leave unreferenced Git objects. When main changes, a fresh request must use the new parent and revalidate the operation. The owner-approved editorial correction check reconstructs both editions from the approved source change and verifies the exact new and deleted shard paths.
- This compatibility branch retains the global legacy metadata, v2 locale metadata and monolithic bodies. A cached v2 client can still use the legacy body with its matching metadata revision. V3 browser blobs are immutable. The active tree contains the active v3 blobs only. An older open tab can use its cached immutable blobs; a missing old blob is handled as incomplete search until retry loads active metadata. Historical commits retain the generated files for recovery.

## Measured capacity

Measured with the 411-report snapshot at `44ccca2f6fb992040bbd035ffc86930ea1078d6d` and the Phase 4D.2A length-preserving synthetic method. The dual and v3-only figures include canonical shards in the estimated static count. V3-only is a projection that removes four legacy artifacts. It was generated and exercised locally without a deployed writer in that mode.

| Reports | Largest dual file (MiB) | Largest v3-only file (MiB) | Static files legacy / dual / v3-only (estimate) |
|---:|---:|---:|---:|
| 411 | 13.34 | 1.87 | 2,051 / 2,078 / 2,074 |
| 500 | 16.05 | 2.28 | 2,407 / 2,434 / 2,430 |
| 1,000 | 32.40 | 4.31 | 4,409 / 4,443 / 4,439 |
| 2,000 | 64.67 | 7.99 | 8,412 / 8,465 / 8,461 |
| 5,000 | 162.24 | 8.00 | 20,422 / 20,539 / 20,535 |

At 1,000 and 2,000 reports the dual layout exceeds the Pages individual asset limit. At 5,000 reports the estimated file count also exceeds the free plan limit after dropping the legacy search artifacts. The Verification Gate warns at 20 MiB per search file and 16,000 estimated static files. Review cover derivatives and the upload package as a separate #285 task for that scale. [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/)

| Reports | KO body gzip MiB, legacy → v3 | EN body gzip MiB, legacy → v3 | New publication REST calls, legacy → dual | New publication write MiB, legacy → dual |
|---:|---:|---:|---:|---:|
| 411 | 2.09 → 2.09 | 2.18 → 2.18 | 20 → 25 | 28.19 → 31.26 |
| 500 | 2.52 → 2.46 | 2.64 → 2.57 | 20 → 26 | 33.90 → 37.37 |
| 1,000 | 5.09 → 4.55 | 5.33 → 4.82 | 23 → 29 | 68.11 → 73.05 |
| 2,000 | 10.06 → 8.13 | 10.55 → 8.72 | 26 → 32 | 135.41 → 143.97 |
| 5,000 | 25.25 → 16.60 | 26.23 → 17.72 | 36 → 42 | 338.92 → 344.27 |

Initial search at the current size remains one request per locale. The gzip size went from 34.0 to 34.6 KiB in KO and from 30.2 to 30.8 KiB in EN. The first query uses five v3 requests per locale at the current size. Synthetic repeated text compresses unusually well at large scales. Request and transfer measurements for the writer use the real handler with an intercepted GitHub transport.

For the 411-report sample, edit, correction and delete changed 2, 6 and 6 v3 tree paths respectively, including manifest and removals. API calls were 19→22, 20→25 and 20→25. Writes were 28.00→28.85, 27.96→30.21 and 27.95→30.21 MiB. At 2,000 reports, they wrote 137.44, 144.76 and 144.76 MiB in dual mode. Local Node publication CPU at 411 reports was 329→360 ms and at 2,000 was 1,437→1,626 ms. Sampled process RSS was 324→344 MiB and 1,119→1,144 MiB respectively. These RSS readings include the test harness, in-memory transport and fixtures. Actual Cloudflare Worker request CPU and isolate memory were unavailable. [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)

The measured 150 Phase 4D.2A searches and 20 extra queries produced identical result URLs, order and rendered snippets/highlights. On local Chrome, the 411-report mobile run at 3 Mbps and 100 ms latency completed full results in about six seconds for both formats. Injecting a body 503 kept the incomplete-search state and retry recovered it in both languages. Local unthrottled Chrome at 2,000 reports finished the first body query in 207–278 ms for legacy and 136–151 ms for v3 across the measured viewports. These are local runs with gzip and controlled network conditions.

## Phase 4D.2C production conditions

1. Move heavy index generation and validation to the existing controlled local publisher or GitHub Actions. Verify authorization and preserve the administrator request contract. Keep a trusted base SHA, verify the catalogue and changed report/shard blobs, and advance main atomically. Rebuild against the new parent after conflicts and prove that manual publishing and editorial approval remain usable.
2. Validate writer and reader together against 1,000 and 2,000 reports in an isolated environment. Confirm effective public cache headers, runtime CPU/headroom, race recovery, older cached pages and clients, and exact deploy-SHA smoke before approving a Production switch.
3. Retain legacy compatibility only for a measured stale-client overlap. Recheck HTTP cache lifetimes, older loaded clients, and rollback readiness before removing legacy body, legacy global metadata and the monolithic canonical file from generation and deployment. Update remaining local, administrative and verification consumers in the same approved cutover. Monitor asset file count independently of individual shard size.
4. Roll back from the latest main. Build the compatible search output from its catalogue and latest report bodies, verify the generated artifacts, and commit the reader and derivatives together. Keep the intervening reports and deletions. A blanket revert of an older Pages deployment can temporarily hide subsequent publications. In the isolated Git exercise, a rollback commit recreated legacy search on the latest catalogue while preserving both a later publication and a later deletion.
