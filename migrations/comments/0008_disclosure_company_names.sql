-- Official English company names for the public disclosure feed, from
-- OpenDART's company overview (company.json, corp_name_eng). One row per DART
-- corp_code, written by /api/disclosures/sync once per company (and retried at
-- most once per Seoul day while DART has no English name); the feed reads it
-- with a primary-key join. An empty corp_name_en means DART had none.
-- Idempotent: safe to run again. No other table is touched.
CREATE TABLE IF NOT EXISTS disclosure_company_names (
  corp_code TEXT PRIMARY KEY,
  stock_code TEXT NOT NULL DEFAULT '',
  corp_name_en TEXT NOT NULL DEFAULT '',
  checked_date TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
