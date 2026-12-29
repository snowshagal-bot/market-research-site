import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';

import {
  EVENTS_TABLE,
  ensureCalendarEventSchema,
  getEventsForMonth,
  getSourceRuns
} from '../functions/_calendar-events.js';
import { FAILURE_STAGES, runCalendarSync, syncBea, syncBok, syncFomc, syncYears } from '../functions/_calendar-sync.js';

class SqliteStatement {
  constructor(database, sql) { this.database = database; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async all() { return { results: this.database.prepare(this.sql).all(...this.values) }; }
  async first() { return this.database.prepare(this.sql).get(...this.values) || null; }
  async run() { return this.database.prepare(this.sql).run(...this.values); }
}

class SqliteD1 {
  constructor() { this.database = new DatabaseSync(':memory:'); }
  prepare(sql) { return new SqliteStatement(this.database, sql); }
  async batch(statements) {
    this.database.exec('BEGIN');
    try {
      for (const statement of statements) await statement.run();
      this.database.exec('COMMIT');
    } catch (error) { this.database.exec('ROLLBACK'); throw error; }
  }
  row(sql, ...values) { return this.database.prepare(sql).get(...values) || null; }
  rows(sql, ...values) { return this.database.prepare(sql).all(...values); }
  close() { this.database.close(); }
}

const fixture = name => readFile(new URL(`./fixtures/calendar/${name}`, import.meta.url), 'utf8');

const PAGES = {
  'monetarypolicy/fomccalendars.htm': await fixture('fomc-calendars.html'),
  'cpi.htm': await fixture('bls-cpi.html'),
  'empsit.htm': await fixture('bls-empsit.html'),
  'bea.gov': await fixture('bea-schedule.html'),
  'bea.gov/news/schedule/next-year': await fixture('bea-schedule-next-year.html'),
  'pYear=2026': await fixture('bok-2026.html'),
  'pYear=2027': await fixture('bok-2027.html'),
  'newsevents/2026-september.htm': await fixture('fed-2026-september.html')
};

const NOW = new Date('2026-09-02T00:00:00.000Z');

function pageFetch(overrides = {}) {
  const requested = [];
  const impl = async (url) => {
    requested.push(String(url));
    for (const [pattern, handler] of Object.entries(overrides)) {
      if (String(url).includes(pattern)) {
        if (typeof handler === 'function') return handler();
        return handler;
      }
    }
    // Longest match first: the monthly pages live under the same host as the
    // meeting schedule, so a bare host key must not swallow them.
    const key = Object.keys(PAGES)
      .sort((a, b) => b.length - a.length)
      .find(candidate => String(url).includes(candidate));
    if (!key) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, status: 200, text: async () => PAGES[key] };
  };
  impl.requested = requested;
  return impl;
}

async function freshDb() {
  const db = new SqliteD1();
  await ensureCalendarEventSchema({ COMMENTS_DB: db });
  return db;
}

const runOf = (results, name) => results.find(result => result.sourceName === name);

/* ---------------------------------------------------------- the whole pass */

test('one pass fills the calendar from every source', async () => {
  const db = await freshDb();
  const outcome = await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });

  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.years, [2026, 2027]);
  assert.deepEqual(outcome.failed, []);

  const september = await getEventsForMonth(db, 2026, 9);
  assert.deepEqual(september.map(event => `${event.date} ${event.title.en}`), [
    '2026-09-04 US Employment Situation',
    '2026-09-10 KOSPI 200 Monthly Options Expiration',
    '2026-09-11 US Consumer Price Index',
    '2026-09-16 FOMC Rate Decision',
    '2026-09-18 US Standard Monthly Options Expiration',
    '2026-09-30 US Personal Income and Outlays (PCE)'
  ]);
  db.close();
});

