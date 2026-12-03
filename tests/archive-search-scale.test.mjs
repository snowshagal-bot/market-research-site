import { readSearchFixture } from './helpers/search-fixtures.mjs';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { localeMetaPart } from './helpers/search-harness.mjs';
import {
  SEARCH_BODY_PATHS,
  SEARCH_META_PATH,
  isSearchMetadataPath,
  searchMetadataPath,
  searchIndexArtifacts,
  searchMetaEntry
} from '../functions/api/_search-index.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const sizeOf = async path => (await stat(new URL(`../${path}`, import.meta.url))).size;

const SAMPLE = [
  {
    id: 'ko-1', lang: 'ko', category: 'daily', typeLabel: '주식 리포트', title: '먼저열리는 밤',
    subtitle: '', date: '2026-08-26', registeredAt: '2026-08-26T04:00:00.000Z',
    summary: '당일 시장의 핵심 흐름.', tags: ['rates'], readingMinutes: 18,
    url: '/reports/ko.html', coverImage: '/covers/ko.webp', bodyText: '한국어 본문 '.repeat(2000)
  },
  {
    id: 'en-1', lang: 'en', category: 'daily', typeLabel: 'Daily', title: 'The Night Opens First',
    subtitle: '', date: '2026-08-26', registeredAt: '2026-08-26T05:00:00.000Z',
    summary: 'A daily report.', tags: ['rates'], readingMinutes: 21,
    url: '/reports/en.html', coverImage: '/covers/en.webp', bodyText: 'English body '.repeat(2000)
  },
  { id: 'legacy', category: 'basics', title: '언어 없음', date: '2026-08-15', tags: [], url: '/reports/legacy.html', bodyText: 'x' }
];

/* ---------------- artifact shape ---------------- */

test('the index is published as one canonical file, three browser files and the glossary', () => {
  const artifacts = searchIndexArtifacts(SAMPLE);
  assert.deepEqual(artifacts.map(a => a.path), [
    'data/search-index.json',
    'data/search-index-meta.js',
    'data/search-index-body-ko.js',
    'data/search-index-body-en.js',
    'data/glossary.json',
    searchMetadataPath('ko'),
    searchMetadataPath('en')
  ]);
  // The full index stays the canonical server-side artifact.
  assert.deepEqual(JSON.parse(artifacts[0].content), SAMPLE);
});

test('metadata carries the fields the search dialog reads, and never the report body', () => {
  const entry = searchMetaEntry(SAMPLE[0]);
  assert.equal(entry.bodyText, undefined);
  for (const field of ['id', 'lang', 'category', 'title', 'date', 'summary', 'tags', 'readingMinutes', 'url']) {
    assert.deepEqual(entry[field], SAMPLE[0][field], field);
  }
  // Kept in data/search-index.json for the publisher and manager, not shipped
  // to browsers: no search code reads them (tests/search-index-lazy-body.test.mjs).
  for (const field of ['typeLabel', 'registeredAt', 'coverImage']) assert.equal(entry[field], undefined, field);

  const meta = searchIndexArtifacts(SAMPLE)[1].content;
  assert.match(meta, /^window\.SEARCH_INDEX_META = \[/);
  assert.doesNotMatch(meta, /bodyText/);
  assert.doesNotMatch(meta, /한국어 본문/);
});

test('report bodies are split by locale and a missing lang counts as Korean', () => {
  const [, , koShard, enShard] = searchIndexArtifacts(SAMPLE);
  const parse = source => JSON.parse(source.split('\n', 1)[0].match(/\|\| \{\}, ([\s\S]*)\);$/)[1]);

  const ko = parse(koShard.content);
  const en = parse(enShard.content);

  assert.deepEqual(Object.keys(ko).sort(), ['ko-1', 'legacy']);
  assert.deepEqual(Object.keys(en), ['en-1']);
  assert.match(ko['ko-1'], /한국어 본문/);
  assert.doesNotMatch(koShard.content, /English body/);
  assert.doesNotMatch(enShard.content, /한국어 본문/);
});

test('shards merge rather than overwrite, so both locales can be loaded at once', () => {
  const [, , koShard, enShard] = searchIndexArtifacts(SAMPLE);
  for (const shard of [koShard, enShard]) {
    assert.match(shard.content, /^window\.SEARCH_INDEX_BODY = Object\.assign\(window\.SEARCH_INDEX_BODY \|\| \{\}, /);
  }

  const scope = {};
  const run = source => new Function('window', source)(scope);
  run(koShard.content);
  run(enShard.content);
  assert.deepEqual(Object.keys(scope.SEARCH_INDEX_BODY).sort(), ['en-1', 'ko-1', 'legacy']);
});

test('an empty index still produces every file', () => {
  const artifacts = searchIndexArtifacts([]);
  assert.equal(artifacts.length, 7);
  assert.equal(artifacts[4].content, '{}\n');
  assert.match(artifacts[1].content, /^window\.SEARCH_INDEX_META = \[\];/);
  assert.match(artifacts[2].content, /\{\}\);/);
});

