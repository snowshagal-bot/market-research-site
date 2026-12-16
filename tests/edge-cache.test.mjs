import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EDGE_STATUS_HEADER,
  EDGE_TTL,
  EDGE_TTL_HEADER,
  bumpDataVersion,
  edgeCachedGet,
  edgeCachedValue,
  entryTtl,
  normalizedSearch
} from '../functions/_edge-cache.js';
import { tableExists } from '../functions/_table-check.js';
import { changesCachedData } from '../functions/_middleware.js';
import { marketPageTtl, onMarketPageRequest } from '../functions/_market-date-page.js';
import { onRequestGet as marketDatesGet } from '../functions/api/market/dates.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(rootDir, file), 'utf8');

/**
 * A Cache API that keeps entries in memory and honours the stored max-age
 * against a clock the test moves. Replaced on every test and removed after.
 */
function installCaches(t) {
  const clock = { now: 0 };
  const stores = new Map();
  const keyOf = (request) => (typeof request === 'string' ? request : request.url);
  const makeStore = () => {
    const entries = new Map();
    return {
      entries,
      async match(request) {
        const entry = entries.get(keyOf(request));
        if (!entry) return undefined;
        if (entry.expires <= clock.now) {
          entries.delete(keyOf(request));
          return undefined;
        }
        return new Response(entry.body, { status: entry.status, headers: entry.headers });
      },
      async put(request, response) {
        const maxAge = /max-age=(\d+)/.exec(response.headers.get('cache-control') || '');
        const body = await response.arrayBuffer();
        entries.set(keyOf(request), {
          body,
          status: response.status,
          headers: [...response.headers],
          expires: clock.now + (maxAge ? Number(maxAge[1]) * 1000 : 0)
        });
      },
      async delete(request) { return entries.delete(keyOf(request)); }
    };
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    writable: true,
    value: {
      default: makeStore(),
      async open(name) {
        if (!stores.has(name)) stores.set(name, makeStore());
        return stores.get(name);
      }
    }
  });
  t.after(() => (descriptor ? Object.defineProperty(globalThis, 'caches', descriptor) : delete globalThis.caches));
  return { clock, stores };
}

function withoutCaches(t) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  delete globalThis.caches;
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, 'caches', descriptor); });
}

function countingHandler(body = { ok: true }, { status = 200, headers = {} } = {}) {
  const handler = async () => {
    handler.calls += 1;
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30, s-maxage=60', etag: 'W/"one"', ...headers }
    });
  };
  handler.calls = 0;
  return handler;
}

const get = (url, headers = {}) => ({ request: new Request(url, { headers }), env: {} });

/* ------------------------------------------------------------ responses */

test('without the Cache API every request goes to the handler and the TTL header never leaves', async (t) => {
  withoutCaches(t);
  const handler = countingHandler({ ok: true }, { headers: { [EDGE_TTL_HEADER]: '60' } });
  const wrapped = edgeCachedGet('test', handler);
  const first = await wrapped(get('https://snowshagal.com/api/x'));
  await wrapped(get('https://snowshagal.com/api/x'));
  assert.equal(handler.calls, 2);
  assert.equal(first.headers.get(EDGE_TTL_HEADER), null);
  assert.equal(first.headers.get(EDGE_STATUS_HEADER), null);
});

test('a 200 answer is served from the edge until its TTL runs out', async (t) => {
  const { clock } = installCaches(t);
  const handler = countingHandler({ value: 1 });
  const wrapped = edgeCachedGet('test', handler, { ttl: 300 });

  const miss = await wrapped(get('https://snowshagal.com/api/x?b=2&a=1'));
  assert.equal(miss.headers.get(EDGE_STATUS_HEADER), 'MISS');
  assert.deepEqual(await miss.json(), { value: 1 });

  clock.now += 299_000;
  const hit = await wrapped(get('https://snowshagal.com/api/x?a=1&b=2'));
  assert.equal(handler.calls, 1, 'the same query in another order is the same entry');
  assert.equal(hit.headers.get(EDGE_STATUS_HEADER), 'HIT');
  assert.equal(hit.headers.get('cache-control'), 'public, max-age=30, s-maxage=60', 'the browser sees the handler\'s own cache-control');
  assert.deepEqual(await hit.json(), { value: 1 });

  clock.now += 2_000;
  await wrapped(get('https://snowshagal.com/api/x?a=1&b=2'));
  assert.equal(handler.calls, 2, 'an expired entry goes back to the handler');
});

