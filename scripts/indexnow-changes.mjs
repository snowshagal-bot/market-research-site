import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { reportSiteUrl } from '../functions/_seo.js';
import { marketDatePath } from '../functions/_market-date-page.js';

export const ORIGIN = 'https://snowshagal.com';
export const POINTER = 'data/asian-currency-comparison/current.json';
const toolsPath = /^(?:en\/)?tools\/(?:[a-z0-9-]+\/)*index\.html$/;
const reportPath = /^reports\/.+\.html?$/i;
const sha = /^[0-9a-f]{40}$/;
const fields = [
  'type', 'lang', 'title', 'subtitle', 'description', 'summary', 'takeaway',
  'seoTitle', 'reportDate', 'date', 'coverImage', 'shareCardImage', 'translationGroup'
];
export const fingerprint = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

export function ownUrl(value) {
  try {
    const url = new URL(value);
    const path = decodeURIComponent(url.pathname);
    if (url.origin !== ORIGIN || url.username || url.password || url.search || url.hash
      || /[\\\x00-\x1f]/.test(path) || /%2f|%5c/i.test(url.pathname) || (/^\/reports\//.test(path) && /\.html?$/i.test(path))
      || !/^\/(?:reports\/(?:en\/)?[^/]+|(?:en\/)?tools\/(?:[a-z0-9-]+\/)*|(?:en\/)?market\/\d{4}-\d{2}-\d{2}\/)$/u.test(path)) return '';
    return url.href;
  } catch (_) { return ''; }
}

function url(value) {
  const safe = ownUrl(value);
  if (!safe) throw new Error('Invalid public IndexNow URL: ' + value);
  return safe;
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

export function requireAncestor(before, after) {
  if (!sha.test(before) || !sha.test(after)) throw new Error('Full Git commit SHAs are required.');
  if (spawnSync('git', ['merge-base', '--is-ancestor', before, after]).status !== 0)
    throw new Error('IndexNow cursor is unreadable or outside the deployed main history.');
}

export function tree(ref) {
  if (!sha.test(ref)) throw new Error('Full Git commit SHA is required.');
  const paths = new Set(git('ls-tree', '-r', '--name-only', '-z', ref).split('\0'));
  return {
    paths,
    read: path => paths.has(path) ? git('show', ref + ':' + path) : null
  };
}

function catalog(revision) {
  const content = revision.read('data/posts.json');
  if (content === null) throw new Error('Missing data/posts.json at comparison revision.');
  const rows = JSON.parse(content);
  if (!Array.isArray(rows)) throw new Error('Invalid data/posts.json.');
  const entries = rows.filter(post => reportPath.test(String(post?.href).replace(/^\//, ''))).map(post => {
    if (!post.id) throw new Error('Missing published report ID.');
    return [post.id, { ...post, path: post.href.replace(/^\//, ''), url: url(reportSiteUrl(post.href)) }];
  });
  const index = new Map(entries);
  if (index.size !== entries.length || new Set(entries.map(([, post]) => post.url)).size !== entries.length)
    throw new Error('Duplicate report ID or canonical URL.');
  return index;
}

function reportMetadata(post) {
  return [...fields.map(field => post[field] ?? null), [...new Set(post.tags ?? [])].sort()];
}

// Keep report-specific HTML, scripts, data and links. Ignore only publication
// scaffolding that changes no article content.
function normalizedSource(html) {
  return html.replace(/\r\n/g, '\n')
    .replace(/<!--(?:(?!-->)[\s\S])*-->/g, '')
    .replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=["']\/assets\/[^"'?]+)\?v=[\w.-]+(?=["'])/gi, '$1')
    .replace(/<meta\b(?=[^>]*\bname=["'](?:build-time|build-timestamp)["'])[^>]*>/gi, '');
}

function source(revision, path) {
  const value = revision.read(path);
  if (!value) throw new Error('Missing source for published page: ' + path);
  return normalizedSource(value);
}

function toolsContent(html) {
  const main = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)?.[0];
  if (!main) throw new Error('Research Tool source has no complete main element.');
  return [
    main,
    html.match(/<title\b[^>]*>[\s\S]*?<\/title>/i)?.[0],
    ...html.matchAll(/<meta\b(?=[^>]*\bname=["']description["'])[^>]*>/gi)
  ].flat().filter(Boolean);
}

function edition(revision) {
  const data = revision.read(POINTER);
  if (data === null) return '';
  const version = JSON.parse(data)?.version;
  if (!/^[a-f0-9]{64}$/.test(version)) throw new Error('Invalid H.10 current edition.');
  return version;
}

function redirects(revision) {
  const result = new Map();
  const routes = revision.read('functions/_report-link-targets.js') ?? '';
  const block = routes.match(/const RENAMED_REPORTS = Object\.freeze\(\{([\s\S]*?)\}\);/)?.[1] ?? '';
  for (const match of block.matchAll(/^\s*("(?:[^"\\]|\\.)+")\s*:\s*("(?:[^"\\]|\\.)+")\s*,?\s*$/gm)) {
    result.set(url(new URL(JSON.parse(match[1]), ORIGIN).href), url(new URL(JSON.parse(match[2]), ORIGIN).href));
  }
  for (const line of (revision.read('_redirects') ?? '').split(/\r?\n/)) {
    const [from, to, status] = line.trim().split(/\s+/);
    if (!['301', '308'].includes(status) || !from?.startsWith('/') || !to) continue;
    const old = ownUrl(new URL(from, ORIGIN).href);
    const target = ownUrl(new URL(to, ORIGIN).href);
    if (old && target) result.set(old, target);
  }
  return result;
}

function sessionIntent(post) {
  const date = post.reportDate || post.date;
  if (post.type !== 'daily' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const address = url(ORIGIN + marketDatePath(date, post.lang === 'en' ? 'en' : 'ko'));
  return {
    url: address, type: 'added', version: fingerprint('daily-session', address, post.url),
    kind: 'session', date, report: post.url, reportId: post.id
  };
}

// Reconfirm unresolved intentions against the deployed tree even when that
// URL produced no event in the latest Git range (such as a withdrawn redirect).
export function intentionsAt(revision) {
  const posts = catalog(revision);
  const byUrl = new Map([...posts.values()].map(post => [post.url, post]));
  const routes = redirects(revision);
  return entry => {
    const { url: address, kind, type } = entry;
    const post = byUrl.get(address);
    const redirect = routes.get(address);
    const path = decodeURIComponent(new URL(address).pathname).slice(1);
    if (type === 'moved') {
      return !post && redirect === entry.target ? entry : null;
    }
    if (type === 'removed') {
      const exists = kind === 'tool' ? revision.paths.has(path + 'index.html')
        : revision.paths.has(path + '.html') || revision.paths.has(path + '.htm');
      return !post && !redirect && !exists ? entry : null;
    }
    if (redirect) return null;
    if (kind === 'session') {
      const daily = posts.get(entry.reportId);
      const current = daily && sessionIntent(daily);
      return current?.url === address ? current : null;
    }
    if (kind === 'report' && post) {
      return fingerprint('report', reportMetadata(post), source(revision, post.path)) === entry.version ? entry : null;
    }
    if (kind === 'tool' && revision.paths.has(path + 'index.html')) {
      const current = entry.edition ? edition(revision) : '';
      const content = toolsContent(source(revision, path + 'index.html'));
      return fingerprint('tool', content, current) === entry.version ? entry : null;
    }
    return null;
  };
}

export function detectChanges(before, after, changedPaths) {
  const oldPosts = catalog(before);
  const posts = catalog(after);
  const changed = new Set(changedPaths);
  const oldRedirects = redirects(before);
  const newRedirects = redirects(after);
  const liveUrls = new Set(Array.from(posts.values(), post => post.url));
  const out = new Map();
  const add = (url, type, versionParts, fields = {}) => {
    if (out.has(url)) throw new Error('Conflicting change intents for ' + url);
    out.set(url, { url, type, version: fingerprint(...versionParts), ...fields });
  };
  const remove = (address, kind, path) => {
    if (liveUrls.has(address)) return;
    const target = newRedirects.get(address);
    if (target) {
      add(address, 'moved', ['moved', target], { kind, target });
    } else if (!after.paths.has(path)) {
      add(address, 'removed', ['removed'], { kind });
    } else {
      throw new Error('Removed catalog route still has source and no declared redirect: ' + address);
    }
  };

  for (const post of posts.values()) {
    const old = oldPosts.get(post.id);
    const moved = old && old.url !== post.url;
    const metadata = reportMetadata(post);
    const metadataChanged = !old || fingerprint(metadata) !== fingerprint(reportMetadata(old));
    if (!old || moved || metadataChanged || changed.has(post.path)) {
      const html = source(after, post.path);
      const bodyChanged = old && changed.has(post.path) && html !== source(before, old.path);
      if (!old || moved || metadataChanged || bodyChanged) {
        add(post.url, !old || moved ? 'added' : 'updated', ['report', metadata, html], { kind: 'report' });
      }
    }
    if (moved) remove(old.url, 'report', old.path);
    const session = !old && sessionIntent(post);
    if (session && !out.has(session.url)) out.set(session.url, session);
  }
  for (const [id, old] of oldPosts) if (!posts.has(id)) remove(old.url, 'report', old.path);

  const oldEdition = edition(before);
  const currentEdition = edition(after);
  const toolFiles = [...new Set([...before.paths, ...after.paths])].filter(path => toolsPath.test(path));
  for (const path of toolFiles) {
    const address = url(ORIGIN + '/' + path.slice(0, -'index.html'.length));
    const fx = path.endsWith('/asian-currency-comparison/index.html');
    if (!changed.has(path) && (!fx || oldEdition === currentEdition)) continue;
    if (!after.paths.has(path)) {
      remove(address, 'tool', path);
      continue;
    }
    const content = toolsContent(source(after, path));
    const previous = before.paths.has(path) ? toolsContent(source(before, path)) : null;
    const versionParts = ['tool', content, fx ? currentEdition : ''];
    if (fx && !currentEdition) throw new Error('H.10 tool has no current edition.');
    if (!previous || fingerprint(...versionParts) !== fingerprint('tool', previous, fx ? oldEdition : '')) {
      add(address, previous ? 'updated' : 'added', versionParts, { kind: 'tool', ...(fx ? { edition: currentEdition } : {}) });
    }
  }
  // A separately maintained redirect can appear after the original source move.
  for (const [address, target] of newRedirects) {
    if (target !== oldRedirects.get(address) && !out.has(address) && !liveUrls.has(address)) {
      add(address, 'moved', ['moved', target], { kind: 'redirect', target });
    }
  }
  return [...out.values()];
}

export function changesBetween(before, after) {
  requireAncestor(before, after);
  if (before === after) return [];
  const changedPaths = git('diff', '--name-only', '-z', '--no-renames', before, after).split('\0');
  return detectChanges(tree(before), tree(after), changedPaths);
}
