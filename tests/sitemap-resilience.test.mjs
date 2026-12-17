import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestGet, SITEMAP_SOURCE_BUDGET_MS, SITEMAP_REUSE_MS, reusableSnapshot } from '../functions/sitemap.xml.js';

const MAIN = 'https://snowshagal.com';
const PREVIEW = 'https://test.market-research-site.pages.dev';
const pair = [
  { href: 'reports/test.html', lang: 'ko', type: 'daily', registeredAt: '2026-11-25T23:45:00Z', translationGroup: 'test' },
  { href: 'reports/en/test.html', lang: 'en', type: 'daily', registeredAt: '2026-11-26T00:05:00Z', translationGroup: 'test' }
];

function locations(xml) {
  return new Set([...xml.matchAll(/<url><loc>([^<]+)<\/loc>/g)].map(([, loc]) => new URL(loc).pathname));
}

function fixture(t) {
  const cache = new Map();
  const puts = [];
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'info', () => {});
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: { open: async (name) => {
      assert.equal(name, 'snowshagal-sitemap-v2');
      return {
        match: async key => cache.get(key.url)?.clone(),
        put: async (key, response) => { puts.push(key.url); cache.set(key.url, response.clone()); },
        delete: async key => cache.delete(key.url)
      };
    } }
  });
  t.after(() => descriptor ? Object.defineProperty(globalThis, 'caches', descriptor) : delete globalThis.caches);
  let posts = pair;
  let postsFetch = null;
  let postReads = 0;
  let dbReads = 0;
  const env = {
    ASSETS: { fetch: async () => {
      postReads += 1;
      if (postsFetch) return postsFetch();
      return Response.json(posts);
    } },
    // The sitemap must never read D1.
    COMMENTS_DB: { prepare() { dbReads += 1; throw new Error('sitemap read D1'); } }
  };
  async function request(origin = MAIN, suffix = '') {
    const background = [];
    const response = await onRequestGet({ request: new Request(`${origin}/sitemap.xml${suffix}`), env, waitUntil: p => background.push(p) });
    await Promise.all(background);
    return response;
  }
  return {
    cache, puts, request,
    setPosts: value => { posts = value; },
    failPosts: fn => { postsFetch = fn; },
    reads: () => ({ posts: postReads, db: dbReads })
  };
}

test('the sitemap lists reports and the market hub only, and reads no D1', async (t) => {
  const state = fixture(t);
  const response = await state.request();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-sitemap-source'), 'fresh');
  const xml = await response.text();
  const locs = locations(xml);
  assert.ok(locs.has('/reports/test') && locs.has('/reports/en/test'));
  assert.ok(locs.has('/market/') && locs.has('/en/market/'));
  assert.ok(![...locs].some(path => /^\/(?:en\/)?market\/.+/.test(path)), 'no market sub-page is listed');
  assert.equal(state.reads().db, 0);
  assert.deepEqual(state.puts, [`${MAIN}/sitemap.xml?__sitemap_last_good=1`]);
});

