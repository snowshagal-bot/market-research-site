import { legacyMetaRows } from './helpers/search-harness.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequestPost } from '../functions/api/publish.js';
import { createMockAuthEnv } from './helpers/auth-test-helper.mjs';
import { jpegFile } from './helpers/jpeg.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const tagsJsonFileContent = fs.readFileSync(path.join(rootDir, 'data', 'tags.json'), 'utf8');

const ADMIN_KEY = 'test-admin-key';
const originalFetch = globalThis.fetch;

function base64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * File contents reach a tree as blobs written first and named by hash, so the
 * recorded tree call carries shas where it used to carry text. Git treats the
 * two as the same thing; these mocks do too, putting each blob's content back
 * on the entry that names it so a test can still read what was committed.
 */
function restoreBlobContent(body, blobContents) {
  if (!Array.isArray(body?.tree)) return;
  for (const entry of body.tree) {
    if (entry && typeof entry.sha === 'string' && blobContents.has(entry.sha)) {
      entry.content = blobContents.get(entry.sha);
    }
  }
}

function githubMock(existingPosts = [], { searchIndex = null, searchIndexFail = false, searchIndexViaBlob = false } = {}) {
  const calls = [];
  const blobContents = new Map();
  let textBlobs = 0;
  const defaultIndex = searchIndex !== null ? searchIndex : existingPosts.map(p => ({
    id: p.id,
    lang: p.lang || 'ko',
    category: p.type || 'daily',
    title: p.title || 'Title',
    date: p.reportDate || p.date || '2026-08-10',
    tags: []
  }));

  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    const path = `${url.pathname}${url.search}`;
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, method: options.method || 'GET', body });
    if (path.includes('/contents/data/search-index-v3-manifest.json')) return new Response(null, { status: 404 });
    if (path.includes('/contents/data/search-index.json')) {
      if (searchIndexFail) return new Response('Not found', { status: 404 });
      if (searchIndexViaBlob) {
        return new Response(JSON.stringify({ content: '', encoding: 'none', sha: 'search-index-sha', size: 2434318 }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ content: base64(`${JSON.stringify(defaultIndex)}\n`) }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    let payload;
    if (path.includes('/contents/data/posts.json')) payload = { content: base64(`${JSON.stringify(existingPosts)}\n`) };
    else if (path.includes('/contents/data/tags.json')) payload = { content: base64(`${tagsJsonFileContent}\n`) };
    else if (path.endsWith('/git/ref/heads/main')) payload = { object: { sha: 'parent-sha' } };
    else if (path.endsWith('/git/commits/parent-sha')) payload = { tree: { sha: 'base-tree' } };
    else if (path.endsWith('/git/blobs/search-index-sha')) {
      // GitHub answers a blob read for application/vnd.github.raw+json with the
      // file itself, and with base64 inside JSON otherwise.
      const accept = new Headers(options.headers || {}).get('accept') || '';
      calls[calls.length - 1].accept = accept;
      if (accept.includes('vnd.github.raw')) return new Response(`${JSON.stringify(defaultIndex)}\n`, { status: 200 });
      payload = { content: base64(`${JSON.stringify(defaultIndex)}\n`), encoding: 'base64', sha: 'search-index-sha' };
    }
    else if (path.endsWith('/git/blobs') && body?.encoding === 'utf-8') {
      const sha = `text-blob-${++textBlobs}`;
      blobContents.set(sha, body.content);
      payload = { sha };
    }
    else if (path.endsWith('/git/blobs')) payload = { sha: 'cover-blob-sha' };
    else if (path.endsWith('/git/trees')) {
      restoreBlobContent(body, blobContents);
      payload = { sha: 'tree-sha' };
    }
    else if (path.endsWith('/git/commits')) payload = { sha: 'commit-sha' };
    else if (path.endsWith('/git/refs/heads/main')) payload = {};
    else throw new Error(`Unexpected GitHub request: ${path}`);
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return calls;
}

function atomicGithubMock({
  existingPosts = [],
  advancedPosts = [],
  advancedSha = 'advanced-sha',
  advanceAfterSnapshot = false,
  concurrentInitialRefs = 0
} = {}) {
  const calls = [];
  const commits = new Map();
  const trees = new Map();
  const defaultIndex = existingPosts.map(post => ({
    id: post.id,
    lang: post.lang || 'ko',
    category: post.type || 'daily',
    title: post.title || 'Title',
    date: post.reportDate || post.date || '2026-08-10',
    tags: post.tags || []
  }));
  let branchSha = 'base-sha';
  let contentReads = 0;
  let treeCounter = 0;
  let commitCounter = 0;
  let blobCounter = 0;
  const blobContents = new Map();
  let initialRefReads = 0;
  let releaseInitialRefs;
  const initialRefGate = concurrentInitialRefs > 0
    ? new Promise(resolve => { releaseInitialRefs = resolve; })
    : null;

  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    const path = `${url.pathname}${url.search}`;
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, method, body });

    if (path.endsWith('/git/ref/heads/main')) {
      if (concurrentInitialRefs > 0 && contentReads === 0 && initialRefReads < concurrentInitialRefs) {
        initialRefReads += 1;
        if (initialRefReads === concurrentInitialRefs) releaseInitialRefs();
        await initialRefGate;
        return Response.json({ object: { sha: 'base-sha' } });
      }
      if (advanceAfterSnapshot && contentReads >= 2 && branchSha === 'base-sha') branchSha = advancedSha;
      return Response.json({ object: { sha: branchSha } });
    }

    if (path.includes('/contents/data/posts.json')) {
      contentReads += 1;
      const ref = url.searchParams.get('ref');
      const posts = ref === advancedSha ? advancedPosts : existingPosts;
      return Response.json({ content: base64(`${JSON.stringify(posts)}\n`) });
    }
    if (path.includes('/contents/data/tags.json')) {
      contentReads += 1;
      return Response.json({ content: base64(`${tagsJsonFileContent}\n`) });
    }
    if (path.includes('/contents/data/search-index-v3-manifest.json')) return new Response(null, { status: 404 });
    if (path.includes('/contents/data/search-index.json')) {
      contentReads += 1;
      return Response.json({ content: base64(`${JSON.stringify(defaultIndex)}\n`) });
    }
    if (method === 'GET' && path.includes('/git/commits/')) {
      const sha = path.split('/').pop();
      if (sha === 'base-sha') return Response.json({ tree: { sha: 'base-tree' } });
      if (sha === advancedSha) return Response.json({ tree: { sha: 'advanced-tree' } });
      throw new Error(`Unexpected commit read: ${path}`);
    }
    if (method === 'POST' && path.endsWith('/git/blobs')) {
      blobCounter += 1;
      const sha = `blob-${blobCounter}`;
      if (body?.encoding === 'utf-8') blobContents.set(sha, body.content);
      return Response.json({ sha });
    }
    if (method === 'POST' && path.endsWith('/git/trees')) {
      treeCounter += 1;
      const sha = `tree-${treeCounter}`;
      restoreBlobContent(body, blobContents);
      trees.set(sha, body);
      return Response.json({ sha });
    }
    if (method === 'POST' && path.endsWith('/git/commits')) {
      commitCounter += 1;
      const sha = `commit-${commitCounter}`;
      commits.set(sha, body);
      return Response.json({ sha });
    }
    if (method === 'PATCH' && path.endsWith('/git/refs/heads/main')) {
      const candidate = commits.get(body.sha);
      if (!candidate || candidate.parents[0] !== branchSha) {
        return Response.json({ message: 'Update is not a fast forward' }, { status: 422 });
      }
      branchSha = body.sha;
      return Response.json({ object: { sha: branchSha } });
    }
    throw new Error(`Unexpected GitHub request: ${path}`);
  };

  return {
    calls,
    commits,
    trees,
    advancedPosts,
    get branchSha() { return branchSha; },
    branchTree() {
      const commit = commits.get(branchSha);
      return commit ? trees.get(commit.tree) : null;
    }
  };
}

