/**
 * Large inline images in uploaded reports, served as files.
 *
 * Most uploaded reports carry their pictures as `<img src="data:image/…;base64,…">`.
 * In 2026-11 that was 74% of all report bytes: some files were 0.8–2.8 MB.
 * - On a slow phone the cover alone held the first paint for about 4 s.
 * - A 2.8 MB report took 15 s to parse to its end.
 * - Crawlers that read the start of a page met hundreds of KB of base64 before any text.
 *
 * The report files stay as uploaded; this rewrites them on the way out.
 * - An image whose base64 is at least INLINE_IMAGE_MIN characters (about 110 KB) gets
 *   `src="/report-img/<hash>.<ext>?r=<report path>"`.
 *   - functions/report-img/[file].js finds that image again in the report by its hash.
 *   - It serves the image with a long, immutable cache.
 * - Smaller images stay inline. Measured on Note 13 (2026-11-26), a cover inside a
 *   report of a few hundred KB arrives with the HTML and paints sooner than a
 *   separate request would.
 *
 * Images already extracted by scripts/extract-report-images.mjs skip all of that.
 * - The extracted files live in /report-images/<hash>.<ext> and Pages serves them
 *   as static files, with no Function call (see _routes.json).
 * - /data/report-images.json lists each one with a fingerprint of its base64
 *   (length plus a few sampled slices) and its intrinsic size.
 * - The middleware compares that fingerprint instead of hashing the image, so a
 *   report view costs no SHA-256 and no base64 decoding. An image the list does
 *   not hold (a newly uploaded report) falls back to the hash path below.
 *
 * Hints added to a moved image never override the report's own markup or CSS.
 * - `decoding="async"`.
 * - `fetchpriority="high"` when it is the document's first `<img>` (a cover above the fold).
 * - `loading="lazy"` from the fourth moved image on.
 * - Its intrinsic ratio as `--mrs-ar`, applied by REPORT_IMAGE_STYLE through a
 *   zero-specificity `:where()` rule, so the report's own CSS always wins.
 *   - Setting `aspect-ratio` inline changed image heights in Research NO.10 on phones.
 * - An attribute the image already carries is kept.
 */

export const INLINE_IMAGE_MIN = 150000;
export const REPORT_IMAGE_PREFIX = '/report-img/';
export const REPORT_IMAGE_FILE_PREFIX = '/report-images/';
export const REPORT_IMAGE_MANIFEST_PATH = '/data/report-images.json';
export const REPORT_IMAGE_STYLE = '<style id="mrs-img-ratio">:where(img[style*="--mrs-ar"]){aspect-ratio:var(--mrs-ar)}</style>';
const LAZY_FROM = 3;
const HASH_HEX = 16;
const imageEncoder = new TextEncoder();

