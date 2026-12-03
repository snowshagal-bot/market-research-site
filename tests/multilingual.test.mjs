import { readSearchFixture } from './helpers/search-fixtures.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

async function localeHelpers() {
  const context = { window: {}, URLSearchParams };
  vm.runInNewContext(await read('assets/locale.js'), context);
  return context.window.MARKET_LOCALE;
}

const fixturePosts = [
  { id: 'legacy-daily', type: 'daily', title: '한국어 데일리', description: '원화 수급', reportDate: '2026-08-10', href: 'reports/ko.html' },
  { id: 'ko-weekly', lang: 'ko', type: 'weekly', title: '한국어 위클리', reportDate: '2026-08-11', href: 'reports/weekly.html', translationGroup: 'weekly-pair' },
  { id: 'en-daily', lang: 'en', type: 'daily', title: 'English Daily', description: 'Dollar flows', reportDate: '2026-08-12', href: 'reports/en/daily.html' },
  { id: 'en-weekly', lang: 'en', type: 'weekly', title: 'English Weekly', reportDate: '2026-08-11', href: 'reports/en/weekly.html', translationGroup: 'weekly-pair' }
];

test('legacy posts are Korean and homepage data stays separated by language', async () => {
  const api = await localeHelpers();
  assert.equal(api.postLanguage(fixturePosts[0]), 'ko');
  assert.deepEqual(Array.from(api.localePosts(fixturePosts, 'ko'), post => post.id), ['legacy-daily', 'ko-weekly']);
  assert.deepEqual(Array.from(api.localePosts(fixturePosts, 'en'), post => post.id), ['en-daily', 'en-weekly']);

  assert.deepEqual(Array.from(api.latestByCore(fixturePosts, 'ko'), post => post.id), ['legacy-daily', 'ko-weekly']);
  assert.deepEqual(Array.from(api.latestByCore(fixturePosts, 'en'), post => post.id), ['en-daily', 'en-weekly']);
  assert.deepEqual({ ...api.categoryCounts(fixturePosts, 'ko') }, { daily: 1, weekly: 1, research: 0, basics: 0, note: 0 });
  assert.deepEqual({ ...api.categoryCounts(fixturePosts, 'en') }, { daily: 1, weekly: 1, research: 0, basics: 0, note: 0 });
  assert.deepEqual(Array.from(api.searchPosts(fixturePosts, 'ko', 'Dollar'), post => post.id), []);
  assert.deepEqual(Array.from(api.searchPosts(fixturePosts, 'en', 'Dollar'), post => post.id), ['en-daily']);
});

test('report ordering uses report date before registration time and registration only breaks ties', async () => {
  const api = await localeHelpers();
  const posts = [
    { id: 'older-report-new-upload', reportDate: '2026-07-27', registeredAt: '2026-08-24T00:00:00Z' },
    { id: 'newer-report-old-upload', reportDate: '2026-08-10', registeredAt: '2026-08-12T00:00:00Z' },
    { id: 'newer-report-new-upload', reportDate: '2026-08-10', registeredAt: '2026-08-23T00:00:00Z' }
  ];
  assert.deepEqual(Array.from(api.sortPosts(posts), post => post.id), [
    'newer-report-new-upload',
    'newer-report-old-upload',
    'older-report-new-upload'
  ]);
  assert.deepEqual(Array.from(api.sortPostsByRegistration(posts), post => post.id), [
    'older-report-new-upload',
    'newer-report-new-upload',
    'newer-report-old-upload'
  ]);
});

