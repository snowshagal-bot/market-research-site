import { ORIGIN, POINTER, ownUrl } from './indexnow-changes.mjs';

const project = 'market-research-site';
const account = 'd080131229ccd3a98eb5babb532cc35a';
const deadline = 15000;
const headers = { 'user-agent': 'Snowshagal-IndexNow/2.0', 'cache-control': 'no-cache' };

export function deploymentOrigin(result) {
  const details = new URL(result.detailsUrl);
  const path = details.searchParams.get('to') ?? details.pathname;
  const match = path.match(/^\/d080131229ccd3a98eb5babb532cc35a\/pages\/view\/market-research-site\/([a-f0-9]{8}-[a-f0-9-]{27})\/?$/);
  if (details.origin !== 'https://dash.cloudflare.com' || !match || match[1] !== result.id)
    throw new Error('Cloudflare check did not identify the Snowshagal Pages deployment.');
  return `https://${match[1].slice(0, 8)}.${project}.pages.dev`;
}

export async function confirmProductionDeployment(check, sha, token, fetchImpl = fetch) {
  const reference = deploymentOrigin(check);
  if (!token) throw new Error('Cloudflare Pages read token is required to confirm the Production deployment.');
  const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${project}`, {
    headers: { authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(deadline)
  });
  if (!response.ok) throw new Error('Cloudflare Production deployment lookup HTTP ' + response.status);
  const { success, result } = await response.json();
  const active = result?.canonical_deployment;
  if (!success || result?.production_branch !== 'main' || active?.environment !== 'production'
    || active.deployment_trigger?.metadata?.commit_hash !== sha || active.latest_stage?.status !== 'success'
    || new URL(active.url).origin !== reference || active.id !== check.id
    || !active.aliases?.includes(ORIGIN)) throw new Error('The successful check is not the active Production deployment for this main SHA.');
  return reference;
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map(([, key, double, single, unquoted]) => [key.toLowerCase(), double ?? single ?? unquoted]));
}

function normalizedHtml(html) {
  // The apex-only analytics and Cloudflare email obscuring do not change the
  // served content revision. Everything else must match the selected deploy.
  return html
    .replace(/<script\b[^>]*\bdata-snowshagal-ga4[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*src=["']\/cdn-cgi\/scripts\/[^"']+\/email-decode\.min\.js["'][^>]*><\/script>/gi, '')
    .replace(/href=["'](?:mailto:[^"']*|\/cdn-cgi\/l\/email-protection#[a-f0-9]+)["']/gi, 'href="contact:"')
    .replace(/<script\b[^>]*src=["']\/assets\/engagement\.js(?:\?v=[\w.-]+)?["'][^>]*><\/script>/gi, '')
    .trim();
}

function completeHtml(html, response, entry, { allowPreviewRobots = false } = {}) {
  if (!/^text\/html\b/i.test(response.headers.get('content-type') ?? '')
    || !/^\s*<!doctype\s+html\s*>\s*<html\b/i.test(html)
    || !/<\/head\s*>[\s\S]*?<body\b[^>]*>[\s\S]*?<\/body\s*>\s*<\/html\s*>\s*$/i.test(html)
    || !/<title\b[^>]*>\s*[^<\s]/i.test(html)) return false;
  // The report middleware explicitly marks its original-source fallback with
  // no-store when catalog SEO could not be resolved. Ordinary no-cache is valid.
  if (new URL(entry.url).pathname.startsWith('/reports/')) {
    if (/(?:^|,)\s*no-store\s*(?:,|$)/i.test(response.headers.get('cache-control') ?? '')) return false;
    const hasCatalogShell = [...html.matchAll(/<script\b[^>]*>/gi)].map(match => attributes(match[0]))
      .some(script => /^\/assets\/report-shell\.js(?:\?[^#]*)?$/.test(script.src ?? '')
        && Object.hasOwn(script, 'data-translation-href'));
    if (!hasCatalogShell) return false;
  }
  const head = html.slice(0, html.search(/<\/head\b/i));
  const canonical = [...head.matchAll(/<link\b[^>]*>/gi)].map(match => attributes(match[0]))
    .filter(link => /(?:^|\s)canonical(?:\s|$)/i.test(link.rel ?? '')).map(link => link.href);
  if (canonical.length !== 1 || canonical[0] !== entry.url) return false;
  const excluded = /(?:^|\W)(?:noindex|none)(?:$|\W)/i;
  if ((!allowPreviewRobots && excluded.test(response.headers.get('x-robots-tag') ?? ''))
    || [...head.matchAll(/<meta\b[^>]*>/gi)].map(match => attributes(match[0]))
      .some(meta => /^(robots|bingbot|naverbot|yeti)$/i.test(meta.name ?? '') && excluded.test(meta.content ?? ''))) return false;
  if (entry.kind === 'tool' && !/<main\b[^>]*>[\s\S]+?<\/main\s*>/i.test(html)) return false;
  if (entry.edition && attributes(html.match(/<body\b[^>]*>/i)?.[0] ?? '')['data-fx-edition'] !== entry.edition) return false;
  if (entry.kind === 'session') {
    const main = html.match(/<main\b[^>]*>/i)?.[0];
    const attrs = attributes(main ?? '');
    if (attrs.id !== 'market-date-root' || attrs['data-market-date'] !== entry.date
      || !html.includes('market-dashboard') || ![...html.matchAll(/<a\b[^>]*>/gi)].map(match => attributes(match[0]))
        .some(link => link.class?.split(/\s+/).includes('market-report-cta') && link.href
          && new URL(link.href, ORIGIN).href === entry.report)) return false;
  }
  return true;
}

export function retryAfter(response, now) {
  const header = response.headers.get('retry-after')?.trim();
  if (!header) return 0;
  const time = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
  return Number.isFinite(time) && time > now ? time : 0;
}

export function productionProbe({ fetchImpl = fetch, reference, now = Date.now }) {
  const get = async (origin, path) => {
    const address = new URL(path, origin);
    return fetchImpl(address.href, { headers, redirect: 'manual', signal: AbortSignal.timeout(deadline) });
  };
  let pointer;
  const editionMatches = version => {
    pointer ??= get(ORIGIN, '/' + POINTER).then(async response => {
      const next = retryAfter(response, now());
      if (response.status === 200) return { version: (await response.json())?.version, next };
      await response.body?.cancel();
      return { next };
    });
    return pointer.then(current => ({ matches: current.version === version, next: current.next }));
  };
  const locationsMatch = (response, origin, target) => {
    const location = response.headers.get('location');
    if (![301, 308].includes(response.status) || !location) return false;
    const resolved = new URL(location, origin);
    if (origin !== ORIGIN && resolved.origin === origin) return ORIGIN + resolved.pathname + resolved.search + resolved.hash === target;
    return resolved.href === target;
  };
  const htmlMatches = async (entry, publicResponse, refResponse) => {
    if (publicResponse.status !== 200 || refResponse.status !== 200) {
      await Promise.all([publicResponse.body?.cancel(), refResponse.body?.cancel()]);
      return false;
    }
    const [live, deployed] = await Promise.all([publicResponse.text(), refResponse.text()]);
    return completeHtml(live, publicResponse, entry)
      && completeHtml(deployed, refResponse, entry, { allowPreviewRobots: true })
      && normalizedHtml(live) === normalizedHtml(deployed);
  };

  return async entry => {
    if (ownUrl(entry.url) !== entry.url || (entry.target && ownUrl(entry.target) !== entry.target))
      return { ready: false, status: 0, reason: 'invalid-url' };
    const path = new URL(entry.url).pathname;
    let status = 0;
    let next = 0;
    try {
      const live = await get(ORIGIN, path);
      status = live.status;
      next = retryAfter(live, now());
      const plausible = entry.type === 'removed' ? [404, 410] : entry.type === 'moved' ? [301, 308] : [200];
      if (!plausible.includes(status)) {
        await live.body?.cancel();
        return { ready: false, status, next, reason: 'unexpected-public-status' };
      }
      const deployed = await get(reference, path);
      next = Math.max(next, retryAfter(deployed, now()));
      let ready;
      if (entry.type === 'removed') {
        ready = [404, 410].includes(deployed.status);
        await Promise.all([live.body?.cancel(), deployed.body?.cancel()]);
      } else if (entry.type === 'moved') {
        ready = locationsMatch(live, ORIGIN, entry.target) && locationsMatch(deployed, reference, entry.target);
        await Promise.all([live.body?.cancel(), deployed.body?.cancel()]);
        if (ready) {
          const target = { url: entry.target };
          const targetPath = new URL(target.url).pathname;
          const [targetLive, targetDeploy] = await Promise.all([get(ORIGIN, targetPath), get(reference, targetPath)]);
          ready = await htmlMatches(target, targetLive, targetDeploy);
        }
      } else {
        ready = await htmlMatches(entry, live, deployed);
        if (ready && entry.edition) {
          const edition = await editionMatches(entry.edition);
          ready = edition.matches;
          next = Math.max(next, edition.next);
        }
      }
      return { ready, status, next, reason: ready ? 'verified' : 'response-or-version-mismatch' };
    } catch (_) {
      return { ready: false, status, next, reason: 'request-or-response-error' };
    }
  };
}
