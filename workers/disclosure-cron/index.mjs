// Cloudflare Worker that runs the OpenDART daily sync on its 16:05 KST slot.
//
// GitHub's scheduler started this job 2–17 hours late (Dec 2026), so the
// schedule moved here: a Cron Trigger fires on time and asks
// /api/disclosures/sync for the catch-up day and then the slot's own day, one
// request each, the same window scripts/sync-disclosures.mjs reads. The server
// works out both dates from its own clock (cronSyncDate in
// functions/api/disclosures/_shared.js), so this file has no date logic and no
// imports, and it is deployed as is. It only waits on fetch, so it stays far
// inside the free plan's CPU limit. Deploy notes: docs/DEPLOYMENT.md.

const DEFAULT_ORIGIN = 'https://snowshagal.com';
const TIMEOUT_MS = 120_000;
export const CRON_DAYS = Object.freeze(['catchup', 'target']);

/** One request: the server syncs the day it resolves for `cronDay`. */
export async function syncCronDay(cronDay, { env = {}, fetchImpl = fetch } = {}) {
  const key = String(env.DISCLOSURE_CRON_KEY || '');
  if (!key) throw new Error('DISCLOSURE_CRON_KEY is not configured');
  const origin = String(env.PUBLIC_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
  const response = await fetchImpl(`${origin}/api/disclosures/sync`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'x-disclosure-sync-key': key,
      'user-agent': 'Snowshagal-Disclosure-Cron/1.0'
    },
    body: JSON.stringify({ cronDay }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const text = await response.text().catch(() => '');
  let payload = null;
  try { payload = JSON.parse(text); } catch (_) { payload = null; }
  if (!response.ok || payload?.ok !== true) {
    const detail = String(payload?.message || payload?.error || text.slice(0, 200) || 'no body').split(key).join('[redacted]');
    throw new Error(`HTTP ${response.status}: ${detail}`);
  }
  const source = payload.source || {};
  // A capped read is not a sync: the oldest filings of the day were never fetched.
  if (source.truncated === true) throw new Error(`more filings than one request reads for ${source.beginDate}`);
  return source;
}

/** One scheduled run; a failed day does not stop the other. */
export async function runScheduledSync({ env = {}, fetchImpl = fetch, log = console.log, logError = console.error } = {}) {
  const failed = [];
  for (const cronDay of CRON_DAYS) {
    try {
      const source = await syncCronDay(cronDay, { env, fetchImpl });
      log(`PASS OpenDART sync ${cronDay} ${source.beginDate}: fetched=${source.fetched} created=${source.created} updated=${source.updated} publishDate=${source.publishDate}`);
    } catch (error) {
      failed.push(cronDay);
      logError(`FAIL OpenDART sync ${cronDay}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  // A thrown error marks the run as failed in the Worker's Cron events; the next
  // run reads this run's day again as its catch-up day.
  if (failed.length) throw new Error(`OpenDART sync failed for ${failed.join(', ')}`);
}

export default {
  async scheduled(_controller, env) {
    await runScheduledSync({ env });
  }
};
