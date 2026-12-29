import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { authorBoxCss, quotedReportCount, reportAuthorBox } from '../functions/_author-box.js';
import { onRequest } from '../functions/_middleware.js';
import { postLanguage, reportStructuredData } from '../functions/_seo.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relPath => readFile(path.join(rootDir, relPath), 'utf8');
const posts = JSON.parse(await read('data/posts.json'));
const text = html => html.replace(/<[^>]+>/g, '');
const occurrences = (html, part) => html.split(part).length - 1;

async function page(pathname, html) {
  const response = await onRequest({
    request: new Request(`https://branch.market-research-site.pages.dev${pathname}`),
    env: { ASSETS: { fetch: async request => (new URL(request.url || request).pathname === '/data/posts.json'
      ? Response.json(posts) : new Response('', { status: 404 })) } },
    waitUntil() {},
    next: async () => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  });
  return response.text();
}
const reportHtml = canonical => `<!doctype html><html><head><title>T</title><link rel="canonical" href="${canonical}"></head><body><main>BODY-END</main></body></html>`;

test('the quoted count is the largest ten strictly below the real one, and left out while small', () => {
  assert.deepEqual([0, 19, 20, 270, 271, 273, 280, 281, NaN, undefined].map(quotedReportCount), [0, 0, 10, 260, 270, 270, 270, 280, 0, 0]);
  assert.doesNotMatch(reportAuthorBox('ko', 3), /지금까지/);
  assert.match(text(reportAuthorBox('en', 3)), /headline\. Every interpretation/);
});

test('the Korean box carries the owner-approved wording word for word', () => {
  assert.ok(text(reportAuthorBox('ko', 273)).includes('Snowshagal 리서치는 한국 증시를 거래일마다 기록하고, 시장이 왜 그렇게 움직였는지 파고듭니다. 산업과 정책, 돈의 흐름을 연결해 뉴스 한 줄 뒤에 있는 구조를 읽습니다. 지금까지 리포트 270여 편을 냈고, 모든 해석은 공시와 공식 통계 같은 근거 위에 씁니다.'));
});

test('neither language claims a team, experts or credentials: /about/ says one editor writes the site', () => {
  for (const lang of ['ko', 'en']) {
    assert.doesNotMatch(text(reportAuthorBox(lang, 300)), /팀|전문가|애널리스트|\b(?:team|experts?|analysts?|we|our)\b/i);
  }
});

for (const lang of ['ko', 'en']) {
  for (const type of ['daily', 'weekly', 'research', 'note', 'basics']) {
    test(`${lang} ${type} report: one box after the report body, above the reading links and the footer`, async () => {
      const post = posts.find(item => item.type === type && postLanguage(item) === lang);
      const pathname = `/${encodeURI(post.href.replace(/\.html$/, ''))}`;
      const html = await page(pathname, reportHtml(`https://snowshagal.com${pathname}`));
      assert.equal(occurrences(html, 'id="mrs-author-box"'), 1);
      assert.equal(occurrences(html, 'id="mrs-author-box-css"'), 1);
      const order = ['BODY-END', 'id="mrs-author-box"', 'id="mrs-reading-nav"', 'id="site-footer"', '/assets/report-shell.js'].map(part => html.indexOf(part));
      assert.ok(order.every(index => index > 0));
      assert.deepEqual(order, [...order].sort((a, b) => a - b));
      const count = quotedReportCount(posts.filter(item => postLanguage(item) === lang).length);
      assert.ok(html.includes(lang === 'en' ? `More than ${count} reports` : `리포트 ${count}여 편`));
      const box = html.slice(order[1], order[2]);
      const about = lang === 'en' ? '/en/about/' : '/about/';
      assert.ok(box.includes(`href="${about}" rel="author"`) && box.includes(`href="${about}#contact"`));
    });
  }
}

test('pages that are not a published report get no box', async () => {
  assert.doesNotMatch(await page('/reports/not-in-catalog', reportHtml('https://snowshagal.com/reports/not-in-catalog')), /mrs-author-box/);
  for (const pathname of ['/', '/en/', '/daily/', '/about/', '/market/']) {
    assert.doesNotMatch(await page(pathname, reportHtml(`https://snowshagal.com${pathname}`)), /mrs-author-box/, pathname);
  }
});

test('both About pages have the contact section the box links to', async () => {
  for (const file of ['about/index.html', 'en/about/index.html']) assert.match(await read(file), /<section id="contact"/);
});

test('the Article author stays the site organization and points at the About page in the report language', () => {
  for (const lang of ['ko', 'en']) {
    const post = posts.find(item => postLanguage(item) === lang);
    const article = reportStructuredData(post)['@graph'].find(node => node['@type'] === 'Article');
    assert.equal(article.author['@type'], 'Organization');
    assert.equal(article.author['@id'], article.publisher['@id']);
    assert.equal(article.author.url, `https://snowshagal.com${lang === 'en' ? '/en' : ''}/about/`);
  }
});

test('the box resets report CSS with !important and follows the site theme', async () => {
  const css = authorBoxCss();
  assert.match(css, /#mrs-author-box,#mrs-author-box \*\{all:initial!important/);
  assert.match(css, /::after\{content:none!important\}/);
  for (const theme of ['light', 'dark']) assert.ok(css.includes(`#mrs-author-box[data-theme="${theme}"]{`));
  assert.match(css, /@media\(prefers-color-scheme:dark\)/);
  assert.match(await read('assets/report-shell.js'), /getElementById\('mrs-author-box'\);\s*if \(authorBox\) authorBox\.dataset\.theme = theme;/);
});