test('the name-only pass fills official names without fetching any schedules or filings', async () => {
  const db = await freshDb();
  const pages = pageFetch();
  const outcome = await runCalendarSync(db, {
    env: { OPENDART_API_KEY: 'test-key' }, now: NOW, scope: 'company-names',
    fetchImpl: async (url, options) => {
      if (String(url).includes('/api/company.json')) {
        const corpCode = new URL(url).searchParams.get('corp_code');
        const company = db.row('SELECT stock_code FROM disclosure_watchlist WHERE corp_code = ?', corpCode);
        return { ok: true, json: async () => ({ status: '000', corp_code: corpCode, stock_code: company.stock_code, corp_name_eng: `Company ${company.stock_code}` }) };
      }
      assert.fail('the name-only pass must never fetch a schedule or filing');
    }
  });
  assert.equal(outcome.ok, true);
  assert.equal(runOf(outcome.results, 'opendart-company-names').updated, 8);
  // The disclosure feed's names share this invocation; this fixture has no
  // published filings, so it asks for nothing.
  assert.equal(runOf(outcome.results, 'opendart-disclosure-company-names').attempted, 0);
  assert.equal(outcome.results.length, 2);
  assert.equal((await getEventsForMonth(db, 2026, 9)).length, 0);
  db.close();
});

test('running the pass twice changes nothing', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  const before = db.rows(`SELECT event_id, event_date, status FROM ${EVENTS_TABLE} ORDER BY event_id`);

  const second = await runCalendarSync(db, { fetchImpl: pageFetch(), now: new Date('2026-09-03T00:00:00.000Z') });
  const after = db.rows(`SELECT event_id, event_date, status FROM ${EVENTS_TABLE} ORDER BY event_id`);

  assert.deepEqual(after, before, 'a second pass must not add, move or cancel anything');
  assert.equal(second.results.every(result => (result.created ?? 0) === 0), true);
  assert.equal(second.results.every(result => (result.cancelled ?? 0) === 0), true);
  db.close();
});

test('the full calendar invocation leaves company-name requests to the separate pass', async () => {
  const db = await freshDb();
  const pages = pageFetch();
  const outcome = await runCalendarSync(db, { env: { OPENDART_API_KEY: 'fixture-key' }, fetchImpl: pages, now: NOW });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.results.some(r => r.sourceName === 'opendart-company-names'), false);
  assert.ok(pages.requested.every(url => !url.includes('/api/company.json')));
  assert.ok((await getEventsForMonth(db, 2026, 9)).length > 0);
  db.close();
});

/* ------------------------------------------------ pending, and not pending */

test('a year the Board has not announced is pending, not a failure', async () => {
  const db = await freshDb();
  const outcome = await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });

  const next = runOf(outcome.results, 'bank-of-korea-2027');
  assert.equal(next.status, 'pending');
  assert.equal(next.events, 0);
  assert.equal(outcome.ok, true, 'a pending year does not fail the pass');

  const runs = await getSourceRuns(db);
  const stored = runs.find(run => run.sourceName === 'bank-of-korea-2027');
  assert.equal(stored.status, 'pending');
  assert.equal(stored.lastError, '', 'pending is not an error');
  db.close();
});

test('the current year answering with nothing is a failure, not pending', async () => {
  const db = await freshDb();
  // The page is reachable and still looks like itself, but lists no meetings.
  const empty = { ok: true, status: 200, text: async () => '<html><body>통화정책방향 결정회의<table></table></body></html>' };
  const result = await syncBok(db, {
    year: 2026, currentYear: 2026, now: NOW,
    fetchImpl: pageFetch({ 'pYear=2026': empty })
  });

  assert.equal(result.status, 'error');
  assert.match(result.error, /should be published/);
  const stored = (await getSourceRuns(db)).find(run => run.sourceName === 'bank-of-korea-2026');
  assert.equal(stored.status, 'error');
  db.close();
});

/* ------------------------------------------------------------- failure */

test('a source that fails leaves its stored events alone', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  const before = db.rows(`SELECT event_id, status FROM ${EVENTS_TABLE} WHERE source_name = 'federal-reserve' ORDER BY event_id`);
  assert.ok(before.length >= 8);

  const failing = pageFetch({ 'monetarypolicy/fomccalendars.htm': { ok: false, status: 503, text: async () => '' } });
  const result = await syncFomc(db, { years: [2026, 2027], fetchImpl: failing, now: NOW });

  assert.equal(result.status, 'error');
  assert.match(result.error, /HTTP 503/);
  const after = db.rows(`SELECT event_id, status FROM ${EVENTS_TABLE} WHERE source_name = 'federal-reserve' ORDER BY event_id`);
  assert.deepEqual(after, before, 'a failed fetch must never be read as "everything was withdrawn"');
  db.close();
});