let sharedAuthEnv = null;
async function getAuthEnv() {
  if (!sharedAuthEnv) {
    sharedAuthEnv = await createMockAuthEnv({ ADMIN_KEY, GITHUB_TOKEN: 'token', GITHUB_REPO: 'snowshagal-bot/market-research-site' });
  }
  return sharedAuthEnv;
}

function publishRequest({ type = 'daily', cover = null, shareCard = null, shareCardSource, seoTitle, coverThumbnail = null, lang = 'ko', translationGroup = '', reportDate = '2026-08-10', summary, takeaway, tags = null, html = null, description = '테스트 설명', title, subtitle } = {}, url = 'https://admin.snowshagal.com/api/publish', session = sharedAuthEnv?._authSession) {
  const form = new FormData();
  form.append('file', new File([html || '<!doctype html><html><body>report content with some words</body></html>'], 'report.html', { type: 'text/html' }));
  form.append('type', type);
  form.append('reportDate', reportDate);
  form.append('title', title ?? (type === 'basics' ? '시장을 읽는 기본' : '테스트 리포트'));
  form.append('subtitle', subtitle ?? '테스트 부제');
  form.append('description', description);
  if (summary !== undefined) form.append('summary', summary);
  if (takeaway !== undefined) form.append('takeaway', takeaway);
  if (tags !== null) {
    if (Array.isArray(tags)) tags.forEach(t => form.append('tags', t));
    else form.append('tags', tags);
  }
  form.append('filename', `${type}-report.html`);
  form.append('lang', lang);
  if (translationGroup) form.append('translationGroup', translationGroup);
  if (cover) form.append('cover', cover, cover.name);
  if (shareCard) form.append('shareCard', shareCard, shareCard.name);
  if (shareCardSource !== undefined) form.append('shareCardSource', shareCardSource);
  if (seoTitle !== undefined) form.append('seoTitle', seoTitle);
  if (coverThumbnail) form.append('coverThumbnail', coverThumbnail, coverThumbnail.name);
  const headers = {
    origin: new URL(url).origin,
    'x-admin-key': ADMIN_KEY
  };
  if (session) {
    headers['cookie'] = session.cookieHeader;
    headers['x-csrf-token'] = session.csrfToken;
  }
  return new Request(url, {
    method: 'POST',
    headers,
    body: form
  });
}

async function runPublish(options = {}) {
  const env = await getAuthEnv();
  const request = publishRequest(options, 'https://admin.snowshagal.com/api/publish', env._authSession);
  const response = await onRequestPost({ request, env });
  return { response, data: await response.json() };
}

test('publication makes optional document tags explicit before saving the uploaded report', async () => {
  const calls = githubMock();
  try {
    const source = '<!doctype html><title>Report</title><article><h1>Full text</h1><p>Conclusion</p></article>';
    const { response } = await runPublish({ html: source });
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    assert.equal(tree.find(entry => entry.path === 'reports/daily-report.html').content,
      '<!doctype html><html><head><title>Report</title></head><body><article><h1>Full text</h1><p>Conclusion</p></article></body></html>');
  } finally { globalThis.fetch = originalFetch; }
});

test('publishing returns broken and planned report link advisories without blocking the commit', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ html: `<!doctype html><html><body>
      <a href="/reports/mistyped">Mistyped</a>
      <a href="/reports/not-yet-published" data-report-pending>Coming later</a>
    </body></html>` });
    assert.equal(response.status, 200);
    assert.deepEqual(data.linkWarnings, [
      { check: 'links.broken-report', href: '/reports/mistyped' },
      { check: 'links.pending-report', href: '/reports/not-yet-published' }
    ]);
    assert.ok(calls.some(call => call.method === 'PATCH' && call.path.endsWith('/git/refs/heads/main')));
  } finally { globalThis.fetch = originalFetch; }
});

function repositoryReadRefs(calls) {
  return calls
    .filter(call => call.path.includes('/contents/data/posts.json') || call.path.includes('/contents/data/search-index.json'))
    .map(call => new URL(`https://api.github.test${call.path}`).searchParams.get('ref'));
}

test('atomic snapshot rejects an intervening publish and preserves its metadata', async () => {
  const interveningPost = {
    id: 'intervening-post',
    type: 'daily',
    lang: 'ko',
    reportDate: '2026-08-11',
    title: '먼저 게시된 리포트',
    href: 'reports/intervening.html'
  };
  const github = atomicGithubMock({
    advanceAfterSnapshot: true,
    advancedSha: 'intervening-publish-sha',
    advancedPosts: [interveningPost]
  });
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 409);
    assert.equal(data.error, 'REPOSITORY_CHANGED');
    assert.equal(data.message, '저장소가 변경되었습니다. 새로고침 후 다시 게시하세요.');
    assert.deepEqual(repositoryReadRefs(github.calls), ['base-sha', 'base-sha']);
    assert.equal(github.branchSha, 'intervening-publish-sha');
    assert.deepEqual(github.advancedPosts, [interveningPost]);
    assert.equal(github.calls.some(call => call.method === 'PATCH'), false);
    const commit = [...github.commits.values()][0];
    assert.deepEqual(commit.parents, ['base-sha']);
  } finally { globalThis.fetch = originalFetch; }
});

test('atomic snapshot rejects an unrelated PR advance and leaves the PR tree untouched', async () => {
  const github = atomicGithubMock({
    advanceAfterSnapshot: true,
    advancedSha: 'unrelated-pr-sha'
  });
  try {
    const { response, data } = await runPublish({ type: 'weekly' });
    assert.equal(response.status, 409);
    assert.equal(data.error, 'REPOSITORY_CHANGED');
    assert.deepEqual(repositoryReadRefs(github.calls), ['base-sha', 'base-sha']);
    assert.equal(github.branchSha, 'unrelated-pr-sha');
    assert.equal(github.calls.some(call => call.method === 'PATCH'), false);
    assert.equal([...github.trees.values()][0].base_tree, 'base-tree');
    assert.deepEqual([...github.commits.values()][0].parents, ['base-sha']);
  } finally { globalThis.fetch = originalFetch; }
});

