import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compare, common, linkHash, narrative, readLink, selectDates, shiftDays, signed } from '../assets/asian-currency-model.mjs';
import { attemptFor, observationWeek, releaseSchedule, scheduledOn } from '../assets/asian-currency-schedule.mjs';
import { combine, hash, parseCountry, source } from '../scripts/h10-source.mjs';
import { collect, inspectLock, revisions } from '../scripts/collect-asian-currency.mjs';
import { onRequest } from '../functions/_middleware.js';

const root = new URL('../data/asian-currency-comparison/', import.meta.url);
const raw = file => readFile(new URL(file, root), 'utf8');
const read = async file => JSON.parse(await raw(file));
const current = await read('current.json');
const manifest = await read('v/' + current.version + '.json');
const rows = (await Promise.all([...manifest.history, manifest.recent].map(chunk => read('rows/' + chunk.id + '.json')))).flat();
const officialDate = manifest.officialDate;
const published = new Date(manifest.scheduledAt);
const parsed = rows => source.map((item, index) => ({
  date: officialDate, rows: rows.filter(row => row[index + 1] !== 0).map(row => [row[0], row[index + 1]]),
  rawHash: manifest.responseHashes[index]
}));

test('the stored vintage and each immutable chunk are addressed by exact content bytes', async () => {
  assert.equal(hash(await raw('v/' + current.version + '.json')), current.version);
  assert.equal(hash(JSON.stringify(rows) + '\n'), manifest.valuesHash);
  for (const chunk of [...manifest.history, manifest.recent]) {
    assert.equal(hash(await raw('rows/' + chunk.id + '.json')), chunk.id);
  }
  assert.equal(manifest.counts.dates, rows.length);
  assert.equal(manifest.counts.common, rows.filter(common).length);
  assert.equal(rows[0][0], '2000-01-03');
  assert.deepEqual(manifest.counts.series, source.map((_, i) => ({
    valid: rows.filter(row => typeof row[i + 1] === 'string').length,
    nd: rows.filter(row => row[i + 1] === null).length, absent: rows.filter(row => row[i + 1] === 0).length
  })));
  assert.deepEqual(manifest.series.map(item => item.id), source.map(item => item.id));
});

test('Phase 4C sample, direction of quote, exact relative returns and starting index', () => {
  const result = compare(rows, '2024-01-02', '2024-02-02');
  assert.deepEqual(result.start.slice(1), ['1300.5200', '141.8900', '30.8100']);
  assert.deepEqual(result.end.slice(1), ['1321.9000', '148.5400', '31.2200']);
  assert.deepEqual(result.returns, [-162, -448, -131]);
  assert.deepEqual(result.gaps, [286, -30]);
  assert.deepEqual(result.timeline[0].levels, [100, 100, 100]);
  assert.notEqual(result.gaps[0], Math.round((1300.52 / 1321.9 / (141.89 / 148.54) - 1) * 10000));
  assert.equal(result.timeline.at(-1).levels[0] / 100 * 1321.9, 1300.52);
  assert.match(narrative(result, 'en'), /weakened.*outperformed.*underperformed/);
  assert.match(narrative(result, 'ko'), /내렸습니다.*높았습니다.*낮았습니다/);
});

test('unchanged, same-day, tie, relative loss while rising, and exact display rounding', () => {
  const input = [['2024-02-01', '100.0050', '101.0000', '100.0050'], ['2024-02-02', '100.0000', '100.0000', '100.0000']];
  let result = compare(input, input[0][0], input[1][0]);
  assert.deepEqual(result.returns, [1, 100, 1]);
  assert.deepEqual(result.gaps, [-100, 0]);
  assert.match(narrative(result, 'en'), /strengthened.*underperformed.*0\.00 pp/);
  result = compare(input, input[0][0], input[0][0]);
  assert.deepEqual(result.returns, [0, 0, 0]);
  assert.deepEqual(result.timeline[0].levels, [100, 100, 100]);
  assert.deepEqual(result.gaps, [0, 0]);
  assert.equal(signed(-0), '0.00');
  assert.deepEqual(compare([['2024-03-01', '99.9950', '100.0049', '100.0000'], ['2024-03-02', ...input[1].slice(1)]],
    '2024-03-01', '2024-03-02').returns, [-1, 0, 0]);
});

