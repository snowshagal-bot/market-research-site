// Chunked full-text search index, built at deploy time.
//
// The search dialog used to download every report body of its locale
// (data/search-index-body-<lang>.js, ~2.5MB gzip) on the first typed query.
// This splits the same information into small static files so a query only
// downloads what it needs:
//
//   data/search-shards/manifest-<lang>.js
//       report ids, glossary entries and publication dates (no-cache)
//   data/search-shards/v/<lang>/<revision>/s/<bucket>.js
//       one slice of the term index (immutable)
//   data/search-shards/v/<lang>/<revision>/b/<doc>.js
//       one report's body, fetched only to show a snippet (immutable)
//
// The matching rule is unchanged: a query word matches a body when
// body.toLowerCase().includes(word). A query word never contains whitespace,
// so a match always lies inside one whitespace-separated token. The index
// therefore stores every suffix of every lowercased token; "the body contains
// w" is exactly "some stored suffix starts with w". Suffixes are grouped by
// their first two UTF-16 code units, hashed into SEARCH_SHARD_BUCKETS files,
// so a word needs one file. A one-character word uses a separate per-character
// table stored in the bucket of that character.
//
// These files are not committed. Cloudflare Pages runs
// `node scripts/build-search-shards.mjs` as its build command and serves them
// with the deployment. Without them the dialog falls back to the legacy body
// file, which the publisher still writes.
//
// assets/site.js holds the reading side (searchShardBucket must agree).

import { searchLocaleDetails, searchLocaleRevisions, searchEntryLanguage } from '../functions/api/_search-index.js';

export const SEARCH_SHARD_VERSION = 1;
export const SEARCH_SHARD_BUCKETS = 512;
export const SEARCH_SHARD_DIR = 'data/search-shards';
export const searchShardManifestPath = lang => `${SEARCH_SHARD_DIR}/manifest-${lang}.js`;
export const searchShardPath = (lang, revision, bucket) => `${SEARCH_SHARD_DIR}/v/${lang}/${revision}/s/${bucket}.js`;
export const searchShardBodyPath = (lang, revision, doc) => `${SEARCH_SHARD_DIR}/v/${lang}/${revision}/b/${doc}.js`;

/** FNV-1a over UTF-16 code units. assets/site.js has the same function. */
export function searchShardBucket(key, buckets = SEARCH_SHARD_BUCKETS) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return (hash >>> 0) % buckets;
}

const isLowSurrogate = code => code >= 0xdc00 && code <= 0xdfff;

/** Sorted document numbers as base-36 gaps: [3, 5, 40] -> "3,2,z". */
export function encodeDocs(docs) {
  let previous = 0;
  return docs.map(doc => { const gap = doc - previous; previous = doc; return gap.toString(36); }).join(',');
}

export function decodeDocs(text) {
  let previous = 0;
  return String(text || '').split(',').filter(Boolean).map(gap => (previous += parseInt(gap, 36)));
}

function localeShards(entries, lang, revision, buckets) {
  const ids = [];
  const bodies = [];
  const terms = new Map();   // suffix (>= 2 code units) -> doc numbers
  const chars = new Map();   // single code unit -> doc numbers
  const add = (map, key, doc) => {
    const docs = map.get(key);
    if (!docs) map.set(key, [doc]);
    else if (docs[docs.length - 1] !== doc) docs.push(doc);
  };
  for (const entry of entries) {
    if (!entry?.id) continue;
    const doc = ids.length;
    ids.push(entry.id);
    const body = String(entry.bodyText || '');
    bodies.push(body);
    const lower = body.toLowerCase();
    const seen = new Set();
    for (const token of new Set(lower.split(/\s+/))) {
      for (let i = 0; i < token.length; i++) {
        add(chars, token[i], doc);
        if (i + 1 >= token.length || isLowSurrogate(token.charCodeAt(i))) continue;
        const suffix = token.slice(i);
        if (seen.has(suffix)) continue;
        seen.add(suffix);
        add(terms, suffix, doc);
      }
    }
  }

  const slices = Array.from({ length: buckets }, () => ({ t: [], d: [], c: {} }));
  for (const term of [...terms.keys()].sort()) {
    const slice = slices[searchShardBucket(term.slice(0, 2), buckets)];
    slice.t.push(term);
    slice.d.push(encodeDocs(terms.get(term)));
  }
  for (const [char, docs] of chars) slices[searchShardBucket(char, buckets)].c[char] = encodeDocs(docs);

  const key = suffix => JSON.stringify(`${lang}:${revision}:${suffix}`);
  const manifest = {
    v: SEARCH_SHARD_VERSION,
    lang,
    revision,
    buckets,
    ids,
    ...searchLocaleDetails(entries, lang)
  };
  return [
    {
      path: searchShardManifestPath(lang),
      content: `window.SEARCH_SHARDS ||= {};\nwindow.SEARCH_SHARDS[${JSON.stringify(lang)}] = ${JSON.stringify(manifest)};\n`
    },
    ...slices.map((slice, bucket) => ({
      path: searchShardPath(lang, revision, bucket),
      content: `window.SEARCH_SHARD_DATA ||= {};\nwindow.SEARCH_SHARD_DATA[${key(bucket)}] = ${JSON.stringify(slice)};\n`
    })),
    ...bodies.map((body, doc) => ({
      path: searchShardBodyPath(lang, revision, doc),
      content: `window.SEARCH_SHARD_BODY ||= {};\nwindow.SEARCH_SHARD_BODY[${key(doc)}] = ${JSON.stringify(body)};\n`
    }))
  ];
}

/** Every chunked-index file for both locales, as {path, content} pairs. */
export function buildSearchShards(searchIndex, posts = [], { buckets = SEARCH_SHARD_BUCKETS } = {}) {
  const entries = Array.isArray(searchIndex) ? searchIndex : [];
  const revisions = searchLocaleRevisions(entries, posts);
  return ['ko', 'en'].flatMap(lang =>
    localeShards(entries.filter(entry => searchEntryLanguage(entry) === lang), lang, revisions[lang], buckets));
}

/** The documents whose lowercased body contains `word`, read from built slices. */
export function shardLookup(word, readSlice, buckets = SEARCH_SHARD_BUCKETS) {
  if (!word) return [];
  if (word.length === 1) return decodeDocs(readSlice(searchShardBucket(word, buckets)).c[word]);
  const slice = readSlice(searchShardBucket(word.slice(0, 2), buckets));
  let lo = 0;
  let hi = slice.t.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (slice.t[mid] < word) lo = mid + 1; else hi = mid;
  }
  const docs = new Set();
  for (let i = lo; i < slice.t.length && slice.t[i].startsWith(word); i++) {
    for (const doc of decodeDocs(slice.d[i])) docs.add(doc);
  }
  return [...docs].sort((a, b) => a - b);
}
