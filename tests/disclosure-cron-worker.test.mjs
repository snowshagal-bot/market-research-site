import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { CRON_DAYS, runScheduledSync, syncCronDay } from '../workers/disclosure-cron/index.mjs';
import {
  DISCLOSURE_CRON_KEY_SHA256,
  DISCLOSURE_SCHEDULE_SLOT_UTC,
  cronSyncDate,
  isDisclosureCronRequest
} from '../functions/api/disclosures/_shared.js';
import { catchUpDate } from '../scripts/sync-disclosures.mjs';

const CRON_KEY = 'a'.repeat(64);
const CRON_KEY_SHA256 = createHash('sha256').update(CRON_KEY).digest('hex');

test('the server resolves the cron days from its own clock', () => {
  const onTime = new Date('2026-12-17T07:05:02Z'); // Thursday 16:05 KST
  assert.equal(cronSyncDate('target', onTime), '2026-12-17');
  assert.equal(cronSyncDate('catchup', onTime), '2026-12-16');
  // Monday after a KRX holiday Friday: the catch-up day skips back past it.
  assert.equal(cronSyncDate('target', new Date('2026-10-05T07:05:00Z')), '2026-10-05');
  assert.equal(cronSyncDate('catchup', new Date('2026-10-05T07:05:00Z')), '2026-10-02');
  assert.equal(cronSyncDate('catchup', new Date('2026-10-05T07:05:00Z')), catchUpDate('2026-10-05'), 'the script and the server agree');
  assert.equal(cronSyncDate('2026-12-01', onTime), '', 'a date is never accepted from the Worker');
  assert.equal(cronSyncDate(undefined, onTime), '');
});

test('the cron key is checked against its SHA-256 only', async () => {
  const request = key => new Request('https://snowshagal.com/api/disclosures/sync', { method: 'POST', headers: key ? { 'x-disclosure-sync-key': key } : {} });
  const env = { DISCLOSURE_CRON_KEY_SHA256: CRON_KEY_SHA256 };
  assert.equal(await isDisclosureCronRequest(request(CRON_KEY), env), true);
  assert.equal(await isDisclosureCronRequest(request('b'.repeat(64)), env), false);
  assert.equal(await isDisclosureCronRequest(request(''), env), false);
  assert.equal(await isDisclosureCronRequest(request(CRON_KEY_SHA256), env), false, 'the hash itself is not a key');
  assert.match(DISCLOSURE_CRON_KEY_SHA256, /^([0-9a-f]{64}|__CRON_KEY_SHA256__)$/);
});

test('the Worker schedule matches the slot the server assumes', async () => {
  const toml = await readFile(new URL('../workers/disclosure-cron/wrangler.toml', import.meta.url), 'utf8');
  assert.match(toml, new RegExp(`crons = \\["${DISCLOSURE_SCHEDULE_SLOT_UTC.cron.replace(/\*/g, '\\*')}"\\]`));
  const source = await readFile(new URL('../workers/disclosure-cron/index.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /^\s*import\s/m, 'the Worker is deployed as one file with no imports');
  const weekdays = DISCLOSURE_SCHEDULE_SLOT_UTC.cron.split(' ')[4];
  assert.doesNotMatch(weekdays, /\d/, 'Cloudflare counts weekdays 1 = Sunday, so the schedule names its days');
});

test('the Worker asks for the catch-up day, then the target day, and fails the run on any failure', async () => {
  assert.deepEqual([...CRON_DAYS], ['catchup', 'target']);
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, key: init.headers['x-disclosure-sync-key'], cronDay: body.cronDay, keys: Object.keys(body) });
    if (body.cronDay === 'catchup') return new Response(JSON.stringify({ ok: false, error: 'SYNC_FAILED', message: `boom ${CRON_KEY}` }), { status: 500 });
    return new Response(JSON.stringify({ ok: true, source: { beginDate: '20261217', fetched: 3, created: 1, updated: 2, publishDate: '20261217' } }), { status: 200 });
  };
  const logs = [];
  const errors = [];
  await assert.rejects(
    runScheduledSync({ env: { DISCLOSURE_CRON_KEY: CRON_KEY }, fetchImpl, log: line => logs.push(line), logError: line => errors.push(line) }),
    /failed for catchup/
  );
  assert.deepEqual(calls.map(call => call.cronDay), ['catchup', 'target'], 'a failed day does not stop the other');
  assert.ok(calls.every(call => call.url === 'https://snowshagal.com/api/disclosures/sync' && call.key === CRON_KEY));
  assert.ok(calls.every(call => call.keys.join() === 'cronDay'), 'the Worker sends no dates');
  assert.match(logs[0], /PASS OpenDART sync target 20261217/);
  assert.ok(!errors.join('\n').includes(CRON_KEY), 'the key never reaches the log');
  await assert.rejects(syncCronDay('target', { env: {}, fetchImpl }), /DISCLOSURE_CRON_KEY is not configured/);
  const truncated = async () => new Response(JSON.stringify({ ok: true, source: { beginDate: '20261217', truncated: true } }), { status: 200 });
  await assert.rejects(syncCronDay('target', { env: { DISCLOSURE_CRON_KEY: CRON_KEY }, fetchImpl: truncated }), /more filings/);
});
