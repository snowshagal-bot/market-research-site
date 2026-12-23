export const SCHEMA_VERSION = '1.2.0';
export const SUPPORTED_SCHEMA_VERSIONS = Object.freeze(['1.0.1', '1.1.0', '1.2.0']);
export const MAX_PAYLOAD_BYTES = 512 * 1024;
import { applyFxClose } from './_fx-merge.js';
import { isAdminHost, isPreviewHost, isPublicHost, validateHumanAdminMutation } from '../../_host-policy.js';
import { requireAdminMutation } from '../../_auth.js';
import { GLOBAL_INDICATOR_SECTIONS, carriesInstrument, validateSourceFreshness } from './_freshness.js';

export const TABLE_NAME = 'market_close_snapshots';
export const SCHEMA_PATH = '/contracts/market_close/market_close.schema.json';
// The editorial one-liner is written by hand while the market payload is
// machine-generated, so it is stored beside the session rather than inside
// the contract. Keeping them on one row is what makes it impossible for the
// homepage to show one date's numbers under another date's sentence.
export const MAX_TAKEAWAY_LENGTH = 400;

const schemaPromises = new WeakMap();

export function json(body, status = 200, cacheControl = 'no-store', extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': cacheControl,
      ...extraHeaders
    }
  });
}

export function isValidMarketDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [yearStr, monthStr, dayStr] = dateStr.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return dateObj.getUTCFullYear() === year && (dateObj.getUTCMonth() + 1) === month && dateObj.getUTCDate() === day;
}

export function fingerprint(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

// Set by /api/market/latest only: the KRX session that may already be
// published (functions/_trading-calendar.js, publishEligible boundary).
export const EXPECTED_MARKET_DATE_HEADER = 'x-market-expected-date';

// Also /api/market/latest only: today's KRX session state
// (functions/_trading-calendar.js krxSessionStatus), which is independent of
// freshness. Percent-encoded JSON so the Korean holiday name stays ASCII in
// the header; read it with MARKET_LOCALE.parseKrxSessionHeader.
export const KRX_SESSION_HEADER = 'x-krx-session';

export function encodeKrxSessionHeader(status) {
  return encodeURIComponent(JSON.stringify(status));
}

// The four KRW pairs (USD/KRW, JPY/KRW, CNY/KRW, EUR/KRW). A record's `close` for
// them is Hana Bank's posted rate from its last round before 15:30 KST (Naver
// Finance), and `previous_close` is the same series on the previous business
// day. The collector's own `change` is a Yahoo quote read at capture time minus
// that previous posted rate, two different series, so every reader takes the
// move from close and previous_close instead (2026-11-26). The daily history
// pages already did; now the session page, TODAY, the home strip, the share
// text and the API all show the same move.
export const KRW_PAIR_CODES = Object.freeze(['USDKRW', 'JPYKRW', 'CNYKRW', 'EURKRW']);

export function normalizeKrwPairs(payload) {
  const rates = payload?.rates_fx_volatility;
  if (!rates || typeof rates !== 'object') return payload;
  for (const code of KRW_PAIR_CODES) {
    const item = rates[code];
    if (!item || typeof item !== 'object') continue;
    const close = item.close;
    const previous = item.previous_close;
    const usable = typeof close === 'number' && Number.isFinite(close) && typeof previous === 'number' && Number.isFinite(previous) && previous > 0;
    item.change = usable ? close - previous : null;
    item.change_pct = usable ? (close / previous - 1) * 100 : null;
  }
  return payload;
}

// KRX counts a limit-up stock among the rising ones and a limit-down stock among
// the falling ones (checked against the KRX sector totals of 58 sessions). The
// collector added them once more until 2026-12-23, so the stored `rise_count`,
// `fall_count` and both ratios are too high on days with such stocks. `rise`,
// `flat` and `fall` are KRX's own numbers: every reader takes the counts and
// ratios from them. A record from the corrected collector reads the same.
export const BREADTH_MARKETS = Object.freeze(['KOSPI', 'KOSDAQ']);

export function normalizeBreadth(payload) {
  const breadth = payload?.market_breadth;
  if (!breadth || typeof breadth !== 'object') return payload;
  for (const market of BREADTH_MARKETS) {
    const item = breadth[market];
    if (!item || typeof item !== 'object') continue;
    const { rise, flat, fall } = item;
    if (![rise, flat, fall].every(value => typeof value === 'number' && Number.isFinite(value))) continue;
    const total = rise + flat + fall;
    item.rise_count = rise;
    item.fall_count = fall;
    item.rise_ratio = total > 0 ? rise / total : null;
    item.fall_ratio = total > 0 ? fall / total : null;
  }
  return payload;
}

/** What a stored record reads as, whatever collector version wrote it. */
export function normalizeStoredPayload(payload) {
  return normalizeBreadth(normalizeKrwPairs(payload));
}

// Bumped whenever normalizeStoredPayload or applyFxClose changes what a stored
// record reads as, so a cached copy (ETag) of the old reading is not reused.
const PAYLOAD_READING_VERSION = 'krw-move-2|breadth-1';

// What the day's FX Close row adds to the ETag: unavailable, missing, or the row.
function fxDayStamp(fxDay) {
  if (fxDay === undefined) return '';
  if (!fxDay) return 'fx-none';
  return `fx-${fxDay.published_at || ''}-${fxDay.items?.[0]?.value ?? ''}`;
}

/**
 * The API body of a stored record: its KRW pairs' moves read from close and
 * previous close, and USD/KRW joined with the day's FX Close row (`fxDay`: the
 * day, null when it has none, undefined when FX Close is unavailable).
 */
export function formatMarketResponse(row, request, extraHeaders = {}, fxDay = undefined) {
  const stamp = `${row.generated_at}|${row.published_at || ''}|${row.takeaway_ko || ''}|${row.takeaway_en || ''}|${PAYLOAD_READING_VERSION}|${fxDayStamp(fxDay)}`;
  const etag = `W/"market-${row.market_date}-${fingerprint(stamp)}"`;
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, {
      status: 304,
      headers: { etag, 'cache-control': 'public, max-age=30, s-maxage=120, stale-while-revalidate=300', ...extraHeaders }
    });
  }
  let payload;
  try { payload = applyFxClose(normalizeStoredPayload(JSON.parse(row.payload_json)), fxDay); }
  catch (error) {
    console.error('stored market close payload is invalid', error);
    return json({ error: 'INVALID_STORED_DATA', message: '저장된 Market Close 데이터를 읽을 수 없습니다.' }, 500);
  }
  payload.takeaway = { ko: String(row.takeaway_ko || ''), en: String(row.takeaway_en || '') };
  return json(payload, 200, 'public, max-age=30, s-maxage=120, stale-while-revalidate=300', { etag, ...extraHeaders });
}