test('a page that changed shape fails rather than emptying the calendar', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  const before = db.rows(`SELECT count(*) AS n FROM ${EVENTS_TABLE} WHERE source_name = 'federal-reserve'`)[0].n;

  const replaced = { ok: true, status: 200, text: async () => '<html><body><p>We are making improvements.</p></body></html>' };
  const result = await syncFomc(db, { years: [2026], fetchImpl: pageFetch({ 'monetarypolicy/fomccalendars.htm': replaced }), now: NOW });

  assert.equal(result.status, 'error');
  assert.equal(db.rows(`SELECT count(*) AS n FROM ${EVENTS_TABLE} WHERE source_name = 'federal-reserve'`)[0].n, before);
  db.close();
});

test('one broken source does not stop the others', async () => {
  const db = await freshDb();
  const outcome = await runCalendarSync(db, {
    fetchImpl: pageFetch({ 'bea.gov': { ok: false, status: 500, text: async () => '' } }),
    now: NOW
  });

  assert.equal(outcome.ok, false);
  assert.deepEqual(outcome.failed, ['bea']);
  // Everything else still landed.
  assert.equal(runOf(outcome.results, 'federal-reserve').status, 'ok');
  assert.equal(runOf(outcome.results, 'bls-cpi').status, 'ok');
  assert.equal(runOf(outcome.results, 'bank-of-korea-2026').status, 'ok');
  db.close();
});

/* ------------------------------------------------- naming what failed */

const emptyBok = { ok: true, status: 200, text: async () => '<html><body>통화정책방향 결정회의<table></table></body></html>' };
const reshapedFomc = { ok: true, status: 200, text: async () => '<html><body><p>We are making improvements.</p></body></html>' };

test('every failure names its source, the stage it stopped at, and the HTTP status', async () => {
  const db = await freshDb();
  const outcome = await runCalendarSync(db, {
    fetchImpl: pageFetch({
      'bea.gov': { ok: false, status: 500, text: async () => '' },
      'monetarypolicy/fomccalendars.htm': reshapedFomc,
      'pYear=2026': emptyBok
    }),
    now: NOW
  });

  assert.equal(outcome.ok, false);
  const bySource = Object.fromEntries(outcome.failures.map(failure => [failure.source, failure]));
  assert.deepEqual(Object.keys(bySource).sort(), ['bank-of-korea-2026', 'bea', 'federal-reserve']);
  assert.deepEqual(outcome.failed.slice().sort(), Object.keys(bySource).sort());
  assert.deepEqual({ stage: bySource.bea.stage, httpStatus: bySource.bea.httpStatus, attempt: bySource.bea.attempt }, { stage: 'fetch', httpStatus: 500, attempt: 1 });
  assert.equal(bySource['federal-reserve'].stage, 'parse');
  assert.equal(bySource['federal-reserve'].httpStatus, null);
  assert.equal(bySource['bank-of-korea-2026'].stage, 'validate');
  assert.ok(outcome.failures.every(failure => failure.source && failure.error), 'no failure is anonymous or blank');
  db.close();
});

test('a network exception is a fetch failure of the source that threw it', async () => {
  const db = await freshDb();
  const outcome = await runCalendarSync(db, {
    fetchImpl: pageFetch({ 'cpi.htm': () => { throw new TypeError('fetch failed'); } }),
    now: NOW
  });

  assert.deepEqual(outcome.failures.map(failure => [failure.source, failure.stage]), [['bls-cpi', 'fetch']]);
  assert.match(outcome.failures[0].error, /network failure: fetch failed/);
  db.close();
});

