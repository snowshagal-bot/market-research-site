import { isHumanAdminHost, validateHumanAdminMutation } from '../_host-policy.js';
import { requireAdminMutation } from '../_auth.js';

const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
// A whole call measured 10–20 s on 2026-11-11 while the browser itself ran
// 1–5 s (the rest is Cloudflare acquiring a browser and moving the HTML), so
// 25 s left too little room and a slow acquisition ended as a timeout.
const RENDER_TIMEOUT_MS = 40000;
const DEFAULT_RATE_LIMIT_RETRY_MS = 10000;
const MAX_RATE_LIMIT_RETRY_MS = 15000;
const RENDER_VIEWPORT = { width: 480, height: 900 };
// <meta name="report-cover-mode" content="first-screen">: a report with no
// cover of its own (the Daily from 2026-11-11) uses the top of its first
// screen, 480×720 (2:3) at twice the density, as the cover.
const FIRST_SCREEN_MODE = 'first-screen';
const FIRST_SCREEN_VIEWPORT = { width: 480, height: 720 };
const SELECTOR_PRIORITY = ['.cover-frame', '.cover-page', '.mag-cover', '.cover-screen', '.report-cover', '.cover', '.opener', '.cv'];
// A cover box that also holds the report's opening text: Investment Insight
// NO.56 (2026-12-04) wraps its cover (.cv-in) and its intro and question list
// (.cv-low) in one .cv, so capturing .cv shrank the whole opening into the
// cover. Only the cover part is captured, at 680 px, where that template
// already draws its wide figure (680×831 of cover), and stretched to 2:3.
const SPLIT_COVER_BOX = '.cv';
const SPLIT_COVER_BODY = '.cv-in';
const SPLIT_COVER_LOWER = 'cv-low';
const SPLIT_COVER_VIEWPORT = { width: 680, height: 1400 };
const SAFE_SELECTOR_TOKEN = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const COVER_CLASS_TOKEN = /(?:^|[-_])cover(?:$|[-_])/i;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

function classExists(html, selector) {
  const className = selector.slice(1);
  const attributes = html.matchAll(/class\s*=\s*["']([^"']*)["']/gi);
  for (const match of attributes) {
    if (match[1].split(/\s+/).includes(className)) return true;
  }
  return false;
}

function classIndex(html, className) {
  for (const match of html.matchAll(/class\s*=\s*["']([^"']*)["']/gi)) {
    if (match[1].split(/\s+/).includes(className)) return match.index;
  }
  return -1;
}

// .cv, then .cv-in, then .cv-low, in document order: the cover box opens,
// its cover part follows, and the opening text comes after the cover part.
// .cv-in without .cv-low (the Insights of 2026-11-02..05) is a cover alone.
function isSplitCover(html) {
  const box = classIndex(html, SPLIT_COVER_BOX.slice(1));
  const body = classIndex(html, SPLIT_COVER_BODY.slice(1));
  const lower = classIndex(html, SPLIT_COVER_LOWER);
  return box >= 0 && box < body && body < lower;
}

function coverBodySelector(html, selector) {
  return selector === SPLIT_COVER_BOX && isSplitCover(html) ? SPLIT_COVER_BODY : selector;
}

function idExists(html, selector) {
  const id = selector.slice(1);
  const attributes = html.matchAll(/id\s*=\s*["']([^"']*)["']/gi);
  for (const match of attributes) {
    if (match[1] === id) return true;
  }
  return false;
}

function standaloneImageCoverSelector(html) {
  const body = html.match(/<body\b[^>]*>([\s\S]*)/i)?.[1] || html;
  let candidates = 0;
  for (const match of body.matchAll(/<(section|div)\b[^>]*>/gi)) {
    candidates += 1;
    if (candidates > 12) break;

    const tag = match[0];
    const classes = tagAttribute(tag, 'class').split(/\s+/).filter(Boolean);
    const coverClass = classes.find(className => SAFE_SELECTOR_TOKEN.test(className) && COVER_CLASS_TOKEN.test(className));
    const label = tagAttribute(tag, 'aria-label');
    const semanticallyLabeled = /(?:cover|커버|표지)/i.test(label);
    if (!coverClass && !semanticallyLabeled) continue;

    const following = body.slice((match.index || 0) + tag.length);
    const imageIndex = following.search(/<img\b/i);
    const closingIndex = following.search(new RegExp(`</${match[1]}\\s*>`, 'i'));
    if (imageIndex < 0 || (closingIndex >= 0 && imageIndex > closingIndex)) continue;

    if (coverClass) return `.${coverClass}`;
    const id = tagAttribute(tag, 'id');
    if (SAFE_SELECTOR_TOKEN.test(id)) return `#${id}`;
    const safeClass = classes.find(className => SAFE_SELECTOR_TOKEN.test(className));
    if (safeClass) return `.${safeClass}`;
  }
  return '';
}

