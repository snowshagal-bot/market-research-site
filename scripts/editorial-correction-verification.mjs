import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual as equal } from 'node:util';
import { SEARCH_INDEX_PATH, isSearchMetadataPath, searchIndexArtifactWriters } from '../functions/api/_search-index.js';
import { isSearchShardPath, readCanonicalShards, SHARD_MANIFEST, verifySearchShards } from '../functions/api/_search-shards.js';
import { PUBLICATION_OWNER_ID as APPROVER_ID } from '../functions/api/_publication-queue.js';
import { extractGlossaryTerms } from '../functions/_glossary.js';
import { parseAndValidateTags, translationPartners } from '../functions/_tags.js';
import { calculateReadingMinutes, extractReportText } from './build-search-index.mjs';
import { diffCheckProblems, gitOutput } from './report-source-invariant.mjs';

export const REPOSITORY_ID = 1328765863;
export { APPROVER_ID };
const MAIN = 'refs/heads/main';
const WORKFLOW_REF = 'snowshagal-bot/market-research-site/.github/workflows/verify.yml@' + MAIN;
const commitHash = /^[0-9a-f]{40}$/;
const sha256 = /^[0-9a-f]{64}$/;
const editable = ['title', 'seoTitle', 'subtitle', 'description', 'summary', 'tags', 'takeaway',
  'updatedAt', 'readingMinutes', 'reportLinkReviewAt'];
const postFiles = ['data/posts.json', 'data/posts.js'];
const allowedData = new Set([...postFiles, ...searchIndexArtifactWriters([]).map(a => a.path)]);

function requireEditorial(condition, message) {
  if (!condition) throw new Error('Editorial correction: ' + message);
}

export function editorialDispatch(env) {
  requireEditorial(env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_ACTIONS === 'true' && env.GITHUB_REF === MAIN
    && env.GITHUB_REPOSITORY_ID === String(REPOSITORY_ID) && env.GITHUB_ACTOR_ID === String(APPROVER_ID)
    && env.GITHUB_WORKFLOW_REF === WORKFLOW_REF && env.GITHUB_EVENT_PATH,
  'approval must be a repository-owner dispatch on main');
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  requireEditorial(event.repository?.id === REPOSITORY_ID && event.sender?.id === APPROVER_ID
    && ['main', MAIN].includes(event.ref),
  'GitHub dispatch payload does not match the authorized workflow');
  const { editorial_base: base, editorial_head: head, editorial_reports: reports } = event.inputs ?? {};
  requireEditorial(typeof reports === 'string', 'report hash manifest is required');
  return { base, head, reports: JSON.parse(reports) };
}

function reportPath(path) {
  if (typeof path !== 'string' || !/^reports\/.+\.html$/i.test(path) || /[\\\x00-\x1f]/.test(path)) return false;
  return path.split('/').every(part => part && part !== '.' && part !== '..');
}

function byId(rows, label) {
  requireEditorial(Array.isArray(rows), label + ' must be an array');
  const result = new Map();
  for (const row of rows) {
    requireEditorial(typeof row?.id === 'string' && row.id && !result.has(row.id), 'invalid or duplicate ID in ' + label);
    result.set(row.id, row);
  }
  return result;
}

function sameIds(left, right) {
  return left.size === right.size && [...left.keys()].every(id => right.has(id));
}

const withoutFields = (item, fields) => Object.fromEntries(Object.entries(item).filter(([key]) => !fields.includes(key)));

