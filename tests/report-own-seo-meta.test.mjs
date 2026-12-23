import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { onRequest, reportHeadMeta } from '../functions/_middleware.js';
import {
  kstIsoTime,
  reportDescription,
  reportModifiedTime,
  reportPublishedTime,
  reportSeoTags,
  reportSeoTitle
} from '../functions/_seo.js';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const posts = JSON.parse(await read('data/posts.json'));
const tags = JSON.parse(await read('data/tags.json'));

const daily = {
  id: 'own-meta-daily', type: 'daily', lang: 'ko', title: '반도체 규제에 5,000선 아래로',
  reportDate: '2026-11-18', date: '2026-11-18', registeredAt: '2026-11-18T07:42:05.000Z',
  legacyImport: false, href: 'reports/2026-11-18_Snowshagal_Daily.html', tags: []
};
const facts = {
  kind: 'daily', marketDate: '2026-11-18',
  kospi: { close: 4987.12, pct: -1.2 }, kosdaq: { close: 650.5, pct: -2.1 },
  foreignNet: -1.2e12, institutionNet: 3.4e11
};
const ownTitle = '11월 18일 코스피 4,987.12 마감 · 미국 AI 반도체 규제 | Snowshagal';
const ownDescription = '미국의 AI 반도체 수출 규제 발표로 코스피가 5,000선을 내줬다. 외국인 1.2조원 순매도.';
const takeaway = '미국 AI 반도체 규제가 반도체 대형주를 끌어내렸다';

const metaTag = (property, html) => html.match(new RegExp(`<meta (?:name|property)="${property}" content="([^"]*)">`))?.[1];
const jsonLd = html => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find(n => n['@type'] === 'Article');

test('the report\'s own search title is the <title>, exactly as written', () => {
  assert.equal(reportSeoTitle(daily, { facts, reportMeta: { seoTitle: ownTitle } }), ownTitle);
  const head = reportSeoTags([daily], daily, { facts, reportMeta: { seoTitle: ownTitle } });
  assert.equal(head.match(/<title>([^<]*)<\/title>/)[1], ownTitle);
  assert.equal((head.match(/\| Snowshagal/g) || []).length, 1, 'the brand is not added a second time');
  // og:title, twitter:title and the JSON-LD headline stay the H1.
  assert.equal(metaTag('og:title', head), daily.title);
  assert.equal(metaTag('twitter:title', head), daily.title);
  assert.equal(jsonLd(head).headline, daily.title);
});

test('the report\'s own search description fills every description', () => {
  const head = reportSeoTags([daily], daily, { facts, reportMeta: { seoDescription: ownDescription, takeaway } });
  for (const name of ['description', 'og:description', 'twitter:description']) assert.equal(metaTag(name, head), ownDescription, name);
  assert.equal(jsonLd(head).description, ownDescription);
});

test('without a search description, a Daily or Weekly that names its takeaway opens with it', () => {
  const generated = reportDescription(daily, { facts });
  const led = reportDescription(daily, { facts, reportMeta: { takeaway } });
  assert.ok(led.startsWith(`${takeaway}.`), led);
  assert.ok(led.includes('코스피 4,987.12'), 'the numbers follow');
  assert.notEqual(led, generated);
  assert.ok(generated.startsWith('2026년 11월 18일') || /^\d/.test(generated) || generated.includes('코스피'), 'without the meta the numbers come first, as before');

  const weekly = { ...daily, id: 'own-meta-weekly', type: 'weekly' };
  assert.ok(reportDescription(weekly, { reportMeta: { takeaway } }).startsWith(`${takeaway}.`));
  // Other categories keep their written description.
  const note = posts.find(p => p.type === 'note' && p.description);
  assert.equal(reportDescription(note, { reportMeta: { takeaway } }), reportDescription(note));
});

test('posts whose uploads carry none of the metas render exactly as before', () => {
  for (const post of posts.slice(0, 40)) {
    assert.equal(reportSeoTags(posts, post, { reportMeta: {} }), reportSeoTags(posts, post), post.id);
  }
});

