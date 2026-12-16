/**
 * Edge cache for answers built from D1.
 *
 * A Pages Function's response never lands in Cloudflare's edge cache by itself:
 * the s-maxage on /api/market/* and the market pages did not stop a single D1
 * read. Every view of a market page, every TODAY dashboard and every page's
 * notice check read D1 again (2026-12-16: the free plan's 5M rows-read day was
 * 75% used). This keeps the finished answer in the Cache API of the data
 * center that served it, for a fixed time:
 *
 *   - edgeCachedGet(scope, handler, { ttl }) wraps a GET handler. A 200 answer
 *     is stored; anything else (404, 5xx, a temporary page) is not. A handler
 *     can shorten or lengthen its own entry with the x-edge-cache-ttl header,
 *     which never leaves the server.
 *   - edgeCachedValue(key, ttl, loader) keeps one JSON value, for data that the
 *     middleware puts into a page's first HTML.
 *
 * Freshness. Entries expire after their TTL (5 to 10 minutes for anything that
 * shows the newest session). Every publish or sync endpoint also calls
 * bumpDataVersion(), which moves the key prefix, so the data center that took
 * the publish (the admin's own) shows the new data at once; other data centers
 * catch up within the TTL. Nothing here needs a table, a binding or a
 * Cloudflare setting: without the Cache API (tests, *.pages.dev previews) every
 * call simply goes to the handler or loader, as before.
 */

const CACHE_NAME = 'snowshagal-edge-v1';
const KEY_ORIGIN = 'https://edge-cache.snowshagal.com';
const VERSION_KEY = `${KEY_ORIGIN}/__data-version`;
const ORIGINAL_CACHE_CONTROL = 'x-edge-original-cache-control';

export const EDGE_TTL_HEADER = 'x-edge-cache-ttl';
export const EDGE_STATUS_HEADER = 'x-edge-cache';

/** Seconds, by kind of answer. */
export const EDGE_TTL = Object.freeze({
  // JSON the market dashboard and the homepage strip read.
  api: 300,
  // Market pages that show the newest session (indicators, archive, flows).
  page: 600,
  // A session page more than a week old: its figures no longer change.
  settled: 6 * 60 * 60
});

function cacheAvailable() {
  return typeof caches !== 'undefined' && caches && typeof caches.open === 'function';
}

async function openCache() {
  if (!cacheAvailable()) return null;
  try { return await caches.open(CACHE_NAME); } catch (_) { return null; }
}

async function dataVersion(cache) {
  try {
    const hit = await cache.match(VERSION_KEY);
    const text = hit ? String(await hit.text()).trim() : '';
    return /^[0-9a-z]{1,20}$/.test(text) ? text : '0';
  } catch (_) {
    return '0';
  }
}

/**
 * Moves every key in this data center to a new prefix, so the next read goes
 * to D1. Called after a publish or sync; never throws.
 */
export async function bumpDataVersion() {
  const cache = await openCache();
  if (!cache) return false;
  try {
    await cache.put(VERSION_KEY, new Response(Date.now().toString(36), {
      headers: { 'content-type': 'text/plain', 'cache-control': 'public, max-age=31536000' }
    }));
    return true;
  } catch (_) {
    return false;
  }
}

/** bumpDataVersion() after the response, where the platform allows it. */
export function bumpDataVersionLater(context) {
  const pending = bumpDataVersion();
  if (typeof context?.waitUntil === 'function') context.waitUntil(pending);
  return pending;
}

/** The query string in a fixed order, so ?a=1&b=2 and ?b=2&a=1 share an entry. */
export function normalizedSearch(url) {
  const pairs = [...url.searchParams.entries()].sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0));
  const search = new URLSearchParams(pairs).toString();
  return search ? `?${search}` : '';
}

function keyUrl(version, scope, host, rest) {
  const safeScope = String(scope).replace(/[^a-z0-9-]/gi, '');
  const safeHost = String(host || 'site').replace(/[^a-z0-9.-]/gi, '');
  return `${KEY_ORIGIN}/v/${version}/${safeScope}/${safeHost}${rest.startsWith('/') ? '' : '/'}${rest}`;
}