test('when every fetched source fails, the calendar already stored is preserved', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  const before = db.rows(`SELECT event_id, event_date, event_time, status FROM ${EVENTS_TABLE} ORDER BY event_id`);
  assert.ok(before.length > 20);

  const down = { ok: false, status: 503, text: async () => '' };
  const outcome = await runCalendarSync(db, {
    fetchImpl: pageFetch(Object.fromEntries(Object.keys(PAGES).map(key => [key, down]))),
    now: new Date('2026-09-03T00:00:00.000Z')
  });

  assert.equal(outcome.ok, false);
  assert.deepEqual(
    outcome.failures.map(failure => failure.source).sort(),
    ['bank-of-korea-2026', 'bank-of-korea-2027', 'bea', 'bls-cpi', 'bls-nfp', 'federal-reserve']
  );
  assert.ok(outcome.failures.every(failure => failure.stage === 'fetch' && failure.httpStatus === 503));
  const after = db.rows(`SELECT event_id, event_date, event_time, status FROM ${EVENTS_TABLE} ORDER BY event_id`);
  assert.deepEqual(after, before, 'a failed sync must never overwrite or cancel what was stored');
  db.close();
});

test('a store that breaks mid-pass names each source at publish and loses nothing', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  const before = db.rows(`SELECT event_id, event_date, status FROM ${EVENTS_TABLE} ORDER BY event_id`);

  // The events table stops answering; the source-run table still works.
  const broken = {
    prepare(sql) {
      if (sql.includes(EVENTS_TABLE)) throw new Error('D1_ERROR: database is locked');
      return db.prepare(sql);
    },
    batch: statements => db.batch(statements)
  };
  const outcome = await runCalendarSync(broken, { fetchImpl: pageFetch(), now: new Date('2026-09-03T00:00:00.000Z') });

  assert.equal(outcome.ok, false);
  const stages = Object.fromEntries(outcome.failures.map(failure => [failure.source, failure.stage]));
  for (const source of ['federal-reserve', 'bls-cpi', 'bls-nfp', 'bea', 'bank-of-korea-2026', 'krx-expiry-rule', 'us-expiry-rule']) {
    assert.equal(stages[source], 'publish', `${source} is named at the publish stage`);
  }
  assert.ok(outcome.failures.every(failure => failure.source && FAILURE_STAGES.includes(failure.stage)));
  assert.deepEqual(db.rows(`SELECT event_id, event_date, status FROM ${EVENTS_TABLE} ORDER BY event_id`), before);
  db.close();
});

/* ------------------------------------------------------ withdrawal scope */

test('a source that drops a date cancels only its own, only in its window', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });

  // The Fed page comes back with September missing. The month and its day
  // range sit in separate elements, so the range is removed from the 2026
  // block specifically.
  const page = PAGES['monetarypolicy/fomccalendars.htm'];
  const blockAt = page.indexOf('2026 FOMC Meetings');
  const rangeAt = page.indexOf('>15-16*<', blockAt);
  assert.ok(rangeAt > blockAt, 'the fixture should carry the September 2026 range');
  const withoutSeptember = `${page.slice(0, rangeAt)}>15<${page.slice(rangeAt + '>15-16*<'.length)}`;
  const result = await syncFomc(db, {
    years: [2026, 2027], now: NOW,
    fetchImpl: pageFetch({ 'monetarypolicy/fomccalendars.htm': { ok: true, status: 200, text: async () => withoutSeptember } })
  });

  assert.equal(result.status, 'ok');
  assert.equal(result.cancelled, 1);
  const september = db.row(`SELECT status FROM ${EVENTS_TABLE} WHERE event_id = 'official:fomc:2026-09-16'`);
  assert.equal(september.status, 'cancelled', 'the row stays, marked withdrawn');
  // Another source's September event is untouched.
  assert.equal(db.row(`SELECT status FROM ${EVENTS_TABLE} WHERE source_name = 'bls-cpi' AND event_date = '2026-09-11'`).status, 'scheduled');
  db.close();
});

/* ------------------------------------------------------------- the rules */