test('unchanged main publishes every artifact in one exact-SHA commit', async () => {
  const github = atomicGithubMock();
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 200);
    assert.equal(data.ok, true);
    assert.deepEqual(repositoryReadRefs(github.calls), ['base-sha', 'base-sha']);
    const firstRef = github.calls.findIndex(call => call.path.endsWith('/git/ref/heads/main'));
    const firstContent = github.calls.findIndex(call => call.path.includes('/contents/data/'));
    assert.ok(firstRef >= 0 && firstRef < firstContent, 'baseSha must be fixed before repository data is read');
    assert.equal(github.commits.size, 1);
    assert.equal(github.trees.size, 1);
    const [commit] = github.commits.values();
    const [tree] = github.trees.values();
    assert.deepEqual(commit.parents, ['base-sha']);
    assert.equal(tree.base_tree, 'base-tree');
    assert.deepEqual(
      tree.tree.map(entry => entry.path).sort(),
      [
        'data/glossary.json',
        'data/posts.js',
        'data/posts.json',
        'data/search-index-body-en.js',
        'data/search-index-body-ko.js',
        'data/search-index-meta-v2-en.js',
        'data/search-index-meta-v2-ko.js',
        'data/search-index-meta.js',
        'data/search-index.json',
        'reports/daily-report.html'
      ].sort()
    );
    const patch = github.calls.find(call => call.method === 'PATCH');
    assert.deepEqual(patch.body, { sha: data.commitSha, force: false });
    assert.equal(github.branchSha, data.commitSha);
  } finally { globalThis.fetch = originalFetch; }
});

test('concurrent publishes allow one winner and return 409 for the loser without metadata loss', async () => {
  const github = atomicGithubMock({ concurrentInitialRefs: 2 });
  try {
    const results = await Promise.all([
      runPublish({ type: 'daily' }),
      runPublish({ type: 'weekly' })
    ]);
    const success = results.find(result => result.response.status === 200);
    const conflict = results.find(result => result.response.status === 409);
    assert.ok(success);
    assert.ok(conflict);
    assert.equal(conflict.data.error, 'REPOSITORY_CHANGED');
    assert.equal(github.branchSha, success.data.commitSha);
    const winningTree = github.branchTree();
    assert.ok(winningTree, 'the branch must point at the successful atomic tree');
    const publishedPosts = JSON.parse(winningTree.tree.find(entry => entry.path === 'data/posts.json').content);
    assert.equal(publishedPosts.length, 1);
    assert.equal(publishedPosts[0].id, success.data.id);
    assert.equal(github.commits.get(github.branchSha).parents[0], 'base-sha');
    for (const call of github.calls.filter(call => call.method === 'PATCH')) {
      assert.equal(call.body.force, false);
    }
  } finally { globalThis.fetch = originalFetch; }
});

