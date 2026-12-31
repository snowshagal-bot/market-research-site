import {
  DisclosureError,
  FILINGS_TABLE,
  authorizeAdmin,
  disclosureConfig,
  ensureDisclosureSchema,
  humanAdminHostAllowed,
  json,
  kstDate,
  publicFiling,
  stateSnapshot,
  usageSnapshot
} from './_shared.js';
import { edgeCachedValue } from '../../_edge-cache.js';

function clampLimit(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.max(1, Math.min(200, parsed)) : 100;
}

function priorityFloor(value) {
  const map = { all: 0, low: 0, medium: 5, high: 7, critical: 10 };
  return map[String(value || 'all').toLowerCase()] ?? 0;
}

export async function onRequestGet({ request, env }) {
  if (!humanAdminHostAllowed(request)) return json({ ok: false, error: 'ADMIN_HOST_BLOCKED' }, 403);
  if (!(await authorizeAdmin(request, env))) return json({ ok: false, error: 'UNAUTHORIZED', message: '관리자 인증이 필요합니다.' }, 401);
  try {
    const db = await ensureDisclosureSchema(env);
    const url = new URL(request.url);
    const limit = clampLimit(url.searchParams.get('limit'));
    const floor = priorityFloor(url.searchParams.get('priority'));
    const statusFilter = String(url.searchParams.get('status') || 'all').trim().toLowerCase();
    const query = String(url.searchParams.get('q') || '').trim().slice(0, 80);
    const params = [floor];
    let where = 'WHERE rule_score >= ?';

    if (statusFilter === 'market' || statusFilter === 'published') {
      where += " AND publish_status IN ('auto', 'manual')";
    } else if (statusFilter === 'watchlist') {
      where += ' AND is_watchlist = 1';
    } else if (statusFilter === 'normal' || statusFilter === 'other') {
      where += ' AND is_watchlist = 0';
    } else if (statusFilter === 'ai_error' || statusFilter === 'error') {
      where += " AND ai_status = 'error'";
    }

    if (query) {
      where += ' AND (corp_name LIKE ? OR stock_code LIKE ? OR report_nm LIKE ?)';
      const like = `%${query.replace(/[%_]/g, '')}%`;
      params.push(like, like, like);
    }
    params.push(limit);
    const [result, totals] = await Promise.all([
      db.prepare(`SELECT * FROM ${FILINGS_TABLE} ${where}
        ORDER BY rcept_dt DESC, rule_score DESC, rcept_no DESC LIMIT ?`).bind(...params).all(),
      // Counting every stored filing reads the whole table (about 100k rows
      // and growing by 1,000+ a trading day). The counts change only when a
      // sync, analysis or publish runs: one started from this page moves the
      // edge cache key, so the page shows fresh counts right after it; the
      // scheduled sync shows within the hour.
      edgeCachedValue('disclosure-stats', 60 * 60, () => db.prepare(`SELECT COUNT(*) AS stored,
        SUM(CASE WHEN publish_status IN ('auto', 'manual') THEN 1 ELSE 0 END) AS published,
        SUM(CASE WHEN is_watchlist = 1 THEN 1 ELSE 0 END) AS watchlist_filings,
        SUM(CASE WHEN ai_eligible = 1 THEN 1 ELSE 0 END) AS eligible,
        SUM(CASE WHEN ai_status = 'done' THEN 1 ELSE 0 END) AS analyzed,
        SUM(CASE WHEN ai_eligible = 1 AND ai_status IN ('available', 'pending') THEN 1 ELSE 0 END) AS available,
        SUM(CASE WHEN ai_status = 'error' THEN 1 ELSE 0 END) AS ai_errors
        FROM ${FILINGS_TABLE}`).first(), { host: url.host })
    ]);

    const config = disclosureConfig(env);
    const usageDate = kstDate(new Date());
    const [usage, state] = await Promise.all([usageSnapshot(db, usageDate), stateSnapshot(db)]);
    return json({
      ok: true,
      generatedAt: new Date().toISOString(),
      filings: (result?.results || []).map(publicFiling),
      stats: {
        stored: Number(totals?.stored || 0),
        published: Number(totals?.published || 0),
        watchlistFilings: Number(totals?.watchlist_filings || 0),
        eligible: Number(totals?.eligible || 0),
        analyzed: Number(totals?.analyzed || 0),
        available: Number(totals?.available || 0),
        aiErrors: Number(totals?.ai_errors || 0)
      },
      usageDate,
      usage,
      state,
      config: {
        sourceProvider: String(env.DISCLOSURE_SOURCE_PROVIDER || 'opendart'),
        corpClasses: config.corpClasses,
        dartDailyBudget: config.dartDailyBudget,
        llmProvider: config.primaryProvider,
        llmModel: config.primaryModel,
        llmFallbackProvider: config.fallbackProvider,
        llmFallbackModel: config.fallbackModel,
        llmDailyBudget: config.llmDailyBudget,
        llmAutoDailyBudget: config.llmAutoDailyBudget,
        llmAutoScoreFloor: config.llmAutoScoreFloor,
        llmPerRun: config.llmPerRun,
        lookbackDays: config.lookbackDays,
        sourceConfigured: config.opendartConfigured,
        llmConfigured: config.primaryProvider === 'gemini'
          ? config.geminiConfigured
          : config.primaryProvider === 'openai-compatible' ? config.openAiCompatibleConfigured
            : config.primaryProvider === 'anthropic' ? config.anthropicConfigured : false
      }
    });
  } catch (error) {
    if (error instanceof DisclosureError) return json({ ok: false, error: error.code, message: error.message }, error.status);
    console.error('disclosure latest failed', error);
    return json({ ok: false, error: 'DISCLOSURE_READ_FAILED', message: '공시 데이터를 읽지 못했습니다.' }, 500);
  }
}

export async function onRequest(context) {
  if (context.request.method !== 'GET') return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405, { allow: 'GET' });
  return onRequestGet(context);
}

export const __test = { clampLimit, priorityFloor };