test('common dates, month-end clamping, user dates and source ND remain distinct', () => {
  const dates = ['2024-01-01', '2024-02-28', '2024-02-29', '2024-03-21', '2024-03-25', '2024-03-31']
    .map(date => [date, '1', '1', date === '2024-02-28' ? null : '1']);
  assert.deepEqual(selectDates(dates, 'month', '2024-03-31'), ['2024-02-29', '2024-03-31']);
  assert.deepEqual(selectDates(dates, 'week', '2024-03-31'), ['2024-03-21', '2024-03-31']);
  assert.equal(compare(dates, '2024-02-28', '2024-03-31'), null);
  assert.equal(compare(dates, '2024-03-31', '2024-02-29'), null);
  assert.equal(compare(dates, '2024-02-30', '2024-03-31'), null);
  assert.deepEqual(rows.find(row => row[0] === '2024-01-15'), ['2024-01-15', null, null, null]);
  assert.equal(compare(rows, '2024-01-12', '2024-01-16').timeline[1].levels, null);
  assert.ok(!rows.find(row => row[0] === '2024-01-13'));
});

test('period and edition round-trip without accepting duplicate fields or unsafe edition IDs', () => {
  const from = '2024-01-02', to = '2024-02-02', data = current.version;
  assert.deepEqual(readLink(linkHash(from, to, data)), { from, to, data });
  assert.deepEqual(readLink(linkHash(from, to)), { from, to, data: null });
  assert.equal(readLink(linkHash(from, to) + '&to=' + to), false);
  assert.equal(readLink(linkHash(from, to, '../main')), false);
  assert.equal(readLink('#m=900&from=' + from + '&to=' + to), false);
});

test('release is scheduled in New York, shifts for holidays, and has two bounded retries', () => {
  assert.equal(scheduledOn('2026-03-02'), '2026-03-02T21:15:00.000Z');
  assert.equal(scheduledOn('2026-03-09'), '2026-03-09T20:15:00.000Z');
  assert.deepEqual(releaseSchedule(new Date('2026-09-07T20:16Z')).attempts, [
    '2026-09-08T20:15:00.000Z', '2026-09-08T20:45:00.000Z', '2026-09-09T20:15:00.000Z'
  ]);
  assert.equal(releaseSchedule(new Date('2026-09-08T20:14Z')).due, '2026-08-31');
  assert.equal(attemptFor(new Date('2026-09-08T20:31Z')), null);
  assert.equal(attemptFor(new Date('2026-09-08T20:45Z')).id, '2026-09-08/2');
  assert.deepEqual(observationWeek('2026-09-08'), ['2026-08-31','2026-09-01','2026-09-02','2026-09-03','2026-09-04']);
});

const fixture = (markup, name = 'South Korean Won', unit = 'South Korean won') =>
  `<div>Release Date: Monday, November 23, 2026</div><h5 class="tablehead">Historical Rates for the ${name}</h5><span class="tableunit">(Rates in ${unit} per U.S. dollar)</span><table class="pubtables"><th>Date</th><th>Rate</th>${markup}</table>`;
const markup = (day, quote) => `<tr><th>${day}</th><td>${quote}</td></tr>`;

test('the official country HTML parser rejects errors, wrong source/units, truncation and bad observations', () => {
  assert.throws(() => parseCountry('<html>Service unavailable</html>', source[0]), /series/);
  assert.throws(() => parseCountry(fixture('', 'Japanese Yen'), source[0]), /series/);
  assert.throws(() => parseCountry(fixture('', 'South Korean Won', 'USD'), source[0]), /unit/);
  assert.throws(() => parseCountry(fixture(markup('3-JAN-00', '1100.0000')), source[0]), /truncated/);
  assert.throws(() => parseCountry(fixture(markup('3-JAN-00', '0.0000')), source[0]), /invalid/);
  assert.throws(() => parseCountry(fixture(markup('3-JAN-00', '-1.0000')), source[0]), /invalid/);
  assert.throws(() => parseCountry(fixture(markup('3-JAN-00', '1100.0000') + markup('3-JAN-00', '1099.0000')), source[0]), /duplicate/);
  assert.throws(() => parseCountry(fixture(markup('5-JAN-00', '1100.0000') + markup('3-JAN-00', '1099.0000')), source[0]), /unordered/);
});