/* ---------------- shipped files ---------------- */

test('the metadata tier a reader downloads first stays small', async () => {
  // Opening the dialog used to cost the whole index; it now costs the metadata.
  for (const lang of ['ko', 'en']) {
    const { total, body } = localeMetaPart(await read(searchMetadataPath(lang)), lang);
    const chunks = await Promise.all(Array.from({ length: total }, (_, part) => sizeOf(searchMetadataPath(lang, part))));
    const bodyParts = body ? [...body.parts, body.details].map(ref => ref.path.slice(1)) : [SEARCH_BODY_PATHS[lang]];
    const bodyBytes = (await Promise.all(bodyParts.map(sizeOf))).reduce((total, bytes) => total + bytes, 0);
    assert.ok(chunks.every(bytes => bytes < 162 * 1024), lang + ' each metadata response is bounded');
    assert.ok(chunks.reduce((total, bytes) => total + bytes, 0) * 5 < bodyBytes,
      lang + ' total metadata is far smaller than its body');
  }
});

test('the superseded single-file index is gone', async () => {
  await assert.rejects(read('data/search-index.js'), /ENOENT/);
  const headers = await read('_headers');
  assert.doesNotMatch(headers, /\/data\/search-index\.js\s/);
});

test('2,000 rows keep first requests bounded and preserve every locale record and searchable field', async () => {
  const baseline = JSON.parse(await readSearchFixture('data/search-index.json'));
  const rows = Array.from({ length: 2000 }, (_, i) => ({ ...baseline[i % baseline.length], id: 'record-' + i,
    url: '/reports/example-' + i, bodyText: 'word ' + i }));
  const artifacts = searchIndexArtifacts(rows).filter(file => isSearchMetadataPath(file.path));
  assert.ok(artifacts.length >= 4);
  const fields = ['id', 'lang', 'category', 'title', 'subtitle', 'date', 'summary', 'tags', 'readingMinutes', 'url'];
  for (const lang of ['ko', 'en']) {
    const originals = rows.filter(entry => (entry.lang === 'en' ? 'en' : 'ko') === lang);
    const parts = artifacts.filter(file => file.path.includes('-v2-' + lang));
    assert.ok(parts.length > 1);
    const decoded = parts.flatMap(({ content }, part) => {
      assert.ok(Buffer.byteLength(content) < 162 * 1024, 'including the JS wrapper');
      assert.ok(gzipSync(content).length < 75 * 1024, 'compressed response stays bounded');
      const packet = localeMetaPart(content, lang, part);
      assert.equal(packet.total, parts.length);
      return packet.rows.map(row => Object.fromEntries(row.flatMap((value, index) =>
        value?.absent ? [] : [[fields[index], value]])));
    });
    assert.deepEqual(decoded, originals.map(searchMetaEntry));
  }
});

/* ---------------- site.js wiring ---------------- */