async function checkData(read, parent, commit, path, html, sharded, storage) {
  const before = name => JSON.parse(read(parent, name));
  const after = name => JSON.parse(read(commit, name));
  const oldPosts = byId(before('data/posts.json'), 'parent posts');
  const posts = byId(after('data/posts.json'), 'posts');
  const standalone = storage === 'sharded-only';
  const oldRows = standalone ? await readCanonicalShards(name => read(parent, name), [...oldPosts.values()]) : before(SEARCH_INDEX_PATH);
  const searchRows = standalone ? await readCanonicalShards(name => read(commit, name), [...posts.values()]) : after(SEARCH_INDEX_PATH);
  const oldSearch = byId(oldRows, 'parent search');
  const search = byId(searchRows, 'search');
  requireEditorial(sameIds(oldPosts, posts) && sameIds(oldSearch, search) && sameIds(posts, search)
    && equal([...oldSearch.keys()], [...search.keys()]), 'post/search IDs or search row order changed');

  const matches = [...oldPosts.values()].filter(post => post.href === path);
  requireEditorial(matches.length === 1, 'approved path must identify one existing published report');
  const [original] = matches;
  const updated = posts.get(original.id);
  requireEditorial(equal(withoutFields(original, editable), withoutFields(updated, editable)),
    'immutable post identity, dates, locale, translation group or other metadata changed');
  requireEditorial(typeof updated.updatedAt === 'string' && Number.isFinite(Date.parse(updated.updatedAt))
    && updated.updatedAt !== original.updatedAt && !Object.hasOwn(updated, 'reportLinkReviewAt')
    && typeof updated.title === 'string' && updated.title.trim() && typeof updated.description === 'string',
  'invalid managed metadata for an HTML replacement');
  requireEditorial(Array.isArray(updated.tags) && equal(parseAndValidateTags(updated.tags, [], after('data/tags.json')).tags, updated.tags),
    'invalid managed tags');
  requireEditorial(/<!doctype\s+html/i.test(html) && /<html(?:\s|>)/i.test(html) && /<\/html>/i.test(html),
    'replacement must be a standalone report');
  const lang = updated.lang === 'en' ? 'en' : 'ko';
  requireEditorial(updated.readingMinutes === calculateReadingMinutes(html, lang, updated.type), 'reading time differs from the replacement HTML');

  const partners = new Set(translationPartners([...oldPosts.values()], original).map(post => post.id));
  for (const [id, oldPost] of oldPosts) {
    if (id === original.id) continue;
    const post = posts.get(id);
    const oldEntry = oldSearch.get(id);
    if (partners.has(id) && !equal(post, oldPost)) {
      requireEditorial(equal(post, { ...oldPost, tags: updated.tags })
        && equal(search.get(id), { ...oldEntry, tags: updated.tags }), 'unexpected translation metadata change: ' + id);
    } else {
      requireEditorial(equal(post, oldPost) && equal(search.get(id), oldEntry), 'unrelated post or search row changed: ' + id);
    }
  }

  const expectedSearch = {
    ...oldSearch.get(original.id),
    category: updated.type,
    typeLabel: updated.typeLabel,
    title: updated.title,
    subtitle: updated.subtitle,
    date: updated.reportDate,
    summary: updated.summary || updated.description,
    tags: updated.tags,
    readingMinutes: updated.readingMinutes,
    coverImage: updated.coverImage ? '/' + updated.coverImage.replace(/^\/+/, '') : '',
    bodyText: extractReportText(html, { editorialCorrection: true }),
    glossaryTerms: extractGlossaryTerms(html)
  };
  requireEditorial(equal(search.get(original.id), expectedSearch), 'search row differs from published metadata or HTML');
  requireEditorial(read(commit, 'data/posts.js') === 'window.RESEARCH_POSTS = ' + JSON.stringify([...posts.values()], null, 2) + ';\n',
    'posts.js differs from posts.json');
  const shards = sharded ? await verifySearchShards(name => read(commit, name), searchRows, [...posts.values()], storage) : null;
  const parentShards = sharded ? await verifySearchShards(name => read(parent, name), oldRows, [...oldPosts.values()], storage) : null;
  const writers = searchIndexArtifactWriters(searchRows, [...posts.values()], shards?.browser, standalone);
  for (const artifact of writers) {
    requireEditorial(read(commit, artifact.path) === artifact.build(), 'search artifact differs: ' + artifact.path);
  }
  if (standalone) {
    for (const artifact of searchIndexArtifactWriters(oldRows, [...oldPosts.values()], parentShards.browser, true)) {
      requireEditorial(read(parent, artifact.path) === artifact.build(), 'parent search artifact differs: ' + artifact.path);
      if (isSearchMetadataPath(artifact.path)) parentShards.paths.add(artifact.path);
    }
    for (const artifact of writers) if (isSearchMetadataPath(artifact.path)) shards.paths.add(artifact.path);
  }
  return { before: parentShards?.paths, after: shards?.paths };
}

