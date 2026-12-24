// Report images extracted to static files (2026-12-16): scripts/extract-report-images.mjs
// writes each large inline image to /report-images/<hash>.<ext> and lists it in
// data/report-images.json. A report view then swaps in that address by a cheap
// fingerprint, with no SHA-256 and no base64 decoding, and /report-img/ answers
// a listed image with a redirect instead of reading its report.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { onRequest as middleware } from '../functions/_middleware.js';
import {
  imageFingerprint,
  imageHash,
  inlineImageHandler,
  listedImage,
  loadReportImageManifest,
  parseReportImageManifest,
  rewriteInlineImages
} from '../functions/_report-images.js';
import { onRequestGet as serveImage } from '../functions/report-img/[file].js';
import { collectReportImages } from '../scripts/extract-report-images.mjs';

const ROOT = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, ROOT), 'utf8');
const POSTS = read('data/posts.json');
const TAGS = read('data/tags.json');
const MANIFEST_TEXT = read('data/report-images.json');
const MANIFEST = parseReportImageManifest(JSON.parse(MANIFEST_TEXT));
const HEAVY = 'reports/en/2026-08-24_KOSPI_Daily_Report_EN_Benchmark.html';
const HEAVY_PATH = '/reports/en/2026-08-24_KOSPI_Daily_Report_EN_Benchmark';
const HEAVY_HTML = read(HEAVY);
const BIG = /data:image\/webp;base64,([A-Za-z0-9+/=]{150000,})/.exec(HEAVY_HTML)[1];
const BIG_HASH = await imageHash(BIG);

function element(attrs) {
  const state = new Map(Object.entries(attrs));
  return {
    state,
    getAttribute: name => (state.has(name) ? state.get(name) : null),
    setAttribute: (name, value) => state.set(name, value),
    get attributes() { return [...state.entries()][Symbol.iterator](); }
  };
}

function env({ manifest = MANIFEST_TEXT, pages = {}, calls = [] } = {}) {
  return {
    ASSETS: {
      async fetch(request) {
        const { pathname } = new URL(request.url);
        calls.push(pathname);
        if (pathname === '/data/posts.json') return new Response(POSTS, { headers: { 'content-type': 'application/json' } });
        if (pathname === '/data/tags.json') return new Response(TAGS, { headers: { 'content-type': 'application/json' } });
        if (pathname === '/data/report-images.json' && manifest) return new Response(manifest, { headers: { 'content-type': 'application/json' } });
        if (pages[pathname]) return new Response(pages[pathname], { headers: { 'content-type': 'text/html; charset=utf-8' } });
        return new Response('missing', { status: 404, headers: { 'content-type': 'text/plain' } });
      }
    }
  };
}

test('every listed image has its file, with those exact bytes, and no file is unlisted', async () => {
  const data = JSON.parse(MANIFEST_TEXT);
  assert.equal(data.version, 1);
  assert.equal(MANIFEST.byHash.size, data.images.length, 'every entry is valid');
  const files = readdirSync(new URL('report-images/', ROOT)).filter(name => !name.startsWith('.'));
  assert.deepEqual(files.sort(), data.images.map(image => `${image.hash}.${image.ext}`).sort());
  for (const image of data.images) {
    const base64 = readFileSync(new URL(`report-images/${image.hash}.${image.ext}`, ROOT)).toString('base64');
    // The same hash the /report-img/ address has always used, and the same fingerprint.
    assert.equal(createHash('sha256').update(base64).digest('hex').slice(0, 16), image.hash);
    assert.equal(imageFingerprint(base64), image.print, image.hash);
  }
  assert.equal(new Set(data.images.map(image => image.print)).size, data.images.length, 'fingerprints are unique');
  // A report uploaded since the script last ran still works (hash path), so it
  // is reported here rather than failing the gate.
  const current = await collectReportImages();
  const unlisted = current.filter(image => !MANIFEST.byHash.has(image.hash));
  if (unlisted.length) console.warn(`report images not extracted yet (run node scripts/extract-report-images.mjs): ${unlisted.length}`);
});

test('a listed image is found by its fingerprint; a changed or unlisted one is not', () => {
  const listed = listedImage(`data:image/webp;base64,${BIG}`, MANIFEST);
  assert.equal(listed?.hash, BIG_HASH);
  assert.equal(imageFingerprint(`data:image/webp;base64,${BIG}`, 'data:image/webp;base64,'.length), imageFingerprint(BIG));
  assert.equal(listedImage(`data:image/png;base64,${BIG}`, MANIFEST), null, 'the type must match too');
  const end = BIG.length - 10;
  const changed = `${BIG.slice(0, end)}${BIG[end] === 'A' ? 'B' : 'A'}${BIG.slice(end + 1)}`;
  assert.equal(listedImage(`data:image/webp;base64,${changed}`, MANIFEST), null);
  assert.equal(listedImage(`data:image/webp;base64,${BIG}A`, MANIFEST), null, 'another length');
  assert.equal(listedImage(`data:image/webp;base64,${BIG}`, null), null, 'no list: hash path');
  assert.equal(listedImage('/assets/cover.webp', MANIFEST), null);
});