test('partial updates and future releases fail; individual latest gaps use the last common date', () => {
  const feeds = parsed(rows);
  assert.throws(() => combine(feeds, new Date(+published - 1000), scheduledOn), /ahead/);
  assert.throws(() => combine(feeds.slice(0, 2), published, scheduledOn), /differ/);
  assert.throws(() => combine([{ ...feeds[0], date: shiftDays(officialDate, 7) }, ...feeds.slice(1)], published, scheduledOn), /differ/);
  const date = manifest.last;
  const altered = rows.map(row => row[0] === date ? [...row.slice(0, 3), null] : row);
  const result = combine(parsed(altered), published, scheduledOn);
  assert.ok(result.last < date);
  const absent = rows.map(row => row[0] === date ? [...row.slice(0, 3), 0] : row);
  assert.throws(() => combine(parsed(absent), published, scheduledOn), /Incomplete H.10 release.*TWD/);
  assert.throws(() => revisions(rows, absent), /lost historical source row/);
  assert.throws(() => revisions(rows, altered), /withdrew/);
});

test('failed, interrupted and unchanged pulls preserve the full prior edition, while a start-only correction changes the address', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'h10-test-'));
  try {
    const from = '2024-01-02', to = '2024-02-02';
    const args = { root: dir, now: published, write: true, getSource: async () => parsed(rows) };
    const base = await collect(args);
    const pointer = () => readFile(path.join(dir, 'current.json'), 'utf8');
    const original = await pointer();
    assert.equal((await collect({ ...args, now: new Date(+published + 60000) })).status, 'unchanged');
    assert.equal(await pointer(), original);
    await assert.rejects(collect({ ...args, getSource: async () => { throw Error('HTTP 503'); } }), /503/);
    assert.equal(await pointer(), original);
    await assert.rejects(collect({ ...args, getSource: async () => parsed(rows.filter(row => row[0] !== from)) }), /dropped/);
    assert.equal(await pointer(), original);
    const pending = await collect({ ...args, now: new Date(+published + 7 * 86400000 + 90000) });
    assert.equal(pending.status, 'awaiting-release');
    assert.equal(await pointer(), original);
    const revised = rows.map(row => row[0] === from ? [from, '1301.5200', ...row.slice(2)] : row);
    const next = await collect({ ...args, getSource: async () => parsed(revised), now: new Date(+published + 60000) });
    assert.notEqual(next.version, base.version);
    assert.notEqual(await pointer(), original);
    assert.deepEqual(next.manifest.correction.changes, [{ date: from, code: 'KRW', before: '1300.5200', after: '1301.5200' }]);
    assert.equal(next.manifest.correction.previous, base.version);
    assert.deepEqual(compare(rows, from, to).end, compare(revised, from, to).end);
    assert.notDeepEqual(compare(rows, from, to).returns, compare(revised, from, to).returns);
    assert.ok(await readFile(path.join(dir, 'v', base.version + '.json')));
    const nextDate = releaseSchedule(new Date(+published + 7 * 86400000 + 60000)).date;
    const nextFeeds = parsed(revised).map(entry => ({ ...entry, date: nextDate, rows: [...entry.rows, [shiftDays(nextDate, -3), '125.2500']] }));
    const fullFeeds = nextFeeds.map((entry, index) => ({ ...entry, rows: [...entry.rows.slice(0, -1),
      ...observationWeek(nextDate).map(date => [date, index === 0 ? '1300.0000' : '125.2500'])] }));
    const advanced = await collect({ ...args, now: new Date(scheduledOn(nextDate)), getSource: async () => fullFeeds });
    assert.equal(advanced.manifest.officialDate, nextDate);
    assert.equal(advanced.manifest.correction, null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a new header, mixed freshness and partial rows with the same date are rejected', () => {
  const priorRows = rows.filter(row => row[0] <= '2026-11-20');
  const date = '2026-11-30', now = new Date(scheduledOn(date));
  const old = parsed(priorRows).map(series => ({ ...series, date }));
  const complete = old.map((item, index) => ({ ...item, rows: [...item.rows,
    ...observationWeek(date).map(day => [day, day === '2026-11-26' || (index === 2 && day === '2026-11-27') ? null : '100.5000'])]
  }));
  assert.throws(() => combine(old, now, scheduledOn), /Incomplete.*2026-11-23/);
  assert.throws(() => combine([complete[0], complete[1], old[2]], now, scheduledOn), /TWD has no row/);
  const short = { ...complete[0], rows: complete[0].rows.filter(([day]) => day !== '2026-11-26') };
  assert.throws(() => combine([short, ...complete.slice(1)], now, scheduledOn), /KRW has no row.*2026-11-26/);
  const result = combine(complete, now, scheduledOn);
  assert.deepEqual(result.rows.find(row => row[0] === '2026-11-26'), ['2026-11-26', null, null, null]);
  assert.equal(result.rows.at(-1)[0], '2026-11-27');
  assert.equal(result.rows.at(-1)[3], null);
  assert.equal(result.last, '2026-11-25');
});