test('a conditional request is answered 304 from the stored ETag', async (t) => {
  installCaches(t);
  const handler = countingHandler();
  const wrapped = edgeCachedGet('test', handler);
  const first = await wrapped(get('https://snowshagal.com/api/x', { 'if-none-match': 'W/"one"' }));
  assert.equal(first.status, 304, 'a fresh answer that matches is a 304 too');
  const second = await wrapped(get('https://snowshagal.com/api/x', { 'if-none-match': 'W/"one"' }));
  assert.equal(second.status, 304);
  assert.equal(second.headers.get('etag'), 'W/"one"');
  const third = await wrapped(get('https://snowshagal.com/api/x', { 'if-none-match': 'W/"other"' }));
  assert.equal(third.status, 200);
  assert.equal(handler.calls, 1);
});

test('errors, not-found answers, a TTL of 0 and Set-Cookie answers are never stored', async (t) => {
  installCaches(t);
  for (const [status, headers] of [[404, {}], [500, {}], [503, {}], [200, { [EDGE_TTL_HEADER]: '0' }], [200, { 'set-cookie': 'a=b' }]]) {
    const handler = countingHandler({}, { status, headers });
    const wrapped = edgeCachedGet(`case-${status}`, handler);
    const first = await wrapped(get('https://snowshagal.com/api/y'));
    await wrapped(get('https://snowshagal.com/api/y'));
    assert.equal(handler.calls, 2, `${status} ${JSON.stringify(headers)}`);
    assert.equal(first.headers.get(EDGE_TTL_HEADER), null);
  }
});

test('only GET is cached', async (t) => {
  installCaches(t);
  const handler = countingHandler();
  const wrapped = edgeCachedGet('test', handler);
  for (let i = 0; i < 2; i += 1) await wrapped({ request: new Request('https://snowshagal.com/api/x', { method: 'POST', body: '{}' }), env: {} });
  assert.equal(handler.calls, 2);
});

test('a publish moves every key, so the next read is fresh', async (t) => {
  installCaches(t);
  const handler = countingHandler();
  const wrapped = edgeCachedGet('test', handler);
  await wrapped(get('https://snowshagal.com/api/x'));
  await wrapped(get('https://snowshagal.com/api/x'));
  assert.equal(handler.calls, 1);
  assert.equal(await bumpDataVersion(), true);
  await wrapped(get('https://snowshagal.com/api/x'));
  assert.equal(handler.calls, 2);
});

test('a handler sets its own entry life, within a day', () => {
  const response = (value) => new Response('', { headers: value == null ? {} : { [EDGE_TTL_HEADER]: value } });
  assert.equal(entryTtl(response(null), 300), 300);
  assert.equal(entryTtl(response('21600'), 300), 21600);
  assert.equal(entryTtl(response('999999'), 300), 86400);
  assert.equal(entryTtl(response('nope'), 300), 300);
  assert.equal(normalizedSearch(new URL('https://x/?z=1&a=2&a=1')), '?a=1&a=2&z=1');
  assert.equal(normalizedSearch(new URL('https://x/')), '');
});

/* --------------------------------------------------------------- values */

test('a value is loaded once per TTL; a value that must not be kept is loaded every time', async (t) => {
  const { clock } = installCaches(t);
  let loads = 0;
  const load = async () => { loads += 1; return { edits: [{ id: 'a', html: '<b>x</b>' }] }; };
  assert.deepEqual(await edgeCachedValue('k', 60, load), { edits: [{ id: 'a', html: '<b>x</b>' }] });
  assert.deepEqual(await edgeCachedValue('k', 60, load), { edits: [{ id: 'a', html: '<b>x</b>' }] });
  assert.equal(loads, 1);
  clock.now += 61_000;
  await edgeCachedValue('k', 60, load);
  assert.equal(loads, 2);

  let failures = 0;
  const failed = async () => { failures += 1; return { unavailable: true }; };
  await edgeCachedValue('f', 60, failed, { keep: value => !value.unavailable });
  await edgeCachedValue('f', 60, failed, { keep: value => !value.unavailable });
  assert.equal(failures, 2);
});

/* ---------------------------------------------------------- table check */

test('a table that exists is asked about once per database; a missing one every time', async () => {
  let asked = 0;
  let present = false;
  const db = { prepare: () => ({ bind: () => ({ first: async () => { asked += 1; return present ? { name: 't' } : null; } }) }) };
  assert.equal(await tableExists(db, 't'), false);
  assert.equal(await tableExists(db, 't'), false);
  assert.equal(asked, 2);
  present = true;
  assert.equal(await tableExists(db, 't'), true);
  assert.equal(await tableExists(db, 't'), true);
  assert.equal(await tableExists(db, 't'), true);
  assert.equal(asked, 3);
});

/* ----------------------------------------------------------- middleware */