test('the computed expiries need no network at all', async () => {
  const db = await freshDb();
  const offline = pageFetch({ 'http': { ok: false, status: 503, text: async () => '' } });
  const outcome = await runCalendarSync(db, { fetchImpl: offline, now: NOW });

  assert.equal(runOf(outcome.results, 'krx-expiry-rule').status, 'ok');
  assert.equal(runOf(outcome.results, 'us-expiry-rule').status, 'ok');
  // KRX and NYSE holidays are checked in for 2026 and 2027, so both years are computed.
  assert.equal(runOf(outcome.results, 'krx-expiry-rule').events, 24);
  assert.equal(runOf(outcome.results, 'us-expiry-rule').events, 24);
  db.close();
});

/* ------------------------------------------------------------ the window */

test('the pass covers this year and the next', () => {
  assert.deepEqual(syncYears(new Date('2026-09-02T00:00:00Z')), [2026, 2027]);
  assert.deepEqual(syncYears(new Date('2027-01-01T00:00:00Z')), [2027, 2028]);
});

test('every source identifies itself with the page it read', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  for (const run of await getSourceRuns(db)) {
    assert.ok(run.sourceUrl.startsWith('https://'), `${run.sourceName} must record its page`);
    assert.ok(run.lastAttemptAt, `${run.sourceName} must record when it was tried`);
  }
  db.close();
});

/* -------------------------------------------- the FOMC hour, month by month */

test('a meeting whose month page names the hour is stored with it', async () => {
  const db = await freshDb();
  const outcome = await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });

  const september = db.row(`SELECT event_time, timezone, meta_json FROM ${EVENTS_TABLE} WHERE event_id = 'official:fomc:2026-09-16'`);
  assert.equal(september.event_time, '14:00', 'the hour comes from the month page');
  assert.equal(september.timezone, 'America/New_York', 'and is stored in the Fed’s own zone');
  assert.match(JSON.parse(september.meta_json).decisionTimeSource, /2026-september\.htm$/);

  const fed = runOf(outcome.results, 'federal-reserve');
  assert.equal(fed.timesConfirmed, 1, 'only September has a page in the fixtures');
  assert.equal(fed.enrichment, 'partial');
});

test('a meeting whose month page is missing keeps its date with no hour', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });

  // No fixture stands in for 2026-december.htm or any 2027 page, so those
  // fetches 404 the way an unpublished month does.
  const december = db.row(`SELECT event_date, event_time, status FROM ${EVENTS_TABLE} WHERE event_id = 'official:fomc:2026-12-09'`);
  assert.equal(december.event_date, '2026-12-09', 'the meeting is still on the calendar');
  assert.equal(december.event_time, null);
  assert.equal(december.status, 'scheduled');
});

test('the run says how many hours it could not confirm', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  const fed = (await getSourceRuns(db)).find(run => run.sourceName === 'federal-reserve');

  assert.equal(fed.status, 'ok', 'an unconfirmed hour is not a failed source');
  assert.match(fed.note, /decision time unconfirmed for 15 of 16 meetings/);
});

test('the press conference is never picked up as the decision', async () => {
  const db = await freshDb();
  await runCalendarSync(db, { fetchImpl: pageFetch(), now: NOW });
  const times = db.rows(`SELECT event_time FROM ${EVENTS_TABLE} WHERE source_name = 'federal-reserve' AND event_time IS NOT NULL`);
  assert.deepEqual([...new Set(times.map(row => row.event_time))], ['14:00']);
});

/* ------------------------------------------- BEA: this year and next year */

const BEA_NEXT = await fixture('bea-schedule-next-year.html');
const BEA_EMPTY = await fixture('bea-schedule-empty.html');
const page = html => ({ ok: true, status: 200, text: async () => html });
const beaPages = (current, next) => pageFetch({
  'bea.gov/news/schedule/next-year': next,
  'bea.gov/news/schedule': current
});
const beaRows = db => db.rows(`SELECT event_date, status, source_url FROM ${EVENTS_TABLE} WHERE source_name = 'bea' ORDER BY event_date`);