function safePreferredSelector(html, preferredSelector) {
  const preferred = String(preferredSelector || '').trim();
  const classMatch = preferred.match(/^\.([A-Za-z_][A-Za-z0-9_-]*)$/);
  if (classMatch && classExists(html, preferred)) return preferred;
  const idMatch = preferred.match(/^#([A-Za-z_][A-Za-z0-9_-]*)$/);
  if (idMatch && idExists(html, preferred)) return preferred;
  return '';
}

async function secretsMatch(left, right) {
  if (!left || !right) return false;
  const encoder = new TextEncoder();
  const [leftHash, rightHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(left)),
    crypto.subtle.digest('SHA-256', encoder.encode(right))
  ]);
  const leftBytes = new Uint8Array(leftHash);
  const rightBytes = new Uint8Array(rightHash);
  if (leftBytes.length !== rightBytes.length) return false;
  let mismatch = 0;
  for (let index = 0; index < leftBytes.length; index += 1) mismatch |= leftBytes[index] ^ rightBytes[index];
  return mismatch === 0;
}

function declaredSelector(html) {
  const meta = html.match(/<meta\b[^>]*name\s*=\s*["']report-cover-selector["'][^>]*>/i)?.[0]
    || html.match(/<meta\b[^>]*content\s*=\s*["'][^"']+["'][^>]*name\s*=\s*["']report-cover-selector["'][^>]*>/i)?.[0];
  return meta?.match(/content\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() || '';
}

function selectCaptureSelector(html, preferredSelector = '') {
  const declared = declaredSelector(html);
  if (declared) return declared;
  for (const selector of SELECTOR_PRIORITY) {
    if (classExists(html, selector)) return selector;
  }
  return standaloneImageCoverSelector(html) || safePreferredSelector(html, preferredSelector);
}

function declaredCoverMode(html) {
  const meta = html.match(/<meta\b[^>]*name\s*=\s*["']report-cover-mode["'][^>]*>/i)?.[0]
    || html.match(/<meta\b[^>]*content\s*=\s*["'][^"']+["'][^>]*name\s*=\s*["']report-cover-mode["'][^>]*>/i)?.[0];
  const mode = meta?.match(/content\s*=\s*["']([^"']+)["']/i)?.[1]?.trim().toLowerCase() || '';
  return mode === FIRST_SCREEN_MODE ? FIRST_SCREEN_MODE : '';
}

// report-cover-mode=first-screen > report-cover-selector > heuristics, the
// same order assets/cover-generator.js follows on the publish screen.
function selectCapture(html, preferredSelector = '') {
  if (declaredCoverMode(html) === FIRST_SCREEN_MODE) return { mode: FIRST_SCREEN_MODE, selector: '' };
  const selector = coverBodySelector(html, selectCaptureSelector(html, preferredSelector));
  return selector ? { mode: 'selector', selector } : null;
}

function firstScreenCapturePayload(html) {
  return {
    html,
    viewport: { ...FIRST_SCREEN_VIEWPORT, deviceScaleFactor: 2 },
    waitForSelector: { selector: 'body', visible: true, timeout: 10000 },
    waitForTimeout: 250,
    screenshotOptions: {
      type: 'png',
      clip: { x: 0, y: 0, width: FIRST_SCREEN_VIEWPORT.width, height: FIRST_SCREEN_VIEWPORT.height, scale: 1 }
    }
  };
}

function sanitizedUpstreamError(status) {
  if (status === 401 || status === 403) return 'Browser Rendering 인증 설정을 확인해 주세요.';
  if (status === 429) return '커버 생성 요청이 많습니다. 잠시 후 다시 시도해 주세요.';
  return 'Browser Rendering에서 커버를 생성하지 못했습니다.';
}

function renderingPayload(html, selector) {
  return {
    html,
    viewport: RENDER_VIEWPORT,
    waitForSelector: { selector, visible: true, timeout: 10000 },
    waitForTimeout: 250
  };
}

function tagAttribute(tag, name) {
  return tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1] || '';
}

function coverFrameCapturePlan(html, selector) {
  if (selector !== '.cover-frame') return null;
  const imageTag = [...html.matchAll(/<img\b[^>]*>/gi)]
    .map(match => match[0])
    .find(tag => tagAttribute(tag, 'class').split(/\s+/).includes('cover-art'));
  const sourceWidth = Number(tagAttribute(imageTag || '', 'width'));
  const sourceHeight = Number(tagAttribute(imageTag || '', 'height'));
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) return null;
  const captureHeight = RENDER_VIEWPORT.width * sourceHeight / sourceWidth;
  if (!Number.isFinite(captureHeight) || captureHeight < 80 || captureHeight > RENDER_VIEWPORT.height) return null;
  return {
    addStyleTag: [{
      content: `html,body{margin:0!important;padding:0!important;width:${RENDER_VIEWPORT.width}px!important;min-width:0!important;overflow:hidden!important}.cover-screen{position:fixed!important;inset:0 auto auto 0!important;width:${RENDER_VIEWPORT.width}px!important;max-width:none!important;min-height:0!important;margin:0!important;z-index:2147483647!important}.cover-frame{width:${RENDER_VIEWPORT.width}px!important;max-width:none!important;margin:0!important}.cover-hint{display:none!important}`
    }],
    screenshotOptions: {
      type: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: RENDER_VIEWPORT.width, height: captureHeight, scale: 1 }
    }
  };
}

function weeklyCoverCapturePlan(html, selector) {
  if (selector !== '.cover') return null;
  const hasWeeklyFrame = /<section\b[^>]*class\s*=\s*["'][^"']*\bcover\b[^"']*\bcv\b[^"']*["'][^>]*>/i.test(html)
    && /<div\b[^>]*class\s*=\s*["'][^"']*\bcvwrap\b[^"']*["'][^>]*>/i.test(html)
    && /\.cvwrap\s*\{[^}]*aspect-ratio\s*:\s*2\s*\/\s*3\b/i.test(html);
  if (!hasWeeklyFrame) return null;
  const captureHeight = RENDER_VIEWPORT.width * 3 / 2;
  return {
    addStyleTag: [{
      content: `html,body{margin:0!important;padding:0!important;width:${RENDER_VIEWPORT.width}px!important;min-width:0!important;overflow:hidden!important}.app{width:${RENDER_VIEWPORT.width}px!important;max-width:none!important;margin:0!important}.cover.cv{position:fixed!important;inset:0 auto auto 0!important;width:${RENDER_VIEWPORT.width}px!important;max-width:none!important;margin:0!important;padding:0!important;z-index:2147483647!important}`
    }],
    screenshotOptions: {
      type: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: RENDER_VIEWPORT.width, height: captureHeight, scale: 1 }
    }
  };
}

function newDailyCoverCapturePlan(html, selector) {
  if (selector !== '.cv') return null;
  const hasDailyCv = (
    /<div\b[^>]*class\s*=\s*["'][^"']*\bcvwrap\b[^"']*["'][^>]*>/i.test(html) ||
    /<div\b[^>]*class\s*=\s*["'][^"']*\bcv\b[^"']*["'][^>]*>/i.test(html)
  ) && (
    /\.cv\s*\{[^}]*aspect-ratio\s*:\s*2\s*\/\s*3\b/i.test(html) ||
    /\bclass\s*=\s*["'][^"']*\bcv-copy\b[^"']*["']/i.test(html) ||
    /\bclass\s*=\s*["'][^"']*\bcv-h1\b[^"']*["']/i.test(html)
  );
  if (!hasDailyCv) return null;
  const captureHeight = RENDER_VIEWPORT.width * 3 / 2;
  return {
    addStyleTag: [{
      content: `html,body{margin:0!important;padding:0!important;width:${RENDER_VIEWPORT.width}px!important;min-width:0!important;overflow:hidden!important}.cvwrap{width:${RENDER_VIEWPORT.width}px!important;max-width:none!important;margin:0!important;padding:0!important}.cv{position:fixed!important;inset:0 auto auto 0!important;width:${RENDER_VIEWPORT.width}px!important;max-width:none!important;height:${captureHeight}px!important;margin:0!important;padding:0!important;box-shadow:none!important;border-radius:0!important;z-index:2147483647!important}`
    }],
    screenshotOptions: {
      type: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: RENDER_VIEWPORT.width, height: captureHeight, scale: 1 }
    }
  };
}

// The cover part of a split cover box becomes at least 2:3 tall: the free
// height goes above the kicker, the figure and the strip (auto margins), or
// between all its parts when those are absent. A part already taller than 2:3
// keeps its height and is fitted with side margins, as any other capture.
// The viewport is taller than the stretched part, so nothing scrolls and the
// sticky report bar above it stays out of the picture.
function splitCoverBodyCapturePlan(html, selector) {
  if (selector !== SPLIT_COVER_BODY || !isSplitCover(html)) return null;
  return {
    viewport: { ...SPLIT_COVER_VIEWPORT, deviceScaleFactor: 2 },
    addStyleTag: [{
      content: `${SPLIT_COVER_BODY}{box-sizing:border-box!important;aspect-ratio:2/3!important;height:auto!important;display:flex!important;flex-direction:column!important;justify-content:space-between!important}${SPLIT_COVER_BODY}>.cv-kick,${SPLIT_COVER_BODY}>.cvfig,${SPLIT_COVER_BODY}>.cv-strip{margin-top:auto!important}`
    }],
    selector,
    screenshotOptions: { type: 'png', captureBeyondViewport: true }
  };
}

function magazineCoverCapturePlan(html, selector) {
  if (selector !== '.mag-cover') return null;
  const hasCompletedCover = [...html.matchAll(/<(?:section|div)\b[^>]*>/gi)]
    .map(match => tagAttribute(match[0], 'class').split(/\s+/))
    .some(classes => classes.includes('mag-cover') && classes.includes('plate'));
  if (!hasCompletedCover) return null;
  const imageTag = [...html.matchAll(/<img\b[^>]*>/gi)]
    .map(match => match[0])
    .find(tag => tagAttribute(tag, 'class').split(/\s+/).includes('cv-img'));
  const sourceWidth = Number(tagAttribute(imageTag || '', 'width'));
  const sourceHeight = Number(tagAttribute(imageTag || '', 'height'));
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) return null;
  const captureHeight = RENDER_VIEWPORT.width * sourceHeight / sourceWidth;
  if (!Number.isFinite(captureHeight) || captureHeight < 80 || captureHeight > RENDER_VIEWPORT.height) return null;
  return {
    addStyleTag: [{
      content: `html,body{margin:0!important;padding:0!important;width:${RENDER_VIEWPORT.width}px!important;min-width:0!important;overflow:hidden!important}.mag-cover.plate{position:fixed!important;inset:0 auto auto 0!important;width:${RENDER_VIEWPORT.width}px!important;max-width:none!important;min-height:0!important;margin:0!important;padding:0!important;z-index:2147483647!important}`
    }],
    screenshotOptions: {
      type: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: RENDER_VIEWPORT.width, height: captureHeight, scale: 1 }
    }
  };
}

async function fetchRendering(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RENDER_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function rateLimitRetryMs(response) {
  if (response.status !== 429) return null;
  const raw = response.headers.get('retry-after');
  if (!raw) return DEFAULT_RATE_LIMIT_RETRY_MS;
  const seconds = Number(raw);
  const wait = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(raw) - Date.now();
  if (!Number.isFinite(wait)) return DEFAULT_RATE_LIMIT_RETRY_MS;
  return Math.max(0, Math.min(wait + 250, MAX_RATE_LIMIT_RETRY_MS));
}

async function fetchRenderingWithRetry(url, options) {
  let response = await fetchRendering(url, options);
  const wait = rateLimitRetryMs(response);
  if (wait === null) return response;
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  response = await fetchRendering(url, options);
  return response;
}

export async function onRequestPost({ request, env }) {
  if (!isHumanAdminHost(request)) {
    return json({ error: 'ADMIN_HOST_BLOCKED', message: '허용되지 않은 관리자 host입니다.' }, 403);
  }
  const auth = await requireAdminMutation(request, env);
  if (!auth.ok) {
    return json({ error: auth.error, message: auth.message }, auth.status);
  }
  if (!env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_BROWSER_RENDERING_TOKEN) {
    return json({ error: 'BROWSER_RENDERING_NOT_CONFIGURED', message: '커버 생성 서비스 설정이 필요합니다.' }, 503);
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_HTML_BYTES + 4096) {
    return json({ error: 'HTML_TOO_LARGE', message: 'HTML 파일이 너무 큽니다.' }, 413);
  }

  let input;
  try { input = await request.json(); }
  catch (_) { return json({ error: 'BAD_JSON', message: '커버 생성 요청을 읽을 수 없습니다.' }, 400); }

  const html = typeof input?.html === 'string' ? input.html : '';
  if (!html.trim()) return json({ error: 'HTML_REQUIRED', message: 'HTML 원문이 필요합니다.' }, 400);
  if (new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES) {
    return json({ error: 'HTML_TOO_LARGE', message: 'HTML 파일은 5MB 이하여야 합니다.' }, 413);
  }

  const capture = selectCapture(html, input?.preferredSelector);
  if (!capture) return json({ error: 'COVER_TARGET_NOT_FOUND', message: '캡처할 커버 영역을 찾지 못했습니다.' }, 422);
  const { mode, selector } = capture;

  const started = Date.now();
  try {
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID)}/browser-rendering`;
    const headers = {
      'authorization': `Bearer ${env.CLOUDFLARE_BROWSER_RENDERING_TOKEN}`,
      'content-type': 'application/json'
    };
    let payload;
    if (mode === FIRST_SCREEN_MODE) {
      payload = firstScreenCapturePayload(html);
    } else {
      const framePlan = splitCoverBodyCapturePlan(html, selector)
        || coverFrameCapturePlan(html, selector)
        || newDailyCoverCapturePlan(html, selector)
        || magazineCoverCapturePlan(html, selector)
        || weeklyCoverCapturePlan(html, selector);
      payload = {
        ...renderingPayload(html, selector),
        viewport: { ...RENDER_VIEWPORT, deviceScaleFactor: 2 },
        ...(framePlan || {
          selector,
          screenshotOptions: { type: 'png', captureBeyondViewport: true }
        })
      };
    }
    const upstream = await fetchRenderingWithRetry(
      `${endpoint}/screenshot`,
      { method: 'POST', headers, body: JSON.stringify(payload) }
    );

    // Only the status number leaves the server: the upstream body can carry
    // account details and is never echoed.
    if (!upstream.ok) {
      return json({
        error: 'BROWSER_RENDERING_FAILED',
        message: sanitizedUpstreamError(upstream.status),
        upstreamStatus: upstream.status,
        mode,
        elapsedMs: Date.now() - started
      }, 502);
    }
    const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['image/png', 'image/webp'].includes(contentType)) {
      return json({ error: 'INVALID_RENDER_RESPONSE', message: '커버 이미지 응답 형식이 올바르지 않습니다.', mode }, 502);
    }
    const bytes = await upstream.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) {
      return json({ error: 'INVALID_RENDER_SIZE', message: '생성된 커버 이미지 크기가 올바르지 않습니다.', mode }, 502);
    }
    const responseHeaders = {
      'content-type': contentType,
      'content-length': String(bytes.byteLength),
      'cache-control': 'no-store',
      'x-cover-mode': mode
    };
    if (selector) responseHeaders['x-cover-selector'] = selector;
    return new Response(bytes, { status: 200, headers: responseHeaders });
  } catch (error) {
    const timeout = error?.name === 'AbortError';
    return json({
      error: timeout ? 'BROWSER_RENDERING_TIMEOUT' : 'BROWSER_RENDERING_FAILED',
      message: timeout
        ? `커버 렌더링이 ${Math.round(RENDER_TIMEOUT_MS / 1000)}초 안에 끝나지 않았습니다.`
        : '커버 생성 서비스에 연결하지 못했습니다.',
      mode,
      elapsedMs: Date.now() - started,
      ...(timeout ? { timeoutMs: RENDER_TIMEOUT_MS } : {})
    }, timeout ? 504 : 502);
  }
}

export const __test = {
  MAX_HTML_BYTES,
  MAX_IMAGE_BYTES,
  RENDER_TIMEOUT_MS,
  DEFAULT_RATE_LIMIT_RETRY_MS,
  MAX_RATE_LIMIT_RETRY_MS,
  RENDER_VIEWPORT,
  FIRST_SCREEN_MODE,
  FIRST_SCREEN_VIEWPORT,
  SELECTOR_PRIORITY,
  SPLIT_COVER_VIEWPORT,
  isSplitCover,
  coverBodySelector,
  splitCoverBodyCapturePlan,
  declaredCoverMode,
  selectCapture,
  firstScreenCapturePayload,
  coverFrameCapturePlan,
  newDailyCoverCapturePlan,
  magazineCoverCapturePlan,
  weeklyCoverCapturePlan,
  fetchRendering,
  fetchRenderingWithRetry,
  rateLimitRetryMs,
  renderingPayload,
  declaredSelector,
  standaloneImageCoverSelector,
  safePreferredSelector,
  selectCaptureSelector
};