test('datePublished is the upload time in Korean time, with dateModified and the article: metas', () => {
  assert.equal(kstIsoTime('2026-11-18T07:42:05.000Z'), '2026-11-18T16:42:05+09:00');
  assert.equal(reportPublishedTime(daily), '2026-11-18T16:42:05+09:00');
  assert.equal(reportModifiedTime(daily), '2026-11-18T16:42:05+09:00');
  const edited = { ...daily, updatedAt: '2026-11-19T01:00:00.000Z' };
  assert.equal(reportModifiedTime(edited), '2026-11-19T10:00:00+09:00');

  const head = reportSeoTags([edited], edited, { facts });
  const article = jsonLd(head);
  assert.equal(article.datePublished, '2026-11-18T16:42:05+09:00');
  assert.equal(article.dateModified, '2026-11-19T10:00:00+09:00');
  assert.equal(metaTag('article:published_time', head), article.datePublished);
  assert.equal(metaTag('article:modified_time', head), article.dateModified);

  // An upload weeks after its report date, or an import, keeps the plain report date.
  assert.equal(reportPublishedTime({ ...daily, registeredAt: '2026-12-20T00:00:00.000Z' }), '2026-11-18');
  assert.equal(reportPublishedTime({ ...daily, legacyImport: true }), '2026-11-18');
  assert.equal(reportPublishedTime({ ...daily, registeredAt: undefined }), '2026-11-18');
  // Every post has a parseable datePublished on or after its report date.
  for (const post of posts) {
    const value = reportPublishedTime(post);
    assert.match(value, /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}\+09:00)?$/, post.id);
    assert.ok(value.slice(0, 10) >= String(post.reportDate || post.date).slice(0, 10), post.id);
  }
});

test('the middleware reads the uploaded file\'s metas and writes one title, one description and one published time', async () => {
  const head = [
    `<meta content="${ownTitle}" name="report-seo-title">`,
    `<meta name="report-seo-description" content="${ownDescription.replace('.', '&#46;')}">`,
    `<meta name="report-takeaway" content="${takeaway}">`,
    '<meta property="article:published_time" content="2026-11-18">',
    '<meta name="description" content="old">',
    '<title>Uploaded title</title>'
  ].join('');
  assert.deepEqual(reportHeadMeta(head), { seoTitle: ownTitle, seoDescription: ownDescription, takeaway, description: 'old' });

  const corpus = [daily, ...posts];
  const html = await (await onRequest({
    request: new Request('https://snowshagal.com/reports/2026-11-18_Snowshagal_Daily'),
    next: async () => new Response(`<!doctype html><html><head>${head}</head><body><h1>${daily.title}</h1></body></html>`, { headers: { 'content-type': 'text/html' } }),
    env: { ASSETS: { fetch: async request => {
      const pathname = new URL(request.url || request).pathname;
      if (pathname === '/data/posts.json') return Response.json(corpus);
      if (pathname === '/data/tags.json') return Response.json(tags);
      return new Response('', { status: 404 });
    } } }
  })).text();

  assert.deepEqual(html.match(/<title>[^<]*<\/title>/g), [`<title>${ownTitle}</title>`]);
  assert.deepEqual(html.match(/<meta name="description" content="[^"]*">/g), [`<meta name="description" content="${ownDescription}">`]);
  assert.equal((html.match(/article:published_time/g) || []).length, 1, 'the upload\'s own published_time is replaced');
  assert.match(html, /<meta property="article:published_time" content="2026-11-18T16:42:05\+09:00">/);
});

// The description's order: report-seo-description, description, the opening
// of report-summary, then the site's own text (owner decision 2026-12-23).
const LONG = {
  ko: {
    seo: '검색용으로 쓴 설명이다. '.repeat(20).trim(),
    description: '우선주는 배당 조건이 보통주와 다르고 보통 의결권이 없는 주식이다. '.repeat(8).trim(),
    summary: '같은 회사 주식인데 우선주는 왜 더 싼지 배당과 의결권으로 풀어 본다. '.repeat(8).trim()
  },
  en: {
    seo: 'A description written for search. '.repeat(10).trim(),
    description: "Hyundai Motor's preferred shares trade at a discount to its common stock. ".repeat(5).trim(),
    summary: 'The same company, two prices: voting rights and dividends explain part of the gap. '.repeat(5).trim()
  }
};
const attribute = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;').replace(/</g, '&lt;');
const meta = (name, value) => (value === undefined ? '' : `<meta name="${name}" content="${attribute(value)}">`);
const uploadHead = ({ seo, description, summary, takeaway: line }) => [
  '<title>Uploaded title</title>',
  meta('description', description),
  '<meta property="og:description" content="uploaded og">',
  '<meta name="twitter:description" content="uploaded x">',
  meta('report-summary', summary),
  meta('report-takeaway', line),
  meta('report-seo-description', seo)
].join('');

async function renderUpload(post, head) {
  const response = await onRequest({
    request: new Request(new URL(encodeURI(`/${post.href.replace(/\.html$/, '')}`), 'https://snowshagal.com')),
    next: async () => new Response(`<!doctype html><html><head>${head}</head><body><h1>${post.title}</h1></body></html>`, { headers: { 'content-type': 'text/html' } }),
    env: { ASSETS: { fetch: async request => {
      const pathname = new URL(request.url || request).pathname;
      if (pathname === '/data/posts.json') return Response.json([post, ...posts.filter(item => item.id !== post.id)]);
      if (pathname === '/data/tags.json') return Response.json(tags);
      return new Response('', { status: 404 });
    } } }
  });
  return response.text();
}

// The one description a page states, after checking every tag agrees.
function pageDescription(html, label) {
  assert.equal((html.match(/<meta\b[^>]*\bname="description"/g) || []).length, 1, `${label}: one description`);
  assert.equal((html.match(/og:description/g) || []).length, 1, `${label}: one og:description`);
  assert.equal((html.match(/twitter:description/g) || []).length, 1, `${label}: one twitter:description`);
  const value = jsonLd(html).description;
  const written = html.match(/<meta name="description" content="([^"]*)">/)[1];
  for (const name of ['og:description', 'twitter:description']) assert.equal(metaTag(name, html), written, `${label}: ${name}`);
  assert.equal(reportHeadMeta(`<meta name="description" content="${written}">`).description, value, `${label}: JSON-LD`);
  return value;
}

