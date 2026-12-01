import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequest } from '../functions/_middleware.js';
import { loadPosts } from '../functions/_seo.js';

const path = '/reports/en/transmission-test';
const canonical = 'https://snowshagal.com' + path;
const post = { id: 'test', lang: 'en', href: path.slice(1) + '.html', type: 'research', title: 'Source report', reportDate: '2026-11-23' };
const headers = { 'content-type': 'text/html; charset=utf-8' };
const document = head => '<!doctype html><html lang="en"><head>' + head + '</head><body><article><h1>Report content</h1></article></body></html>';
const body = document('<title>Original</title><link rel="canonical" href="' + canonical + '"><link rel="alternate" hreflang="ko" href="https://snowshagal.com/reports/transmission-test">');

function binding(posts, tags = {}) {
  return { async fetch(request) {
    return new URL(request.url).pathname === '/data/tags.json' ? Response.json(tags)
      : posts === null ? new Response(null, { status: 503 }) : Response.json(posts);
  } };
}

function request(source, assets, host = 'https://snowshagal.com') {
  return onRequest({
    request: new Request(host + path),
    env: { ASSETS: assets },
    next: async () => new Response(source, { headers })
  });
}

test('failed or unmatched metadata preserves a complete original SEO head with its verified canonical', async () => {
  for (const posts of [null, []]) {
    const result = await request(body, binding(posts));
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    const html = await result.text();
    assert.match(html, /<title>Original<\/title>/);
    assert.ok(html.includes('rel="canonical" href="' + canonical + '"'));
    assert.match(html, /hreflang="ko" href="https:\/\/snowshagal\.com\/reports\/transmission-test"/);
    assert.match(html, /<h1>Report content<\/h1>/);
  }
});

test('a missing trusted canonical or an unfinished document yields a retryable 503', async () => {
  const noCanonical = await request(document('<title>Original</title>'), binding(null));
  const foreignCanonical = await request(document('<link rel="canonical" href="https://example.com/elsewhere">'), binding([]));
  const unfinished = await request(body.replace('</body></html>', ''), binding([post]), 'https://branch.market-research-site.pages.dev');
  assert.equal(unfinished.headers.get('x-robots-tag'), 'noindex, nofollow');
  for (const response of [noCanonical, foreignCanonical, unfinished]) {
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('retry-after'), '60');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await response.text(), /Report content|report-shell\.js/);
  }
});

test('an input stream that fails after the head cannot send a report 200', async () => {
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode(body.slice(0, body.indexOf('</head>') + 7))); },
    pull(controller) { controller.error(new Error('source interrupted')); }
  });
  const result = await request(stream, binding([post]));
  assert.equal(result.status, 503);
  assert.match(await result.text(), /temporarily unavailable/);
});

test('an asset read failure retries and a new deployment sees publish, correction and deletion', async () => {
  let reads = 0;
  const transient = { async fetch() {
    reads++;
    return reads === 1 ? new Response(null, { status: 503 }) : Response.json([post]);
  } };
  const req = new Request(canonical);
  const readPosts = assets => loadPosts(req, { ASSETS: assets }, { memoizeAssets: true });
  await assert.rejects(() => readPosts(transient), /POSTS_FETCH_503/);
  assert.equal((await readPosts(transient))[0].title, post.title);
  assert.equal((await readPosts(transient))[0].title, post.title);
  assert.equal(reads, 2);
  const newer = { ...post, title: 'Corrected report' };
  assert.deepEqual(await readPosts(binding([newer])), [newer]);
  assert.deepEqual(await readPosts(binding([])), []);
});