test('language URLs preserve category queries without browser-language redirects', async () => {
  const [api, site, koHome, enHome] = await Promise.all([
    localeHelpers(), read('assets/site.js'), read('index.html'), read('en/index.html')
  ]);
  assert.equal(api.pageLanguagePath('/', 'en', '?category=weekly'), '/en/?category=weekly');
  assert.equal(api.pageLanguagePath('/en/', 'ko', '?category=weekly'), '/?category=weekly');
  assert.equal(api.pageLanguagePath('/about/', 'en'), '/en/about/');
  assert.equal(api.pageLanguagePath('/en/about/', 'ko'), '/about/');
  assert.equal(api.preferredHomepageRedirect('ko', '/', '', 'en'), '/en/');
  assert.equal(api.preferredHomepageRedirect('ko', '/', '?category=weekly', 'en'), '/en/?category=weekly');
  assert.equal(api.preferredHomepageRedirect('ko', '/', '', 'ko'), '');
  assert.equal(api.preferredHomepageRedirect('en', '/en/', '', 'en'), '');
  assert.equal(api.preferredHomepageRedirect('ko', '/about/', '', 'en'), '');
  assert.equal(api.preferredHomepageRedirect('ko', '/reports/example.html', '', 'en'), '');
  assert.doesNotMatch(site, /navigator\.language|navigator\.languages/);
  assert.match(site, /localStorage\.getItem\('site-language'\)/);
  assert.match(site, /location\.replace\(preferredHomepage\)/);
  assert.match(site, /setItem\('site-language', target\)/);
  assert.match(koHome, /data-site-lang="ko"/);
  assert.match(enHome, /data-site-lang="en"/);
});

test('calendar language switches retain the month and market on the matching calendar', async () => {
  const api = await localeHelpers();
  assert.equal(api.pageLanguagePath('/calendar/', 'en'), '/en/calendar/');
  assert.equal(api.pageLanguagePath('/en/calendar/', 'ko'), '/calendar/');
  assert.equal(api.pageLanguagePath('/en/calendar/', 'ko', '?year=2026&month=11&market=NYSE'), '/calendar/?year=2026&month=11&market=NYSE');
  assert.equal(api.pageLanguagePath('/en/calendar/', 'ko', '?year=2026&month=11&market=NYSE&kind=earnings'), '/calendar/?year=2026&month=11&market=NYSE&kind=earnings');
  assert.equal(api.pageLanguagePath('/calendar/index.html', 'en', '?month=10&market=krx'), '/en/calendar/?month=10&market=KRX');
  assert.equal(api.pageLanguagePath('/en/calendar', 'ko', '?year=9999&month=13&market=other&email=private&category=note'), '/calendar/');
});

test('recent report archives use report-date ordering in both locale shells', async () => {
  const [site, koHome, enHome] = await Promise.all([
    read('assets/site.js'), read('index.html'), read('en/index.html')
  ]);
  assert.match(site, /const filtered=localeApi\?\.sortPosts\(matched\)/);
  assert.doesNotMatch(site, /sortPostsByRegistration\(matched\)/);
  assert.match(koHome, /리포트 기준일 최신순/);
  assert.match(enHome, /Newest report date first/);
});

test('report translation counterpart lookup and locale homepage fallback are deterministic', async () => {
  const api = await localeHelpers();
  const counterpart = api.findCounterpart(fixturePosts, '/reports/weekly.html', 'en');
  assert.equal(counterpart.id, 'en-weekly');
  assert.equal(api.findCounterpart(fixturePosts, '/reports/ko.html', 'en'), null);
  assert.equal(api.homepagePath('en'), '/en/');
  assert.equal(api.homepagePath('ko'), '/');

  const [middleware, shell] = await Promise.all([read('functions/_middleware.js'), read('assets/report-shell.js')]);
  assert.match(middleware, /data-lang="\$\{lang\}"/);
  assert.match(middleware, /\/assets\/locale\.js/);
  assert.match(shell, /findCounterpart\(posts, location\.pathname, targetLocale\)/);
  assert.match(shell, /const fallback = localeApi\.homepagePath\(targetLocale\)/);
  assert.match(shell, /Comments/);
  assert.match(shell, /Market Basics/);
  assert.match(shell, /attachShadow\(\{ mode: 'open' \}\)/);
});

