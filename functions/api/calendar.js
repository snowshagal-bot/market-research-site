import { currentKstYearMonth, loadCalendarMonth } from '../_calendar-data.js';
import { EDGE_TTL, edgeCachedGet } from '../_edge-cache.js';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
      'x-content-type-options': 'nosniff',
      ...headers
    }
  });
}

async function readFresh({ request, env, now = new Date() }) {
  const url = new URL(request.url);
  const current = currentKstYearMonth(now);

  const queryYear = url.searchParams.has('year') ? Number(url.searchParams.get('year')) : current.year;
  const queryMonth = url.searchParams.has('month') ? Number(url.searchParams.get('month')) : current.month;

  if (!Number.isInteger(queryYear) || !Number.isInteger(queryMonth) || queryMonth < 1 || queryMonth > 12) {
    return json({
      ok: false,
      error: 'INVALID_QUERY',
      message: 'year 및 month 파라미터가 유효하지 않습니다.'
    }, 400);
  }

  return json(await loadCalendarMonth(env, { year: queryYear, month: queryMonth, now }));
}

// Kept at the edge for a few minutes (_edge-cache.js): the same answer for
// every reader, so a repeat costs no D1 reads. Publishing moves the key.
export const onRequestGet = edgeCachedGet('calendar', readFresh, { ttl: EDGE_TTL.page });
