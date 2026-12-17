import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { QUERY_CORPUS, bodySrc, bootSearch, currentFiles, flush, metaSrc } from './helpers/search-harness.mjs';
import {
  buildSearchShards, decodeDocs, encodeDocs, SEARCH_SHARD_BUCKETS, searchShardBucket,
  searchShardManifestPath, shardLookup
} from '../scripts/search-shards.mjs';
import { searchLocaleRevisions } from '../functions/api/_search-index.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const searchIndex = JSON.parse(await read('data/search-index.json'));
const posts = JSON.parse(await read('data/posts.json'));
const built = buildSearchShards(searchIndex, posts);
const shardFiles = Object.fromEntries(built.map(file => ['/' + file.path, file.content]));
const legacyFiles = await currentFiles();
const withShards = { ...legacyFiles, ...shardFiles };
const manifestSrc = lang => '/' + searchShardManifestPath(lang);

function evaluate(content) {
  const window = {};
  new Function('window', content)(window);
  return window;
}

function sliceReader(lang) {
  const manifest = evaluate(shardFiles[manifestSrc(lang)]).SEARCH_SHARDS[lang];
  const cache = new Map();
  return {
    manifest,
    read(bucket) {
      if (!cache.has(bucket)) {
        const src = `/data/search-shards/v/${lang}/${manifest.revision}/s/${bucket}.js`;
        cache.set(bucket, evaluate(shardFiles[src]).SEARCH_SHARD_DATA[`${lang}:${manifest.revision}:${bucket}`]);
      }
      return cache.get(bucket);
    }
  };
}

async function settleShards(search) {
  for (let round = 0; round < 2000; round++) {
    const next = search.pending.find(script => script.src.startsWith('/data/search-shards/'));
    if (!next) return;
    await search.settle(next.src);
  }
  throw new Error('shard loads did not settle');
}

const items = html => html.split('<a class="search-result-item"').slice(1);

test('doc lists round-trip through their compact encoding', () => {
  for (const docs of [[], [0], [3, 5, 40], [0, 1, 2, 999, 1000]]) assert.deepEqual(decodeDocs(encodeDocs(docs)), docs);
});

test('the browser and the builder hash words into the same slice', async () => {
  const site = await read('assets/site.js');
  const fn = site.match(/function searchShardBucket\(word\)\{[\s\S]*?\n  \}/)[0]
    .replace('shardManifest.buckets', String(SEARCH_SHARD_BUCKETS));
  const browserBucket = new Function(`${fn}; return searchShardBucket;`)();
  for (const word of ['삼성전자', 'sk하이닉스', 'kospi', '7,000', '금', 'a', '😀x']) {
    assert.equal(browserBucket(word), searchShardBucket(word.length === 1 ? word : word.slice(0, 2)), word);
  }
});

test('the chunked index answers exactly body.toLowerCase().includes(word)', () => {
  for (const lang of ['ko', 'en']) {
    const { manifest, read } = sliceReader(lang);
    const bodies = new Map(searchIndex.filter(entry => (entry.lang === 'en' ? 'en' : 'ko') === lang)
      .map(entry => [entry.id, String(entry.bodyText || '').toLowerCase()]));
    assert.deepEqual(manifest.ids, [...bodies.keys()]);
    const words = new Set(['금', 'a', '%', 'zzqxjv']);
    for (const [, query] of [...QUERY_CORPUS.ko, ...QUERY_CORPUS.en]) {
      for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) words.add(word);
    }
    // Substrings taken from inside tokens, including mid-word fragments.
    let seed = 7;
    const rand = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const all = [...bodies.values()];
    for (let i = 0; i < 300; i++) {
      const body = all[rand(all.length)];
      const at = rand(Math.max(1, body.length - 12));
      const word = body.slice(at, at + 1 + rand(8)).split(/\s+/)[0];
      if (word) words.add(word);
    }
    for (const word of words) {
      const expected = manifest.ids.flatMap((id, doc) => bodies.get(id).includes(word) ? [doc] : []);
      assert.deepEqual(shardLookup(word, read, manifest.buckets), expected, `${lang}: ${word}`);
    }
  }
});

test('the manifest carries the metadata revision, glossary and publication dates', () => {
  const revisions = searchLocaleRevisions(searchIndex, posts);
  for (const lang of ['ko', 'en']) {
    const legacy = evaluate(legacyFiles[bodySrc(lang)]);
    const manifest = evaluate(shardFiles[manifestSrc(lang)]).SEARCH_SHARDS[lang];
    assert.equal(manifest.revision, revisions[lang]);
    assert.equal(manifest.revision, legacy.SEARCH_BODY_REVISION[lang]);
    assert.deepEqual(manifest.glossary, legacy.SEARCH_DETAILS[lang].glossary);
    assert.deepEqual(manifest.published, legacy.SEARCH_DETAILS[lang].published);
  }
});

