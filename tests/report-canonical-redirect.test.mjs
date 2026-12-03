import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

import { onRequest as middleware, RENAMED_REPORTS } from '../functions/_middleware.js';
import { PRODUCTION_ORIGIN, reportSiteUrl, sitemapXml } from '../functions/_seo.js';
import { parseHtml } from './helpers/html-dom.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, ROOT), 'utf8');
const posts = JSON.parse(await read('data/posts.json'));
const KO_POST = posts.find(post => post.lang !== 'en' && /[가-힣]/.test(post.href));
const EN_POST = posts.find(post => post.lang === 'en');
const NAVER = '/naver96f43741acd96bcdeb679f22cddc4a80.html';
const YANDEX = '/yandex_9866f357776964b4.html';
const REPORT_HTML_LINK = /\/reports\/[^"'<>\s]*\.html?(?=["'?#<\s]|$)/i;
const REPORT_HOST = new URL(PRODUCTION_ORIGIN).hostname;
const LEGACY_REPORT_EXTENSION = /\.html?$/i;

function internalReportLinks(html, documentUrl) {
  return parseHtml(html).querySelectorAll('[href]')
    .map(element => element.getAttribute('href'))
    .filter(href => URL.canParse(href, documentUrl))
    .map(href => new URL(href, documentUrl))
    .filter(url => ['http:', 'https:'].includes(url.protocol)
      && (url.hostname === REPORT_HOST || url.hostname === `www.${REPORT_HOST}`)
      && url.pathname.startsWith('/reports/'));
}

function assertCleanReportLinks(links, documentUrl) {
  for (const url of links) {
    assert.doesNotMatch(url.pathname, LEGACY_REPORT_EXTENSION, `${documentUrl}: ${url.href}`);
  }
}

function encodedPath(href) {
  return new URL(`/${href}`, PRODUCTION_ORIGIN).pathname;
}

async function exists(pathname) {
  try {
    await access(new URL(`.${decodeURIComponent(pathname)}`, ROOT));
    return true;
  } catch (_) {
    return false;
  }
}

/** Pages static-asset behaviour: an existing `x.html` answers 308 → `x`, `x` serves the file, the rest 404. */
async function pagesAsset(request) {
  const url = new URL(request.url);
  if (/\.html$/i.test(url.pathname) && await exists(url.pathname)) {
    return new Response(null, { status: 308, headers: { location: url.pathname.replace(/\.html$/i, '') + url.search } });
  }
  const file = /\.[a-z0-9]+$/i.test(url.pathname) ? url.pathname : `${url.pathname}.html`;
  if (await exists(file)) {
    const type = file.endsWith('.json') ? 'application/json' : file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8';
    return new Response(await readFile(new URL(`.${decodeURIComponent(file)}`, ROOT)), { headers: { 'content-type': type } });
  }
  return new Response('missing', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

async function get(pathWithQuery, { method = 'GET', origin = PRODUCTION_ORIGIN } = {}) {
  const request = new Request(new URL(pathWithQuery, origin), { method, redirect: 'manual' });
  return middleware({ request, env: { ASSETS: { fetch: pagesAsset } }, next: () => pagesAsset(request) });
}

test('1. report .html answers one 301 to the extensionless URL and keeps the query (KO Hangul and EN)', async () => {
  for (const post of [KO_POST, EN_POST]) {
    const legacy = encodedPath(post.href);
    const response = await get(`${legacy}?utm_source=x&a=1`);
    assert.equal(response.status, 301, legacy);
    const location = response.headers.get('location');
    assert.equal(location, `${PRODUCTION_ORIGIN}${legacy.replace(/\.html$/i, '')}?utm_source=x&a=1`);
    assert.equal(location, new URL(`${reportSiteUrl(post.href)}?utm_source=x&a=1`).href, 'Location equals the canonical URL');
    assert.doesNotMatch(location, /%25/, 'Hangul path must not be percent-encoded twice');
    assert.match(location, /^[\x21-\x7e]+$/, 'Location header stays ASCII');
  }
  const head = await get(encodedPath(EN_POST.href), { method: 'HEAD' });
  assert.equal(head.status, 301);
  const preview = await get(encodedPath(EN_POST.href), { origin: 'https://fix-seo.market-research-site.pages.dev' });
  assert.equal(preview.status, 301);
  assert.equal(new URL(preview.headers.get('location')).origin, 'https://fix-seo.market-research-site.pages.dev');
});

test('2. extensionless report URL answers 200 directly', async () => {
  for (const post of [KO_POST, EN_POST]) {
    const clean = encodedPath(post.href).replace(/\.html$/i, '');
    const response = await get(clean);
    assert.equal(response.status, 200, clean);
    assert.equal(response.headers.get('location'), null);
  }
});

test('3. rendered report carries an exact self-canonical and extensionless hreflang, og:url and JSON-LD', async () => {
  for (const post of [KO_POST, EN_POST]) {
    const clean = encodedPath(post.href).replace(/\.html$/i, '');
    const html = await (await get(clean)).text();
    const canonicals = [...html.matchAll(/<link\s+rel="canonical"\s+href="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(canonicals, [reportSiteUrl(post.href)]);
    assert.equal(canonicals[0], `${PRODUCTION_ORIGIN}${clean}`);
    const head = html.slice(0, html.search(/<\/head>/i));
    assert.doesNotMatch(head, REPORT_HTML_LINK, `${clean}: head must not reference a report .html URL`);
    for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      assert.doesNotMatch(block[1], REPORT_HTML_LINK);
    }
  }
});

test('4. the redirect target is final: no chain', async () => {
  for (const post of [KO_POST, EN_POST]) {
    const first = await get(`${encodedPath(post.href)}?q=1`);
    const target = new URL(first.headers.get('location'));
    const second = await get(`${target.pathname}${target.search}`);
    assert.equal(second.status, 200);
  }
});

test('5. a missing report answers 404 directly for both spellings', async () => {
  for (const path of ['/reports/does-not-exist-xyz.html', '/reports/does-not-exist-xyz', '/reports/en/missing.html', '/reports/없는-리포트.html']) {
    const response = await get(encodeURI(path));
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('location'), null, path);
  }
});

test('an upstream 301/302/307 migration redirect keeps its own status and Location', async () => {
  const legacy = encodedPath(KO_POST.href);
  const custom = `${PRODUCTION_ORIGIN}/reports/migrated-report?from=legacy`;
  for (const origin of [PRODUCTION_ORIGIN, 'https://fix-seo.market-research-site.pages.dev']) {
    for (const status of [301, 302, 307]) {
      const request = new Request(new URL(`${legacy}?a=1`, origin), { redirect: 'manual' });
      const response = await middleware({
        request,
        env: { ASSETS: { fetch: pagesAsset } },
        next: async () => new Response(null, { status, headers: { location: custom } })
      });
      assert.equal(response.status, status, `${origin} upstream ${status}`);
      assert.equal(response.headers.get('location'), custom, `${origin} upstream ${status}`);
    }
  }
});

test('6-7. root verification files are never redirected by the report rule and have a 200 rewrite', async () => {
  const redirects = await read('_redirects');
  for (const file of [NAVER, YANDEX]) {
    const bare = file.replace(/\.html$/, '');
    assert.match(redirects, new RegExp(`^${file.replace(/\./g, '\\.')} ${bare} 200$`, 'm'));
    assert.ok(await exists(file), `${file} must exist at the site root`);
    const request = new Request(new URL(file, PRODUCTION_ORIGIN));
    const response = await middleware({
      request,
      env: {},
      next: async () => new Response(await read(file.slice(1)), { headers: { 'content-type': 'text/html; charset=utf-8' } })
    });
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get('location'), null);
  }
  assert.match(await read(NAVER.slice(1)), /naver-site-verification: naver96f43741acd96bcdeb679f22cddc4a80\.html/);
});

test('8. sitemap has no .html URL, no duplicate, and every report URL maps to a published file', async () => {
  const xml = sitemapXml(posts);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  const hreflangs = [...xml.matchAll(/hreflang="[^"]+" href="([^"]+)"/g)].map(match => match[1]);
  assert.equal(locs.filter(loc => /\.html?$/i.test(loc)).length, 0);
  assert.equal(hreflangs.filter(href => /\.html?$/i.test(href)).length, 0);
  assert.equal(new Set(locs).size, locs.length);
  const reportLocs = locs.filter(loc => new URL(loc).pathname.startsWith('/reports/'));
  assert.equal(reportLocs.length, posts.length);
  for (const loc of reportLocs) {
    const pathname = new URL(loc).pathname;
    assert.ok(await exists(`${pathname}.html`), `${loc} must be served by a report file`);
  }
});

test('internal report links resolve against the served document and match only Snowshagal report paths', () => {
  const documentUrl = new URL('/reports/en/current', PRODUCTION_ORIGIN);
  const legacyLinks = [
    ['/reports/root.html', '/reports/root.html'],
    ['sibling.html?from=source#section', '/reports/en/sibling.html'],
    ['../parent.HTM#section', '/reports/parent.HTM'],
    [`${PRODUCTION_ORIGIN}/reports/apex.html`, '/reports/apex.html'],
    [`https://www.${REPORT_HOST}/reports/www.html`, '/reports/www.html'],
    [`//${REPORT_HOST}/reports/protocol-relative.html`, '/reports/protocol-relative.html'],
  ];
  for (const [href, pathname] of legacyLinks) {
    const links = internalReportLinks(`<a href='${href}'>Report</a>`, documentUrl);
    assert.deepEqual(links.map(url => url.pathname), [pathname], href);
    assert.throws(() => assertCleanReportLinks(links, documentUrl), { name: 'AssertionError' }, href);
  }

  const otherLinks = [
    'https://example.org/reports/external/index.html',
    `//${REPORT_HOST}.example.org/reports/lookalike.html`,
    `https://not${REPORT_HOST}/reports/lookalike.html`,
    `https://${REPORT_HOST}@example.org/reports/other-host.html`,
    '/other/reports/nested.html',
    '/reports-archive/old.html',
    '/search?next=/reports/query.html',
    '/search#/reports/fragment.html',
  ];
  const html = `${otherLinks.map(href => `<a href="${href}">Source</a>`).join('')}
    <!-- <a href="/reports/comment.html">Comment</a> -->
    <a href="/reports/clean?next=/reports/query.html#/reports/fragment.html">Clean</a>
    <a href="#section">Section</a>`;
  const links = internalReportLinks(html, documentUrl);
  assert.deepEqual(links.map(url => url.pathname), ['/reports/clean', '/reports/en/current']);
  assertCleanReportLinks(links, documentUrl);
});

test('9. server-rendered and client-rendered internal links never point at report .html', async () => {
  for (const [path, shell] of [['/', 'index.html'], ['/en/', 'en/index.html'], ['/daily/', 'daily/index.html'], ['/en/daily/', 'en/daily/index.html']]) {
    const request = new Request(new URL(path, PRODUCTION_ORIGIN));
    const response = await middleware({
      request,
      env: { ASSETS: { fetch: pagesAsset } },
      next: async () => new Response(await read(shell), { headers: { 'content-type': 'text/html; charset=utf-8' } })
    });
    const html = await response.text();
    const links = internalReportLinks(html, request.url);
    assert.ok(links.length > 0, `${path} renders report links`);
    assertCleanReportLinks(links, request.url);
  }
  for (const post of [KO_POST, EN_POST]) {
    const documentUrl = new URL(reportSiteUrl(post.href));
    const html = await (await get(documentUrl)).text();
    assertCleanReportLinks(internalReportLinks(html, documentUrl), documentUrl);
  }
  // Client renderers wrap every report href in their clean-URL helper; the Market
  // page's Daily CTA strips the extension from the stored href as well.
  for (const file of ['assets/site.js', 'assets/category-landing.js', 'assets/report-shell.js']) {
    const source = await read(file);
    for (const match of source.matchAll(/href="\$\{([^}]*\.href[^}]*)\}"/g)) {
      assert.match(match[1], /cleanReportUrl\(/, `${file}: ${match[0]}`);
    }
  }
  const market = await read('assets/market-close.js');
  assert.match(market, /String\(exactDaily\.href\)\.replace\(\/\^\\\/\+\/, ''\)\.replace\(\/\\\.html\?\$\/i, ''\)/);
});

test('10. a renamed report moves its old address, with or without .html, to the new file in one 301', async () => {
  for (const [from, to] of Object.entries(RENAMED_REPORTS)) {
    const post = posts.find(item => `/${item.href}`.replace(/\.html$/i, '') === to);
    assert.ok(post, `${to} is a published report`);
    assert.equal(await exists(`${to}.html`), true, `${to}.html exists`);
    assert.equal(await exists(`${from}.html`), false, `${from}.html is gone`);
    const encoded = new URL(from, PRODUCTION_ORIGIN).pathname;
    for (const path of [encoded, `${encoded}.html`]) {
      const response = await get(`${path}?utm_source=x`);
      assert.equal(response.status, 301, path);
      assert.equal(response.headers.get('location'), `${PRODUCTION_ORIGIN}${to}?utm_source=x`);
    }
    const head = await get(encoded, { method: 'HEAD' });
    assert.equal(head.status, 301);
    const final = await get(new URL(head.headers.get('location')).pathname);
    assert.equal(final.status, 200, to);
    assert.equal(final.headers.get('location'), null, 'there is no second redirect');
    const posted = await get(encoded, { method: 'POST' });
    assert.notEqual(posted.status, 301, 'only GET and HEAD move');
  }
});

test('11. only the verified November 12 misfiled alias moves to the original Korean content', async () => {
  const alias = '/reports/en/2026-11-12_Snowshagal_Daily';
  const ko = '/reports/2026-11-12_Snowshagal_Daily';
  const en = '/reports/en/2026-11-12_Snowshagal_Daily_EN';
  const unknown = '/reports/en/2026-08-28_KOSPI_Daily_Report_EN_Benchmark';
  assert.equal((await get(alias)).headers.get('location'), `${PRODUCTION_ORIGIN}${ko}`);
  assert.equal((await get(unknown)).status, 404);
  const xml = sitemapXml(posts);
  assert.ok(!xml.includes(`${PRODUCTION_ORIGIN}${alias}</loc>`));
  for (const [locale, path, counterpart] of [['ko', ko, en], ['en', en, ko]]) {
    assert.ok(xml.includes(`${PRODUCTION_ORIGIN}${path}</loc>`));
    const page = await get(path);
    assert.equal(page.status, 200);
    const body = await page.text();
    assert.ok(body.includes(`<link rel="canonical" href="${PRODUCTION_ORIGIN}${path}"`));
    assert.ok(body.includes(`hreflang="${locale === 'ko' ? 'en' : 'ko'}" href="${PRODUCTION_ORIGIN}${counterpart}"`));
    assert.ok(![...body.matchAll(/href="([^"]+)"/g)].some(([, href]) => new URL(href, PRODUCTION_ORIGIN).pathname === alias));
  }
});