test('a failed post list serves the byte-identical last good XML and recovers with fresh XML', async (t) => {
  const state = fixture(t);
  const start = Date.parse('2026-11-26T09:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const normal = await state.request();
  const complete = await normal.text();
  assert.equal(normal.headers.get('cache-control'), 'public, max-age=300');

  // Past the reuse window, so the next request rebuilds and meets the failure.
  t.mock.timers.setTime(start + SITEMAP_REUSE_MS);
  state.failPosts(() => new Response('', { status: 500 }));
  const fallback = await state.request(MAIN, '?ignored=yes');
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get('x-sitemap-source'), 'last-known-good');
  assert.equal(fallback.headers.get('cache-control'), 'no-store');
  assert.equal(await fallback.text(), complete);
  assert.equal(state.puts.filter(url => url.includes('last_good')).length, 1, 'failed generation must not replace the snapshot');
  assert.deepEqual(console.error.mock.calls.find(call => call.arguments[0] === 'sitemap_generation_failed').arguments, ['sitemap_generation_failed', {
    failures: { posts: 'POSTS_FETCH_500' }, potentialMissingReportUrls: 2, recovery: 'serving-last-known-good'
  }]);

  const cold = await state.request(PREVIEW);
  assert.equal(cold.status, 503);
  assert.equal(cold.headers.get('cache-control'), 'no-store');
  assert.equal(cold.headers.get('retry-after'), '60');
  assert.doesNotMatch(await cold.text(), /<urlset>/);
  assert.ok(!state.cache.has(`${PREVIEW}/sitemap.xml?__sitemap_last_good=1`));

  state.failPosts(null);
  t.mock.timers.setTime(start + 2 * SITEMAP_REUSE_MS);
  state.setPosts([...pair, { ...pair[0], href: 'reports/new.html', translationGroup: '' }]);
  const recovery = await state.request();
  const newXml = await recovery.text();
  assert.equal(recovery.status, 200);
  assert.equal(recovery.headers.get('x-sitemap-source'), 'fresh');
  assert.ok(locations(newXml).has('/reports/new'));
  assert.ok(console.info.mock.calls.some(call => call.arguments[0] === 'sitemap_recovered'));
  assert.ok(!state.cache.has(`${MAIN}/sitemap.xml?__sitemap_failure=1`));
});

test('a timed-out post list returns 503 without a snapshot and logs the source and retry state', async (t) => {
  const state = fixture(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  state.failPosts(() => new Promise(() => {}));
  const pending = state.request();
  // The cached sitemap is checked first; the post read (and its budget timer) starts after it.
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(SITEMAP_SOURCE_BUDGET_MS);
  const response = await pending;
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('retry-after'), '60');
  // Node may print its experimental MockTimers warning through console.error first.
  const [, diagnostic] = console.error.mock.calls.find(call => call.arguments[0] === 'sitemap_generation_failed').arguments;
  assert.match(diagnostic.failures.posts, /2000 ms/);
  assert.equal(diagnostic.potentialMissingReportUrls, null);
  assert.equal(diagnostic.recovery, 'pending');
});

test('a sitemap built within the reuse window is served from the cache without rebuilding', async (t) => {
  const state = fixture(t);
  const start = Date.parse('2026-12-16T09:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const first = await state.request();
  assert.equal(first.headers.get('x-sitemap-source'), 'fresh');
  const xml = await first.text();
  const readsAfterFirst = state.reads().posts;

  state.setPosts([...pair, { ...pair[0], href: 'reports/new.html', translationGroup: '' }]);
  t.mock.timers.setTime(start + SITEMAP_REUSE_MS - 1);
  const reused = await state.request();
  assert.equal(reused.status, 200);
  assert.equal(reused.headers.get('x-sitemap-source'), 'cached');
  assert.equal(reused.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(await reused.text(), xml);
  assert.equal(state.reads().posts, readsAfterFirst, 'a reused sitemap reads nothing');

  t.mock.timers.setTime(start + SITEMAP_REUSE_MS);
  const rebuilt = await state.request();
  assert.equal(rebuilt.headers.get('x-sitemap-source'), 'fresh');
  assert.ok(locations(await rebuilt.text()).has('/reports/new'), 'a new report appears once the window has passed');
});

test('reusableSnapshot: only a snapshot read less than the window ago, never one from the future', () => {
  const now = Date.parse('2026-12-16T09:00:00Z');
  assert.equal(reusableSnapshot(undefined, now), false);
  assert.equal(reusableSnapshot({ readAt: now }, now), true);
  assert.equal(reusableSnapshot({ readAt: now - SITEMAP_REUSE_MS + 1 }, now), true);
  assert.equal(reusableSnapshot({ readAt: now - SITEMAP_REUSE_MS }, now), false);
  assert.equal(reusableSnapshot({ readAt: now + 1000 }, now), false);
});