test('BEA: both pages are read, so next year\'s PCE dates are on the calendar before the year turns', async () => {
  const db = await freshDb();
  const result = await syncBea(db, { years: [2026, 2027], fetchImpl: pageFetch(), now: NOW });
  assert.equal(result.status, 'ok');
  const rows = beaRows(db);
  assert.deepEqual(rows.filter(row => row.event_date < '2027').map(row => row.event_date), ['2026-09-30', '2026-10-29', '2026-11-25', '2026-12-23']);
  assert.equal(rows.filter(row => row.event_date >= '2027').length, 12);
  assert.ok(rows.find(row => row.event_date === '2027-01-28').source_url.endsWith('/news/schedule/next-year'));
  db.close();
});

test('BEA: in late December an emptied current page is the year-end gap, and this year\'s dates are kept', async () => {
  const db = await freshDb();
  await syncBea(db, { years: [2026, 2027], fetchImpl: pageFetch(), now: NOW });
  const result = await syncBea(db, { years: [2026, 2027], fetchImpl: beaPages(page(BEA_EMPTY), page(BEA_NEXT)), now: new Date('2026-12-28T18:10:00Z') });

  assert.equal(result.status, 'ok');
  assert.equal(result.cancelled, 0, 'the sweep stays inside the year that was read');
  const rows = beaRows(db);
  assert.ok(rows.filter(row => row.event_date < '2027').every(row => row.status !== 'cancelled'), 'this year\'s releases are not cancelled');
  assert.equal(rows.filter(row => row.event_date >= '2027').length, 12);
  const run = db.row(`SELECT last_status, last_note FROM market_calendar_sources WHERE source_name = 'bea'`);
  assert.equal(run.last_status, 'ok');
  assert.match(run.last_note, /year end/);
  db.close();
});

test('BEA: an emptied current page still fails outside the year end, or when next year\'s page did not parse', async () => {
  const db = await freshDb();
  const september = await syncBea(db, { years: [2026, 2027], fetchImpl: beaPages(page(BEA_EMPTY), page(BEA_NEXT)), now: NOW });
  assert.equal(september.status, 'error');
  assert.match(september.error, /no table rows/);

  const noNext = await syncBea(db, { years: [2026, 2027], fetchImpl: beaPages(page(BEA_EMPTY), { ok: false, status: 404, text: async () => '' }), now: new Date('2026-12-28T18:10:00Z') });
  assert.equal(noNext.status, 'error');
  db.close();
});

test('BEA: a current page that is not the schedule page fails even in December', async () => {
  const db = await freshDb();
  const maintenance = page('<html><head><title>Site maintenance</title></head><body>Back soon</body></html>');
  const broken = await syncBea(db, { years: [2026, 2027], fetchImpl: beaPages(maintenance, page(BEA_NEXT)), now: new Date('2026-12-28T18:10:00Z') });
  assert.equal(broken.status, 'error');
  assert.equal(broken.stage, 'parse');

  const down = await syncBea(db, { years: [2026, 2027], fetchImpl: beaPages({ ok: false, status: 503, text: async () => '' }, page(BEA_NEXT)), now: new Date('2026-12-28T18:10:00Z') });
  assert.equal(down.status, 'error');
  assert.deepEqual({ stage: down.stage, httpStatus: down.httpStatus }, { stage: 'fetch', httpStatus: 503 });
  assert.equal(beaRows(db).length, 0, 'a failed source writes nothing');
  db.close();
});

test('BEA: in January the new year moves onto the current page and a missing next-year page is only a note', async () => {
  const db = await freshDb();
  const result = await syncBea(db, { years: [2027, 2028], fetchImpl: beaPages(page(BEA_NEXT), { ok: false, status: 404, text: async () => '' }), now: new Date('2027-01-05T18:10:00Z') });
  assert.equal(result.status, 'ok');
  assert.equal(beaRows(db).length, 12);
  assert.match(db.row(`SELECT last_note FROM market_calendar_sources WHERE source_name = 'bea'`).last_note, /next year's page not read/);

  // Both pages listing the same year (BEA mid-move) count each release once.
  const same = await syncBea(db, { years: [2027, 2028], fetchImpl: beaPages(page(BEA_NEXT), page(BEA_NEXT)), now: new Date('2027-01-06T18:10:00Z') });
  assert.equal(same.status, 'ok');
  assert.equal(same.events, 12);
  db.close();
});