test('duplicate failed slots are suppressed and the next slot can promote a complete edition', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'h10-slots-'));
  try {
    const root = path.join(dir, 'output'), stateDir = path.join(dir, 'state');
    const oldRows = rows.filter(row => row[0] <= '2026-11-20');
    const previousFeeds = parsed(oldRows).map(item => ({ ...item, date: '2026-11-23' }));
    const args = { root, stateDir, write: true };
    const original = await collect({ ...args, now: new Date('2026-11-23T21:15Z'), getSource: async () => previousFeeds });
    let calls = 0;
    const retry = { ...args, scheduled: true, now: new Date('2026-11-30T21:15Z'), getSource: async () => {
      calls++;
      return previousFeeds.map(item => ({ ...item, date: '2026-11-30' }));
    } };
    await assert.rejects(collect(retry), /Incomplete H.10/);
    assert.equal((await collect(retry)).status, 'slot-already-attempted');
    assert.equal(calls, 1);
    assert.equal(JSON.parse(await readFile(path.join(root, 'current.json'))).version, original.version);
    const fresh = previousFeeds.map((item, index) => ({ ...item, date: '2026-11-30', rows: [...item.rows,
      ...observationWeek('2026-11-30').map(day => [day, day === '2026-11-26' ? null : String(index + 100) + '.0000'])] }));
    const promoted = await collect({ ...retry, now: new Date('2026-11-30T21:45Z'), getSource: async () => fresh });
    assert.equal(promoted.status, 'written');
    assert.equal(promoted.manifest.last, '2026-11-27');
    assert.equal((await collect({ ...retry, now: new Date('2026-12-01T21:15Z') })).status, 'already-current');
    const lock = path.join(root, '.collector-lock');
    await mkdir(lock);
    await writeFile(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid }));
    assert.equal((await inspectLock(root)).status, 'owner-running-or-pid-reused');
    await assert.rejects(collect(args), /EEXIST/);
    assert.equal(JSON.parse(await readFile(path.join(root, 'current.json'))).version, promoted.version);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('both server-rendered summaries match the published pointer', () => {
  const builder = new URL('../scripts/build-asian-currency-pages.mjs', import.meta.url);
  execFileSync(process.execPath, [fileURLToPath(builder), '--check']);
});

test('tool CSP allows only same-origin data, preview stays noindex, and admin host blocks the dataset', async () => {
  const request = new Request('https://branch.market-research-site.pages.dev/en/tools/asian-currency-comparison/?from=2024-01-02');
  const html = new Response('<p>H.10</p>', { headers: { 'content-type': 'text/html' } });
  const res = await onRequest({ request, next: async () => html, env: {} });
  assert.match(res.headers.get('Content-Security-Policy'), /connect-src 'self'/);
  assert.match(res.headers.get('X-Robots-Tag'), /noindex/);
  const admin = new Request('https://admin.snowshagal.com/data/asian-currency-comparison/current.json');
  const denied = await onRequest({ request: admin, next: async () => { throw Error('must not reach assets'); }, env: {} });
  assert.equal(denied.status, 404);
});

test('research tool landing bars use CSP-safe geometry in both languages', async () => {
  for (const prefix of ['', 'en/']) {
    const html = await readFile(new URL('../' + prefix + 'tools/index.html', import.meta.url), 'utf8');
    const chart = html.match(/<div class="tool-bar-chart">[\s\S]*?<\/figure>/)?.[0];
    assert.ok(chart);
    assert.doesNotMatch(chart, /\sstyle\s*=|<style\b/);
    assert.deepEqual(
      [...chart.matchAll(/<svg class="tool-bar-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="([\d.]+)" height="10"\/>/g)].map(match => Number(match[1])),
      [100, 47.62]
    );
    assert.match(chart, /\+10\.00%/);
    assert.match(chart, /\+4\.76%/);
  }
});
