import { EXPECTED_MARKET_DATE_HEADER, KRX_SESSION_HEADER, TABLE_NAME, MarketDbError, encodeKrxSessionHeader, ensureMarketTable, formatMarketResponse, json } from './_shared.js';
import { expectedPublishedKrxTradingDate, krxSessionStatus } from '../../_trading-calendar.js';
import { loadFxCloseDay } from './fx/_shared.js';
import { EDGE_TTL, edgeCachedGet } from '../../_edge-cache.js';

// The session that should be on the site by now, computed with the response so
// a cached copy carries the expectation of the moment its body was read. The
// body is untouched; a date outside the configured calendar sends no header
// and the page keeps its ordinary TODAY display.
function expectedDateHeaders(now) {
  const headers = {};
  try {
    headers[EXPECTED_MARKET_DATE_HEADER] = expectedPublishedKrxTradingDate(now);
  } catch (error) {
    console.error('expected market date unavailable', error);
  }
  // Whether the KRX trades today, for the "closed" line. Separate from the
  // expectation above: a holiday after a published close is not stale.
  const session = krxSessionStatus(now);
  if (session) headers[KRX_SESSION_HEADER] = encodeKrxSessionHeader(session);
  return headers;
}

async function readFresh({ request, env, now = new Date() }) {
  try {
    const db = await ensureMarketTable(env, { readOnly: true });
    const row = await db.prepare(`SELECT market_date, generated_at, published_at, payload_json, takeaway_ko, takeaway_en FROM ${TABLE_NAME} ORDER BY market_date DESC LIMIT 1`).first();
    if (!row) return json({ error: 'NO_MARKET_DATA', message: '아직 게시된 Market Close 데이터가 없습니다.' }, 404, 'public, max-age=30, s-maxage=60');
    // USD/KRW: the day's ECOS 15:30 rate once FX Close has it (contracts/fx_close/).
    const fxDay = await loadFxCloseDay(env, row.market_date);
    return formatMarketResponse(row, request, expectedDateHeaders(now), fxDay);
  } catch (error) {
    if (error instanceof MarketDbError) return json({ error: error.code, message: error.message }, error.status);
    console.error('market close latest failed', error);
    return json({ error: 'READ_FAILED', message: 'Market Close 데이터를 불러오지 못했습니다.' }, 500);
  }
}

// Kept at the edge for a few minutes (_edge-cache.js): the same answer for
// every reader, so a repeat costs no D1 reads. Publishing moves the key.
export const onRequestGet = edgeCachedGet('market-latest', readFresh, { ttl: EDGE_TTL.api });