test('the streaming handler gives a listed image its static file without hashing', async () => {
  const handler = inlineImageHandler('/reports/x', MANIFEST);
  const first = element({ src: `data:image/webp;base64,${BIG}`, alt: 'Cover' });
  const result = handler.element(first);
  assert.equal(result, undefined, 'no promise: nothing waits on a hash');
  assert.equal(first.state.get('src'), `/report-images/${BIG_HASH}.webp`);
  assert.equal(first.state.get('fetchpriority'), 'high');
  assert.equal(first.state.get('decoding'), 'async');
  assert.equal(first.state.get('style'), '--mrs-ar:1024/1536', 'the size comes from the list');
  assert.equal(first.state.get('alt'), 'Cover');

  // An image the list does not hold still gets its hashed address.
  const other = `${BIG.slice(0, 4000)}${BIG.slice(4000).split('').reverse().join('')}`;
  const unlisted = element({ src: `data:image/webp;base64,${other}` });
  await handler.element(unlisted);
  assert.equal(unlisted.state.get('src'), `/report-img/${await imageHash(other)}.webp?r=%2Freports%2Fx`);
});

test('the string rewrite gives the same addresses as the streaming handler', async () => {
  const other = `${BIG.slice(0, 4000)}${BIG.slice(4000).split('').reverse().join('')}`;
  const html = `<p><img src="data:image/webp;base64,${BIG}" alt="a"><img src="data:image/webp;base64,${other}"></p>`;
  const out = await rewriteInlineImages(html, '/reports/x', MANIFEST);
  assert.match(out, new RegExp(`<img src="/report-images/${BIG_HASH}\\.webp" alt="a" decoding="async" fetchpriority="high" style="--mrs-ar:1024/1536">`));
  assert.ok(out.includes(`src="/report-img/${await imageHash(other)}.webp?r=%2Freports%2Fx"`));
  // Without a list, the output is what it was before the list existed.
  const plain = await rewriteInlineImages(html, '/reports/x');
  assert.ok(plain.includes(`src="/report-img/${BIG_HASH}.webp?r=%2Freports%2Fx"`));
});

test('a heavy report through the middleware points at the static files', async () => {
  const response = await middleware({
    request: new Request(`https://snowshagal.com${HEAVY_PATH}`),
    env: env(),
    next: async () => new Response(HEAVY_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  });
  const html = await response.text();
  assert.ok(html.includes(`src="/report-images/${BIG_HASH}.webp"`));
  assert.doesNotMatch(html, /src="\/report-img\//, 'every large image of this report is listed');
  assert.doesNotMatch(html, /<img\b[^>]*src="data:image\/[a-z]+;base64,[A-Za-z0-9+/=]{150000}/);
});

test('/report-img/ redirects a listed image to its file without reading the report', async () => {
  const calls = [];
  const request = path => serveImage({ request: new Request(`https://snowshagal.com${path}`), env: env({ pages: { [HEAVY_PATH]: HEAVY_HTML }, calls }), params: { file: path.split('/')[2].split('?')[0] } });
  const moved = await request(`/report-img/${BIG_HASH}.webp?r=${encodeURIComponent(HEAVY_PATH)}`);
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get('location'), `/report-images/${BIG_HASH}.webp`);
  assert.match(moved.headers.get('cache-control'), /max-age=31536000, immutable/);
  assert.ok(!calls.includes(HEAVY_PATH), 'the report is not read');
  // Old addresses without ?r= still find a listed image.
  assert.equal((await request(`/report-img/${BIG_HASH}.webp`)).status, 301);
  // The wrong type, an unknown hash or a bad report path: as before.
  assert.equal((await request(`/report-img/${BIG_HASH}.png?r=${encodeURIComponent(HEAVY_PATH)}`)).status, 404);
  assert.equal((await request(`/report-img/0000000000000000.webp?r=${encodeURIComponent('/admin/')}`)).status, 404);
});

test('the list is read once per deployment; a failed read is tried again', async () => {
  const calls = [];
  const first = env({ calls });
  const request = new Request('https://snowshagal.com/reports/x');
  assert.ok(await loadReportImageManifest(request, first));
  assert.ok(await loadReportImageManifest(request, first));
  assert.equal(calls.filter(path => path === '/data/report-images.json').length, 1);

  const absent = env({ manifest: null, calls: [] });
  assert.equal(await loadReportImageManifest(request, absent), null);

  let attempts = 0;
  const flaky = { ASSETS: { fetch: async () => { attempts += 1; if (attempts === 1) throw new Error('down'); return new Response(MANIFEST_TEXT); } } };
  assert.equal(await loadReportImageManifest(request, flaky), null);
  assert.ok((await loadReportImageManifest(request, flaky))?.byHash.has(BIG_HASH));
});

test('_routes.json keeps static images off Functions and everything else on', () => {
  const routes = JSON.parse(read('_routes.json'));
  assert.equal(routes.version, 1);
  assert.deepEqual(routes.include, ['/*']);
  assert.ok(routes.include.length + routes.exclude.length <= 100, 'Cloudflare allows 100 rules');
  for (const rule of ['/covers/*', '/report-images/*']) assert.ok(routes.exclude.includes(rule), rule);
  for (const rule of routes.exclude) {
    const dir = rule.replace(/^\/|\/\*$/g, '');
    // Built by Cloudflare Pages at deploy time (scripts/build-search-shards.mjs),
    // never committed; tests/search-shards.test.mjs covers it.
    if (dir === 'data/search-shards') continue;
    assert.match(rule, /^\/[a-z-]+(?:\/[a-z-]+)?\/\*$/, rule);
    // Nothing under an excluded folder may need a Function, a script or the admin host policy.
    assert.ok(!existsSync(new URL(`functions/${dir}`, ROOT)), `functions/${dir} would be skipped`);
    const files = readdirSync(new URL(`${dir}/`, ROOT), { recursive: true }).filter(name => /\.[a-z0-9]+$/i.test(name));
    for (const name of files) assert.match(name, /\.(?:webp|jpe?g|png|gif|svg|ico|woff2)$/i, `${dir}/${name}`);
  }
});