test('the description is the first of report-seo-description, description, report-summary and the site text', async () => {
  for (const lang of ['ko', 'en']) {
    const { seo, description, summary } = LONG[lang];
    const post = {
      id: `priority-${lang}`, type: 'basics', lang, title: lang === 'en' ? 'Why Preferred Shares Trade Lower' : '우선주는 왜 더 싼가',
      reportDate: '2026-12-23', date: '2026-12-23', registeredAt: '2026-12-23T02:00:00.000Z',
      // What the publisher stored from the same upload: the summary used to win.
      summary, description, href: `reports/${lang === 'en' ? 'en/' : ''}priority-check.html`, tags: []
    };
    const bare = { ...post, summary: '', description: '' };
    const show = async (upload, item = post) => pageDescription(await renderUpload(item, uploadHead(upload)), `${lang} ${Object.keys(upload)}`);

    // 1 and 2 are written for search and never cut, however long.
    assert.ok(seo.length > 180 && description.length > 180 && summary.length > 180);
    assert.equal(await show({ seo, description, summary }), seo);
    assert.equal(await show({ description, summary }), description);
    // 3 is cut at 180 characters, as before.
    const cut = await show({ summary }, bare);
    assert.ok(cut.length <= 180 && cut.endsWith('…') && summary.startsWith(cut.slice(0, -1)), cut);
    assert.equal(await show({ summary: 'Short summary.' }, bare), 'Short summary.');
    // 4 is what the site wrote before.
    assert.equal(await show({}, bare), reportDescription(bare));
    assert.equal(await show({}), reportDescription(post));

    // A blank value counts as missing at every step.
    assert.equal(await show({ seo: '  ', description, summary }), description);
    assert.equal(await show({ seo: '', description: ' \n ', summary }, bare), cut);
    assert.equal(await show({ seo: '', description: '', summary: ' ' }, bare), reportDescription(bare));
  }
});

test('an uploaded category sentence is not a description', () => {
  const sentence = globalThis.REPORT_METADATA.CATEGORY_DEFAULT_DESCRIPTIONS.find(entry => entry.type === 'basics' && entry.lang === 'ko').text;
  const post = { id: 'boilerplate', type: 'basics', lang: 'ko', title: '제목', reportDate: '2026-12-23', href: 'reports/boilerplate.html' };
  assert.equal(reportDescription(post, { reportMeta: { description: sentence, summary: '요약이다.' } }), '요약이다.');
  assert.equal(reportDescription(post, { reportMeta: { description: sentence } }), reportDescription(post));
});