test('search loads metadata on open and report bodies only for a typed query', async () => {
  const site = await read('assets/site.js');

  assert.match(site, /const searchMetaSrc = part => `\/data\/search-index-meta-v2-\$\{locale\}/);
  assert.match(site, /const SEARCH_BODY_SRC = `\/data\/search-index-body-\$\{locale\}\.js/);

  // Opening the dialog renders from metadata; a non-empty query asks for the
  // bodies, and their arrival re-runs whatever is in the box at that moment.
  // Behaviour is covered end to end by tests/search-index-lazy-body.test.mjs.
  assert.match(site, /loadSearchMeta\(\(\) => \{[\s\S]*?runSearch\(globalSearchInput\?\.value \|\| ''\);/);
  assert.match(site, /function ensureSearchBodies\(queryStr\)\{\s*if \(!String\(queryStr \|\| ''\)\.trim\(\)\) return;/);
  assert.match(site, /loadSearchBodies\(\(\) => \{\s*if \(!searchDialogIsOpen\(\)\) return;\s*performSearch\(globalSearchInput\?\.value \|\| ''\);/);
  // Scoring reads the body through the shard, never from the metadata entry.
  assert.match(site, /const body = searchBodyText\(item\)\.toLowerCase\(\);/);
  assert.doesNotMatch(site, /item\.bodyText/);
  assert.doesNotMatch(site, /window\.SEARCH_INDEX\b(?!_)/);
});

/* ---------------- archive paging ---------------- */

test('the archive renders one page at a time and offers the rest', async () => {
  const site = await read('assets/site.js');

  assert.match(site, /const ARCHIVE_PAGE = 20;/);
  assert.match(site, /const visible = filtered\.slice\(0, archiveShown\);/);
  assert.match(site, /const remaining = filtered\.length - visible\.length;/);
  // The button reports how many are left and disappears when none are.
  assert.match(site, /remaining > 0[\s\S]*?archive-more[\s\S]*?\$\{remaining\}/);
  assert.match(site, /archiveShown \+= ARCHIVE_PAGE;/);
  // Focus follows the reveal rather than being stranded on a removed button.
  assert.match(site, /list\.querySelectorAll\('\.report-item'\)\[revealedFrom\]\?\.focus\(\)/);
});

test('every control that changes the result set restarts the archive window', async () => {
  const site = await read('assets/site.js');
  const resets = site.match(/archiveShown = ARCHIVE_PAGE;/g) || [];
  // declaration + category, year, month, tag, reset button, popstate
  assert.equal(resets.length, 7);

  for (const control of [
    /activeCategory = button\.dataset\.filter;\s*\r?\n\s*archiveShown = ARCHIVE_PAGE;/,
    /activeYear = e\.target\.value;\s*\r?\n\s*archiveShown = ARCHIVE_PAGE;/,
    /activeMonth = e\.target\.value;\s*\r?\n\s*archiveShown = ARCHIVE_PAGE;/,
    /activeTag = e\.target\.value;\s*\r?\n\s*archiveShown = ARCHIVE_PAGE;/
  ]) assert.match(site, control);
});

test('the load-more control is styled and localised in both languages', async () => {
  const [css, locale] = await Promise.all([read('assets/home-v2.css'), read('assets/locale.js')]);

  assert.match(css, /\.archive-more \{[\s\S]*?width: 100%;/);
  assert.match(css, /\.archive-more:focus-visible \{[\s\S]*?outline:/);
  assert.match(locale, /archiveMore: '더 보기',/);
  assert.match(locale, /archiveMore: 'Show more',/);
});

/* ---------------- publish and manage stay in step ---------------- */

test('the publisher and the post manager emit the same artifact set', async () => {
  const [publish, manage] = await Promise.all([
    read('functions/api/publish.js'),
    read('functions/api/manage.js')
  ]);

  for (const source of [publish, manage]) {
    // The writers build each file on demand (searchIndexArtifactWriters), so
    // only one serialized file is in Worker memory at a time.
    assert.match(source, /import \{[^}]*\bsearchPublicationEntries\b[^}]*\} from ["']\.\/_search-index\.js["'];/);
    // No writer may hand-roll the index paths any more.
    assert.doesNotMatch(source, /window\.SEARCH_INDEX = /);
    assert.doesNotMatch(source, /'data\/search-index\.js'|"data\/search-index\.js"/);
  }
  assert.match(publish, /searchPublicationEntries\(searchIndex, posts, shardManifest, /);
  assert.match(manage, /searchPublicationEntries\(searchIndex, sorted, shardManifest, /);
});

test('lazy search details preserve locale, glossary fragments and the Korean publication date', () => {
  const rows = [
    { ...SAMPLE[0], category:'basics', registeredAt:'2026-11-28T16:00:00.000Z',
      glossaryTerms:[{term:'기준가',tip:'시장 거래에 적용되는 기준이 되는 가격입니다.'}] },
    { ...SAMPLE[1], category:'basics',
      glossaryTerms:[{term:'Reference Price',tip:'The price used as the benchmark for market transactions.'}] }
  ];
  const [, , ko, en] = searchIndexArtifacts(rows);
  const scope = {};
  new Function('window',ko.content)(scope);
  assert.deepEqual(Object.keys(scope.SEARCH_DETAILS),['ko']);
  assert.equal(scope.SEARCH_DETAILS.ko.published[rows[0].id],'2026-11-29');
  assert.equal(scope.SEARCH_DETAILS.ko.glossary[0].url,'/basics/glossary/#term-기준가');
  new Function('window',en.content)(scope);
  assert.equal(scope.SEARCH_DETAILS.en.glossary[0].url,'/en/basics/glossary/#term-reference-price');
  assert.deepEqual(Object.keys(scope.SEARCH_DETAILS).sort(),['en','ko']);
});
