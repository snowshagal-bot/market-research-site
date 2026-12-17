import {
  COMPANY_NAMES_TABLE,
  FILINGS_TABLE,
  DisclosureError,
  compactDate,
  extractBaseReportName,
  extractCorrectionType,
  kstDate,
  parseJsonObject
} from './_shared.js';
import { translateCorrectionType, translateReportName } from './_title-en.js';

/**
 * The public disclosure feed, as one server-side computation.
 *
 * `/api/disclosures/feed` and the server-rendered `/disclosures/` page both
 * call this, so the JSON a browser fetches and the HTML a crawler reads are
 * the same selection: the same date, the same filings, the same order.
 */

/** Query parsing exactly as the feed endpoint has always read it. */
export function feedQuery(searchParams) {
  return {
    queryDate: searchParams.get('date'),
    showAll: searchParams.get('all') === 'true' || searchParams.get('all') === '1'
  };
}

/**
 * Returns the feed body (`ok: true` shape). Throws when the database cannot be
 * read; callers decide what a failure looks like for them.
 */
export async function loadDisclosureFeed(env, { queryDate = null, showAll = false, now = new Date() } = {}) {
  const todayKst = kstDate(now);
  const limit = showAll ? 100 : 10;

  // Public GETs use the deployed schema. Administrative callers own migration
  // and seeding. A single read also pins the date, count and rows to one DB snapshot.
  const db = env?.COMMENTS_DB;
  if (!db) throw new DisclosureError('DB_NOT_CONFIGURED', '공시 모니터 데이터베이스가 연결되지 않았습니다.', 503);
  const requested = queryDate ? compactDate(queryDate) : '';
  const published = "publish_status IN ('auto', 'manual') AND (superseded_by = '' OR superseded_by IS NULL)";
  const rows = await db.prepare(`WITH target AS MATERIALIZED (
      SELECT coalesce(?1, (
        SELECT rcept_dt FROM ${FILINGS_TABLE} WHERE ${published} ORDER BY rcept_dt DESC LIMIT 1
      ), ?2) AS receipt_date
    ), totals AS MATERIALIZED (
      SELECT count(*) AS total FROM ${FILINGS_TABLE} WHERE ${published}
        AND rcept_dt = (SELECT receipt_date FROM target)
    ), shown AS (
      SELECT rcept_no, rcept_dt, corp_code, corp_name, stock_code, corp_cls, report_nm,
        source_url, rule_priority, rule_score, ai_status, ai_json
      FROM ${FILINGS_TABLE} WHERE ${published} AND rcept_dt = (SELECT receipt_date FROM target)
      ORDER BY rule_score DESC, rcept_no DESC LIMIT ?3
    ), selected AS (
      -- One primary-key lookup per shown row; names are stored by the daily
      -- company-name sync, never fetched here.
      SELECT shown.*, names.corp_name_en
      FROM shown LEFT JOIN ${COMPANY_NAMES_TABLE} names ON names.corp_code = shown.corp_code
    )
    SELECT target.receipt_date, totals.total, selected.*
    FROM target CROSS JOIN totals LEFT JOIN selected ON true
    ORDER BY selected.rule_score DESC, selected.rcept_no DESC`)
    .bind(/^20\d{6}$/.test(requested) ? requested : null, compactDate(todayKst), limit).all();
  if (!Array.isArray(rows?.results) || !rows.results.length || rows.success === false) {
    throw new Error('Disclosure feed query returned no date');
  }
  const targetReceiptDate = rows.results[0].receipt_date;
  const totalPublished = Number(rows.results[0].total);

  const formattedDate = targetReceiptDate.length === 8
    ? `${targetReceiptDate.slice(0, 4)}-${targetReceiptDate.slice(4, 6)}-${targetReceiptDate.slice(6, 8)}`
    : targetReceiptDate;

  // English titles come from a fixed table (_title-en.js): string work only.
  // English company names are DART's registered names, stored by the daily
  // company-name sync (null where DART has none). DISCLOSURE_TITLE_EN=off
  // leaves all three fields out, so the feed is exactly what it was before them.
  const englishTitles = String(env?.DISCLOSURE_TITLE_EN || '').trim().toLowerCase() !== 'off';

  const items = rows.results.filter(row => row.rcept_no != null).map(row => {
    const aiResult = parseJsonObject(row.ai_json);
    const baseReportName = extractBaseReportName(row.report_nm);
    const correctionType = extractCorrectionType(row.report_nm);
    const isCorrection = Boolean(correctionType);

    return {
      rceptNo: row.rcept_no,
      priority: row.rule_priority || 'low',
      fact: {
        corpName: row.corp_name,
        ...(englishTitles ? { corpNameEn: String(row.corp_name_en || '').trim() || null } : {}),
        stockCode: row.stock_code,
        corpCls: row.corp_cls,
        reportName: row.report_nm,
        ...(englishTitles ? { reportNameEn: translateReportName(row.report_nm) } : {}),
        baseReportName,
        isCorrection,
        correctionType,
        ...(englishTitles ? { correctionTypeEn: translateCorrectionType(correctionType) } : {}),
        receiptDate: row.rcept_dt,
        formattedDate,
        sourceUrl: row.source_url
      },
      ai: (row.ai_status === 'done' && aiResult) ? {
        status: 'done',
        summary: aiResult.summary || '',
        whatItMeans: aiResult.what_it_means || '',
        watchPoints: Array.isArray(aiResult.watch_points) ? aiResult.watch_points : [],
        impact: aiResult.impact || 'neutral',
        importance: aiResult.importance || 'medium',
        limitation: aiResult.limitation || 'DART 공시 메타데이터 기반 해설이며 세부 조건은 DART 원문을 확인해야 합니다.'
      } : null
    };
  });

  return {
    ok: true,
    date: formattedDate,
    receiptDate: targetReceiptDate,
    totalPublished,
    showingCount: items.length,
    hasMore: totalPublished > items.length,
    items
  };
}
