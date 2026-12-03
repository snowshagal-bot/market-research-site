import { GLOSSARY_PATH, serializeGlossary } from '../_glossary.js';
import { readCanonicalShards, readSearchShardManifest, searchBrowserReferences, searchLocaleDetails,
  searchShardPlan, SHARD_MANIFEST } from './_search-shards.js';

// Browser-facing search index artifacts.
//
// Every report body is indexed in full — a deliberate product requirement, so
// a keyword deep inside a 12,000 character report is still findable. That makes
// the combined index ~2.4MB, which the search dialog used to download whole
// before it could answer anything.
//
// Splitting it keeps full-body search intact while making the common case cheap:
// the metadata file carries the fields the search dialog reads and nothing
// else, enough to answer title, tag and summary queries immediately. Report
// bodies are shipped per locale, so a Korean reader never downloads the English
// bodies, and the dialog asks for them only once a query is typed.
//
// SEARCH_META_FIELDS is exactly what assets/site.js reads from a search entry
// (matching, ranking, rendering, the tag cloud and the language filter).
// typeLabel, registeredAt and coverImage stay in data/search-index.json, which
// the publisher and the post manager read back, but no browser code reads them
// from the metadata file, so they are not shipped there.
// tests/search-index-lazy-body.test.mjs holds site.js to this list.

export const SEARCH_META_FIELDS = [
  'id', 'lang', 'category', 'title', 'subtitle',
  'date', 'summary', 'tags', 'readingMinutes', 'url'
];

export const SEARCH_INDEX_PATH = 'data/search-index.json';
export const SEARCH_META_PATH = 'data/search-index-meta.js';
export const SEARCH_BODY_PATHS = { ko: 'data/search-index-body-ko.js', en: 'data/search-index-body-en.js' };
export const LEGACY_SEARCH_PATHS = [SEARCH_INDEX_PATH, SEARCH_META_PATH, ...Object.values(SEARCH_BODY_PATHS)];
// Leave room for the JS envelope; never split a metadata record.
export const SEARCH_META_CHUNK_BYTES = 160 * 1024;
const utf8 = new TextEncoder();
export const searchMetadataPath = (lang, part = 0) => `data/search-index-meta-v2-${lang}${part ? '-' + part : ''}.js`;
export const isSearchMetadataPath = path => /^data\/search-index-meta-v2-(ko|en)(?:-[1-9]\d*)?\.js$/.test(path);

export function searchEntryLanguage(item) {
  return item?.lang === 'en' ? 'en' : 'ko';
}

export function searchMetaEntry(item) {
  const entry = {};
  for (const field of SEARCH_META_FIELDS) {
    const value = item?.[field];
    if (value !== undefined && !(field === 'subtitle' && value === '')) entry[field] = value;
  }
  return entry;
}

// Field positions are stable within v2. A trailing absent field can be omitted;
// an internal absent field uses a sentinel distinct from the JSON null value.
function compactMetadata(item) {
  const entry = searchMetaEntry(item);
  const row = SEARCH_META_FIELDS.map(field => Object.hasOwn(entry, field) ? entry[field] : { absent: true });
  while (row.at(-1)?.absent === true) row.pop();
  return row;
}

function metadataParts(entries, publicationStamps, body) {
  const parts = [[]];
  let size = 2;
  const bodyHeader = body ? utf8.encode(JSON.stringify(body)) : new Uint8Array();
  let checksum = 2166136261;
  const addToRevision = bytes => {
    for (const byte of bytes) checksum = Math.imul(checksum ^ byte, 16777619);
  };
  addToRevision(bodyHeader);
  for (const item of entries) {
    const json = JSON.stringify(compactMetadata(item));
    const bytes = utf8.encode(json);
    const budget = SEARCH_META_CHUNK_BYTES - (parts.length === 1 ? bodyHeader.length : 0);
    if (parts.at(-1).length && size + bytes.length + 1 > budget) {
      parts.push([]);
      size = 2;
    }
    parts.at(-1).push(json);
    size += bytes.length + 1;
    addToRevision(bytes);
    // A managed HTML replacement changes updatedAt even when the searchable
    // metadata and body length are identical. Include that publication stamp
    // without hashing several megabytes of full text in the publishing Worker.
    addToRevision(utf8.encode(JSON.stringify([item?.registeredAt, publicationStamps.get(item?.id), item?.bodyText?.length])));
  }
  return { parts, revision: (checksum >>> 0).toString(16).padStart(8, '0') + '-' + entries.length };
}

function compactLegacy(entries) {
  const fields = JSON.stringify(SEARCH_META_FIELDS);
  const rows = entries.map(item => JSON.stringify(compactMetadata(item)));
  return `window.SEARCH_INDEX_META = [${rows.join(',')}];\n{\n  const fields = ${fields};\n  window.SEARCH_INDEX_META = window.SEARCH_INDEX_META.map(row => Object.fromEntries(row.flatMap((value, index) => value?.absent === true ? [] : [[fields[index], value]])));\n}\n`;
}