test('only successful data writes move the cache key; comments, engagement and sign-in do not', () => {
  const ok = new Response('{}', { status: 200 });
  const bad = new Response('{}', { status: 401 });
  const check = (method, pathname, response = ok) => changesCachedData(new Request(`https://snowshagal.com${pathname}`, { method, body: method === 'GET' ? undefined : '{}' }), new URL(`https://snowshagal.com${pathname}`), response);
  assert.equal(check('POST', '/api/market/publish'), true);
  assert.equal(check('POST', '/api/market/rates/publish'), true);
  assert.equal(check('POST', '/api/disclosures/sync'), true);
  assert.equal(check('POST', '/api/calendar/sync'), true);
  assert.equal(check('PUT', '/api/admin/announcements'), true);
  assert.equal(check('POST', '/api/market/publish', bad), false);
  assert.equal(check('GET', '/api/market/latest'), false);
  assert.equal(check('POST', '/api/engagement'), false);
  assert.equal(check('POST', '/api/comments'), false);
  assert.equal(check('POST', '/api/auth/login'), false);
});

/* ---------------------------------------------------------- market data */

test('a session settles after a week; newer ones keep the short page TTL', () => {
  const now = new Date('2026-12-16T12:00:00+09:00');
  assert.equal(marketPageTtl('2026-12-15', now), EDGE_TTL.page);
  assert.equal(marketPageTtl('2026-12-10', now), EDGE_TTL.page);
  assert.equal(marketPageTtl('2026-12-01', now), EDGE_TTL.settled);
  assert.equal(marketPageTtl('nope', now), EDGE_TTL.page);
});

function countingDb(dates) {
  const db = {
    statements: 0,
    prepare(sql) {
      const statement = {
        bind: () => statement,
        async first() {
          db.statements += 1;
          if (/sqlite_master/.test(sql)) return { table_sql: 'CREATE TABLE x (takeaway_ko TEXT, takeaway_en TEXT)', has_index: 1, name: 'x' };
          return null;
        },
        async all() {
          db.statements += 1;
          if (/json_extract/.test(sql)) {
            return {
              results: dates.map((date) => ({
                market_date: date, published_at: `${date}T07:00:00Z`, kospi_close: 4000, kospi_pct: 0.5, kosdaq_close: 900, kosdaq_pct: -0.2,
                foreign_net: 1000, usdkrw: 1400, optional_closes: null
              }))
            };
          }
          return { results: dates.map((market_date) => ({ market_date })) };
        },
        async run() { db.statements += 1; return { meta: { changes: 0 } }; }
      };
      return statement;
    }
  };
  return db;
}

test('/api/market/dates reads D1 once for many readers until a publish', async (t) => {
  installCaches(t);
  const db = countingDb(['2026-12-16', '2026-12-15']);
  const call = () => marketDatesGet({ request: new Request('https://snowshagal.com/api/market/dates'), env: { COMMENTS_DB: db } });
  const first = await call();
  assert.equal(first.status, 200);
  const before = db.statements;
  assert.ok(before >= 1);
  for (let i = 0; i < 20; i += 1) assert.equal((await call()).status, 200);
  assert.equal(db.statements, before, '20 more readers, no more D1 statements');
  await bumpDataVersion();
  await call();
  assert.ok(db.statements > before, 'after a publish the next reader reads D1 again');
});

test('a market page is rendered from D1 once, then served from the edge', async (t) => {
  installCaches(t);
  const db = countingDb(['2026-12-16', '2026-12-15', '2026-12-14']);
  const shells = { ko: read('market/index.html'), en: read('en/market/index.html') };
  const assets = {
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === '/market/') return new Response(shells.ko, { status: 200 });
      if (pathname === '/en/market/') return new Response(shells.en, { status: 200 });
      if (pathname === '/data/posts.json') return new Response('[]', { status: 200 });
      return new Response('nf', { status: 404 });
    }
  };
  const call = () => onMarketPageRequest({
    request: new Request('https://snowshagal.com/market/archive/'),
    env: { COMMENTS_DB: db, ASSETS: assets },
    next: async () => new Response('static')
  }, { loadPostsFn: async () => [] });

  const first = await call();
  assert.equal(first.status, 200);
  assert.equal(first.headers.get(EDGE_STATUS_HEADER), 'MISS');
  const html = await first.text();
  const afterFirst = db.statements;
  const second = await call();
  assert.equal(second.headers.get(EDGE_STATUS_HEADER), 'HIT');
  assert.equal(await second.text(), html);
  assert.equal(db.statements, afterFirst, 'the repeat costs no D1 statement');
  assert.equal(second.headers.get(EDGE_TTL_HEADER), null);
});