/** The entry's life in seconds: the handler's own header, else `fallback`. */
export function entryTtl(response, fallback) {
  const raw = response?.headers?.get?.(EDGE_TTL_HEADER);
  if (raw == null || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.min(Math.floor(value), 24 * 60 * 60) : fallback;
}

function withHeaders(response, edit) {
  const headers = new Headers(response.headers);
  edit(headers);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function withoutTtl(response) {
  if (!response?.headers?.has?.(EDGE_TTL_HEADER)) return response;
  return withHeaders(response, headers => headers.delete(EDGE_TTL_HEADER));
}

function strippedRequest(request) {
  if (!request.headers.has('if-none-match') && !request.headers.has('if-modified-since')) return request;
  const headers = new Headers(request.headers);
  headers.delete('if-none-match');
  headers.delete('if-modified-since');
  return new Request(request.url, { method: request.method, headers });
}

function fromStored(stored, request) {
  const original = stored.headers.get(ORIGINAL_CACHE_CONTROL);
  const etag = stored.headers.get('etag');
  const ifNoneMatch = request.headers.get('if-none-match');
  const notModified = Boolean(etag && ifNoneMatch && ifNoneMatch.split(',').map(value => value.trim()).includes(etag));
  const headers = new Headers(stored.headers);
  headers.delete(ORIGINAL_CACHE_CONTROL);
  headers.delete('age');
  if (original) headers.set('cache-control', original); else headers.delete('cache-control');
  headers.set(EDGE_STATUS_HEADER, 'HIT');
  if (notModified) {
    for (const name of ['content-length', 'content-type', 'content-encoding']) headers.delete(name);
    return new Response(null, { status: 304, headers });
  }
  return new Response(stored.body, { status: stored.status, headers });
}

function storable(response, ttl) {
  return response.status === 200 && ttl > 0 && !response.headers.has('set-cookie') && response.body !== null;
}

function later(context, promise) {
  const settled = promise.catch(() => null);
  if (typeof context?.waitUntil === 'function') {
    context.waitUntil(settled);
    return Promise.resolve();
  }
  return settled;
}

/**
 * The handler's answer, from this data center's cache when a fresh copy is
 * there. Only GET is cached; the key is the scope, host, path and sorted query.
 * A conditional request is answered from the stored ETag. The returned
 * response says HIT or MISS in x-edge-cache.
 */
export async function edgeCachedResponse(context, scope, handler, { ttl = EDGE_TTL.api } = {}) {
  const request = context?.request;
  if (!request || request.method !== 'GET') return withoutTtl(await handler(context));
  const cache = await openCache();
  if (!cache) return withoutTtl(await handler(context));

  const url = new URL(request.url);
  const key = keyUrl(await dataVersion(cache), scope, url.host, `${url.pathname}${normalizedSearch(url)}`);
  let stored = null;
  try { stored = await cache.match(key); } catch (_) {}
  if (stored) return fromStored(stored, request);

  const response = await handler({ ...context, request: strippedRequest(request) });
  const life = entryTtl(response, ttl);
  if (!storable(response, life)) return withoutTtl(response);

  const [toClient, toCache] = response.body.tee();
  const original = response.headers.get('cache-control');
  const storedHeaders = new Headers(response.headers);
  storedHeaders.delete(EDGE_TTL_HEADER);
  storedHeaders.set('cache-control', `public, max-age=${life}`);
  if (original) storedHeaders.set(ORIGINAL_CACHE_CONTROL, original);
  await later(context, cache.put(key, new Response(toCache, { status: 200, headers: storedHeaders })));

  const clientHeaders = new Headers(response.headers);
  clientHeaders.delete(EDGE_TTL_HEADER);
  clientHeaders.set(EDGE_STATUS_HEADER, 'MISS');
  const fresh = new Response(toClient, { status: 200, statusText: response.statusText, headers: clientHeaders });
  // The client asked conditionally and the fresh answer matches: say so.
  const etag = clientHeaders.get('etag');
  const ifNoneMatch = request.headers.get('if-none-match');
  if (etag && ifNoneMatch && ifNoneMatch.split(',').map(value => value.trim()).includes(etag)) {
    toClient.cancel().catch(() => {});
    for (const name of ['content-length', 'content-type', 'content-encoding']) clientHeaders.delete(name);
    return new Response(null, { status: 304, headers: clientHeaders });
  }
  return fresh;
}

/** A GET handler wrapped by edgeCachedResponse. */
export function edgeCachedGet(scope, handler, options = {}) {
  return (context) => edgeCachedResponse(context, scope, handler, options);
}

/**
 * One JSON value from this data center's cache, or from `loader` (which is
 * then stored). `keep(value)` says whether a loaded value may be stored; by
 * default anything but null and undefined. `key` must already identify the
 * page, language and query it was built for.
 */
export async function edgeCachedValue(key, ttl, loader, { keep = value => value != null, waitUntil, host = '' } = {}) {
  const cache = await openCache();
  if (!cache) return loader();
  const entry = keyUrl(await dataVersion(cache), 'value', host, String(key));
  try {
    const hit = await cache.match(entry);
    if (hit) return await hit.json();
  } catch (_) {}
  const value = await loader();
  if (ttl > 0 && keep(value)) {
    let body = null;
    try { body = JSON.stringify(value); } catch (_) {}
    if (body !== null && body !== undefined) {
      const put = cache.put(entry, new Response(body, {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${Math.floor(ttl)}` }
      }));
      await later({ waitUntil }, put);
    }
  }
  return value;
}