function bodyScript(bodies, entries, lang, revision) {
  const local = entries.filter(entry => searchEntryLanguage(entry) === lang);
  const details = { [lang]: searchLocaleDetails(local, lang) };
  // Merge rather than assign: both locale shards may be present at once.
  return `window.SEARCH_INDEX_BODY = Object.assign(window.SEARCH_INDEX_BODY || {}, ${JSON.stringify(bodies)});\nwindow.SEARCH_DETAILS = Object.assign(window.SEARCH_DETAILS || {}, ${JSON.stringify(details)});\nwindow.SEARCH_BODY_REVISION = Object.assign(window.SEARCH_BODY_REVISION || {}, ${JSON.stringify({ [lang]: revision })});\n`;
}

/**
 * Every file the search index is published as, as {path, content} pairs.
 * The build script writes them to disk; the publish and manage functions turn
 * them into Git blobs, so all three writers stay in step.
 */
export function searchIndexArtifacts(searchIndex, posts, browser, shardedOnly = false) {
  return searchIndexArtifactWriters(searchIndex, posts, browser, shardedOnly).map(({ path, build }) => ({ path, content: build() }));
}

/**
 * The same files, each with a build() that serializes it on demand. The search
 * index is over ten megabytes; serialized all at once, its copies held side by
 * side pushed a publish past the Worker memory limit (Cloudflare 1102, a 503).
 * Built and written one at a time, only one of them is in memory.
 */
export function searchIndexArtifactWriters(searchIndex, posts = [], browser, shardedOnly = false) {
  const entries = Array.isArray(searchIndex) ? searchIndex : [];
  const bodies = { ko: {}, en: {} };
  for (const item of shardedOnly ? [] : entries) {
    if (!item?.id) continue;
    bodies[searchEntryLanguage(item)][item.id] = item.bodyText || '';
  }
  const publicationStamps = new Map(posts.map(post => [post.id, post.updatedAt]));
  const metadata = Object.fromEntries(['ko', 'en'].map(lang =>
    [lang, metadataParts(entries.filter(item => searchEntryLanguage(item) === lang), publicationStamps, browser?.[lang])]));
  const metadataWriters = ['ko', 'en'].flatMap(lang => {
    const { parts, revision } = metadata[lang];
    return parts.map((rows, part) => ({
      path: searchMetadataPath(lang, part),
      build: () => {
        const header = JSON.stringify({ lang, revision, part, total: parts.length, body: part === 0 ? browser?.[lang] : undefined });
        return `window.SEARCH_META_V2 ||= {};\nwindow.SEARCH_META_V2["${lang}:${part}"] = {...${header}, rows:[${rows.join(',')}]};\n`;
      }
    }));
  });

  const legacy = shardedOnly ? [] : [
    { path: SEARCH_INDEX_PATH, build: () => `${JSON.stringify(entries, null, 2)}\n` },
    { path: SEARCH_META_PATH, build: () => compactLegacy(entries) },
    { path: SEARCH_BODY_PATHS.ko, build: () => bodyScript(bodies.ko, entries, 'ko', metadata.ko.revision) },
    { path: SEARCH_BODY_PATHS.en, build: () => bodyScript(bodies.en, entries, 'en', metadata.en.revision) }
  ];
  return [
    ...legacy,
    // The glossary page reads each report's tooltip terms from here
    // (functions/_glossary.js); search-index.json stays their source.
    { path: GLOSSARY_PATH, build: () => serializeGlossary(entries) },
    ...metadataWriters
  ];
}

// The legacy file is still the input during the compatibility window. Both
// editions land in the same Git transaction; only changed v3 blobs are sent.
export async function searchPublicationEntries(searchIndex, posts, previous, changedIds, snapshot) {
  const shards = previous ? await searchShardPlan(searchIndex, posts, previous, changedIds) : null;
  const shardedOnly = previous?.storage === 'sharded-only';
  const writers = searchIndexArtifactWriters(searchIndex, posts, shards?.browser, shardedOnly);
  let changedWriters = writers;
  let retiredMetadata = [];
  if (shardedOnly) {
    const old = searchIndexArtifactWriters(snapshot.entries, snapshot.posts, searchBrowserReferences(previous), true);
    const oldByPath = new Map(old.map(writer => [writer.path, writer]));
    const active = new Set(writers.map(writer => writer.path));
    changedWriters = writers.filter(writer => writer.build() !== oldByPath.get(writer.path)?.build());
    retiredMetadata = old.filter(writer => !active.has(writer.path)).map(writer => writer.path);
  }
  return [
    ...changedWriters,
    ...(shards?.output || []),
    ...[...(shards?.removed || []), ...retiredMetadata].map(path => ({ path, sha: null }))
  ].map(artifact => ({ ...artifact, mode: '100644', type: 'blob' }));
}

export async function readPublicationSearch(read, posts, onRunner) {
  let savedManifest;
  if (onRunner) {
    savedManifest = await read(SHARD_MANIFEST);
    const manifest = JSON.parse(savedManifest);
    if (manifest.storage === 'sharded-only') {
      const entries = await readCanonicalShards(read, posts, manifest);
      return { entries, manifest };
    }
  }
  const entries = JSON.parse(await read(SEARCH_INDEX_PATH));
  return { entries, manifest: await readSearchShardManifest(savedManifest ? () => savedManifest : read, entries) };
}
