import {
  FAVICON_TAGS,
  CATEGORY_SLUGS,
  categoryAlternateTags,
  categoryHasPosts,
  categoryLandingFromPath,
  landingIncludes,
  categoryFeaturedCards,
  categoryArchiveLinks,
  categoryReportLinks,
  escapeHtml,
  findPostByPath,
  findTranslationCounterpart,
  homepageReportLinks,
  loadPosts,
  loadTags,
  postLanguage,
  normalizeSitePath,
  reportSeoTags,
  reportReadingNavigation,
  reportSiteUrl,
  siteFooter,
  footerCss,
  serializeTagRegistryBootstrap
} from './_seo.js';
import {
  ADMIN_CSP,
  HOST_CLASS,
  adminHostRouteDecision,
  apexAdminRouteDecision,
  classifyHost,
  isAdminHost,
  isHumanAdminHost,
  isAdminUiPath
} from './_host-policy.js';
import { feedDiscoveryTag } from './_feed.js';
import { loadReportFacts } from './_report-facts.js';
import { applyInitialHtmlToRewriter, applyInitialHtmlToString, buildInitialHtml, initialHtmlPage } from './_initial-html.js';
import { EDGE_TTL, bumpDataVersionLater, edgeCachedValue, normalizedSearch } from './_edge-cache.js';
import { buildHomeInitial } from './_home-initial.js';
import { temporaryDataPage } from './_temporary-page.js';
import { getSession, validateSafeNextUrl } from './_auth.js';
import { ga4Tag, appendGa4ToHtml, applyGa4ToRewriter } from './_ga4.js';
import { REPORT_IMAGE_STYLE, inlineImageHandler, loadReportImageManifest, rewriteInlineImages } from './_report-images.js';
import { RENAMED_REPORTS } from './_report-link-targets.js';
import { applyReportLinksToRewriter, rewriteReportLinks } from './_report-links.js';
import { completeReportResponse } from './_complete-report.js';
import { REPORT_DOCUMENT_END } from './_report-document.js';

function policyResponse(status, error) {
  return new Response(JSON.stringify({ ok: false, error }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store, max-age=0',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex, nofollow'
    }
  });
}

