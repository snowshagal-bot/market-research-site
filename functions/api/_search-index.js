import { GLOSSARY_PATH, glossaryEntries, glossaryTermHref, serializeGlossary } from '../_glossary.js';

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

// The same definitions and fragments as the public glossary. Keep this
// projection in the existing locale-specific lazy index.
function glossarySearchEntries(entries, lang) {
  const localized = entries.filter(entry => searchEntryLanguage(entry) === lang && entry?.glossaryTerms?.length);
  const posts = localized.map(({ id, lang, category, title, date, url }) => ({ id, lang, type: category, title, date, href: url }));
  const terms = Object.fromEntries(localized.map(entry => [entry.id, entry.glossaryTerms]));
  return glossaryEntries(posts, terms, lang).map(({term, definition}) => {
    const url = glossaryTermHref(term, lang);
    return { id: 'glossary:'+url, lang, category: 'glossary', title: term, summary: definition, url };
  });
}

function bodyScript(bodies, entries, lang) {
  const local = entries.filter(entry => searchEntryLanguage(entry) === lang);
  const published = Object.fromEntries(local.flatMap(entry => {
    const stamp = Date.parse(entry.registeredAt);
    return Number.isFinite(stamp) ? [[entry.id, new Date(stamp + 9 * 3600000).toISOString().slice(0, 10)]] : [];
  }));
  const details = { [lang]: { glossary: glossarySearchEntries(local, lang), published } };
  // Merge rather than assign: both locale shards may be present at once.
  return `window.SEARCH_INDEX_BODY = Object.assign(window.SEARCH_INDEX_BODY || {}, ${JSON.stringify(bodies)});\nwindow.SEARCH_DETAILS = Object.assign(window.SEARCH_DETAILS || {}, ${JSON.stringify(details)});\n`;
}

/**
 * Every file the search index is published as, as {path, content} pairs.
 * The build script writes them to disk; the publish and manage functions turn
 * them into Git blobs, so all three writers stay in step.
 */
export function searchIndexArtifacts(searchIndex) {
  return searchIndexArtifactWriters(searchIndex).map(({ path, build }) => ({ path, content: build() }));
}

/**
 * The same files, each with a build() that serializes it on demand. The search
 * index is over ten megabytes; serialized all at once, its copies held side by
 * side pushed a publish past the Worker memory limit (Cloudflare 1102, a 503).
 * Built and written one at a time, only one of them is in memory.
 */
export function searchIndexArtifactWriters(searchIndex) {
  const entries = Array.isArray(searchIndex) ? searchIndex : [];
  const bodies = { ko: {}, en: {} };
  for (const item of entries) {
    if (!item?.id) continue;
    bodies[searchEntryLanguage(item)][item.id] = item.bodyText || '';
  }

  return [
    { path: SEARCH_INDEX_PATH, build: () => `${JSON.stringify(entries, null, 2)}\n` },
    { path: SEARCH_META_PATH, build: () => `window.SEARCH_INDEX_META = ${JSON.stringify(entries.map(searchMetaEntry))};\n` },
    { path: SEARCH_BODY_PATHS.ko, build: () => bodyScript(bodies.ko, entries, 'ko') },
    { path: SEARCH_BODY_PATHS.en, build: () => bodyScript(bodies.en, entries, 'en') },
    // The glossary page reads each report's tooltip terms from here
    // (functions/_glossary.js); search-index.json stays their source.
    { path: GLOSSARY_PATH, build: () => serializeGlossary(entries) }
  ];
}