test('a Daily with a description of its own uses it; the takeaway and figures stay for one without', () => {
  const description = '코스피가 5,000선을 내준 하루를 수급으로 정리했다.';
  assert.equal(reportDescription(daily, { facts, reportMeta: { description, takeaway } }), description);
  assert.ok(reportDescription(daily, { facts, reportMeta: { description: '', takeaway } }).startsWith(`${takeaway}.`));
});

test('the description order changes nothing else in the head', () => {
  const post = posts.find(item => item.href === 'reports/basics-38-preferred-stock.html');
  const without = head => {
    const article = jsonLd(head);
    return {
      tags: head.replace(/<meta (?:name|property)="(?:og:|twitter:)?description" content="[^"]*">/g, '').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ''),
      article: { ...article, description: '' }
    };
  };
  const before = reportSeoTags(posts, post);
  const after = reportSeoTags(posts, post, { reportMeta: { description: LONG.ko.description } });
  assert.notEqual(after, before);
  assert.deepEqual(without(after), without(before));
});

test('published reports state the description their files were uploaded with', async () => {
  const cases = [
    ['reports/basics-38-preferred-stock.html', '우선주는 배당 조건이 보통주와 다르고 보통 의결권이 없는 주식이다. 현대차우 주가는 현대차의 절반에 못 미친다.'],
    ['reports/basics-25-short-selling.html', '공매도가 평소보다 크게 늘어'],
    ['reports/en/basics-38-preferred-stock_EN.html', 'Why do Korean preferred shares trade at a discount?']
  ];
  for (const [href, opening] of cases) {
    const post = posts.find(item => item.href === href);
    const upload = await read(href);
    const own = reportHeadMeta(upload);
    const shown = pageDescription(await renderUpload(post, upload.match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)[1]), href);
    assert.ok(shown.startsWith(opening), shown);
    assert.equal(shown, own.description);
    assert.ok(own.summary && !shown.startsWith(own.summary.slice(0, 40)), href);
  }
  const guide = 'reports/basics-data-guide-09-margin-loan-ratio.html';
  const upload = await read(guide);
  const shown = pageDescription(await renderUpload(posts.find(item => item.href === guide), upload.match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)[1]), guide);
  assert.equal(shown, reportHeadMeta(upload).seoDescription);
});

test('the streaming path reads the uploaded description before removing it', async () => {
  // HTMLRewriter runs an element's handlers in the order they were added.
  const calls = [];
  const order = [];
  globalThis.HTMLRewriter = class {
    constructor() { this.handlers = []; }
    on(selector, handler) { this.handlers.push([selector, handler]); return this; }
    transform(response) {
      const uploaded = { 'report-summary': LONG.ko.summary, description: LONG.ko.description };
      for (const [name, content] of Object.entries(uploaded)) {
        let removed = false;
        for (const [selector, handler] of this.handlers) {
          if (selector !== `meta[name="${name}"]`) continue;
          handler.element({
            getAttribute: key => { assert.equal(removed, false, `${name} is read before it is removed`); order.push(`read ${name}`); return key === 'content' ? content : name; },
            remove: () => { removed = true; order.push(`remove ${name}`); }
          });
        }
      }
      for (const [selector, handler] of this.handlers) {
        const element = { setAttribute() {}, append() {}, prepend() {} };
        if (selector === 'head') handler.element({ ...element, onEndTag: callback => callback({ name: 'head', before: html => calls.push(html) }) });
        if (selector === 'body' || selector === 'html') handler.element({ ...element, onEndTag: callback => callback({ name: selector }) });
      }
      return response;
    }
  };
  try {
    const post = posts.find(item => item.href === 'reports/basics-38-preferred-stock.html');
    await renderUpload(post, '');
  } finally {
    delete globalThis.HTMLRewriter;
  }
  assert.equal(calls.length, 1);
  assert.deepEqual(order, ['read report-summary', 'read description', 'remove description']);
  assert.equal(pageDescription(calls[0], 'streaming'), LONG.ko.description);
});