test('atomic publish preserves pairing, inherited tags, reading time, cover, and share card behavior', async () => {
  const pairedPost = {
    id: 'ko-paired',
    type: 'daily',
    lang: 'ko',
    translationGroup: 'daily-pair',
    reportDate: '2026-08-10',
    title: '한국어 원문',
    tags: ['flows', 'rates'],
    readingMinutes: 3,
    href: 'reports/paired.html'
  };
  const github = atomicGithubMock({ existingPosts: [pairedPost] });
  const cover = new File([new Uint8Array([1, 2, 3])], 'cover.webp', { type: 'image/webp' });
  const shareCard = new File([new Uint8Array([4, 5, 6])], 'share.jpg', { type: 'image/jpeg' });
  const coverThumbnail = new File([new Uint8Array([7, 8, 9])], 'cover-450.webp', { type: 'image/webp' });
  try {
    const { response, data } = await runPublish({
      type: 'daily',
      lang: 'en',
      translationGroup: 'daily-pair',
      cover,
      shareCard,
      coverThumbnail
    });
    assert.equal(response.status, 200);
    const tree = github.branchTree().tree;
    const posts = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content);
    const published = posts.find(post => post.id === data.id);
    assert.equal(published.translationGroup, 'daily-pair');
    assert.deepEqual(published.tags, ['flows', 'rates']);
    assert.equal(published.readingMinutes, 3);
    assert.match(published.coverImage, /^covers\/.+\.webp$/);
    assert.match(published.shareCardImage, /^covers\/share\/.+\.jpg$/);
    assert.ok(tree.some(entry => entry.path === published.coverImage));
    assert.ok(tree.some(entry => entry.path === published.shareCardImage));
    // The homepage thumbnail lands beside the cover and is recorded, so the
    // cards offer exactly the file this commit holds.
    assert.equal(published.coverThumbnail, published.coverImage.replace(/\.webp$/, '-450.webp'));
    assert.ok(tree.some(entry => entry.path === published.coverThumbnail));
    assert.ok(tree.some(entry => entry.path === 'reports/en/daily-report.html'));
    const fromJs = JSON.parse(tree.find(entry => entry.path === 'data/posts.js').content.replace(/^window\.RESEARCH_POSTS = /, '').replace(/;\s*$/, ''));
    assert.deepEqual(fromJs, posts);
    assert.ok(tree.some(entry => entry.path === 'data/search-index.json'));
    assert.ok(tree.some(entry => entry.path === 'data/search-index-meta.js'));
    assert.ok(tree.some(entry => entry.path === 'data/search-index-body-ko.js'));
    assert.ok(tree.some(entry => entry.path === 'data/search-index-body-en.js'));
    assert.deepEqual(github.commits.get(github.branchSha).parents, ['base-sha']);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview, former production, and local publish requests are rejected before GitHub access', async () => {
  for (const url of ['https://branch.market-research-site.pages.dev/api/publish', 'https://market-research-site.pages.dev/api/publish', 'http://localhost:8788/api/publish']) {
    const calls = githubMock();
    const env = await getAuthEnv();
    try {
      const response = await onRequestPost({ request: publishRequest({}, url, env._authSession), env });
      assert.equal(response.status, 403);
      const data = await response.json();
      assert.ok(['PREVIEW_READ_ONLY', 'ADMIN_HOST_BLOCKED'].includes(data.error));
      assert.equal(calls.length, 0);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('publish validates language before GitHub access', async () => {
  for (const lang of ['', 'ja', 'english']) {
    const calls = githubMock();
    try {
      const { response, data } = await runPublish({ lang });
      assert.equal(response.status, 400);
      assert.equal(data.error, 'BAD_LANG');
      assert.equal(calls.length, 0);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('publishing without a cover preserves existing records and omits coverImage', async () => {
  const existing = [{ id: 'legacy', href: 'reports/old.html', type: 'daily', title: 'Old report' }];
  const calls = githubMock(existing);
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 200);
    assert.equal(data.coverImage, null);
    const treeCall = calls.find(call => call.path.endsWith('/git/trees'));
    // report + posts.json + posts.js + the seven search index artifacts
    assert.equal(treeCall.body.tree.length, 10);
    assert.equal(treeCall.body.tree.some(entry => entry.path.startsWith('covers/')), false);
    assert.ok(treeCall.body.tree.some(entry => entry.path === 'data/search-index.json'));
    assert.ok(treeCall.body.tree.some(entry => entry.path === 'data/search-index-meta.js'));
    assert.ok(treeCall.body.tree.some(entry => entry.path === 'data/search-index-body-ko.js'));
    assert.ok(treeCall.body.tree.some(entry => entry.path === 'data/search-index-body-en.js'));
    assert.equal(treeCall.body.tree.some(entry => entry.path === 'data/search-index.js'), false);
    const postsEntry = treeCall.body.tree.find(entry => entry.path === 'data/posts.json');
    const posts = JSON.parse(postsEntry.content);
    assert.deepEqual(posts.find(post => post.id === 'legacy'), existing[0]);
    assert.equal(Object.hasOwn(posts.find(post => post.id !== 'legacy'), 'coverImage'), false);
    assert.equal(Object.hasOwn(posts.find(post => post.id !== 'legacy'), 'summary'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publishing Market Basics with a cover stores a binary blob and coverImage metadata', async () => {
  const calls = githubMock();
  const cover = new File([new Uint8Array([1, 2, 3, 4])], 'cover.png', { type: 'image/png' });
  try {
    const { response, data } = await runPublish({ type: 'basics', cover });
    assert.equal(response.status, 200);
    assert.match(data.coverImage, /^covers\/2026-08-10-basics-[a-z0-9]+\.png$/);
    const blobCall = calls.find(call => call.path.endsWith('/git/blobs') && call.body?.encoding === 'base64');
    assert.deepEqual(blobCall.body, { content: 'AQIDBA==', encoding: 'base64' });
    const treeCall = calls.find(call => call.path.endsWith('/git/trees'));
    const coverEntry = treeCall.body.tree.find(entry => entry.path === data.coverImage);
    assert.equal(coverEntry.sha, 'cover-blob-sha');
    const postsEntry = treeCall.body.tree.find(entry => entry.path === 'data/posts.json');
    const post = JSON.parse(postsEntry.content)[0];
    assert.equal(post.type, 'basics');
    assert.equal(post.typeLabel, '시장 입문');
    assert.equal(post.coverImage, data.coverImage);
    // No thumbnail was sent, so none is recorded and none is named: the
    // homepage card for this post shows the original, not a broken -450 file.
    assert.equal(Object.hasOwn(post, 'coverThumbnail'), false);
    assert.equal(treeCall.body.tree.filter(entry => /-450\.webp$/.test(entry.path)).length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publishing stores an optional trimmed homepage summary up to 500 characters', async () => {
  for (const [input, expected] of [
    ['  홈페이지 전용 요약  ', '홈페이지 전용 요약'],
    ['요'.repeat(520), '요'.repeat(500)],
    ['  AI 반도체\u2060·\u2060데이터센터\r\n\t규제  ', 'AI 반도체·데이터센터 규제'],
    ['\u2060' + '요'.repeat(500), '요'.repeat(500)],
    ['요'.repeat(499) + ' \n다음', '요'.repeat(499)],
    ['\u2060\r\n\t', undefined]
  ]) {
    const calls = githubMock();
    try {
      const { response, data } = await runPublish({ summary: input });
      assert.equal(response.status, 200);
      const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
      const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
      assert.equal(post.summary, expected);
      const entry = JSON.parse(tree.find(item => item.path === 'data/search-index.json').content).find(item => item.id === data.id);
      const meta = legacyMetaRows(tree.find(item => item.path === 'data/search-index-meta.js').content).find(item => item.id === data.id);
      assert.equal(entry.summary, expected || '테스트 설명');
      assert.equal(meta.summary, expected || '테스트 설명');
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('publishing stores the title and subtitle without word joiners or other invisible characters', async () => {
  // 2026-11-19: "한⁠·중 정상회담 …" was stored as extracted, so a typed "한·중" missed it in search.
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ title: '한⁠·중 정상회담​ 성적표﻿', subtitle: '열린 건 ⁠권리' });
    assert.equal(response.status, 200);
    const { post, entry } = publishedFromCalls(calls, data.id);
    assert.equal(post.title, '한·중 정상회담 성적표');
    assert.equal(post.subtitle, '열린 건 권리');
    assert.equal(entry.title, '한·중 정상회담 성적표');
  } finally { globalThis.fetch = originalFetch; }
});

/* ------------------------------------------ description (PR B1 invariant) */

function publishedFromCalls(calls, id) {
  const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
  const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === id);
  const entry = JSON.parse(tree.find(entry => entry.path === 'data/search-index.json').content).find(item => item.id === id);
  return { post, entry };
}

test('publish never stores a category sentence as a description, whichever client sent it', async () => {
  const cases = [
    ['ko', 'daily', '당일 시장의 핵심 흐름과 수급, 업종, 매크로 변수를 정리한 데일리 리포트.'],
    ['en', 'daily', '  A daily report on market trends,  investor flows, sectors, and macro drivers.\n'],
    ['ko', 'basics', '경제와 투자, 시장 구조의 기본 개념을 이해하기 쉽게 정리한 시장 공부.'],
    ['ko', 'note', '시장과 투자에 관한 생각을 자유롭게\u200B 정리한 투자 노트.']
  ];
  for (const [lang, type, description] of cases) {
    const calls = githubMock();
    try {
      const { response, data } = await runPublish({ lang, type, description });
      assert.equal(response.status, 200, description);
      const { post, entry } = publishedFromCalls(calls, data.id);
      // Blank is stored as an empty string, the way the manager stores a
      // cleared description; it is never the category sentence.
      assert.equal(post.description, '', description);
      assert.equal(entry.summary, '', 'no category sentence reaches the search index either');
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('publish keeps an editor\'s description, even one that reads like a category sentence', async () => {
  for (const [description, stored] of [
    ['  2026년 9월 4주차 한국 증시 주간 리포트. 코스피 +2.71%.  ', '2026년 9월 4주차 한국 증시 주간 리포트. 코스피 +2.71%.'],
    ['당일 시장의 핵심 흐름과 수급, 업종, 매크로 변수를 정리한 데일리 리포트입니다.', '당일 시장의 핵심 흐름과 수급, 업종, 매크로 변수를 정리한 데일리 리포트입니다.'],
    ['', '']
  ]) {
    const calls = githubMock();
    try {
      const { response, data } = await runPublish({ description, summary: '편집자 요약' });
      assert.equal(response.status, 200);
      const { post, entry } = publishedFromCalls(calls, data.id);
      assert.equal(post.description, stored);
      assert.equal(post.summary, '편집자 요약');
      assert.equal(entry.summary, '편집자 요약', 'the search summary is still summary || description');
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('English reports are stored under reports/en with language and translation metadata', async () => {
  const calls = githubMock([{ id: 'ko-source', href: 'reports/source.html', type: 'weekly', title: '원문', reportDate: '2026-08-10' }]);
  try {
    const { response, data } = await runPublish({ type: 'weekly', lang: 'en', translationGroup: 'ko-source' });
    assert.equal(response.status, 200);
    assert.equal(data.lang, 'en');
    assert.equal(data.translationGroup, 'ko-source');
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    assert.ok(tree.some(entry => entry.path === 'reports/en/weekly-report.html'));
    const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
    assert.equal(post.lang, 'en');
    assert.equal(post.translationGroup, 'ko-source');
    assert.equal(post.href, 'reports/en/weekly-report.html');
    assert.equal(post.typeLabel, 'Weekly');
  } finally { globalThis.fetch = originalFetch; }
});

test('translation pairing rejects a missing counterpart, a mismatched report date, or a different report type', async () => {
  for (const [existingPosts, options, expectedError] of [
    [[], { lang: 'en', translationGroup: 'missing-source' }, 'BAD_TRANSLATION_GROUP'],
    [[{ id: 'ko-source', type: 'daily', reportDate: '2026-08-04' }], { lang: 'en', type: 'daily', translationGroup: 'ko-source', reportDate: '2026-08-24' }, 'PAIR_DATE_MISMATCH'],
    // A Daily and a Weekly dated the same day are different reports (#126).
    [[{ id: 'ko-daily', type: 'daily', reportDate: '2026-09-11' }], { lang: 'en', type: 'weekly', translationGroup: 'ko-daily', reportDate: '2026-09-11' }, 'PAIR_TYPE_MISMATCH'],
    // A pair holds one post per language (#126): the 2026-11-11 EN Daily went
    // into the 11-10 group, which already had its EN edition.
    [[
      { id: 'ko-1110', type: 'daily', reportDate: '2026-11-10', title: '누운 세 이랑 중, 한 이랑이 일어섬' },
      { id: 'en-1110', type: 'daily', lang: 'en', reportDate: '2026-11-10', translationGroup: 'ko-1110', title: 'Three Rows Down, One Stands Again' }
    ], { lang: 'en', type: 'daily', translationGroup: 'ko-1110', reportDate: '2026-11-10' }, 'PAIR_LANGUAGE_TAKEN']
  ]) {
    const calls = githubMock(existingPosts);
    try {
      const { response, data } = await runPublish(options);
      assert.equal(response.status, 400);
      assert.equal(data.error, expectedError);
      assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('a pair that already has a post in this language is refused by name, in either direction', async () => {
  const ko = { id: 'ko-1110', type: 'daily', reportDate: '2026-11-10', title: '누운 세 이랑 중, 한 이랑이 일어섬', href: 'reports/ko-1110.html' };
  const en = { id: 'en-1110', type: 'daily', lang: 'en', reportDate: '2026-11-10', translationGroup: 'ko-1110', title: 'Three Rows Down, One Stands Again', href: 'reports/en/en-1110.html' };

  // A second EN post into the KO post's group: the EN post already there is named.
  let calls = githubMock([ko, en]);
  try {
    const { response, data } = await runPublish({ lang: 'en', translationGroup: 'ko-1110', reportDate: '2026-11-10' });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'PAIR_LANGUAGE_TAKEN');
    assert.match(data.message, /이미 English 게시물이 있습니다: Three Rows Down, One Stands Again · 2026-11-10/);
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
  } finally { globalThis.fetch = originalFetch; }

  // A second KO post into the same group, chosen through its EN post.
  calls = githubMock([ko, en]);
  try {
    const { response, data } = await runPublish({ lang: 'ko', translationGroup: 'ko-1110', reportDate: '2026-11-10' });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'PAIR_LANGUAGE_TAKEN');
    assert.match(data.message, /이미 한국어 게시물이 있습니다: 누운 세 이랑 중, 한 이랑이 일어섬/);
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
  } finally { globalThis.fetch = originalFetch; }

  // The group with only the KO post still takes its first EN edition.
  calls = githubMock([ko]);
  try {
    const { response, data } = await runPublish({ lang: 'en', translationGroup: 'ko-1110', reportDate: '2026-11-10' });
    assert.equal(response.status, 200);
    assert.equal(data.translationGroup, 'ko-1110');
  } finally { globalThis.fetch = originalFetch; }
});

test('a translation takes its pair\'s tags in the pair\'s order, and a different set of tags is refused', async () => {
  const koNote = { id: 'ko-note', type: 'note', lang: 'ko', reportDate: '2026-08-10', title: '원화 노트', tags: ['kospi', 'kosdaq', 'rates', 'fx'], href: 'reports/ko-note.html' };

  // The same four tags, picked in another order (2026-10-24 case): stored in the KO order.
  let calls = githubMock([koNote]);
  try {
    const { response, data } = await runPublish({ type: 'note', lang: 'en', translationGroup: 'ko-note', tags: ['rates', 'fx', 'kospi', 'kosdaq'] });
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
    assert.deepEqual(post.tags, ['kospi', 'kosdaq', 'rates', 'fx']);
  } finally { globalThis.fetch = originalFetch; }

  // A different set leaves the pair disagreeing: refused before any write.
  for (const tags of [['kospi', 'kosdaq', 'rates'], ['kospi', 'kosdaq', 'rates', 'fx', 'flows']]) {
    calls = githubMock([koNote]);
    try {
      const { response, data } = await runPublish({ type: 'note', lang: 'en', translationGroup: 'ko-note', tags });
      assert.equal(response.status, 400);
      assert.equal(data.error, 'PAIR_TAG_MISMATCH');
      assert.match(data.message, /번역 짝의 태그: KOSPI/);
      assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    } finally { globalThis.fetch = originalFetch; }
  }

  // A post with no pair keeps its tags as picked.
  calls = githubMock([]);
  try {
    const { response, data } = await runPublish({ type: 'note', tags: ['rates', 'fx'] });
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
    assert.deepEqual(post.tags, ['rates', 'fx']);
  } finally { globalThis.fetch = originalFetch; }
});

test('unsupported and oversized cover files are rejected before GitHub writes', async () => {
  for (const [cover, expectedStatus, expectedError] of [
    [new File(['gif'], 'cover.gif', { type: 'image/gif' }), 400, 'BAD_COVER_TYPE'],
    [new File([new Uint8Array(4 * 1024 * 1024 + 1)], 'cover.webp', { type: 'image/webp' }), 413, 'COVER_TOO_LARGE']
  ]) {
    const calls = githubMock();
    try {
      const { response, data } = await runPublish({ cover });
      assert.equal(response.status, expectedStatus);
      assert.equal(data.error, expectedError);
      assert.equal(calls.length, 0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});

test('publish fails closed when search-index fetch fails (no commit created)', async () => {
  const calls = githubMock([], { searchIndexFail: true });
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_READ_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    assert.equal(calls.some(call => call.path.endsWith('/git/commits')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish reads an oversized search index as its raw Git blob', async () => {
  const calls = githubMock([], { searchIndexViaBlob: true });
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 200);
    assert.equal(data.ok, true);
    // Raw, never base64 inside JSON: those copies pushed a publish past the
    // Worker memory limit (Cloudflare 1102) once the index passed 10 MB.
    const blobRead = calls.find(call => call.path.endsWith('/git/blobs/search-index-sha'));
    assert.ok(blobRead);
    assert.equal(blobRead.accept, 'application/vnd.github.raw+json');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish fails closed when posts and search-index counts mismatch', async () => {
  const existing = [{ id: 'post-1', href: 'reports/1.html', type: 'daily', title: 'P1' }];
  // Search index has 0 items while posts has 1
  const calls = githubMock(existing, { searchIndex: [] });
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_INTEGRITY_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('duplicate search index ID updates existing entry without duplicate append', async () => {
  // If report has same ID, it replaces the search entry rather than pushing duplicates
  const existing = [];
  const calls = githubMock(existing);
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const searchIdxEntry = tree.find(entry => entry.path === 'data/search-index.json');
    const index = JSON.parse(searchIdxEntry.content);
    assert.equal(index.length, 1);
    assert.equal(index[0].id, data.id);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish rejects equal-length but mismatched ID sets with SEARCH_INDEX_INTEGRITY_FAILED (no commit created)', async () => {
  const posts = [
    { id: 'post-A', href: 'reports/a.html', type: 'daily', title: 'Post A' },
    { id: 'post-B', href: 'reports/b.html', type: 'daily', title: 'Post B' }
  ];
  const searchIndex = [
    { id: 'post-A', lang: 'ko', category: 'daily', title: 'Post A', date: '2026-08-10', tags: [] },
    { id: 'post-C', lang: 'ko', category: 'daily', title: 'Post C', date: '2026-08-10', tags: [] }
  ];

  const calls = githubMock(posts, { searchIndex });
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_INTEGRITY_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    assert.equal(calls.some(call => call.path.endsWith('/git/commits')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish rejects duplicate IDs in search index with SEARCH_INDEX_INTEGRITY_FAILED (no commit created)', async () => {
  const posts = [
    { id: 'post-A', href: 'reports/a.html', type: 'daily', title: 'Post A' },
    { id: 'post-B', href: 'reports/b.html', type: 'daily', title: 'Post B' }
  ];
  const searchIndex = [
    { id: 'post-A', lang: 'ko', category: 'daily', title: 'Post A', date: '2026-08-10', tags: [] },
    { id: 'post-A', lang: 'ko', category: 'daily', title: 'Post A duplicate', date: '2026-08-10', tags: [] }
  ];

  const calls = githubMock(posts, { searchIndex });
  try {
    const { response, data } = await runPublish();
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_INTEGRITY_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    assert.equal(calls.some(call => call.path.endsWith('/git/commits')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish validates canonical tags and rejects unknown tags', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ tags: ['rates', 'invalid_random_tag'] });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'BAD_TAGS');
    const writeCalls = calls.filter(c => c.method === 'POST' || c.method === 'PATCH');
    assert.equal(writeCalls.length, 0, 'No mutation calls should be made on validation failure');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish automatically calculates readingMinutes and synchronizes tags in posts and searchIndex', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ tags: ['rates', 'semiconductors'] });
    assert.equal(response.status, 200);

    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const postsEntry = tree.find(entry => entry.path === 'data/posts.json');
    const searchIdxEntry = tree.find(entry => entry.path === 'data/search-index.json');

    const posts = JSON.parse(postsEntry.content);
    const searchIndex = JSON.parse(searchIdxEntry.content);

    assert.equal(posts.length, 1);
    assert.equal(searchIndex.length, 1);

    assert.deepEqual(posts[0].tags, ['rates', 'semiconductors']);
    assert.deepEqual(searchIndex[0].tags, ['rates', 'semiconductors']);
    assert.equal(posts[0].readingMinutes, 3);
    assert.equal(searchIndex[0].readingMinutes, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish inherits canonical tags from translation counterpart when not specified', async () => {
  const existingPost = {
    id: '2026-08-10-daily-ko-item',
    type: 'daily',
    lang: 'ko',
    reportDate: '2026-08-10',
    translationGroup: 'daily-2026-08-10',
    title: '한국어 원본',
    tags: ['flows', 'rates'],
    readingMinutes: 3,
    href: 'reports/ko.html'
  };
  const calls = githubMock([existingPost]);
  try {
    const { response, data } = await runPublish({
      lang: 'en',
      reportDate: '2026-08-10',
      translationGroup: 'daily-2026-08-10'
      // tags is omitted -> should inherit from existingPost
    });
    assert.equal(response.status, 200);

    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const postsEntry = tree.find(entry => entry.path === 'data/posts.json');
    const posts = JSON.parse(postsEntry.content);

    const enPost = posts.find(p => p.lang === 'en');
    assert.ok(enPost);
    assert.deepEqual(enPost.tags, ['flows', 'rates']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish rejects 6 unique tags with BAD_TAGS 400', async () => {
  const calls = githubMock([]);
  try {
    const { response, data } = await runPublish({
      tags: ['flows', 'rates', 'fx', 'fed', 'gold', 'semiconductors']
    });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'BAD_TAGS');
    assert.equal(calls.length, 0, 'No GitHub calls should be made on validation failure');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish normalizes duplicate tags without rejecting', async () => {
  const calls = githubMock([]);
  try {
    const { response, data } = await runPublish({
      tags: ['flows', 'flows', 'rates']
    });
    assert.equal(response.status, 200);

    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const postsEntry = tree.find(entry => entry.path === 'data/posts.json');
    const posts = JSON.parse(postsEntry.content);
    assert.deepEqual(posts[0].tags, ['flows', 'rates']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

/* ------------------------------- the TODAY one-liner rides with a Daily */

test('a Daily stores its TODAY one-liner beside, not instead of, the summary', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({
      type: 'daily',
      summary: '리포트 전체를 두세 문장으로 설명하는 요약.',
      takeaway: '  지수는  되돌렸지만\n 거래대금은 따라오지 않았다.  '
    });
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;

    const fromJson = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
    assert.equal(fromJson.takeaway, '지수는 되돌렸지만 거래대금은 따라오지 않았다.');
    // Two fields, two meanings: the summary is untouched by the addition.
    assert.equal(fromJson.summary, '리포트 전체를 두세 문장으로 설명하는 요약.');

    // posts.js is generated from the same array, so it must agree.
    const js = tree.find(entry => entry.path === 'data/posts.js').content;
    const fromJs = JSON.parse(js.replace(/^window\.RESEARCH_POSTS = /, '').replace(/;\s*$/, '')).find(item => item.id === data.id);
    assert.deepEqual(fromJs, fromJson);

    // The search index keeps its own contract; the one-liner is not part of it.
    const index = JSON.parse(tree.find(entry => entry.path === 'data/search-index.json').content).find(item => item.id === data.id);
    assert.equal(index.summary, '리포트 전체를 두세 문장으로 설명하는 요약.');
    assert.equal('takeaway' in index, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('only a Daily is allowed to carry one', async () => {
  for (const type of ['weekly', 'research', 'basics', 'note']) {
    const calls = githubMock();
    try {
      const { response, data } = await runPublish({ type, takeaway: '이 문구는 저장되면 안 된다.' });
      assert.equal(response.status, 200);
      const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
      const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
      assert.equal('takeaway' in post, false, `${type} must not store a TODAY one-liner`);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('a Daily with no one-liner simply has no field', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ type: 'daily' });
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
    assert.equal('takeaway' in post, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('an over-long one-liner is cut at the stored limit', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ type: 'daily', takeaway: '가'.repeat(520) });
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const post = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content).find(item => item.id === data.id);
    assert.equal(post.takeaway.length, 400);
  } finally { globalThis.fetch = originalFetch; }
});

test('existing posts are not backfilled', async () => {
  const existing = [
    { id: 'ko-old', href: 'reports/old.html', type: 'daily', lang: 'ko', title: '지난 리포트', reportDate: '2026-08-05' }
  ];
  const calls = githubMock(existing);
  try {
    const { response } = await runPublish({ type: 'daily', takeaway: '새 리포트의 한 줄.' });
    assert.equal(response.status, 200);
    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
    const posts = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content);
    const old = posts.find(item => item.id === 'ko-old');
    assert.equal('takeaway' in old, false, 'past reports keep whatever they had');
  } finally { globalThis.fetch = originalFetch; }
});

test('publish creates raw physical href in posts.json/posts.js and clean public URL in search index without .html extension', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({
      type: 'daily',
      lang: 'ko',
      title: '테스트 리포트',
      reportDate: '2026-08-28'
    });
    assert.equal(response.status, 200);

    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;

    // 1. posts.json: href must keep raw .html path
    const postsJsonContent = tree.find(entry => entry.path === 'data/posts.json').content;
    const posts = JSON.parse(postsJsonContent);
    const publishedPost = posts.find(item => item.id === data.id);
    assert.ok(publishedPost);
    assert.match(publishedPost.href, /^reports\/.+\.html$/i, 'posts.json must store physical .html href');
    assert.equal(publishedPost.href, 'reports/daily-report.html');

    // 2. posts.js: href must agree with posts.json
    const postsJsContent = tree.find(entry => entry.path === 'data/posts.js').content;
    const postsFromJs = JSON.parse(postsJsContent.replace(/^window\.RESEARCH_POSTS\s*=\s*/, '').replace(/;\s*$/, ''));
    const postInJs = postsFromJs.find(item => item.id === data.id);
    assert.ok(postInJs);
    assert.equal(postInJs.href, publishedPost.href);

    // 3. search-index.json: url must be clean URL without .html
    const searchIndexJsonContent = tree.find(entry => entry.path === 'data/search-index.json').content;
    const searchIndex = JSON.parse(searchIndexJsonContent);
    const searchItem = searchIndex.find(item => item.id === data.id);
    assert.ok(searchItem);
    assert.equal(searchItem.url, '/reports/daily-report');
    assert.doesNotMatch(searchItem.url, /\.html?($|[?#])/i, 'search-index.json url must be clean URL without .html');

    // 4. search-index-meta.js: url must be clean URL without .html
    const searchMetaJsContent = tree.find(entry => entry.path === 'data/search-index-meta.js').content;
    const searchMeta = legacyMetaRows(searchMetaJsContent);
    const metaItem = searchMeta.find(item => item.id === data.id);
    assert.ok(metaItem);
    assert.equal(metaItem.url, '/reports/daily-report');
    assert.doesNotMatch(metaItem.url, /\.html?($|[?#])/i, 'search-index-meta.js url must be clean URL without .html');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('publish English report creates reports/en/...html in posts.json and /reports/en/... in search index', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({
      type: 'research',
      lang: 'en',
      title: 'English Research Report',
      reportDate: '2026-08-28'
    });
    assert.equal(response.status, 200);

    const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;

    // posts.json: physical href under reports/en/...
    const posts = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content);
    const publishedPost = posts.find(item => item.id === data.id);
    assert.match(publishedPost.href, /^reports\/en\/.+\.html$/i);

    // search-index.json & search-index-meta.js: clean URL /reports/en/...
    const searchIndex = JSON.parse(tree.find(entry => entry.path === 'data/search-index.json').content);
    const searchItem = searchIndex.find(item => item.id === data.id);
    assert.match(searchItem.url, /^\/reports\/en\//);
    assert.doesNotMatch(searchItem.url, /\.html?($|[?#])/i);

    const searchMeta = legacyMetaRows(tree.find(entry => entry.path === 'data/search-index-meta.js').content);
    const metaItem = searchMeta.find(item => item.id === data.id);
    assert.equal(metaItem.url, searchItem.url);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


/* ------------------------------- a late cover rule never reaches the repository */

const COVER_MARKUP = '<section class="dcv"><img class="dcv-img" src="x.webp"><div class="dcv-copy">t</div></section>';
const COVER_SIZING = '<style id="daily-cover">body.cover-edition .dcv{position:relative;width:100%}</style>';
const reportHtml = (head, ...body) =>
  `<!doctype html><html><head><style>.page{color:#000}</style>${head}</head>`
  + `<body class="cover-edition">${body.join('')} report content with some words</body></html>`;

test('a report whose cover is sized after the cover is refused before GitHub is touched', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ html: reportHtml('', COVER_MARKUP, COVER_SIZING) });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'LATE_COVER_STYLE');
    assert.match(data.message, /표지 크기를 정하는 CSS\(\.dcv\)/);
    assert.equal(data.detail.container, 'dcv');
    assert.ok(data.detail.ruleAt > data.detail.elementAt);
    // Nothing was read from or written to the repository.
    assert.deepEqual(calls, [], 'the refusal happens before any GitHub request');
  } finally { globalThis.fetch = originalFetch; }
});

test('the same report with its cover rule in the head publishes normally', async () => {
  const calls = githubMock();
  try {
    const { response } = await runPublish({ html: reportHtml(COVER_SIZING, COVER_MARKUP) });
    assert.equal(response.status, 200);
    assert.ok(calls.some(call => call.path.endsWith('/git/trees')), 'the commit went ahead');
  } finally { globalThis.fetch = originalFetch; }
});

test('a body <style> that does not size a cover is left alone', async () => {
  const calls = githubMock();
  try {
    // What most published reports look like: body typography late in the file.
    const { response } = await runPublish({
      html: reportHtml(COVER_SIZING, COVER_MARKUP, '<style id="daily-fix">.page .bul{display:block}</style>')
    });
    assert.equal(response.status, 200);
    assert.ok(calls.some(call => call.path.endsWith('/git/trees')));
  } finally { globalThis.fetch = originalFetch; }

  const plain = githubMock();
  try {
    const { response } = await runPublish({ html: reportHtml('', '<div class="page">t</div>', '<style>.page{margin:0}</style>') });
    assert.equal(response.status, 200);
    assert.ok(plain.some(call => call.path.endsWith('/git/trees')));
  } finally { globalThis.fetch = originalFetch; }
});

/* ------------------------------------------------- how the commit is sent */

// What actually went on the wire, before the mock puts blob content back on
// the tree entries for the benefit of the tests that read it.
function captureTreeRequest() {
  const inner = globalThis.fetch;
  const state = { body: null, treePosts: 0, refPatches: 0 };
  globalThis.fetch = async (input, options = {}) => {
    const path = new URL(String(input)).pathname;
    const method = (options.method || 'GET').toUpperCase();
    if (path.endsWith('/git/trees') && method === 'POST') {
      state.treePosts += 1;
      state.body = String(options.body);
    }
    if (path.endsWith('/git/refs/heads/main') && method === 'PATCH') state.refPatches += 1;
    return inner(input, options);
  };
  return state;
}

test('every file is written as its own blob, and the tree carries hashes rather than content', async () => {
  const calls = githubMock();
  const sent = captureTreeRequest();
  try {
    const { response } = await runPublish({});
    assert.equal(response.status, 200);

    const blobCalls = calls.filter(call => call.path.endsWith('/git/blobs') && call.method === 'POST');
    assert.deepEqual([...new Set(blobCalls.map(call => call.body.encoding))], ['utf-8']);
    // The report, both posts files and all seven search index artifacts.
    assert.equal(blobCalls.length, 10);

    const tree = JSON.parse(sent.body).tree;
    for (const entry of tree) {
      assert.equal(typeof entry.sha, 'string', `${entry.path} is named by hash`);
      assert.equal(Object.hasOwn(entry, 'content'), false, `${entry.path} carries no inline content`);
    }
    // Every file still reaches the commit; only how it travels changed.
    const paths = tree.map(entry => entry.path);
    for (const path of ['data/posts.json', 'data/posts.js', 'data/search-index.json', 'data/search-index-meta.js', 'data/search-index-body-ko.js', 'data/search-index-body-en.js']) {
      assert.ok(paths.includes(path), `${path} is in the tree`);
    }
    assert.equal(paths.filter(path => path.startsWith('reports/')).length, 1);
    // The whole point: the request that used to carry megabytes is a list.
    assert.ok(sent.body.length < 4096, `tree request is ${sent.body.length} bytes`);
  } finally { globalThis.fetch = originalFetch; }
});

test('an edge that drops one content-addressed call is retried, and the publish still goes through', async () => {
  githubMock();
  const inner = globalThis.fetch;
  const attempts = { tree: 0 };
  globalThis.fetch = async (input, options = {}) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/git/trees') && (options.method || 'GET') === 'POST' && ++attempts.tree === 1) {
      // What Cloudflare answers when it gives up on a request: its own words,
      // not GitHub's, and not JSON.
      return new Response('error code: 520', { status: 520, headers: { 'content-type': 'text/plain' } });
    }
    return inner(input, options);
  };
  try {
    const { response, data } = await runPublish({});
    assert.equal(response.status, 200, JSON.stringify(data));
    assert.equal(attempts.tree, 2, 'sent again, once');
  } finally { globalThis.fetch = originalFetch; }
});

test('a branch update is never retried, and the failure names the call that failed', async () => {
  githubMock();
  const inner = globalThis.fetch;
  const attempts = { patch: 0 };
  globalThis.fetch = async (input, options = {}) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/git/refs/heads/main') && (options.method || 'GET') === 'PATCH') {
      attempts.patch += 1;
      return new Response('error code: 520', { status: 520, headers: { 'content-type': 'text/plain' } });
    }
    return inner(input, options);
  };
  try {
    const { response, data } = await runPublish({});
    assert.equal(response.status, 500);
    assert.equal(data.error, 'PUBLISH_FAILED');
    // Moving a reference twice is not the same as moving it once.
    assert.equal(attempts.patch, 1);
    // The old report said only "error code: 520"; this one says whose 520.
    assert.match(data.message, /PATCH \/git\/refs\/heads\/main → 520/);
    assert.match(data.message, /error code: 520/);
  } finally { globalThis.fetch = originalFetch; }
});

/* ---------------- search title and a chosen share image ---------------- */

function publishedPost(calls) {
  const tree = calls.find(call => call.path.endsWith('/git/trees')).body.tree;
  const posts = JSON.parse(tree.find(entry => entry.path === 'data/posts.json').content);
  return { tree, post: posts.find(post => post.href.endsWith('-report.html')) };
}

test('a Basics search title is stored without the brand; a Daily never stores one', async () => {
  let calls = githubMock();
  try {
    const { response } = await runPublish({ type: 'basics', seoTitle: '  레버리지 ETF 음의 복리: 왜 2배가 아닌가 | Snowshagal ' });
    assert.equal(response.status, 200);
    assert.equal(publishedPost(calls).post.seoTitle, '레버리지 ETF 음의 복리: 왜 2배가 아닌가');
  } finally { globalThis.fetch = originalFetch; }

  calls = githubMock();
  try {
    const { response } = await runPublish({ type: 'basics', seoTitle: '' });
    assert.equal(response.status, 200);
    assert.equal(Object.hasOwn(publishedPost(calls).post, 'seoTitle'), false);
  } finally { globalThis.fetch = originalFetch; }

  calls = githubMock();
  try {
    const { response } = await runPublish({ type: 'daily', seoTitle: '다른 제목' });
    assert.equal(response.status, 200);
    assert.equal(Object.hasOwn(publishedPost(calls).post, 'seoTitle'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('a chosen share image is committed to the post’s card slot without a cover and marked custom', async () => {
  const calls = githubMock();
  try {
    const { response, data } = await runPublish({ type: 'basics', shareCard: jpegFile(1200, 630), shareCardSource: 'custom' });
    assert.equal(response.status, 200);
    const { tree, post } = publishedPost(calls);
    assert.equal(post.shareCardImage, `covers/share/${data.id}.jpg`);
    assert.equal(post.shareCardSource, 'custom');
    assert.equal(Object.hasOwn(post, 'coverImage'), false);
    assert.ok(tree.some(entry => entry.path === post.shareCardImage && entry.sha));
  } finally { globalThis.fetch = originalFetch; }
});

test('a composed card still needs a cover and is not marked custom', async () => {
  const calls = githubMock();
  try {
    const { response } = await runPublish({ type: 'basics', shareCard: jpegFile(1200, 630) });
    assert.equal(response.status, 200);
    const { post } = publishedPost(calls);
    assert.equal(Object.hasOwn(post, 'shareCardImage'), false);
    assert.equal(Object.hasOwn(post, 'shareCardSource'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('a chosen share image that is not a 1200x630 JPEG is refused before GitHub is touched', async () => {
  for (const shareCard of [
    jpegFile(1080, 1080),
    new File([new Uint8Array([0x89, 0x50, 0x4E, 0x47])], 'share.png', { type: 'image/png' }),
    null
  ]) {
    const calls = githubMock();
    try {
      const { response, data } = await runPublish({ type: 'basics', shareCard, shareCardSource: 'custom' });
      assert.equal(response.status, 400);
      assert.equal(data.error, 'BAD_SHARE_IMAGE');
      assert.equal(calls.length, 0);
    } finally { globalThis.fetch = originalFetch; }
  }
});