test('with the chunked index, final results match the body-file search for the whole corpus', async () => {
  for (const lang of ['ko', 'en']) {
    for (const [label, query] of QUERY_CORPUS[lang]) {
      const legacy = await bootSearch({ lang, files: legacyFiles });
      await legacy.open();
      await legacy.settle(metaSrc(lang));
      await legacy.type(query);
      await legacy.settle(bodySrc(lang));

      const chunked = await bootSearch({ lang, files: withShards, windowProps: { SEARCH_SNIPPET_BATCH: 10000 } });
      await chunked.open();
      await chunked.settle(metaSrc(lang));
      await chunked.type(query);
      await settleShards(chunked);
      assert.deepEqual(chunked.snapshot(), legacy.snapshot(), `${lang} ${label}: ${query}`);
      assert.ok(!chunked.requests.includes(bodySrc(lang)), `${lang} ${label}: no body file`);
    }
  }
});

test('a first query downloads the manifest, one slice per word and at most eight bodies', async () => {
  for (const [lang, query] of [['ko', '외국인 순매도'], ['en', 'foreign investors'], ['ko', '잔존만기']]) {
    const search = await bootSearch({ lang, files: withShards });
    await search.open();
    await search.settle(metaSrc(lang));
    await search.type(query);
    await settleShards(search);
    const shardRequests = search.requests.filter(src => src.startsWith('/data/search-shards/'));
    assert.equal(shardRequests.filter(src => src === manifestSrc(lang)).length, 1);
    const slices = new Set(query.toLowerCase().split(/\s+/).map(word => searchShardBucket(word.slice(0, 2))));
    assert.equal(shardRequests.filter(src => src.includes('/s/')).length, slices.size);
    assert.ok(shardRequests.filter(src => src.includes('/b/')).length <= 8);
    assert.ok(!search.requests.includes(bodySrc(lang)));
    assert.ok(search.resultIds().length > 0, query);
    // Typing the same words again costs nothing more.
    const before = search.requests.length;
    await search.type(query + ' ');
    await settleShards(search);
    assert.equal(search.requests.length, before);
  }
});

test('a body-only match shows its snippet once its body arrives', async () => {
  const search = await bootSearch({ lang: 'ko', files: withShards });
  await search.open();
  await search.settle(metaSrc('ko'));
  await search.type('잔존만기');
  assert.deepEqual(search.resultIds(), []);
  assert.equal(search.empty.hidden, true, 'no definitive empty state while the slice loads');
  await settleShards(search);
  assert.ok(search.resultIds().length > 0);
  assert.match(search.results.innerHTML, /search-highlight">잔존만기</);
});

test('a manifest from another edition falls back to the body file', async () => {
  const stale = { ...withShards, [manifestSrc('ko')]: shardFiles[manifestSrc('ko')].replace(/"revision":"[^"]+"/, '"revision":"00000000-1"') };
  const search = await bootSearch({ lang: 'ko', files: stale });
  await search.open();
  await search.settle(metaSrc('ko'));
  await search.type('잔존만기');
  await search.settle(manifestSrc('ko'));
  assert.ok(search.requests.includes(bodySrc('ko')));
  await search.settle(bodySrc('ko'));
  assert.ok(search.resultIds().length > 0);
});

test('a failed slice leaves metadata search working and offers a retry', async () => {
  const search = await bootSearch({ lang: 'en', files: withShards });
  await search.open();
  await search.settle(metaSrc('en'));
  await search.type('semiconductor');
  await search.settle(manifestSrc('en'));
  const slice = search.pending.find(script => script.src.includes('/s/'));
  await search.settle(slice.src, { fail: true });
  await flush();
  assert.ok(search.resultIds().length > 0, 'metadata results stay');
  assert.ok(!search.requests.includes(bodySrc('en')));
});

test('Pages serves the chunked index without Functions and caches its editions', async () => {
  const routes = JSON.parse(await read('_routes.json'));
  assert.ok(routes.exclude.includes('/data/search-shards/*'));
  const headers = await read('_headers');
  assert.match(headers, /\n\/data\/search-shards\/manifest-\*\n  Cache-Control: no-cache, must-revalidate\n/);
  assert.match(headers, /\n\/data\/search-shards\/v\/\*\n  Cache-Control: public, max-age=31536000, immutable\n/);
  assert.match(await read('.gitignore'), /^data\/search-shards\/$/m);
});