export const IMAGE_TYPES = Object.freeze({ 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif' });
export const IMAGE_MIME = Object.freeze(Object.fromEntries(Object.entries(IMAGE_TYPES).map(([mime, ext]) => [ext, mime])));

const DATA_URI = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/i;
const DATA_URI_HEAD = /^data:(image\/[a-z]+);base64,/i;
const PRINT_SLICE = 24;
// One <img …> start tag whose src is a base64 image, in a raw HTML string.
const IMG_WITH_DATA = /<img\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const SRC_ATTR = /(\s)src\s*=\s*(["'])(data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+)\2/i;

/** The mime type and base64 payload of a data URI this module would move, or null. */
export function movableImage(src) {
  const value = String(src || '');
  if (value.length < INLINE_IMAGE_MIN) return null;
  const match = DATA_URI.exec(value);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  if (!IMAGE_TYPES[mime] || match[2].length < INLINE_IMAGE_MIN) return null;
  return { mime, base64: match[2], ext: IMAGE_TYPES[mime] };
}

/** A stable, URL-safe hash of the base64 text (SHA-256, first HASH_HEX hex digits). */
export async function imageHash(base64) {
  const digest = await crypto.subtle.digest('SHA-256', imageEncoder.encode(base64));
  return [...new Uint8Array(digest, 0, HASH_HEX / 2)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** The served address of a moved image. `reportPath` is the report's URL path. */
export function reportImageUrl(hash, ext, reportPath) {
  return `${REPORT_IMAGE_PREFIX}${hash}.${ext}?r=${encodeURIComponent(reportPath)}`;
}

/** The served address of an image extracted to a static file. */
export function staticImageUrl(hash, ext) {
  return `${REPORT_IMAGE_FILE_PREFIX}${hash}.${ext}`;
}

/**
 * A cheap fingerprint of a base64 image: its length and four slices (start,
 * one third, two thirds, end). Two different images agreeing on all of these
 * is not a practical concern; the fingerprint only selects among images the
 * extraction script already hashed, and a miss falls back to hashing.
 * `text` may be the whole data URI: only the part after `start` is read.
 */
export function imageFingerprint(text, start = 0) {
  const value = String(text || '');
  const length = value.length - start;
  if (length < PRINT_SLICE * 4) return '';
  const at = offset => value.slice(start + offset, start + offset + PRINT_SLICE);
  const third = Math.floor(length / 3);
  return `${length}:${at(0)}:${at(third)}:${at(2 * third)}:${value.slice(value.length - PRINT_SLICE)}`;
}

/**
 * The listed image for a data URI, without decoding or hashing it, or null.
 * Only the data URI's prefix and length are checked; the fingerprint does the rest.
 */
export function listedImage(src, manifest) {
  if (!manifest?.byPrint?.size) return null;
  const value = String(src || '');
  if (value.length < INLINE_IMAGE_MIN) return null;
  const head = DATA_URI_HEAD.exec(value.slice(0, 40));
  if (!head) return null;
  const mime = head[1].toLowerCase();
  const entry = manifest.byPrint.get(imageFingerprint(value, head[0].length));
  return entry && IMAGE_TYPES[mime] === entry.ext ? entry : null;
}

/** The parsed manifest: { byPrint: Map<fingerprint, entry>, byHash: Map<hash, entry> }. */
export function parseReportImageManifest(data) {
  const images = Array.isArray(data?.images) ? data.images : [];
  const byPrint = new Map();
  const byHash = new Map();
  for (const item of images) {
    if (!item || !/^[0-9a-f]{16}$/.test(String(item.hash)) || !IMAGE_MIME[item.ext] || typeof item.print !== 'string' || !item.print) continue;
    const entry = { hash: item.hash, ext: item.ext, w: Number(item.w) || 0, h: Number(item.h) || 0 };
    byPrint.set(item.print, entry);
    byHash.set(item.hash, entry);
  }
  return { byPrint, byHash };
}

const loadedManifests = new WeakMap();

/**
 * /data/report-images.json for this deployment, read once per isolate and
 * deployment (keyed by the ASSETS binding, as loadPosts does). Null when it
 * cannot be read: callers then use the hash path.
 */
export async function loadReportImageManifest(request, env) {
  const assets = env?.ASSETS;
  if (!assets?.fetch) return null;
  if (loadedManifests.has(assets)) return loadedManifests.get(assets);
  try {
    const response = await assets.fetch(new Request(new URL(REPORT_IMAGE_MANIFEST_PATH, request.url), { headers: { accept: 'application/json' } }));
    // A deployment without the file keeps answering 404: remember that too.
    const manifest = response.ok ? parseReportImageManifest(await response.json()) : null;
    if (response.ok || response.status === 404) loadedManifests.set(assets, manifest);
    return manifest;
  } catch (_) {
    // A failed read is not remembered: the next request tries again.
    return null;
  }
}

function decodeHead(base64, chars) {
  const text = base64.slice(0, chars - (chars % 4));
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Intrinsic { w, h } from the first bytes of a PNG, WebP or JPEG; null when unknown. */
export function imageSize(base64, mime) {
  try {
    const bytes = decodeHead(base64, mime === 'image/jpeg' ? 96000 : 64);
    const view = new DataView(bytes.buffer);
    if (mime === 'image/png') return { w: view.getUint32(16), h: view.getUint32(20) };
    if (mime === 'image/webp') {
      const kind = String.fromCharCode(...bytes.slice(12, 16));
      const u24 = at => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
      if (kind === 'VP8X') return { w: 1 + u24(24), h: 1 + u24(27) };
      if (kind === 'VP8 ') return { w: view.getUint16(26, true) & 0x3fff, h: view.getUint16(28, true) & 0x3fff };
      if (kind === 'VP8L') { const b = view.getUint32(21, true); return { w: (b & 0x3fff) + 1, h: ((b >>> 14) & 0x3fff) + 1 }; }
      return null;
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) return null;
        const marker = bytes[i + 1];
        const length = view.getUint16(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { h: view.getUint16(i + 5), w: view.getUint16(i + 7) };
        i += 2 + length;
      }
    }
  } catch (_) {}
  return null;
}

/**
 * The attributes to add to a moved image, given which moved image it is
 * (`index`, from 0), whether it is the document's first <img>, and the
 * attributes it already has (lower-cased names).
 */
export function imageHints({ index, first, has, size, style }) {
  const add = {};
  if (!has.has('decoding')) add.decoding = 'async';
  if (first && !has.has('fetchpriority') && !has.has('loading')) add.fetchpriority = 'high';
  if (index >= LAZY_FROM && !has.has('loading')) add.loading = 'lazy';
  if (size?.w > 0 && size?.h > 0) {
    const ratio = `--mrs-ar:${size.w}/${size.h}`;
    const current = String(style || '').trim();
    add.style = current ? `${current.replace(/;?\s*$/, ';')}${ratio}` : ratio;
  }
  return add;
}

function escapeAttribute(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function attributeNames(source) {
  const names = new Set();
  for (const match of String(source).matchAll(/([^\s=/"'>]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/g)) names.add(match[1].toLowerCase());
  return names;
}

/**
 * The string-path rewrite (Node and tests, where HTMLRewriter does not exist):
 * every movable image in `html` gets its file address and hints, in document order.
 */
export async function rewriteInlineImages(html, reportPath, manifest = null) {
  const text = String(html || '');
  const firstImg = text.search(/<img\b/i);
  const edits = [];
  let moved = 0;
  for (const match of text.matchAll(IMG_WITH_DATA)) {
    const source = match[1];
    const src = SRC_ATTR.exec(source);
    if (!src) continue;
    const resolved = await resolveImage(src[3], reportPath, manifest);
    if (!resolved) continue;
    const styleMatch = /(\s)style\s*=\s*(["'])([\s\S]*?)\2/i.exec(source);
    const hints = imageHints({
      index: moved,
      first: match.index === firstImg,
      has: attributeNames(source.replace(src[0], ' ')),
      size: resolved.size,
      style: styleMatch ? styleMatch[3] : ''
    });
    moved += 1;
    let next = source.replace(src[0], `${src[1]}src="${escapeAttribute(resolved.url)}"`);
    if (hints.style && styleMatch) next = next.replace(styleMatch[0], `${styleMatch[1]}style="${escapeAttribute(hints.style)}"`);
    const extra = Object.entries(hints).filter(([name]) => !(name === 'style' && styleMatch)).map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join('');
    edits.push({ start: match.index, end: match.index + match[0].length, tag: `<img${next}${extra}>` });
  }
  if (!edits.length) return text;
  let out = '';
  let at = 0;
  for (const edit of edits) {
    out += text.slice(at, edit.start) + edit.tag;
    at = edit.end;
  }
  return out + text.slice(at);
}

/**
 * The HTMLRewriter handler doing the same, for `.on('img', handler)`. One
 * handler per response: it counts images in document order.
 */
export function inlineImageHandler(reportPath, manifest = null) {
  let seen = 0;
  let moved = 0;
  return {
    element(element) {
      const first = seen === 0;
      seen += 1;
      const src = element.getAttribute('src');
      const listed = listedImage(src, manifest);
      const image = listed ? null : movableImage(src);
      if (!listed && !image) return;
      const has = new Set();
      for (const [name] of element.attributes) has.add(String(name).toLowerCase());
      has.delete('src');
      const size = listed ? listedSize(listed) : imageSize(image.base64, image.mime);
      const hints = imageHints({ index: moved, first, has, size, style: element.getAttribute('style') || '' });
      moved += 1;
      const apply = url => {
        element.setAttribute('src', url);
        for (const [name, value] of Object.entries(hints)) element.setAttribute(name, value);
      };
      // An extracted image needs no hashing: no promise, no extra CPU.
      if (listed) return apply(staticImageUrl(listed.hash, listed.ext));
      return imageHash(image.base64).then(hash => apply(reportImageUrl(hash, image.ext, reportPath)));
    }
  };
}

function listedSize(entry) {
  return entry.w > 0 && entry.h > 0 ? { w: entry.w, h: entry.h } : null;
}

/**
 * The address and intrinsic size for a data URI the string path would move:
 * the static file when the manifest lists it, otherwise the hashed address.
 */
async function resolveImage(src, reportPath, manifest) {
  const listed = listedImage(src, manifest);
  if (listed) return { url: staticImageUrl(listed.hash, listed.ext), size: listedSize(listed) };
  const image = movableImage(src);
  if (!image) return null;
  return { url: reportImageUrl(await imageHash(image.base64), image.ext, reportPath), size: imageSize(image.base64, image.mime) };
}

/** The bytes of the moved image with `hash` in `html`, as { mime, bytes }, or null. */
export async function findReportImage(html, hash) {
  for (const match of String(html || '').matchAll(IMG_WITH_DATA)) {
    const src = SRC_ATTR.exec(match[1]);
    const image = src ? movableImage(src[3]) : null;
    if (!image || (await imageHash(image.base64)) !== hash) continue;
    const binary = atob(image.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return { mime: image.mime, bytes };
  }
  return null;
}