test('English and Korean page shells expose restrained desktop and mobile language controls', async () => {
  const pages = await Promise.all(['index.html', 'en/index.html', 'about/index.html', 'en/about/index.html'].map(read));
  for (const html of pages) {
    assert.match(html, /class="language-pill"/);
    assert.doesNotMatch(html, /class="mobile-language"/);
    assert.doesNotMatch(html, /🇰🇷|🇺🇸|🇬🇧/);
  }
  assert.match(pages[0], /data-language-choice="en"/);
  assert.match(pages[1], /data-language-choice="ko"/);
  assert.match(pages[2], /data-language-choice="en"/);
  assert.match(pages[3], /data-language-choice="ko"/);
  assert.match(pages[1], />Daily</);
  assert.match(pages[1], />Report Archive</);
  assert.match(pages[1], />All</);
  assert.match(pages[1], /No English reports match these filters yet|assets\/site\.js/);
  assert.match(pages[0], /data-nav-category="research"[^>]*>[\s\S]*?<span>리서치<\/span><\/a>/);
  assert.match(pages[2], /data-nav-category="research"[^>]*>[\s\S]*?<span>리서치<\/span><\/a>/);
  assert.doesNotMatch(pages[0], />비정기<\/a>|>비정기<\/button>/);
});

test('publisher admin exposes language and optional translation pairing without changing category controls', async () => {
  const [html, script] = await Promise.all([read('admin/index.html'), read('assets/admin.js')]);
  assert.match(html, /id="post-language"[^>]*value="ko"/);
  assert.match(html, /name="post-language-choice" value="ko" checked/);
  assert.match(html, /name="post-language-choice" value="en"/);
  assert.match(html, /id="translation-source"/);
  assert.match(script, /form\.append\('lang', language\)/);
  assert.match(script, /form\.append\('translationGroup', translationSource\.value\)/);
  assert.match(script, /form\.append\('type', postType\)/);
});

test('repository post files remain synchronized and allow optional locale metadata', async () => {
  const [jsonText, jsText] = await Promise.all([read('data/posts.json'), read('data/posts.js')]);
  const posts = JSON.parse(jsonText);
  const postsById = new Map(posts.map(post => [post.id, post]));
  assert.equal(jsText.replace(/\r\n/g, '\n'), `window.RESEARCH_POSTS = ${JSON.stringify(posts, null, 2)};\n`);
  for (const post of posts) {
    if (Object.hasOwn(post, 'lang')) assert.ok(['ko', 'en'].includes(post.lang));
    if (Object.hasOwn(post, 'translationGroup')) {
      assert.equal(typeof post.translationGroup, 'string');
      const source = postsById.get(post.translationGroup);
      assert.ok(source, `missing translation source for ${post.id}`);
      assert.equal(post.reportDate, source.reportDate, `translation date mismatch for ${post.id}`);
    }
  }
  // A translation group holds at most one post per language. A second post of the same
  // language (an English edition pointed at the wrong Korean post) passes the checks above
  // when the dates happen to match, and breaks the language switch and hreflang of both.
  const languagesByGroup = new Map();
  for (const post of posts) {
    const key = post.translationGroup || post.id;
    const language = post.lang === 'en' ? 'en' : 'ko';
    const seen = languagesByGroup.get(key) || new Set();
    assert.ok(!seen.has(language), `translation group ${key} has more than one ${language} post`);
    seen.add(language);
    languagesByGroup.set(key, seen);
  }
});

test('post metadata and the search index carry no invisible formatting characters', async () => {
  // U+2060 (word joiner) is used inside report HTML to keep "A·B" together; it must not leak into
  // summaries or searchable text, where a typed "A·B" would no longer match.
  const invisible = /[\u200B-\u200D\uFEFF\u2060]/;
  const posts = JSON.parse(await read('data/posts.json'));
  for (const post of posts) {
    for (const [key, value] of Object.entries(post)) {
      if (typeof value === 'string') assert.doesNotMatch(value, invisible, `${post.id}.${key}`);
    }
  }
  const index = JSON.parse(await readSearchFixture('data/search-index.json'));
  for (const entry of index) {
    for (const [key, value] of Object.entries(entry)) {
      if (typeof value === 'string') assert.doesNotMatch(value, invisible, `search index ${entry.id}.${key}`);
    }
  }
});