export function isProductionRequest(request) {
  return isPublicHost(request);
}

export function isMarketWriteRequest(request) {
  // A branch Preview uses its isolated Preview D1 binding. The bare Pages
  // production hostname remains blocked, and authentication is still
  // mandatory before any write is attempted.
  return isPublicHost(request) || isAdminHost(request) || isPreviewHost(request);
}

function constantTimeEqual(left, right) {
  const a = String(left || '');
  const b = String(right || '');
  if (!a || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

export async function authorizePublish(request, env) {
  const marketKey = request.headers.get('x-market-publish-key') || '';
  if (env.MARKET_PUBLISH_KEY && constantTimeEqual(marketKey, env.MARKET_PUBLISH_KEY)) return 'market-publish-key';

  const sessionAuth = await requireAdminMutation(request, env);
  if (sessionAuth.ok) return 'admin-session';

  return '';
}

export function humanAdminPublishPolicy(request) {
  return validateHumanAdminMutation(request);
}

// D1 reports an existing column as "duplicate column name: <column>".
// Matching the message is the only signal available: no error code is
// surfaced for it.
function isDuplicateColumnError(error) {
  return /duplicate column name/i.test(String(error?.message || error || ''));
}

const MARKET_INDEX = 'idx_market_close_generated';

// Whether the table already has the shape the statements below would give it.
// Every new isolate used to send CREATE TABLE, two ALTER TABLE and CREATE INDEX,
// four writes to the D1 primary, before its first read; after a deploy that was
// every daily report page and every market API request. One read of
// sqlite_master answers the same question. SQLite rewrites the stored CREATE
// statement when a column is added, so the one-liner columns show up there.
// Anything unexpected, including an error, means "not known to be current", and
// the statements run as before. `seen` says what the probe found, for the log
// line of a later failure: Production always has the current table, so a probe
// that saw less is part of the explanation.
async function marketSchemaProbe(db) {
  try {
    const row = await db.prepare(`SELECT
        (SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?) AS table_sql,
        (SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?) AS has_index`)
      .bind(TABLE_NAME, MARKET_INDEX).first();
    const sql = String(row?.table_sql || '');
    const columns = /\btakeaway_ko\b/.test(sql) && /\btakeaway_en\b/.test(sql);
    const index = row?.has_index === 1;
    return {
      current: index && columns,
      seen: `table ${sql ? 'present' : 'absent'}, index ${index ? 'present' : 'absent'}, one-liner columns ${columns ? 'present' : 'absent'}`
    };
  } catch (error) {
    return { current: false, seen: `probe failed: ${errorText(error)}` };
  }
}

// An error as one line of text with D1's underlying cause, so a log shows
// which statement failed and why.
function errorText(error) {
  const message = String(error?.message || error || 'unknown error');
  const cause = error?.cause ? String(error.cause?.message || error.cause) : '';
  return cause && cause !== message ? `${message} (cause: ${cause})` : message;
}

/**
 * The market table's database, after confirming or creating its schema.
 *
 * The schema statements only matter to a database that has never held the
 * table: Preview, tests, a new binding. A request that only reads passes
 * { readOnly: true }: if the init fails it is logged and the read runs anyway,
 * so a failed probe or DDL statement does not turn a page or API answer into
 * an error when the table is there (2026-11-23: about one in ten Production
 * reads answered DB_INIT_FAILED while the same database served every other
 * API). A missing table then fails the read itself. Publishing still refuses
 * to write until the schema is confirmed.
 */
export async function ensureMarketTable(env, { readOnly = false } = {}) {
  const db = env.COMMENTS_DB;
  if (!db) throw new MarketDbError('DB_NOT_CONFIGURED', 'Market Close 데이터베이스가 연결되지 않았습니다.', 503);
  if (!schemaPromises.has(db)) {
    let step = 'schema probe';
    let seen = '';
    const promise = (async () => {
      const probe = await marketSchemaProbe(db);
      if (probe.current) return;
      seen = probe.seen;
      step = 'CREATE TABLE';
      await db.prepare(`CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
        market_date TEXT PRIMARY KEY,
        schema_version TEXT NOT NULL,
        generated_at TEXT NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        published_at TEXT NOT NULL,
        auth_source TEXT NOT NULL,
        takeaway_ko TEXT NOT NULL DEFAULT '',
        takeaway_en TEXT NOT NULL DEFAULT ''
      )`).run();
      // Tables created before the one-liner existed need the columns added.
      // A column that is already there is the expected case on every boot
      // but the first; anything else is a real failure and must not be
      // swallowed, or a broken table would masquerade as a migrated one.
      for (const column of ['takeaway_ko', 'takeaway_en']) {
        step = `ALTER TABLE ADD COLUMN ${column}`;
        try { await db.prepare(`ALTER TABLE ${TABLE_NAME} ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`).run(); }
        catch (error) {
          if (!isDuplicateColumnError(error)) throw error;
        }
      }
      step = 'CREATE INDEX';
      await db.prepare(`CREATE INDEX IF NOT EXISTS ${MARKET_INDEX} ON ${TABLE_NAME} (generated_at)`).run();
    })().catch(error => {
      schemaPromises.delete(db);
      throw new Error(`${step} failed: ${errorText(error)} [${seen}]`, { cause: error });
    });
    schemaPromises.set(db, promise);
  }
  try { await schemaPromises.get(db); }
  catch (error) {
    if (readOnly) {
      console.error(`market close schema init failed, reading anyway: ${error.message}`);
      return db;
    }
    console.error(`market close schema init failed: ${error.message}`);
    throw new MarketDbError('DB_INIT_FAILED', 'Market Close 데이터베이스 초기화에 실패했습니다.', 500);
  }
  return db;
}

export class MarketDbError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function loadMarketSchema(request, env) {
  if (!env?.ASSETS?.fetch) throw new MarketDbError('SCHEMA_UNAVAILABLE', 'Market Close JSON Schema를 불러올 수 없습니다.', 500);
  try {
    const response = await env.ASSETS.fetch(new Request(new URL(SCHEMA_PATH, request.url), { headers: { accept: 'application/json' } }));
    if (!response.ok) throw new Error(`SCHEMA_HTTP_${response.status}`);
    const schema = await response.json();
    const versions = schema?.properties?.meta?.properties?.schema_version?.enum;
    if (!Array.isArray(versions) || !SUPPORTED_SCHEMA_VERSIONS.every(version => versions.includes(version))) throw new Error('SCHEMA_VERSION_MISMATCH');
    return schema;
  } catch (error) {
    console.error('market close schema load failed', error);
    throw new MarketDbError('SCHEMA_UNAVAILABLE', 'Market Close JSON Schema를 불러올 수 없습니다.', 500);
  }
}

function resolveRef(reference, rootSchema) {
  if (!String(reference || '').startsWith('#/')) return null;
  return reference.slice(2).split('/').reduce((value, key) => value?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], rootSchema);
}

function valueType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function matchesType(value, expected) {
  const types = Array.isArray(expected) ? expected : [expected];
  return types.some(type => {
    if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
    if (type === 'integer') return Number.isSafeInteger(value);
    if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
    if (type === 'array') return Array.isArray(value);
    if (type === 'null') return value === null;
    return typeof value === type;
  });
}

function isDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isDateTime(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

function validateNode(value, schema, path, errors, rootSchema) {
  if (!schema || errors.length >= 100) return;
  if (schema.$ref) {
    const resolved = resolveRef(schema.$ref, rootSchema);
    if (!resolved) errors.push(`${path}: 지원하지 않는 schema reference입니다.`);
    else validateNode(value, resolved, path, errors, rootSchema);
    return;
  }
  if (schema.anyOf) {
    const passed = schema.anyOf.some(candidate => {
      const candidateErrors = [];
      validateNode(value, candidate, path, candidateErrors, rootSchema);
      return candidateErrors.length === 0;
    });
    if (!passed) errors.push(`${path}: 허용된 형식과 일치하지 않습니다.`);
    return;
  }
  if (schema.const !== undefined && !Object.is(value, schema.const)) errors.push(`${path}: ${JSON.stringify(schema.const)} 값이어야 합니다.`);
  if (schema.enum && !schema.enum.some(item => Object.is(item, value))) errors.push(`${path}: 허용되지 않은 값입니다.`);
  if (schema.type && !matchesType(value, schema.type)) {
    errors.push(`${path}: ${Array.isArray(schema.type) ? schema.type.join('|') : schema.type} 형식이어야 합니다 (현재 ${valueType(value)}).`);
    return;
  }
  if (schema.format === 'date' && !isDate(value)) errors.push(`${path}: YYYY-MM-DD 날짜여야 합니다.`);
  if (schema.format === 'date-time' && !isDateTime(value)) errors.push(`${path}: ISO 8601 date-time이어야 합니다.`);
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: 최소값은 ${schema.minimum}입니다.`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: 최대값은 ${schema.maximum}입니다.`);
  }
  if (typeof value === 'string' && schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: 최소 ${schema.minLength}자여야 합니다.`);
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: 항목이 최소 ${schema.minItems}개 필요합니다.`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: 항목은 최대 ${schema.maxItems}개입니다.`);
    if (schema.items) value.forEach((item, index) => validateNode(item, schema.items, `${path}[${index}]`, errors, rootSchema));
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) errors.push(`${path}.${key}: 필수 필드가 없습니다.`);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(schema.properties || {}, key)) errors.push(`${path}.${key}: 계약에 없는 필드입니다.`);
      }
    }
    for (const [key, childSchema] of Object.entries(schema.properties || {})) {
      if (Object.hasOwn(value, key)) validateNode(value[key], childSchema, `${path}.${key}`, errors, rootSchema);
    }
  }
  for (const part of schema.allOf || []) validateNode(value, part, path, errors, rootSchema);
  if (schema.if) {
    const conditionErrors = [];
    validateNode(value, schema.if, path, conditionErrors, rootSchema);
    validateNode(value, conditionErrors.length === 0 ? schema.then : schema.else, path, errors, rootSchema);
  }
}

const SECTION_STATES = Object.freeze(['complete', 'partial', 'unavailable']);
const FIVE_DAY_MARKETS = Object.freeze(['KOSPI', 'KOSDAQ', 'KOSPI200선물']);
const INSTRUMENT_VALUES = Object.freeze(['close', 'current', 'change', 'change_pct', 'open', 'high', 'low', 'previous_close', 'source_date']);

function isEmptyObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0;
}

/*
 * 1.2.0 section availability. HARD sections are enforced by the schema's final
 * rules; SOFT sections (last-5-session flows, KRX sectors/themes, global/24h
 * indicators, market breadth) may be partial or unavailable, but an empty section must really
 * be empty: a partial 5-session window never carries a 4-session sum, missing
 * groups are null, and an unavailable indicator carries no value. Earlier
 * versions are validated against the schema without section_status (see
 * schemaForVersion), so a 1.0.1/1.1.0 payload gets exactly the result it got
 * before 1.2.0 existed.
 */
export function validateSectionStatus(payload) {
  const errors = [];
  const version = payload?.meta?.schema_version;
  const status = payload?.section_status;
  if (version !== '1.2.0') return errors;
  if (!status || typeof status !== 'object') return errors; // the schema reports the missing object

  const five = status.five_day_flows || {};
  const flows = payload.recent_5d_flows || {};
  const missing = Array.isArray(five.missing_sessions) ? five.missing_sessions : [];
  const available = five.available_sessions;
  if (SECTION_STATES.includes(five.status)) {
    if (five.status === 'complete') {
      if (available !== 5 || missing.length !== 0) errors.push('$.section_status.five_day_flows: complete는 5/5 거래일, 누락 없음이어야 합니다.');
      if (five.reason !== null) errors.push('$.section_status.five_day_flows.reason: complete에는 사유가 없어야 합니다.');
      if (flows.used_trading_days !== 5) errors.push('$.recent_5d_flows.used_trading_days: complete이면 5여야 합니다.');
      for (const market of FIVE_DAY_MARKETS) {
        if (!flows.markets || !Object.hasOwn(flows.markets, market)) errors.push(`$.recent_5d_flows.markets.${market}: complete이면 필수입니다.`);
      }
    } else {
      if (five.reason === null) errors.push('$.section_status.five_day_flows.reason: partial/unavailable에는 사유가 필요합니다.');
      if (five.status === 'partial' && !(available >= 1 && available <= 4 && missing.length === 5 - available)) {
        errors.push('$.section_status.five_day_flows: partial은 확보 1~4일과 누락일 수가 합쳐 5거래일이어야 합니다.');
      }
      if (five.status === 'unavailable' && available !== 0) errors.push('$.section_status.five_day_flows: unavailable은 확보 0일이어야 합니다.');
      // 4거래일 합계를 5거래일 누적 자리에 싣지 않는다.
      if (!isEmptyObject(flows.markets) || flows.used_trading_days !== 0) {
        errors.push('$.recent_5d_flows: 5거래일이 완전하지 않으면 누적 숫자를 싣지 않습니다(markets={}, used_trading_days=0).');
      }
    }
    if (new Set(missing).size !== missing.length || missing.some(day => day >= payload?.meta?.market_date && day !== payload?.meta?.market_date)) {
      errors.push('$.section_status.five_day_flows.missing_sessions: 중복되거나 market_date 이후인 날짜가 있습니다.');
    }
  }

  const groups = status.krx_groups || {};
  if (groups.status === 'complete') {
    if (!payload.krx_groups) errors.push('$.krx_groups: section_status가 complete이면 업종·테마가 필요합니다.');
    if (groups.reason !== null) errors.push('$.section_status.krx_groups.reason: complete에는 사유가 없어야 합니다.');
  } else if (groups.status === 'unavailable') {
    if (payload.krx_groups !== null) errors.push('$.krx_groups: unavailable이면 null이어야 합니다(다른 날짜 값 대체 금지).');
    if (groups.reason === null) errors.push('$.section_status.krx_groups.reason: unavailable에는 사유가 필요합니다.');
  }

  // Stock rankings (SOFT, optional: records made before 2026-11-23 carry neither
  // the section nor its status). complete means this session's lists for both
  // markets; unavailable means null — never another date's rankings.
  const rankingStatus = status.stock_rankings;
  if (rankingStatus) {
    if (rankingStatus.status === 'complete') {
      if (!payload.stock_rankings) errors.push('$.stock_rankings: section_status가 complete이면 종목 순위가 필요합니다.');
      if (rankingStatus.reason !== null) errors.push('$.section_status.stock_rankings.reason: complete에는 사유가 없어야 합니다.');
    } else if (rankingStatus.status === 'unavailable') {
      if (payload.stock_rankings !== null) errors.push('$.stock_rankings: unavailable이면 null이어야 합니다(다른 날짜 값 대체 금지).');
      if (rankingStatus.reason === null) errors.push('$.section_status.stock_rankings.reason: unavailable에는 사유가 필요합니다.');
    }
  } else if (Object.hasOwn(payload || {}, 'stock_rankings')) {
    errors.push('$.section_status.stock_rankings: stock_rankings를 싣는 payload에는 상태가 필요합니다.');
  }

  // Market breadth (SOFT): complete means both markets for this very session;
  // unavailable means no breadth numbers at all — never another date's counts.
  const breadthStatus = status.market_breadth || {};
  const breadth = payload.market_breadth;
  if (breadthStatus.status === 'complete') {
    if (breadthStatus.reason !== null) errors.push('$.section_status.market_breadth.reason: complete에는 사유가 없어야 합니다.');
    for (const market of ['KOSPI', 'KOSDAQ']) {
      const item = breadth?.[market];
      if (!item) errors.push(`$.market_breadth.${market}: section_status가 complete이면 필수입니다.`);
      else if (item.source_date !== payload?.meta?.market_date) errors.push(`$.market_breadth.${market}.source_date: market_date와 일치해야 합니다(다른 날짜 대체 금지).`);
    }
  } else if (breadthStatus.status === 'unavailable') {
    if (breadthStatus.reason === null) errors.push('$.section_status.market_breadth.reason: unavailable에는 사유가 필요합니다.');
    if (!isEmptyObject(breadth)) errors.push('$.market_breadth: unavailable이면 값을 싣지 않습니다(stale 값 금지).');
  }

  const global = status.global_indicators || {};
  const listed = Array.isArray(global.unavailable) ? global.unavailable : [];
  // An optional indicator the payload does not carry (a record made before it) is not counted.
  const allCodes = GLOBAL_INDICATOR_SECTIONS.flatMap(([section, codes]) => codes.filter(code => carriesInstrument(payload, section, code)));
  for (const code of listed) {
    if (!allCodes.includes(code)) errors.push(`$.section_status.global_indicators.unavailable: ${code}는 payload에 없는 지표입니다.`);
  }
  if (new Set(listed).size !== listed.length) errors.push('$.section_status.global_indicators.unavailable: 중복 코드가 있습니다.');
  if (global.status === 'complete' && (listed.length !== 0 || global.reason !== null)) {
    errors.push('$.section_status.global_indicators: complete에는 unavailable 코드와 사유가 없어야 합니다.');
  }
  if (global.status === 'partial' && !(listed.length >= 1 && listed.length < allCodes.length)) {
    errors.push('$.section_status.global_indicators: partial은 일부 코드만 unavailable이어야 합니다.');
  }
  if (global.status === 'unavailable' && listed.length !== allCodes.length) {
    errors.push('$.section_status.global_indicators: unavailable은 모든 글로벌 지표가 비어 있어야 합니다.');
  }
  if (global.status !== 'complete' && global.reason === null) errors.push('$.section_status.global_indicators.reason: partial/unavailable에는 사유가 필요합니다.');
  for (const [section, codes] of GLOBAL_INDICATOR_SECTIONS) {
    for (const code of codes) {
      if (!carriesInstrument(payload, section, code)) continue;
      const item = payload?.[section]?.[code];
      const path = `$.${section}.${code}`;
      if (listed.includes(code)) {
        if (item !== null && (item?.data_state !== 'unavailable' || INSTRUMENT_VALUES.some(key => item?.[key] !== null))) {
          errors.push(`${path}: unavailable 지표에는 값이 없어야 합니다(stale 값 금지).`);
        }
      } else if (!item || item.data_state === 'unavailable') {
        errors.push(`${path}: section_status.global_indicators.unavailable에 없는 지표는 값이 있어야 합니다.`);
      }
    }
  }
  return errors;
}

const RANKING_LISTS = Object.freeze(['top_gainers', 'top_losers', 'top_turnover']);

/*
 * Stock rankings: the session's own lists, ranked 1..n in order. Gainers rise,
 * losers fall, and each list is sorted the way its name says, so a payload can
 * never carry another session's or a re-sorted list.
 */
export function validateStockRankings(payload) {
  const errors = [];
  const section = payload?.stock_rankings;
  if (!section || typeof section !== 'object') return errors;
  const marketDate = payload?.meta?.market_date;
  if (section.source_date !== marketDate) errors.push('$.stock_rankings.source_date: market_date와 일치해야 합니다.');
  const asOf = Date.parse(String(section.as_of || ''));
  if (!Number.isFinite(asOf) || new Date(asOf + 9 * 3600000).toISOString().slice(0, 10) !== marketDate) {
    errors.push('$.stock_rankings.as_of: market_date 당일(KST)의 캡처 시각이어야 합니다.');
  }
  for (const market of ['KOSPI', 'KOSDAQ']) {
    const lists = section.markets?.[market];
    if (!lists || typeof lists !== 'object') continue;
    for (const key of RANKING_LISTS) {
      const rows = Array.isArray(lists[key]) ? lists[key] : [];
      const tickers = new Set();
      rows.forEach((row, index) => {
        const path = `$.stock_rankings.markets.${market}.${key}[${index}]`;
        if (row?.rank !== index + 1) errors.push(`${path}.rank: 1부터 순서대로여야 합니다.`);
        if (!/^[0-9A-Z]{6}$/.test(String(row?.ticker || ''))) errors.push(`${path}.ticker: 6자리 종목코드여야 합니다.`);
        if (tickers.has(row?.ticker)) errors.push(`${path}.ticker: 같은 목록에 중복된 종목입니다.`);
        tickers.add(row?.ticker);
        if (key === 'top_gainers' && !(row?.change_pct > 0)) errors.push(`${path}.change_pct: 상승률 상위는 상승 종목이어야 합니다.`);
        if (key === 'top_losers' && !(row?.change_pct < 0)) errors.push(`${path}.change_pct: 하락률 상위는 하락 종목이어야 합니다.`);
        const previous = rows[index - 1];
        if (previous) {
          const sorted = key === 'top_gainers' ? previous.change_pct >= row?.change_pct
            : key === 'top_losers' ? previous.change_pct <= row?.change_pct
              : previous.trading_value_won >= row?.trading_value_won;
          if (!sorted) errors.push(`${path}: ${key} 순서가 맞지 않습니다.`);
        }
      });
    }
  }
  return errors;
}

const legacySchemas = new WeakMap();

// section_status exists only in 1.2.0. Every other version is checked against
// the schema without it, so an older payload that carries the block is still
// rejected as an unknown field, exactly as before 1.2.0.
function schemaForVersion(schema, version) {
  if (version === '1.2.0' || !schema?.properties?.section_status) return schema;
  if (!legacySchemas.has(schema)) {
    const { section_status: _omitted, ...properties } = schema.properties;
    legacySchemas.set(schema, { ...schema, properties });
  }
  return legacySchemas.get(schema);
}

export function validateMarketPayload(payload, schema) {
  const errors = [];
  if (!schema || typeof schema !== 'object') errors.push('$: JSON Schema가 없습니다.');
  else validateNode(payload, schemaForVersion(schema, payload?.meta?.schema_version), '$', errors, schema);
  if (payload?.meta?.status !== 'final') errors.push('$.meta.status: publish API는 final 데이터만 허용합니다.');
  if (!SUPPORTED_SCHEMA_VERSIONS.includes(payload?.meta?.schema_version)) errors.push(`$.meta.schema_version: 지원 버전(${SUPPORTED_SCHEMA_VERSIONS.join(', ')})이어야 합니다.`);
  if (payload?.validation?.passed !== true) errors.push('$.validation.passed: true여야 합니다.');
  if (!Array.isArray(payload?.validation?.errors) || payload.validation.errors.length !== 0) errors.push('$.validation.errors: 비어 있어야 합니다.');
  if (payload?.krx_groups) {
    for (const [kind, rows] of Object.entries(payload.krx_groups)) {
      if (!Array.isArray(rows)) continue;
      const codes = new Set();
      rows.forEach((row, index) => {
        const path = `$.krx_groups.${kind}[${index}]`;
        if (codes.has(row?.index_code)) errors.push(`${path}.index_code: 중복된 KRX 지수 코드입니다.`);
        codes.add(row?.index_code);
        if (row?.source_date !== payload?.meta?.market_date) errors.push(`${path}.source_date: market_date와 일치해야 합니다.`);
        if (row?.source !== 'KRX') errors.push(`${path}.source: KRX여야 합니다.`);
      });
    }
  }
  errors.push(...validateStockRankings(payload));
  errors.push(...validateSectionStatus(payload));
  const freshness = validateSourceFreshness(payload);
  errors.push(...freshness.errors);
  return { passed: errors.length === 0, errors: Array.from(new Set(errors)).slice(0, 100) };
}