function withAdminHeaders(response, { html = false } = {}) {
  const headers = new Headers(response.headers);
  headers.set('cache-control', 'private, no-store, max-age=0');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('x-robots-tag', 'noindex, nofollow');
  if (html) headers.set('content-security-policy', ADMIN_CSP);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function replaceElementContentsById(body, id, markup) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(<[^>]+id=["']${escaped}["'][^>]*>)[\\s\\S]*?(<\\/[^>]+>)`, 'i');
  // Post text can contain dollar amounts such as "$1tn". A replacement
  // string interprets those as capture references instead of literal text.
  return body.replace(pattern, (_, open, close) => `${open}${markup}${close}`);
}

/**
 * Inserts markup before the first closing </head> or </body>. A callback, not
 * a replacement string: post titles, notices and tags in the markup may hold
 * "$&", "$'", "$`" or "$$", which a string would expand into the matched tag,
 * the rest of the page or a single "$".
 */
function insertBeforeClosingTag(body, tag, markup) {
  return body.replace(new RegExp(`</${tag}>`, 'i'), (close) => `${markup}${close}`);
}

/** Inserts markup right after the first <tag …> start tag, whatever its attributes. */
function insertAfterOpeningTag(body, tag, markup) {
  return body.replace(new RegExp(`<${tag}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'i'), (open) => `${open}${markup}`);
}

/**
 * The space under the report top bar, in the first HTML. report-shell.js
 * used to insert it when it ran at the end of the body, so a visitor without
 * the script cached saw the report paint and then drop 52 px: the layout shift
 * Web Analytics recorded on report pages. The shell now reuses this node.
 * Keep the heights equal to HEAD_H in assets/report-shell.js: the 52 px bar
 * and, on Korean reports, the 40 px line that introduces the site.
 */
export const REPORT_HEAD_HEIGHT = Object.freeze({ ko: 92, en: 52 });

export function reportNavSpacer(lang) {
  const height = `${REPORT_HEAD_HEIGHT[lang === 'en' ? 'en' : 'ko']}px`;
  return `<div id="mrs-nav-spacer" aria-hidden="true" style="display:block!important;width:100%!important;height:${height}!important;min-height:${height}!important;max-height:${height}!important;margin:0!important;padding:0!important;border:0!important;flex:0 0 ${height}!important"></div>`;
}


/**
 * Attributes of one start tag's source (everything between the tag name and
 * `>`), as the HTML parser sees them: names lower-cased, values unquoted
 * (double, single or none), a bare attribute as ''. Values keep their case,
 * as the HTMLRewriter attribute selectors compare them.
 */
export function tagAttributes(source) {
  const attrs = {};
  for (const match of String(source).matchAll(/([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = match[1].toLowerCase();
    if (!(name in attrs)) attrs[name] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return attrs;
}

/** `rel` as the whitespace-separated token list `[rel~="…"]` matches against. */
export function relTokens(attrs) {
  return String(attrs.rel ?? '').split(/\s+/).filter(Boolean);
}

/**
 * Drops every <name …> start tag whose attributes satisfy `predicate`,
 * whatever the attribute order or quoting — the string-path counterpart of
 * removing the elements an HTMLRewriter selector matches (used for the void
 * <meta> and <link> elements).
 */
export function removeTags(body, name, predicate) {
  const pattern = new RegExp(`<${name}\\b((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi');
  return body.replace(pattern, (whole, source) => (predicate(tagAttributes(source)) ? '' : whole));
}

/**
 * Google Fonts stylesheets in uploaded reports load without holding back the
 * first paint. 86 reports link Korean families (Noto Serif KR, Nanum Myeongjo,
 * IBM Plex Sans KR …) whose css2 response is ~90 KB gzipped (~420 KB, 670
 * @font-face rules): on a slow 4G phone it took about a second to arrive, and
 * the page stayed blank until then. The text already starts in the fallback
 * font (the URLs ask for display=swap) and swaps when the font files land, so
 * painting before the stylesheet arrives changes when the page appears, not
 * how it ends up. The link becomes a high-priority preload that turns itself
 * into the stylesheet on load, with a <noscript> copy for readers without
 * JavaScript. A link that already names a media query is left as it is.
 */
const GOOGLE_FONTS_CSS = /^https:\/\/fonts\.googleapis\.com\/css2?\?/i;
export const FONT_CSS_ONLOAD = "this.onload=null;this.rel='stylesheet'";

export function isGoogleFontsStylesheet(attrs) {
  const href = String(attrs.href ?? '');
  return relTokens(attrs).some(token => token.toLowerCase() === 'stylesheet')
    && GOOGLE_FONTS_CSS.test(href)
    && !/["<>]/.test(href)
    && !('media' in attrs)
    && !('disabled' in attrs);
}

/** The string-path markup for one deferred font stylesheet; `href` is the attribute's source text. */
export function deferredFontStylesheet(href) {
  return `<link rel="preload" as="style" href="${href}" onload="${FONT_CSS_ONLOAD}"><noscript><link rel="stylesheet" href="${href}"></noscript>`;
}

/** Replaces each <link …> start tag that loads Google Fonts CSS with its deferred form. */
export function deferFontStylesheets(body) {
  const pattern = /<link\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  return body.replace(pattern, (whole, source) => {
    const attrs = tagAttributes(source);
    return isGoogleFontsStylesheet(attrs) ? deferredFontStylesheet(attrs.href) : whole;
  });
}

const fontStylesheetHandler = {
  element(element) {
    const attrs = {};
    for (const [name, value] of element.attributes) attrs[String(name).toLowerCase()] = value;
    if (!isGoogleFontsStylesheet(attrs)) return;
    element.setAttribute('rel', 'preload');
    element.setAttribute('as', 'style');
    element.setAttribute('onload', FONT_CSS_ONLOAD);
    element.after(`<noscript><link rel="stylesheet" href="${attrs.href}"></noscript>`, { html: true });
  }
};

const REPORT_HEAD_META = {
  'report-seo-title': 'seoTitle',
  'report-seo-description': 'seoDescription',
  'description': 'description',
  'report-summary': 'summary',
  'report-takeaway': 'takeaway'
};

/**
 * The string-path equivalent of the HTMLRewriter meta readers: the first
 * report-seo-title, report-seo-description, description, report-summary and
 * report-takeaway content in the uploaded file, whatever the attribute order.
 * Entities are decoded as an HTML parser (and HTMLRewriter's getAttribute)
 * would leave them.
 */
export function reportHeadMeta(body) {
  const found = {};
  const pattern = /<meta\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  for (const match of String(body || '').matchAll(pattern)) {
    const attrs = tagAttributes(match[1]);
    const key = REPORT_HEAD_META[String(attrs.name || '').toLowerCase()];
    if (key && !(key in found)) found[key] = decodeHtmlEntities(String(attrs.content ?? ''));
  }
  return found;
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/**
 * The string-path equivalent of HTMLRewriter's setAttribute('lang') on <html>:
 * replaces a double-, single- or un-quoted lang on the first <html> tag, or
 * adds one when there is none. xml:lang and other attributes are left alone.
 */
export function setHtmlLang(body, lang) {
  return body.replace(/<html\b((?:[^>"']|"[^"]*"|'[^']*')*)>/i, (whole, attributes) => {
    const existing = /(\s)lang\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+)/i;
    const next = existing.test(attributes)
      ? attributes.replace(existing, `$1lang="${lang}"`)
      : ` lang="${lang}"${attributes}`;
    return `<html${next}>`;
  });
}

function replaceCategoryAlternates(body, markup) {
  const withoutAlternates = body.replace(/<link\b(?=[^>]*\brel=["']alternate["'])(?=[^>]*\bhreflang=["'][^"']+["'])[^>]*>/gi, '');
  return markup ? insertBeforeClosingTag(withoutAlternates, 'head', markup) : withoutAlternates;
}

// Repository files that ship with the Pages output but are not part of the
// site: operating docs, tooling, tests, CI config and database schema. They
// answer like any missing page. /contracts/ stays public: the market API reads
// its JSON schema from there.
const REPO_INTERNAL_PATH = /^\/(?:(?:docs|scripts|tests|\.github|db|migrations)(?:\/|$)|(?:AGENTS|README)\.md$|\.gitignore$)/i;

export function isRepoInternalPath(pathname) {
  let path = pathname;
  try { path = decodeURIComponent(pathname); } catch (_) {}
  return REPO_INTERNAL_PATH.test(path);
}

// The site's own 404 page, with its 404 status; a plain 404 when the asset
// binding is unavailable.
async function notFoundResponse(context, url) {
  const headers = { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'public, max-age=300' };
  try {
    const page = await context.env?.ASSETS?.fetch(new Request(new URL('/__not-found__', url)));
    if (page && page.status === 404) {
      const merged = new Headers(page.headers);
      for (const [name, value] of Object.entries(headers)) merged.set(name, value);
      return new Response(page.body, { status: 404, headers: merged });
    }
  } catch (_) {}
  return new Response('Not Found', { status: 404, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
}

const LEGACY_REPORT_HTML = /^\/reports\/.+\.html$/i;

// /reports/<path>.html → 301 /reports/<path>(?query). Pages answers an existing
// report's .html with its own 308 and a missing one with 404; only that 308 (or a
// file served directly with 200) is upgraded, so missing reports keep their direct
// 404 and any other redirect keeps its own status and Location. url.pathname is
// already percent-encoded, so Hangul paths are not encoded twice.
export function legacyReportHtmlRedirect(request, url, response) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (!LEGACY_REPORT_HTML.test(url.pathname)) return null;
  if (!(response.ok || response.status === 308)) return null;
  return new Response(null, {
    status: 301,
    headers: {
      location: `${url.origin}${url.pathname.replace(/\.html$/i, '')}${url.search}`,
      'cache-control': 'public, max-age=3600'
    }
  });
}

export { RENAMED_REPORTS };

export function renamedReportRedirect(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (!url.pathname.startsWith('/reports/')) return null;
  let path;
  try { path = decodeURIComponent(url.pathname); } catch (_) { return null; }
  const target = RENAMED_REPORTS[path.normalize('NFC').replace(/\.html$/i, '')];
  if (!target) return null;
  return new Response(null, {
    status: 301,
    headers: { location: `${url.origin}${target}${url.search}`, 'cache-control': 'public, max-age=3600' }
  });
}

// Writes that change what the cached market pages, APIs and first HTML show.
// Comments, engagement and sign-in do not, and must not empty the cache.
const DATA_WRITE_PATH = /^\/api\/(?:market|admin|disclosures|calendar)\//;

export function changesCachedData(request, url, response) {
  return !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    && DATA_WRITE_PATH.test(url.pathname)
    && Boolean(response?.ok);
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const hostClass = classifyHost(url);
  const isProduction = hostClass === HOST_CLASS.PUBLIC_PRODUCTION;
  if (isAdminHost(url) && url.pathname === '/robots.txt' && ['GET', 'HEAD'].includes(context.request.method)) {
    return withAdminHeaders(new Response(context.request.method === 'HEAD' ? null : 'User-agent: *\nDisallow: /\n', {
      headers: { 'content-type': 'text/plain; charset=utf-8' }
    }));
  }
  const adminDecision = adminHostRouteDecision(context.request);
  if (adminDecision.action === 'deny') return policyResponse(adminDecision.status, 'ADMIN_HOST_PATH_BLOCKED');
  const apexDecision = apexAdminRouteDecision(context.request);
  if (apexDecision.action === 'deny') return policyResponse(apexDecision.status, 'APEX_ADMIN_BLOCKED');
  if (apexDecision.action === 'redirect') {
    return withAdminHeaders(new Response(null, {
      status: apexDecision.status,
      headers: { location: apexDecision.location }
    }));
  }

  if (isRepoInternalPath(url.pathname)) return notFoundResponse(context, url);
  const renamed = renamedReportRedirect(context.request, url);
  if (renamed) return renamed;

  if (isHumanAdminHost(url) && isAdminUiPath(url.pathname)) {
    const isLoginPath = url.pathname === '/admin/login' || url.pathname === '/admin/login/';
    const session = await getSession(context.request, context.env);
    const isAdmin = Boolean(session?.authenticated && session?.user?.role === 'admin');

    if (isLoginPath) {
      if (isAdmin) {
        const nextTarget = validateSafeNextUrl(url.searchParams.get('next'));
        return withAdminHeaders(new Response(null, { status: 302, headers: { location: nextTarget } }));
      }
    } else {
      if (!isAdmin) {
        const nextParam = url.pathname + url.search;
        const loginUrl = `/admin/login/?next=${encodeURIComponent(nextParam)}`;
        return withAdminHeaders(new Response(null, { status: 302, headers: { location: loginUrl } }));
      }
    }
  }

  let response = await context.next();
  // A publish or sync changed the data behind the cached pages and APIs:
  // this data center reads D1 again from now on (_edge-cache.js).
  if (changesCachedData(context.request, url, response)) bumpDataVersionLater(context);

  const legacyReportRedirect = legacyReportHtmlRedirect(context.request, url, response);
  if (legacyReportRedirect) return legacyReportRedirect;

  if (isAdminHost(url)) {
    const contentType = response.headers.get('content-type') || '';
    response = withAdminHeaders(response, {
      html: isAdminUiPath(url.pathname) && contentType.includes('text/html')
    });
  }

  if (!isProduction && !isAdminHost(url)) {
    const headers = new Headers(response.headers);
    headers.set('x-robots-tag', 'noindex, nofollow');
    response = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }

  // Preserve Pages redirects and real error responses. In particular, a missing
  // report must keep the root 404 page/status instead of receiving report UI.
  if (!response.ok || response.status === 206 || context.request.method === 'HEAD') return response;

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) return response;
  if (/^\/(?:en\/)?tools(?:\/?|\/(?:index(?:\.html)?|(?:krw-usd-return|asian-currency-comparison)(?:\/|\/index(?:\.html)?|\.html)?))$/.test(url.pathname)) {
    // Shared assumptions live in location.hash. Keep this document free of
    // analytics injectors (including edge-inserted third-party scripts).
    const headers = new Headers(response.headers);
    const connect = url.pathname.includes('/asian-currency-comparison') ? "'self'" : "'none'";
    headers.set('Content-Security-Policy', `default-src 'self'; script-src 'self'; connect-src ${connect}; base-uri 'none'; form-action 'none'; object-src 'none'`);
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  const ga4 = ga4Tag(url);
  const engagement = isProduction && !/^\/(?:admin|api|cdn-cgi)(?:\/|$)/i.test(url.pathname)
    ? '<script src="/assets/engagement.js?v=718497ebd6" defer></script>'
    : '';

  if (!url.pathname.startsWith('/reports/')) {
    const homeLang = url.pathname === '/' ? 'ko' : (/^\/en\/?$/.test(url.pathname) ? 'en' : '');
    const landing = categoryLandingFromPath(url.pathname);
    let posts = null;
    let tags = null;
    if ((homeLang || landing) && context.env?.ASSETS?.fetch) {
      const [postsRes, tagsRes] = await Promise.allSettled([
        loadPosts(context.request, context.env, { memoizeAssets: true }),
        loadTags(context.request, context.env)
      ]);
      if (postsRes.status === 'fulfilled') posts = postsRes.value;
      else {
        try { posts = await loadPosts(context.request, context.env, { memoizeAssets: true }); } catch (_) {}
      }
      if (tagsRes.status === 'fulfilled') tags = tagsRes.value;
    }

    // Serve the core market figures or filings in the first response. The
    // calendar can still show its exchange schedule when its events are down.
    // The same first-HTML data for every reader of this path and query: kept at
    // the edge for a few minutes (_edge-cache.js), never when it failed.
    const initial = initialHtmlPage(url.pathname)
      ? await edgeCachedValue(`initial${url.pathname}${normalizedSearch(url)}`, EDGE_TTL.api, () => buildInitialHtml(url, context.env), {
        keep: value => Boolean(value) && !value.unavailable,
        waitUntil: typeof context.waitUntil === 'function' ? context.waitUntil.bind(context) : undefined,
        host: url.host
      })
      : null;
    if (initial?.unavailable) {
      const retry = temporaryDataPage(initial.unavailable.page, initial.unavailable.lang);
      if (!isProduction) retry.headers.set('x-robots-tag', 'noindex, nofollow');
      return retry;
    }
    // / and /en/: the editorial edition, active notice and market strip, from
    // the same handlers the page script calls, plus a bootstrap so the script
    // does not request them again. Null on any failure: the shell is served as
    // before and the script fetches everything itself.
    const home = homeLang ? await buildHomeInitial(url, context.env, posts) : null;

    const landingAlternates = posts && landing ? categoryAlternateTags(posts, landing.type) : '';
    if (isProduction && posts && landing && !categoryHasPosts(posts, landing.type, landing.lang)) {
      const headers = new Headers(response.headers);
      headers.set('x-robots-tag', 'noindex, follow');
      response = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    }

    if (!ga4 && !engagement && !posts && !initial && !home) return response;
    if (typeof HTMLRewriter === 'undefined') {
      let body = await response.text();
      if (posts && homeLang) {
        body = replaceElementContentsById(body, 'report-list', homepageReportLinks(posts, homeLang, 20, tags));
      }
      if (posts && landing) {
        const categoryPosts = (Array.isArray(posts) ? posts : [])
          .filter((p) => postLanguage(p) === landing.lang && landingIncludes(landing.type, p) && normalizeSitePath(p?.href));
        body = replaceElementContentsById(body, 'category-featured-cards', categoryFeaturedCards(posts, landing.type, landing.lang, tags));
        body = replaceElementContentsById(body, 'category-report-list', categoryArchiveLinks(posts, landing.type, landing.lang, tags));
        if (landing.type === 'basics') {
          body = replaceElementContentsById(body, 'category-data-guide-list', globalThis.HOME_EDITORIAL.renderGuides(posts, landing.lang));
        }
        if (categoryPosts.length <= 2) {
          body = body.replace(/(<section\b[^>]*\bid=["']category-archive-section["'][^>]*)/i, '$1 hidden');
        }
        if (categoryPosts.length === 0) {
          body = body.replace(/(<section\b[^>]*\bid=["']category-featured-section["'][^>]*)/i, '$1 hidden');
        }
        body = replaceCategoryAlternates(body, landingAlternates);
      }
      if (initial) {
        try { body = applyInitialHtmlToString(body, initial); } catch (error) { console.error('initial html apply failed', error); }
      }
      if (home) {
        try {
          body = applyInitialHtmlToString(body, home);
          if (home.head) body = insertBeforeClosingTag(body, 'head', home.head);
        } catch (error) { console.error('home initial html apply failed', error); }
      }
      if (engagement) body = insertBeforeClosingTag(body, 'body', engagement);
      body = appendGa4ToHtml(body, ga4);
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    }

    let rewriter = applyGa4ToRewriter(new HTMLRewriter(), ga4);
    if (posts && homeLang) {
      const archive = homepageReportLinks(posts, homeLang, 20, tags);
      rewriter = rewriter
        .on('#report-list', { element(element) { element.setInnerContent(archive, { html: true }); } });
    }
    if (posts && landing) {
      const categoryPosts = (Array.isArray(posts) ? posts : [])
        .filter((p) => postLanguage(p) === landing.lang && landingIncludes(landing.type, p) && normalizeSitePath(p?.href));
      const featuredCards = categoryFeaturedCards(posts, landing.type, landing.lang, tags);
      const archiveLinks = categoryArchiveLinks(posts, landing.type, landing.lang, tags);
      rewriter = rewriter
        .on('#category-featured-cards', {
          element(element) { element.setInnerContent(featuredCards, { html: true }); }
        })
        .on('#category-report-list', {
          element(element) { element.setInnerContent(archiveLinks, { html: true }); }
        })
        .on('link[rel="alternate"][hreflang]', { element(element) { element.remove(); } })
        .on('head', { element(element) { if (landingAlternates) element.append(landingAlternates, { html: true }); } });
      if (landing.type === 'basics') {
        const guides = globalThis.HOME_EDITORIAL.renderGuides(posts, landing.lang);
        rewriter = rewriter.on('#category-data-guide-list', {
          element(element) { element.setInnerContent(guides, { html: true }); }
        });
      }
      if (categoryPosts.length <= 2) {
        rewriter = rewriter.on('#category-archive-section', {
          element(element) { element.setAttribute('hidden', ''); }
        });
      }
      if (categoryPosts.length === 0) {
        rewriter = rewriter.on('#category-featured-section', {
          element(element) { element.setAttribute('hidden', ''); }
        });
      }
    }
    if (initial) rewriter = applyInitialHtmlToRewriter(rewriter, initial);
    if (home) {
      rewriter = applyInitialHtmlToRewriter(rewriter, home);
      if (home.head) rewriter = rewriter.on('head', { element(element) { element.append(home.head, { html: true }); } });
    }
    if (engagement) {
      rewriter = rewriter.on('body', { element(element) { element.append(engagement, { html: true }); } });
    }
    return rewriter.transform(response);
  }

  let decodedPath = url.pathname;
  try { decodedPath = decodeURIComponent(url.pathname); } catch (_) {}

  let active = '';
  // The page language is the matched post's own `lang`; the URL only decides
  // when no post matches. Uploaded files keep whatever <html lang> they were
  // written with, so the final <html lang> is set from this value too.
  let lang = /^\/reports\/en\//i.test(url.pathname) ? 'en' : 'ko';
  if (/시장\s*입문|시장\s*공부|경제\s*공부|주식\s*공부|market[\s_-]*basics|investing[\s_-]*basics|explainer/i.test(decodedPath)) active = 'basics';
  else if (/주식리포트|데일리|daily/i.test(decodedPath)) active = 'daily';
  else if (/위클리|weekly/i.test(decodedPath)) active = 'weekly';
  else if (/비정기|소버린|research/i.test(decodedPath)) active = 'research';
  else if (/투자\s*노트|끄적|note/i.test(decodedPath)) active = 'note';
  // Builds the report's head tags once the uploaded file's own head metas
  // (REPORT_HEAD_META) are known. Replace the original SEO only when we can
  // render a verified replacement.
  let seoFor = null;
  let readingNavigation = '';
  let reportTranslationHref = '';
  let reportLinks = null;
  let tags = null;
  try {
    const [postsRes, tagsRes] = await Promise.allSettled([
      loadPosts(context.request, context.env, { memoizeAssets: true }),
      loadTags(context.request, context.env)
    ]);
    if (tagsRes.status === 'fulfilled' && tagsRes.value) {
      tags = tagsRes.value;
    }
    if (postsRes.status === 'fulfilled') {
      const posts = postsRes.value;
      const post = findPostByPath(posts, url.pathname);
      if (post) {
        lang = postLanguage(post);
        reportLinks = { posts, post };
        // The published Market Close for the report's date supplies the
        // numbers the <title> and description quote; without one they fall
        // back to dated wording with no numbers.
        const facts = await loadReportFacts(context.env, post);
        const counterpart = findTranslationCounterpart(posts, post);
        const options = { facts, tagRegistry: tags, counterpart };
        seoFor = (reportMeta) => reportSeoTags(posts, post, { ...options, reportMeta });
        // A Daily links to its session's market page when that record is published.
        readingNavigation = reportReadingNavigation(posts, post, { marketDate: facts?.kind === 'daily' ? facts.marketDate : '' });
        if (counterpart?.href) reportTranslationHref = new URL(reportSiteUrl(counterpart.href)).pathname;
      }
    }
  } catch (_) {}

  const tagBootstrap = serializeTagRegistryBootstrap(tags);
  const translationAttr = reportLinks ? ` data-translation-href="${escapeHtml(reportTranslationHref)}"` : '';
  const shell = `${tagBootstrap}<script src="/assets/locale.js?v=c0b2e95cc5"></script><script src="/assets/report-shell.js?v=0979bccf10" data-category="${active}" data-lang="${lang}" data-search-script="/assets/site.js?v=70835e934c"${translationAttr}></script>${engagement}`;
  const footerStyle = `<style id="site-footer-css">${footerCss()}</style>`;
  const footerMarkup = siteFooter(lang, { reportTranslationHref });
  // One feed link per page, for the page's own language. Any Atom link the
  // uploaded report happened to carry is dropped first, so there is exactly one.
  const feedLink = feedDiscoveryTag(lang);

  const safeOriginalCanonical = (href) => {
    try { return new URL(href).href === reportSiteUrl(url.pathname); }
    catch (_) { return false; }
  };
  try {
    return await rewriteReport();
  } catch (error) {
    console.error('report html unavailable', url.pathname, error?.message || error);
    const retry = temporaryDataPage('report', lang);
    if (!isProduction) retry.headers.set('x-robots-tag', 'noindex, nofollow');
    return retry;
  }

  async function rewriteReport() {
    // Images already extracted to /report-images/ need no hashing (functions/_report-images.js).
    const imageManifest = await loadReportImageManifest(context.request, context.env);
    if (typeof HTMLRewriter === 'undefined') {
      let body = await (await completeReportResponse(response)).text();
      const originalHead = body.match(/<head\b[^>]*>[\s\S]*?<\/head\s*>/i)?.[0];
      if (!originalHead || !/<body\b/i.test(body) || !REPORT_DOCUMENT_END.test(body)) {
        throw new Error('Report HTML ended before the document was complete');
      }
      const seo = seoFor ? seoFor(reportHeadMeta(body)) : '';
      if (!seo) {
        const canonicals = [...originalHead.matchAll(/<link\b([^>]+)>/gi)]
          .map(match => tagAttributes(match[1])).filter(attrs => relTokens(attrs).includes('canonical'));
        if (canonicals.length !== 1 || !safeOriginalCanonical(canonicals[0].href)) {
          throw new Error('Report metadata and original canonical unavailable');
        }
      }
      // The same elements the HTMLRewriter selectors below remove, matched by
      // attribute rather than by attribute order.
      if (seo) {
        body = body.replace(/<title>[\s\S]*?<\/title>/i, '');
        body = body.replace(/<script\b[^>]*\btype=(["']?)application\/ld\+json\1[^>]*>[\s\S]*?<\/script>/gi, '');
        body = removeTags(body, 'meta', attrs => (
          attrs.name === 'description'
          || String(attrs.property ?? '').startsWith('og:')
          || String(attrs.name ?? '').startsWith('twitter:')
          || attrs.property === 'article:published_time'
        ));
      }
      body = removeTags(body, 'link', attrs => (
        (seo && (relTokens(attrs).includes('canonical') || (attrs.rel === 'alternate' && 'hreflang' in attrs)))
        || attrs.type === 'application/atom+xml'
        || relTokens(attrs).includes('icon')
        || attrs.rel === 'apple-touch-icon'
        || attrs.rel === 'manifest'
      ));
      body = deferFontStylesheets(body);
      if (reportLinks) body = rewriteReportLinks(body, reportLinks.posts, reportLinks.post);
      // Large inline images become files (functions/_report-images.js).
      body = await rewriteInlineImages(body, url.pathname, imageManifest);
      body = insertBeforeClosingTag(body, 'head', `${FAVICON_TAGS}${seo}${feedLink}${footerStyle}${REPORT_IMAGE_STYLE}`);
      body = insertAfterOpeningTag(body, 'body', reportNavSpacer(lang));
      body = insertBeforeClosingTag(body, 'body', `${readingNavigation}${footerMarkup}${shell}`);
      body = setHtmlLang(body, lang);
      body = appendGa4ToHtml(body, ga4);
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      headers.delete('content-encoding');
      if (!seo) headers.set('cache-control', 'no-store');
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers
      });
    }

    const ownMeta = {};
    const originalCanonicals = [];
    let headClosed = false;
    let bodyClosed = false;
    let htmlClosed = false;
    const readOwnMeta = (key) => ({ element(element) { if (!(key in ownMeta)) ownMeta[key] = decodeHtmlEntities(element.getAttribute('content') || ''); } });
    let reportRewriter = applyGa4ToRewriter(new HTMLRewriter(), ga4);
    if (reportLinks) reportRewriter = applyReportLinksToRewriter(reportRewriter, reportLinks.posts, reportLinks.post);
    const transformed = reportRewriter
      .on('meta[name="report-seo-title"]', readOwnMeta('seoTitle'))
      .on('meta[name="report-seo-description"]', readOwnMeta('seoDescription'))
      // Read here, before the handler further down removes it from the page.
      .on('meta[name="description"]', readOwnMeta('description'))
      .on('meta[name="report-summary"]', readOwnMeta('summary'))
      .on('meta[name="report-takeaway"]', readOwnMeta('takeaway'))
      .on('html', { element(element) {
        element.setAttribute('lang', lang);
        element.onEndTag(end => { htmlClosed = end.name === 'html'; });
      } })
      .on('title', { element(element) { if (seoFor) element.remove(); } })
      .on('head link[rel~="canonical"]', { element(element) {
        if (seoFor) element.remove();
        else originalCanonicals.push(decodeHtmlEntities(element.getAttribute('href') || ''));
      } })
      .on('link[rel="alternate"][hreflang]', { element(element) { if (seoFor) element.remove(); } })
      .on('link[type="application/atom+xml"]', { element(element) { element.remove(); } })
      .on('meta[name="description"]', { element(element) { if (seoFor) element.remove(); } })
      .on('meta[property^="og:"]', { element(element) { if (seoFor) element.remove(); } })
      .on('meta[name^="twitter:"]', { element(element) { if (seoFor) element.remove(); } })
      .on('meta[property="article:published_time"]', { element(element) { if (seoFor) element.remove(); } })
      // The site writes the page's Article and breadcrumb itself; one the
      // report carried would describe the same page a second time, with images
      // and dates the site does not serve.
      .on('script[type="application/ld+json"]', { element(element) { if (seoFor) element.remove(); } })
      // Uploaded report HTML carries no icon of its own.
      .on('link[rel~="icon"]', { element(element) { element.remove(); } })
      .on('link[rel="apple-touch-icon"]', { element(element) { element.remove(); } })
      .on('link[rel="manifest"]', { element(element) { element.remove(); } })
      .on('link[rel~="stylesheet"][href^="https://fonts.googleapis.com/css"]', fontStylesheetHandler)
      // Large inline images become files (functions/_report-images.js).
      .on('img', inlineImageHandler(url.pathname, imageManifest))
      // Written at </head>, after the file's own metas above have been read.
      .on('head', {
        element(element) {
          element.onEndTag((end) => {
            headClosed = end.name === 'head';
            const seo = seoFor ? seoFor(ownMeta) : '';
            if (seoFor && !seo) throw new Error('Report metadata could not be generated');
            end.before(`${FAVICON_TAGS}${seo}${feedLink}${footerStyle}${REPORT_IMAGE_STYLE}`, { html: true });
          });
        }
      })
      .on('body', {
        element(element) {
          element.onEndTag(end => { bodyClosed = end.name === 'body'; });
          element.prepend(reportNavSpacer(lang), { html: true });
          element.append(`${readingNavigation}${footerMarkup}${shell}`, { html: true });
        }
      })
      .transform(response);
    return completeReportResponse(transformed, () => {
      if (!seoFor && (originalCanonicals.length !== 1 || !safeOriginalCanonical(originalCanonicals[0]))) {
        throw new Error('Report metadata and original canonical unavailable');
      }
      return headClosed && bodyClosed && htmlClosed;
    }, { noStore: !seoFor });
  }
}

export const __test = { findPostByPath, reportSeoTags };
