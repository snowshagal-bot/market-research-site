import { glossaryEntries, glossaryTermHref } from '../_glossary.js';

// Search v3. Fixed ID buckets isolate updates; overflow splits only the
// affected bucket. JSON byte limits include delimiters and leave Pages headroom.
export const SHARD_MANIFEST = 'data/search-index-v3-manifest.json';
export const SHARD_CANONICAL = 'data/search-index-canonical/';
export const SHARD_BROWSER = 'data/search-index-v3/';
export const SHARD_FILE_LIMIT = 20 * 1024 * 1024;
const CANONICAL_TARGET = 2 * 1024 * 1024;
const BODY_TARGET = 8 * 1024 * 1024;
const utf8 = new TextEncoder();
const shaPattern = /^[0-9a-f]{64}$/;
const locales = ['ko', 'en'];
const language = row => row.lang === 'en' ? 'en' : 'ko';
const idOrder = (left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
const json = value => JSON.stringify(value) + '\n';

async function digest(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

const hex = bytes => Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
const hash = async text => hex(await digest(utf8.encode(text)));

function bucket(id, size) {
  let key = 2166136261;
  for (const byte of utf8.encode(id)) key = Math.imul(key ^ byte, 16777619);
  return (key >>> 0) % size;
}

function canonicalGroup(id) {
  return 'c' + bucket(id, 16).toString(16);
}

function bodyGroup(row) {
  return language(row) + bucket(row.id, 4);
}

function assign(groups, key, row) {
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}

function* packs(rows, project, target) {
  let included = [];
  let records = [];
  let size = 3;
  for (const row of rows) {
    const record = JSON.stringify(project(row));
    const length = utf8.encode(record).length;
    if (included.length && size + length + 1 > target) {
      yield { ids: included, payload: '[' + records.join(',') + ']\n' };
      included = [];
      records = [];
      size = 3;
    }
    included.push(row.id);
    records.push(record);
    size += length + 1;
  }
  if (included.length) yield { ids: included, payload: '[' + records.join(',') + ']\n' };
}

function shardingError(message) {
  throw new Error('Search sharding: ' + message);
}

function canonicalIds(entries, posts) {
  const postMap = new Map(posts.map(post => [post.id, post]));
  const ids = new Set();
  if (postMap.size !== posts.length || entries.length !== posts.length) shardingError('catalogue membership differs');
  for (const row of entries) {
    if (typeof row?.id !== 'string' || !row.id || ids.has(row.id) || !postMap.has(row.id)) {
      shardingError('invalid, duplicate or missing ID');
    }
    const post = postMap.get(row.id);
    const report = '/' + String(post.href || '').replace(/^\/+/, '').replace(/\.html?$/i, '');
    if (language(row) !== language(post) || row.url !== report || typeof row.bodyText !== 'string') {
      shardingError('catalogue identity differs for ' + row.id);
    }
    if (typeof post.title !== 'string' || row.title !== post.title || row.category !== post.type
      || row.subtitle !== (post.subtitle || '') || row.date !== (post.reportDate || post.date)
      || row.registeredAt !== (post.registeredAt || '') || row.summary !== (post.summary || post.description || '')
      || row.readingMinutes !== post.readingMinutes || JSON.stringify(row.tags) !== JSON.stringify(post.tags || [])) {
      shardingError('catalogue metadata differs for ' + row.id);
    }
    ids.add(row.id);
  }
  return [...ids];
}

function canonicalPath(group, part) {
  return SHARD_CANONICAL + group + '-' + part + '.json';
}

function browserPath(key) {
  return SHARD_BROWSER + key + '.js';
}

function checkGroups(groups, canonical) {
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) shardingError('invalid bucket map');
  const ids = new Map();
  for (const [group, refs] of Object.entries(groups)) {
    if (!(canonical ? /^c[0-9a-f]$/ : /^(ko|en)[0-3]$/).test(group) || !Array.isArray(refs) || !refs.length) {
      shardingError('invalid bucket ' + group);
    }
    for (const [part, ref] of refs.entries()) {
      if (!shaPattern.test(ref?.hash) || ref.path !== (canonical ? canonicalPath(group, part) : browserPath(ref.hash))
        || !Number.isInteger(ref.bytes) || ref.bytes <= 0 || ref.bytes > SHARD_FILE_LIMIT
        || (!canonical && !/^sha256-[A-Za-z0-9+/]{43}=$/.test(ref.integrity))
        || !Array.isArray(ref.ids) || !ref.ids.length) shardingError('invalid shard reference');
      for (const id of ref.ids) {
        if (typeof id !== 'string' || !id || ids.has(id)
          || (canonical ? canonicalGroup(id) : bodyGroup({ id, lang: group.slice(0, 2) })) !== group) {
          shardingError('invalid or duplicate shard ID');
        }
        ids.set(id, group);
      }
    }
  }
  return ids;
}

function checkManifest(manifest) {
  if (manifest?.version !== 3 || !shaPattern.test(manifest.revision) || !Array.isArray(manifest.order)) {
    shardingError('invalid manifest');
  }
  if (manifest.storage !== undefined && manifest.storage !== 'sharded-only') shardingError('invalid storage mode');
  const canonical = checkGroups(manifest.canonical, true);
  const bodies = checkGroups(manifest.bodies, false);
  if (Object.keys(manifest.details || {}).length !== 2 || locales.some(lang => {
    const ref = manifest.details[lang];
    return !shaPattern.test(ref?.hash) || ref.path !== browserPath(ref.hash)
      || !/^sha256-[A-Za-z0-9+/]{43}=$/.test(ref.integrity);
  })) shardingError('invalid locale details');
  if (canonical.size !== manifest.order.length || bodies.size !== canonical.size
    || new Set(manifest.order).size !== canonical.size || manifest.order.some(id => !canonical.has(id) || !bodies.has(id))) {
    shardingError('manifest order or membership differs');
  }
  return bodies;
}

export function isSearchShardPath(path) {
  return path === SHARD_MANIFEST || /^data\/search-index-canonical\/c[0-9a-f]-\d+\.json$/.test(path)
    || /^data\/search-index-v3\/[a-f0-9]{64}\.js$/.test(path);
}

const references = map => Object.values(map).flat();
const manifestPaths = manifest => new Set([
  ...references(manifest.canonical).map(ref => ref.path),
  ...references(manifest.bodies).map(ref => ref.path),
  ...Object.values(manifest.details).map(ref => ref.path)
]);

export async function readSearchShardManifest(read, entries) {
  let raw;
  try {
    raw = await read(SHARD_MANIFEST);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
  const manifest = JSON.parse(raw);
  const bodies = checkManifest(manifest);
  if (manifest.order.length !== entries.length || entries.some((row, index) => row.id !== manifest.order[index]
    || bodies.get(row.id) !== bodyGroup(row)) || await manifestRevision(manifest) !== manifest.revision) {
    shardingError('manifest differs from existing search index');
  }
  return manifest;
}

function manifestRevision({ order, canonical, bodies, details, storage }) {
  return hash(json({ order, canonical, bodies, details, storage }));
}

export function searchBrowserReferences({ bodies, details }) {
  const browserRef = ({ path, hash, integrity }) => ({ path: '/' + path, hash, integrity });
  return Object.fromEntries(locales.map(lang => [lang, { parts: Object.entries(bodies)
    .filter(([group]) => group.startsWith(lang)).flatMap(([, refs]) => refs)
    .map(browserRef), details: browserRef(details[lang]) }]));
}

export function searchLocaleDetails(local, lang) {
  const published = Object.fromEntries(local.flatMap(entry => {
    const stamp = Date.parse(entry.registeredAt);
    return Number.isFinite(stamp) ? [[entry.id, new Date(stamp + 9 * 3600000).toISOString().slice(0, 10)]] : [];
  }));
  const localized = local.filter(entry => entry?.glossaryTerms?.length);
  const posts = localized.map(({ id, lang, category, title, date, url }) => ({ id, lang, type: category, title, date, href: url }));
  const terms = Object.fromEntries(localized.map(entry => [entry.id, entry.glossaryTerms]));
  const glossary = glossaryEntries(posts, terms, lang).map(({ term, definition }) => {
    const url = glossaryTermHref(term, lang);
    return { id: 'glossary:' + url, lang, category: 'glossary', title: term, summary: definition, url };
  });
  return { glossary, published };
}

async function browserArtifact(payload) {
  const key = await hash(payload);
  const path = browserPath(key);
  const content = `window.SEARCH_V3_PARTS ||= {};\nwindow.SEARCH_V3_PARTS["${key}"] = ${payload.trimEnd()};\n`;
  const bytes = utf8.encode(content);
  const integrity = 'sha256-' + btoa(String.fromCharCode(...await digest(bytes)));
  return { ref: { path, hash: key, bytes: bytes.length, integrity }, content };
}

/**
 * Reuse references outside edited ID buckets. Passing no previous manifest
 * performs a full rebuild (and is the independent consistency check in CI).
 */
export async function searchShardPlan(entries, posts, previous, changedIds = [], storage = previous?.storage) {
  const order = canonicalIds(entries, posts);
  const oldBodyGroups = previous ? checkManifest(previous) : new Map();
  const dirtyCanonical = new Set(changedIds.map(canonicalGroup));
  const dirtyBody = new Set(changedIds.flatMap(id => [oldBodyGroups.get(id)]));
  const changed = new Set(changedIds);
  for (const row of entries) if (changed.has(row.id)) dirtyBody.add(bodyGroup(row));
  const canonicalRows = new Map();
  const bodyRows = new Map();
  for (const row of entries) {
    const c = canonicalGroup(row.id);
    const b = bodyGroup(row);
    if (!previous || dirtyCanonical.has(c)) assign(canonicalRows, c, row);
    if (!previous || dirtyBody.has(b)) assign(bodyRows, b, row);
  }

  const output = [];
  async function buildGroups(rowsByGroup, old, dirty, isCanonical) {
    const result = new Map(Object.entries(old || {}).filter(([group]) => !dirty.has(group)));
    const oldByPath = new Map(references(old || {}).map(ref => [ref.path, ref]));
    for (const [group, rows] of rowsByGroup) {
      const shards = [];
      const project = isCanonical ? row => row : row => [row.id, row.bodyText];
      for (const { ids, payload } of packs(rows.sort(idOrder), project, isCanonical ? CANONICAL_TARGET : BODY_TARGET)) {
        const { ref, content } = isCanonical
          ? { ref: { path: canonicalPath(group, shards.length), hash: await hash(payload), bytes: utf8.encode(payload).length }, content: payload }
          : await browserArtifact(payload);
        if (ref.bytes > SHARD_FILE_LIMIT) shardingError('single record exceeds the shard limit: ' + ids[0]);
        shards.push({ ...ref, ids });
        if (oldByPath.get(ref.path)?.hash !== ref.hash) output.push({ path: ref.path, content });
      }
      result.set(group, shards);
    }
    return Object.fromEntries([...result].sort(([a], [b]) => a < b ? -1 : 1));
  }

  const canonical = await buildGroups(canonicalRows, previous?.canonical, dirtyCanonical, true);
  const bodies = await buildGroups(bodyRows, previous?.bodies, dirtyBody, false);
  const details = {};
  for (const lang of locales) {
    const { ref, content } = await browserArtifact(json(searchLocaleDetails(entries.filter(row => language(row) === lang), lang)));
    if (ref.bytes > SHARD_FILE_LIMIT) shardingError('locale details exceed shard limit');
    details[lang] = ref;
    if ((!previous || !Object.values(previous.details).some(old => old.hash === ref.hash))
      && !output.some(file => file.path === ref.path)) output.push({ path: ref.path, content });
  }
  const manifest = { version: 3, revision: await manifestRevision({ order, canonical, bodies, details, storage }),
    order, canonical, bodies, details, ...(storage ? { storage } : {}) };
  checkManifest(manifest);
  const paths = manifestPaths(manifest);
  const removed = previous ? [...manifestPaths(previous)].filter(path => !paths.has(path)) : [];
  if (manifest.revision !== previous?.revision) output.push({ path: SHARD_MANIFEST, content: json(manifest) });
  const browser = searchBrowserReferences(manifest);
  return { manifest, browser, output, removed };
}

/** Verify byte-for-byte against the canonical source and its catalogue. */
export async function verifySearchShards(read, entries, posts, storage) {
  const plan = await searchShardPlan(entries, posts, undefined, [], storage);
  for (const { path, content } of plan.output) {
    if (await read(path) !== content) shardingError('missing or damaged ' + path);
  }
  return { paths: new Set(plan.output.map(file => file.path)), browser: plan.browser };
}

/** Restore the catalogued order and verify every canonical file before use. */
export async function readCanonicalShards(read, posts, manifest = undefined) {
  manifest ??= JSON.parse(await read(SHARD_MANIFEST));
  checkManifest(manifest);
  if (await manifestRevision(manifest) !== manifest.revision) shardingError('manifest fingerprint differs');
  const byId = new Map();
  for (const ref of references(manifest.canonical)) {
    const content = await read(ref.path);
    if (utf8.encode(content).length !== ref.bytes || await hash(content) !== ref.hash) {
      shardingError('damaged ' + ref.path);
    }
    const rows = JSON.parse(content);
    if (!Array.isArray(rows) || rows.length !== ref.ids.length || rows.some((row, index) => row?.id !== ref.ids[index])) {
      shardingError('shard order or membership differs: ' + ref.path);
    }
    for (const row of rows) byId.set(row.id, row);
  }
  const entries = manifest.order.map(id => byId.get(id));
  canonicalIds(entries, posts);
  return entries;
}