export async function verifyEditorialRange({ cwd, base, head, reports }, checkedOutHead) {
  requireEditorial(typeof base === 'string' && typeof head === 'string' && commitHash.test(base)
    && commitHash.test(head) && base !== head && Array.isArray(reports) && reports.length > 0,
  'expected distinct full commit SHAs and a nonempty manifest');
  const git = (...args) => gitOutput(cwd, ...args);
  const ancestry = git('rev-list', '--first-parent', checkedOutHead).toString().trim().split('\n');
  requireEditorial(ancestry.includes(head) && ancestry.indexOf(base) > ancestry.indexOf(head), 'range is outside the checked-out main history');
  const commits = git('rev-list', '--first-parent', '--reverse', base + '..' + head).toString().trim().split('\n');
  requireEditorial(commits.length === reports.length, 'manifest must contain one entry per managed correction commit');
  const blob = (ref, path) => {
    const entry = git('--literal-pathspecs', 'ls-tree', '-z', ref, '--', path).toString('utf8');
    const match = /^100644 blob ([0-9a-f]{40})\t([^\0]+)\0$/.exec(entry);
    requireEditorial(match?.[2] === path, 'expected regular tracked file: ' + path);
    return git('cat-file', 'blob', match[1]);
  };
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  let parent = base;
  for (const [index, commit] of commits.entries()) {
    const record = reports[index];
    requireEditorial(record && reportPath(record.path) && typeof record.before === 'string' && sha256.test(record.before)
      && typeof record.after === 'string' && sha256.test(record.after) && record.before !== record.after
      && Object.keys(record).length === 3, 'invalid path or SHA-256 in manifest entry ' + (index + 1));
    requireEditorial(git('rev-list', '--parents', '-n', '1', commit).toString().trim() === commit + ' ' + parent,
      'approved range must consist of consecutive single-parent commits');
    const whitespace = spawnSync('git', ['diff', '--check', parent, commit], { cwd, encoding: 'utf8' });
    requireEditorial(whitespace.status === 0 || (whitespace.status === 2 && whitespace.stdout
      && !diffCheckProblems(whitespace.stdout)), 'Git diff check failed or found whitespace or conflict markers');
    const changed = git('diff', '--no-renames', '--name-status', '-z', parent, commit, '--').toString('utf8').split('\0');
    changed.pop();
    const paths = new Set();
    const tracked = ref => git('ls-tree', '-r', '--name-only', '-z', ref, '--', 'data').toString('utf8').split('\0');
    const beforeData = tracked(parent);
    const afterData = tracked(commit);
    const sharded = beforeData.includes(SHARD_MANIFEST);
    requireEditorial(sharded === afterData.includes(SHARD_MANIFEST), 'a correction cannot activate or retire search sharding');
    const storageAt = ref => JSON.parse(blob(ref, SHARD_MANIFEST).toString('utf8')).storage;
    const storage = sharded ? storageAt(parent) : undefined;
    if (sharded) requireEditorial(storage === storageAt(commit), 'a correction cannot change search storage mode');
    const standalone = storage === 'sharded-only';
    const isGeneratedShard = name => isSearchShardPath(name) || standalone && isSearchMetadataPath(name);
    const beforeShards = new Set(beforeData.filter(isGeneratedShard));
    const afterShards = new Set(afterData.filter(isGeneratedShard));
    const expectedMetadata = !standalone && changed.some(isSearchMetadataPath)
      ? new Set(searchIndexArtifactWriters(JSON.parse(blob(commit, SEARCH_INDEX_PATH).toString('utf8'))).map(entry => entry.path))
      : new Set();
    for (let i = 0; i < changed.length; i += 2) {
      const [status, path] = changed.slice(i, i + 2);
      if (sharded && isGeneratedShard(path)) {
        const expected = beforeShards.has(path) ? afterShards.has(path) ? 'M' : 'D' : 'A';
        requireEditorial(status === expected, 'unexpected shard status: ' + path);
        continue;
      }
      if (standalone) requireEditorial(!['data/search-index.json', 'data/search-index-meta.js', 'data/search-index-body-ko.js',
        'data/search-index-body-en.js'].includes(path), 'legacy file changed in sharded-only mode');
      requireEditorial(status === 'M' && (path === record.path || allowedData.has(path) || expectedMetadata.has(path)),
        'unexpected path, deletion or move: ' + status + ' ' + path);
      paths.add(path);
      if (path !== record.path) blob(parent, path);
    }
    requireEditorial([record.path, ...postFiles].every(path => paths.has(path)), 'correction must change the approved report and its post lists');
    const replacement = blob(commit, record.path);
    requireEditorial(digest(blob(parent, record.path)) === record.before && digest(replacement) === record.after,
      'report bytes do not match the approved before/after SHA-256: ' + record.path);
    const approvedShards = await checkData((ref, path) => blob(ref, path).toString('utf8'), parent, commit,
      record.path, replacement.toString('utf8'), sharded, storage);
    if (sharded) {
      requireEditorial(sameIds(afterShards, approvedShards.after) && sameIds(beforeShards, approvedShards.before),
        'unexpected search shard files');
    }
    parent = commit;
  }
  return commits;
}
