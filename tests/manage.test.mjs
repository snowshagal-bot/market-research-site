import { legacyMetaRows } from './helpers/search-harness.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequestPost } from '../functions/api/manage.js';
import { createMockAuthEnv } from './helpers/auth-test-helper.mjs';
import { jpegFile } from './helpers/jpeg.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const tagsJsonFileContent = fs.readFileSync(path.join(rootDir, 'data', 'tags.json'), 'utf8');

const ADMIN_KEY = 'test-admin-key';
const originalFetch = globalThis.fetch;

let sharedAuthEnv = null;
async function getAuthEnv() {
  if (!sharedAuthEnv) {
    sharedAuthEnv = await createMockAuthEnv({ ADMIN_KEY, GITHUB_TOKEN: 'token', GITHUB_REPO: 'snowshagal-bot/market-research-site' });
  }
  return sharedAuthEnv;
}

const basePost = {
  id: '2026-08-11-daily-12vx8a7',
  type: 'daily',
  typeLabel: '주식 리포트',
  date: '2026-08-11',
  reportDate: '2026-08-11',
  registeredDate: '2026-08-11',
  registeredAt: '2026-08-11T10:06:02.296Z',
  legacyImport: false,
  title: '한 척이끌고 간 바다',
  subtitle: '',
  description: '기존 설명',
  href: 'reports/8월 11일 주식리포트_커버통합.html'
};

function base64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * File contents reach a tree as blobs written first and named by hash, so the
 * recorded tree call carries shas where it used to carry text. Git treats the
 * two as the same thing; this mock does too, putting each blob's content back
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
function githubMock(existingPosts = [basePost], { conflict = false, searchIndex = null, searchIndexFail = false, searchIndexViaBlob = false } = {}) {
  const calls = [];
  let refReads = 0;
  const blobContents = new Map();
  let textBlobs = 0;
  const defaultIndex = searchIndex !== null ? searchIndex : existingPosts.map(p => ({
    id: p.id,
    lang: p.lang || 'ko',
    category: p.type || 'daily',
    title: p.title || 'Title',
    date: p.reportDate || p.date || '2026-08-11',
    tags: []
  }));

  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    const path = `${url.pathname}${url.search}`;
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, method: options.method || 'GET', body });
    if (path.includes('/contents/data/search-index.json?ref=base-sha')) {
      if (searchIndexFail) return new Response('Not found', { status: 404 });
      if (searchIndexViaBlob) {
        return new Response(JSON.stringify({ content: '', encoding: 'none', sha: 'search-index-sha', size: 2434318 }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ content: base64(`${JSON.stringify(defaultIndex)}\n`) }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    let payload;
    if (path.includes('/contents/data/posts.json?ref=base-sha')) payload = { content: base64(`${JSON.stringify(existingPosts)}\n`) };
    else if (path.includes('/contents/data/tags.json?ref=base-sha')) payload = { content: base64(`${tagsJsonFileContent}\n`) };
    else if (path.endsWith('/git/ref/heads/main')) {
      refReads += 1;
      payload = { object: { sha: conflict && refReads > 1 ? 'new-main-sha' : 'base-sha' } };
    } else if (path.endsWith('/git/commits/base-sha')) payload = { tree: { sha: 'base-tree' } };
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
    else if (path.endsWith('/git/refs/heads/main') && options.method === 'PATCH') {
      if (conflict) return new Response(JSON.stringify({ message: 'Update is not a fast forward' }), { status: 422, headers: { 'content-type': 'application/json' } });
      payload = { object: { sha: 'commit-sha' } };
    } else throw new Error(`Unexpected GitHub request: ${path}`);
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return calls;
}

function manageRequest(fields = {}, key = ADMIN_KEY, url = 'https://admin.snowshagal.com/api/manage', session = sharedAuthEnv?._authSession) {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    action: 'update',
    id: basePost.id,
    type: 'weekly',
    reportDate: '2026-08-12',
    title: '수정한 제목',
    subtitle: '수정한 부제',
    description: '수정한 설명',
    coverAction: 'keep',
    ...fields
  })) {
    if (value instanceof File) form.append(name, value, value.name);
    else if (value !== null && value !== undefined) form.append(name, String(value));
  }
  const headers = { 'x-admin-key': key, origin: new URL(url).origin };
  if (session && key === ADMIN_KEY) {
    headers['cookie'] = session.cookieHeader;
    headers['x-csrf-token'] = session.csrfToken;
  }
  return new Request(url, { method: 'POST', headers, body: form });
}

async function run(fields = {}, customEnv, url) {
  const env = customEnv || (await getAuthEnv());
  const req = manageRequest(fields, env.ADMIN_KEY || ADMIN_KEY, url, env._authSession);
  const response = await onRequestPost({ request: req, env });
  return { response, data: await response.json() };
}

function treeFrom(calls) {
  return calls.find((call) => call.path.endsWith('/git/trees'))?.body.tree;
}

function postsFromTree(tree) {
  return JSON.parse(tree.find((entry) => entry.path === 'data/posts.json').content);
}

test('Preview, localhost, and non-production hosts are read-only before GitHub access', async () => {
  const env = await getAuthEnv();
  for (const url of [
    'https://d66a2dcd.market-research-site.pages.dev/api/manage',
    'https://agent-admin-post-management.market-research-site.pages.dev/api/manage',
    'https://market-research-site.pages.dev/api/manage',
    'http://localhost:8788/api/manage',
    'http://127.0.0.1:8788/api/manage',
    'https://admin.example.com/api/manage'
  ]) {
    const calls = githubMock();
    try {
      const { response, data } = await run({}, env, url);
      assert.equal(response.status, 403);
      assert.ok(['PREVIEW_READ_ONLY', 'ADMIN_HOST_BLOCKED'].includes(data.error));
      assert.equal(calls.length, 0);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('metadata update preserves immutable fields, keeps HTML, and synchronizes posts files', async () => {
  const legacy = { ...basePost, id: 'older', reportDate: '2026-08-01', date: '2026-08-01', href: 'reports/older.html', legacyImport: true };
  const calls = githubMock([legacy, basePost]);
  try {
    const savedFrom = Date.now();
    const { response, data } = await run();
    const savedTo = Date.now();
    assert.equal(response.status, 200);
    assert.equal(data.action, 'update');
    const tree = treeFrom(calls);
    assert.equal(tree.some((entry) => entry.path === basePost.href), false);
    const updated = postsFromTree(tree)[0];
    for (const key of ['id', 'href', 'registeredDate', 'registeredAt', 'legacyImport']) assert.deepEqual(updated[key], basePost[key]);
    assert.equal(updated.type, 'weekly');
    assert.equal(updated.typeLabel, '위클리 리포트');
    assert.equal(updated.date, '2026-08-12');
    assert.equal(updated.reportDate, '2026-08-12');
    assert.equal(updated.title, '수정한 제목');
    // updatedAt is the moment of this save (any year), written as an ISO instant.
    assert.match(updated.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(Date.parse(updated.updatedAt) >= savedFrom && Date.parse(updated.updatedAt) <= savedTo, updated.updatedAt);
    assert.equal(Object.hasOwn(legacy, 'updatedAt'), false);
    const js = tree.find((entry) => entry.path === 'data/posts.js').content;
    assert.equal(js, `window.RESEARCH_POSTS = ${JSON.stringify(postsFromTree(tree), null, 2)};\n`);
  } finally { globalThis.fetch = originalFetch; }
});

test('metadata update preserves lang and translationGroup without moving the report path', async () => {
  const englishPost = {
    ...basePost,
    lang: 'en',
    translationGroup: 'ko-source-post',
    typeLabel: 'Daily',
    href: 'reports/en/daily-report.html'
  };
  const calls = githubMock([englishPost]);
  try {
    const { response } = await run();
    assert.equal(response.status, 200);
    const updated = postsFromTree(treeFrom(calls))[0];
    assert.equal(updated.lang, 'en');
    assert.equal(updated.translationGroup, 'ko-source-post');
    assert.equal(updated.href, englishPost.href);
    assert.equal(updated.typeLabel, 'Weekly');
  } finally { globalThis.fetch = originalFetch; }
});

test('summary updates are capped at 500 characters and omitted fields preserve existing summary', async () => {
  const summarized = { ...basePost, summary: '기존 홈페이지 요약', lang: 'en', translationGroup: 'pair-1' };
  let calls = githubMock([summarized]);
  try {
    const { response } = await run({ summary: null });
    assert.equal(response.status, 200);
    const updated = postsFromTree(treeFrom(calls))[0];
    assert.equal(updated.summary, summarized.summary);
    assert.equal(updated.lang, 'en');
    assert.equal(updated.translationGroup, 'pair-1');
  } finally { globalThis.fetch = originalFetch; }

  for (const [summary, expected] of [
    ['새'.repeat(520), '새'.repeat(500)],
    ['  AI 반도체\u2060·\u2060데이터센터\r\n\t규제  ', 'AI 반도체·데이터센터 규제'],
    ['\u2060' + '새'.repeat(500), '새'.repeat(500)],
    ['새'.repeat(499) + ' \n다음', '새'.repeat(499)],
    ['\u2060\r\n\t', undefined]
  ]) {
    calls = githubMock([summarized]);
    try {
      const { response } = await run({ summary });
      assert.equal(response.status, 200);
      const tree = treeFrom(calls);
      const updated = postsFromTree(tree)[0];
      assert.equal(updated.summary, expected);
      const entry = JSON.parse(tree.find(item => item.path === 'data/search-index.json').content)[0];
      const meta = legacyMetaRows(tree.find(item => item.path === 'data/search-index-meta.js').content)[0];
      assert.equal(entry.summary, expected || '수정한 설명');
      assert.equal(meta.summary, expected || '수정한 설명');
      assert.equal(tree.some(item => item.path === summarized.href), false, 'a summary edit must not rewrite report HTML');
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('an edited title and subtitle are stored without invisible characters', async () => {
  const calls = githubMock([basePost]);
  try {
    const { response } = await run({ title: '한⁠·중 정상회담​', subtitle: '﻿열린 건 권리' });
    assert.equal(response.status, 200);
    const updated = postsFromTree(treeFrom(calls))[0];
    assert.equal(updated.title, '한·중 정상회담');
    assert.equal(updated.subtitle, '열린 건 권리');
  } finally { globalThis.fetch = originalFetch; }
});

/* ------------------------------------------ description (PR B1 invariant) */

const DAILY_SENTENCE = '당일 시장의 핵심 흐름과 수급, 업종, 매크로 변수를 정리한 데일리 리포트.';

async function savedDescription(existingDescription, submitted) {
  const calls = githubMock([{ ...basePost, description: existingDescription }]);
  try {
    const { response } = await run({ description: submitted });
    assert.equal(response.status, 200);
    return postsFromTree(treeFrom(calls))[0].description;
  } finally { globalThis.fetch = originalFetch; }
}

test('a manage save never newly writes a category sentence as a description', async () => {
  assert.equal(await savedDescription('기존 설명', DAILY_SENTENCE), '');
  assert.equal(await savedDescription('', 'A weekly report reviewing recent market moves and the key variables for the week ahead.'), '');
  // A post carrying one category sentence cannot be switched to another.
  assert.equal(await savedDescription(DAILY_SENTENCE, 'Notes and observations on markets and investing.'), '');
});

test('a manage save leaves a post\'s existing category sentence exactly as it was', async () => {
  // Posts published before the publisher stopped writing these still carry
  // one; saving such a post for any other reason must not rewrite history.
  assert.equal(await savedDescription(DAILY_SENTENCE, DAILY_SENTENCE), DAILY_SENTENCE);
  assert.equal(await savedDescription(DAILY_SENTENCE, `  ${DAILY_SENTENCE.replace('흐름과 ', '흐름과  ')}\n`), DAILY_SENTENCE);
});

test('a manage save keeps the editor\'s own description, trimmed, even one close to a category sentence', async () => {
  assert.equal(await savedDescription('기존 설명', '  편집자가 쓴 설명  '), '편집자가 쓴 설명');
  assert.equal(await savedDescription(DAILY_SENTENCE, '당일 시장의 핵심 흐름과 수급, 업종, 매크로 변수를 정리한 데일리 리포트입니다.'),
    '당일 시장의 핵심 흐름과 수급, 업종, 매크로 변수를 정리한 데일리 리포트입니다.');
  assert.equal(await savedDescription(DAILY_SENTENCE, ''), '');
});

test('optional HTML replacement keeps href and validates standalone HTML before GitHub access', async () => {
  const calls = githubMock();
  try {
    const file = new File(['<!doctype html><html><body>updated</html>'], 'different-name.html', { type: 'text/html' });
    const { response } = await run({ file });
    assert.equal(response.status, 200);
    const reportEntry = treeFrom(calls).find((entry) => entry.path === basePost.href);
    assert.equal(reportEntry.content, '<!doctype html><html><head></head><body>updated</body></html>');
    assert.equal(treeFrom(calls).some((entry) => entry.path.includes('different-name')), false);
  } finally { globalThis.fetch = originalFetch; }

  const noCalls = githubMock();
  try {
    const invalid = new File(['<div>fragment</div>'], 'bad.html', { type: 'text/html' });
    const { response, data } = await run({ file: invalid });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'INVALID_HTML');
    assert.equal(noCalls.length, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('editing metadata preserves an approved link revision while uploading edited HTML clears it and warns', async () => {
  const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/posts.json'), 'utf8'));
  const current = registry.find(post => post.id === '2026-11-20-note-1kci22o');
  const calls = githubMock([current]);
  try {
    const { response, data } = await run({ id: current.id, coverAction: 'keep' });
    assert.equal(response.status, 200);
    const saved = JSON.parse(treeFrom(calls).find(entry => entry.path === 'data/posts.json').content)[0];
    assert.equal(saved.reportLinkReviewAt, saved.updatedAt);
    assert.equal(data.post.reportLinkReviewAt, saved.reportLinkReviewAt);
    assert.equal(treeFrom(calls).some(entry => entry.path === current.href), false);
    githubMock([saved]);
    const revised = await run({
      id: current.id,
      file: new File(['<!doctype html><html><body><a href="/market/">Market</a><a href="/basics/" lang="ko">한국어 원문</a></body></html>'], 'reviewed.html', { type: 'text/html' })
    });
    assert.equal(revised.response.status, 200);
    assert.equal(Object.hasOwn(revised.data.post, 'reportLinkReviewAt'), false);
    assert.deepEqual(revised.data.linkWarnings, [{ check: 'links.korean-hub', href: '/market/', suggested: '/en/market/' }]);
  } finally { globalThis.fetch = originalFetch; }
});

test('replacement HTML whose cover is sized after the cover is refused before GitHub is touched', async () => {
  const cover = '<section class="dcv"><img class="dcv-img" src="x.webp"><div class="dcv-copy">t</div></section>';
  const sizing = '<style id="daily-cover">body.cover-edition .dcv{position:relative;width:100%}</style>';
  const report = (head, ...body) =>
    `<!doctype html><html><head><style>.page{color:#000}</style>${head}</head>`
    + `<body class="cover-edition">${body.join('')} replacement content</body></html>`;

  let calls = githubMock([basePost]);
  try {
    const { response, data } = await run({ file: new File([report('', cover, sizing)], 'r.html', { type: 'text/html' }) });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'LATE_COVER_STYLE');
    assert.match(data.message, /표지 크기를 정하는 CSS\(\.dcv\)/);
    assert.deepEqual(calls, [], 'nothing reached the repository');
  } finally { globalThis.fetch = originalFetch; }

  // The same file with the rule in the head, and an unrelated body <style>,
  // saves normally.
  calls = githubMock([basePost]);
  try {
    const { response } = await run({
      file: new File([report(sizing, cover, '<style id="daily-fix">.page .bul{display:block}</style>')], 'r.html', { type: 'text/html' })
    });
    assert.equal(response.status, 200);
    assert.ok(treeFrom(calls).some(entry => entry.path === basePost.href), 'the report was written');
  } finally { globalThis.fetch = originalFetch; }
});

test('replacing a cover writes the homepage thumbnail beside it, and never deletes one it cannot see', async () => {
  const post = { ...basePost, coverImage: `covers/${basePost.id}.webp` };
  const thumbnail = new File(['thumb'], 'cover-450.webp', { type: 'image/webp' });

  // With a thumbnail: it is committed under the cover's name, whatever the
  // cover's own extension turned out to be.
  let calls = githubMock([post]);
  try {
    const { response } = await run({ coverAction: 'replace', cover: new File(['new'], 'new.png', { type: 'image/png' }), coverThumbnail: thumbnail });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.equal(tree.find((entry) => entry.path === `covers/${basePost.id}-450.webp`)?.sha, 'cover-blob-sha');
    assert.equal(tree.filter((entry) => entry.path === `covers/${basePost.id}-450.webp` && entry.sha === null).length, 0);
    assert.equal(postsFromTree(tree)[0].coverThumbnail, `covers/${basePost.id}-450.webp`, 'the record says the file is there');
  } finally { globalThis.fetch = originalFetch; }

  // Without one — the browser could not compose it — the record says so, so
  // the cards use the new original; and with no thumbnail visible in the
  // repository nothing is deleted, since deleting a path that is not there
  // would fail the whole save. A stale record from the previous cover goes.
  calls = githubMock([{ ...post, coverThumbnail: `covers/${basePost.id}-450.webp` }]);
  try {
    const { response } = await run({ coverAction: 'replace', cover: new File(['new'], 'new.webp', { type: 'image/webp' }) });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.equal(tree.filter((entry) => /-450\.webp$/.test(entry.path)).length, 0, 'no thumbnail path, written or deleted');
    const updated = postsFromTree(tree)[0];
    assert.equal(updated.coverImage, `covers/${basePost.id}.webp`);
    assert.equal(Object.hasOwn(updated, 'coverThumbnail'), false, 'the stale record does not survive the new cover');
  } finally { globalThis.fetch = originalFetch; }

  // A thumbnail that is not WebP is not a thumbnail.
  calls = githubMock([post]);
  try {
    const { response } = await run({ coverAction: 'replace', cover: new File(['new'], 'new.webp', { type: 'image/webp' }), coverThumbnail: new File(['x'], 'cover-450.png', { type: 'image/png' }) });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.equal(tree.filter((entry) => /-450\.webp$/.test(entry.path)).length, 0);
    assert.equal(Object.hasOwn(postsFromTree(tree)[0], 'coverThumbnail'), false);
  } finally { globalThis.fetch = originalFetch; }

  // Removing the cover removes the record with it.
  calls = githubMock([{ ...post, coverThumbnail: `covers/${basePost.id}-450.webp` }]);
  try {
    const { response } = await run({ coverAction: 'remove' });
    assert.equal(response.status, 200);
    const updated = postsFromTree(treeFrom(calls))[0];
    assert.equal(Object.hasOwn(updated, 'coverImage'), false);
    assert.equal(Object.hasOwn(updated, 'coverThumbnail'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('cover add, same-extension replace, extension change, and remove use safe repository paths', async () => {
  const cases = [
    { current: null, action: 'replace', file: new File(['new'], 'new.webp', { type: 'image/webp' }), added: `${basePost.id}.webp`, deleted: null },
    { current: `covers/${basePost.id}.webp`, action: 'replace', file: new File(['new'], 'new.webp', { type: 'image/webp' }), added: `${basePost.id}.webp`, deleted: null },
    { current: `covers/${basePost.id}.webp`, action: 'replace', file: new File(['new'], 'new.png', { type: 'image/png' }), added: `${basePost.id}.png`, deleted: `${basePost.id}.webp` },
    { current: `covers/${basePost.id}.webp`, action: 'remove', file: null, added: null, deleted: `${basePost.id}.webp` }
  ];
  for (const item of cases) {
    const post = { ...basePost };
    if (item.current) post.coverImage = item.current;
    const calls = githubMock([post]);
    try {
      const fields = { coverAction: item.action };
      if (item.file) fields.cover = item.file;
      const { response } = await run(fields);
      assert.equal(response.status, 200);
      const tree = treeFrom(calls);
      const updated = postsFromTree(tree)[0];
      if (item.added) {
        assert.equal(updated.coverImage, `covers/${item.added}`);
        assert.equal(tree.find((entry) => entry.path === `covers/${item.added}`).sha, 'cover-blob-sha');
      } else assert.equal(Object.hasOwn(updated, 'coverImage'), false);
      if (item.deleted) assert.equal(tree.find((entry) => entry.path === `covers/${item.deleted}`).sha, null);
      if (!item.deleted && item.current) assert.equal(tree.filter((entry) => entry.path === item.current && entry.sha === null).length, 0);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('invalid covers and unsafe stored paths are rejected without repository mutation', async () => {
  for (const [posts, fields, expected] of [
    [[basePost], { coverAction: 'replace', cover: new File(['gif'], 'bad.gif', { type: 'image/gif' }) }, 'INVALID_COVER'],
    [[basePost], { coverAction: 'replace', cover: new File(['png'], 'bad.gif', { type: 'image/png' }) }, 'INVALID_COVER'],
    [[basePost], { coverAction: 'replace', cover: new File(['jpeg'], 'bad.exe', { type: 'image/jpeg' }) }, 'INVALID_COVER'],
    [[{ ...basePost, coverImage: 'assets/not-managed.webp' }], { coverAction: 'remove' }, 'UNSAFE_COVER_PATH'],
    [[{ ...basePost, href: '../outside.html' }], { action: 'delete' }, 'UNSAFE_REPORT_PATH']
  ]) {
    const calls = githubMock(posts);
    try {
      const { response, data } = await run(fields);
      assert.equal(response.status, 400);
      assert.equal(data.error, expected);
      assert.equal(calls.some((call) => call.method === 'PATCH' || call.path.endsWith('/git/trees')), false);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('delete removes metadata, report HTML, and managed cover in one tree', async () => {
  const post = { ...basePost, coverImage: `covers/${basePost.id}.webp` };
  const calls = githubMock([post]);
  try {
    const { response, data } = await run({ action: 'delete', confirmTitle: post.title });
    assert.equal(response.status, 200);
    assert.equal(data.post, null);
    const tree = treeFrom(calls);
    assert.equal(tree.find((entry) => entry.path === post.href).sha, null);
    assert.equal(tree.find((entry) => entry.path === post.coverImage).sha, null);
    assert.deepEqual(postsFromTree(tree), []);
    assert.equal(calls.filter((call) => call.path.endsWith('/git/commits')).length, 1);
    assert.deepEqual(calls.find((call) => call.path.endsWith('/git/commits')).body.parents, ['base-sha']);
  } finally { globalThis.fetch = originalFetch; }
});

test('delete also removes the cover thumbnail when the repository has one', async () => {
  const thumbnail = `covers/${basePost.id}-450.webp`;
  const post = { ...basePost, coverImage: `covers/${basePost.id}.webp`, coverThumbnail: thumbnail };

  // Present: deleted with the cover.
  let calls = githubMock([post]);
  const mocked = globalThis.fetch;
  globalThis.fetch = async (input, options = {}) => {
    if (String(input).includes(`/contents/${thumbnail}?ref=base-sha`)) {
      calls.push({ path: new URL(String(input)).pathname, method: 'GET', body: null });
      return new Response(JSON.stringify({ sha: 'thumb-sha' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return mocked(input, options);
  };
  try {
    const { response } = await run({ action: 'delete', confirmTitle: post.title });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.equal(tree.find((entry) => entry.path === thumbnail)?.sha, null);
    assert.equal(tree.find((entry) => entry.path === post.coverImage)?.sha, null);
  } finally { globalThis.fetch = originalFetch; }

  // Absent: no delete entry, since deleting a missing path fails the commit.
  calls = githubMock([post]);
  try {
    const { response } = await run({ action: 'delete', confirmTitle: post.title });
    assert.equal(response.status, 200);
    assert.equal(treeFrom(calls).some((entry) => entry.path === thumbnail), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('delete requires the exact current title before creating a Git tree or commit', async () => {
  for (const confirmTitle of [undefined, '틀린 제목']) {
    const calls = githubMock();
    try {
      const fields = { action: 'delete' };
      if (confirmTitle !== undefined) fields.confirmTitle = confirmTitle;
      const { response, data } = await run(fields);
      assert.equal(response.status, 400);
      assert.equal(data.error, 'DELETE_CONFIRMATION_MISMATCH');
      assert.equal(calls.some((call) => call.path.endsWith('/git/trees') || call.path.endsWith('/git/commits')), false);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('main branch movement returns 409 and never force-updates the ref', async () => {
  const calls = githubMock([basePost], { conflict: true });
  try {
    const { response, data } = await run();
    assert.equal(response.status, 409);
    assert.equal(data.error, 'REPOSITORY_CHANGED');
    assert.match(data.message, /새로고침/);
    assert.equal(calls.some((call) => call.method === 'PATCH'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('authentication and server configuration fail before GitHub access', async () => {
  const authEnv = await getAuthEnv();
  for (const [key, env, status, error] of [
    ['wrong', { ...authEnv, GITHUB_TOKEN: 'token' }, 401, 'UNAUTHORIZED'],
    [ADMIN_KEY, { ...authEnv, GITHUB_TOKEN: undefined }, 503, 'SERVER_NOT_CONFIGURED']
  ]) {
    const calls = githubMock();
    try {
      const request = manageRequest({}, key, 'https://admin.snowshagal.com/api/manage', key === ADMIN_KEY ? authEnv._authSession : null);
      const response = await onRequestPost({ request, env });
      const data = await response.json();
      assert.equal(response.status, status);
      assert.equal(data.error, error);
      assert.equal(calls.length, 0);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('manage fails closed when search-index fetch fails (no commit created)', async () => {
  const calls = githubMock([basePost], { searchIndexFail: true });
  try {
    const { response, data } = await run();
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_READ_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    assert.equal(calls.some(call => call.path.endsWith('/git/commits')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manage reads an oversized search index as its raw Git blob', async () => {
  const calls = githubMock([basePost], { searchIndexViaBlob: true });
  try {
    const { response, data } = await run();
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

test('manage fails closed when posts and search-index counts mismatch', async () => {
  // searchIndex is empty while posts has basePost
  const calls = githubMock([basePost], { searchIndex: [] });
  try {
    const { response, data } = await run();
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_INTEGRITY_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    assert.equal(calls.some(call => call.path.endsWith('/git/commits')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manage rejects equal-length but mismatched ID sets with SEARCH_INDEX_INTEGRITY_FAILED (no commit created)', async () => {
  const posts = [
    { ...basePost, id: 'post-A' },
    { ...basePost, id: 'post-B', href: 'reports/b.html' }
  ];
  const searchIndex = [
    { id: 'post-A', lang: 'ko', category: 'daily', title: 'Post A', date: '2026-08-10', tags: [] },
    { id: 'post-C', lang: 'ko', category: 'daily', title: 'Post C', date: '2026-08-10', tags: [] }
  ];

  const calls = githubMock(posts, { searchIndex });
  try {
    const { response, data } = await run({ id: 'post-A' });
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_INTEGRITY_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    assert.equal(calls.some(call => call.path.endsWith('/git/commits')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manage rejects duplicate IDs in search index with SEARCH_INDEX_INTEGRITY_FAILED (no commit created)', async () => {
  const posts = [
    { ...basePost, id: 'post-A' },
    { ...basePost, id: 'post-B', href: 'reports/b.html' }
  ];
  const searchIndex = [
    { id: 'post-A', lang: 'ko', category: 'daily', title: 'Post A', date: '2026-08-10', tags: [] },
    { id: 'post-A', lang: 'ko', category: 'daily', title: 'Post A duplicate', date: '2026-08-10', tags: [] }
  ];

  const calls = githubMock(posts, { searchIndex });
  try {
    const { response, data } = await run({ id: 'post-A' });
    assert.equal(response.status, 500);
    assert.equal(data.error, 'SEARCH_INDEX_INTEGRITY_FAILED');
    assert.equal(calls.some(call => call.path.endsWith('/git/trees')), false);
    assert.equal(calls.some(call => call.path.endsWith('/git/commits')), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manage updates tags atomically in posts and searchIndex', async () => {
  const post = { ...basePost, tags: ['flows'], readingMinutes: 5 };
  const searchIndex = [{ id: post.id, lang: 'ko', category: 'daily', title: post.title, date: '2026-08-11', tags: ['flows'], readingMinutes: 5 }];
  const calls = githubMock([post], { searchIndex });

  try {
    const { response, data } = await run({ id: post.id, tags: 'rates, semiconductors' });
    assert.equal(response.status, 200);

    const tree = treeFrom(calls);
    const posts = postsFromTree(tree);
    const searchIdxEntry = tree.find(entry => entry.path === 'data/search-index.json');
    const updatedIndex = JSON.parse(searchIdxEntry.content);

    assert.deepEqual(posts[0].tags, ['rates', 'semiconductors']);
    assert.deepEqual(updatedIndex[0].tags, ['rates', 'semiconductors']);
    assert.equal(posts[0].readingMinutes, 5); // preserved because HTML was not replaced
    assert.equal(updatedIndex[0].readingMinutes, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a tag edit on one side of a translation pair is applied to the other side in the same commit', async () => {
  const ko = { ...basePost, lang: 'ko', tags: ['kospi', 'kosdaq', 'rates', 'fx'], readingMinutes: 5 };
  const en = { ...basePost, id: 'en-pair', lang: 'en', translationGroup: ko.id, title: 'English pair', href: 'reports/en/pair.html', tags: ['rates', 'fx', 'kospi', 'kosdaq'], readingMinutes: 4 };
  const other = { ...basePost, id: 'unrelated', lang: 'en', title: 'Unrelated', href: 'reports/en/other.html', tags: ['flows'] };
  const searchIndex = [ko, en, other].map(p => ({ id: p.id, lang: p.lang, category: 'daily', title: p.title, date: '2026-08-11', tags: p.tags }));

  for (const [editedId, tags, expected] of [
    [ko.id, 'kospi, kosdaq, rates, fx', ['kospi', 'kosdaq', 'rates', 'fx']],
    [en.id, 'semiconductors, kospi', ['semiconductors', 'kospi']]
  ]) {
    const calls = githubMock([ko, en, other], { searchIndex });
    try {
      const { response, data } = await run({ id: editedId, type: 'daily', reportDate: '2026-08-11', tags });
      assert.equal(response.status, 200);
      const tree = treeFrom(calls);
      const posts = postsFromTree(tree);
      const index = JSON.parse(tree.find(entry => entry.path === 'data/search-index.json').content);
      for (const id of [ko.id, en.id]) {
        assert.deepEqual(posts.find(p => p.id === id).tags, expected, id);
        assert.deepEqual(index.find(p => p.id === id).tags, expected, `${id} search index`);
      }
      assert.deepEqual(posts.find(p => p.id === 'unrelated').tags, ['flows']);
      assert.equal(data.pairedTagUpdates.length, 1);
      assert.match(calls.find(call => call.path.endsWith('/git/commits') && call.method === 'POST').body.message, /tags also on/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  // An edit that does not send tags leaves both sides untouched.
  const calls = githubMock([ko, en], { searchIndex: searchIndex.slice(0, 2) });
  try {
    const { response, data } = await run({ id: ko.id, type: 'daily', reportDate: '2026-08-11' });
    assert.equal(response.status, 200);
    const posts = postsFromTree(treeFrom(calls));
    assert.deepEqual(posts.find(p => p.id === en.id).tags, en.tags);
    assert.deepEqual(data.pairedTagUpdates, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manage recalculates readingMinutes when replacement HTML is uploaded', async () => {
  const post = { ...basePost, tags: ['flows'], readingMinutes: 2 };
  const searchIndex = [{ id: post.id, lang: 'ko', category: 'daily', title: post.title, date: '2026-08-11', tags: ['flows'], readingMinutes: 2 }];
  const calls = githubMock([post], { searchIndex });

  const largeHtml = `<!doctype html><html><body><main><p>${'가'.repeat(6000)}</p></main></body></html>`; // 6000 / 600 = 10 raw min -> 10 - 5 = 5 min
  const file = new File([largeHtml], 'report.html', { type: 'text/html' });

  try {
    const { response, data } = await run({ id: post.id, file });
    assert.equal(response.status, 200);

    const tree = treeFrom(calls);
    const posts = postsFromTree(tree);
    const searchIdxEntry = tree.find(entry => entry.path === 'data/search-index.json');
    const updatedIndex = JSON.parse(searchIdxEntry.content);

    assert.equal(posts[0].readingMinutes, 5);
    assert.equal(updatedIndex[0].readingMinutes, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manage rejects 6 unique tags with BAD_TAGS 400', async () => {
  const post = { ...basePost, tags: ['flows'] };
  const searchIndex = [{ id: post.id, lang: 'ko', category: 'daily', title: post.title, date: '2026-08-11', tags: ['flows'], readingMinutes: 2 }];
  const calls = githubMock([post], { searchIndex });

  try {
    const { response, data } = await run({ id: post.id, tags: 'flows, rates, fx, fed, gold, semiconductors' });
    assert.equal(response.status, 400);
    assert.equal(data.error, 'BAD_TAGS');
    assert.equal(calls.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('manage normalizes duplicate tags on update and supports removing tags', async () => {
  const post = { ...basePost, tags: ['flows', 'rates'] };
  const searchIndex = [{ id: post.id, lang: 'ko', category: 'daily', title: post.title, date: '2026-08-11', tags: ['flows', 'rates'], readingMinutes: 2 }];
  const calls = githubMock([post], { searchIndex });

  try {
    // 1. Duplicate normalization
    const { response, data } = await run({ id: post.id, tags: 'flows, flows, rates' });
    assert.equal(response.status, 200);

    const tree = treeFrom(calls);
    const posts = postsFromTree(tree);
    assert.deepEqual(posts[0].tags, ['flows', 'rates']);

    // 2. Remove all tags
    calls.length = 0;
    const { response: resRemove } = await run({ id: post.id, tags: '' });
    assert.equal(resRemove.status, 200);

    const treeRemove = treeFrom(calls);
    const postsRemove = postsFromTree(treeRemove);
    assert.deepEqual(postsRemove[0].tags, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('managing a post writes each file as a blob and sends a tree of hashes', async () => {
  const calls = githubMock();
  const inner = globalThis.fetch;
  let sentTree = null;
  globalThis.fetch = async (input, options = {}) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/git/trees') && (options.method || 'GET') === 'POST') sentTree = String(options.body);
    return inner(input, options);
  };
  try {
    const { response } = await run();
    assert.equal(response.status, 200);
    const blobCalls = calls.filter((call) => call.path.endsWith('/git/blobs') && call.method === 'POST');
    assert.deepEqual([...new Set(blobCalls.map((call) => call.body.encoding))], ['utf-8']);
    const tree = JSON.parse(sentTree).tree;
    for (const entry of tree) {
      assert.equal(Object.hasOwn(entry, 'content'), false, `${entry.path} carries no inline content`);
      assert.equal(typeof entry.sha, 'string', `${entry.path} is named by hash`);
    }
    // The request that used to carry the whole search index is now a list.
    assert.ok(sentTree.length < 4096, `tree request is ${sentTree.length} bytes`);
  } finally { globalThis.fetch = originalFetch; }
});

test('a delete still removes files, and a null sha is not mistaken for content', async () => {
  const calls = githubMock();
  try {
    const { response } = await run({ action: 'delete', confirmTitle: basePost.title });
    assert.equal(response.status, 200);
    const removed = treeFrom(calls).filter((entry) => entry.sha === null).map((entry) => entry.path);
    assert.ok(removed.includes(basePost.href), 'the report HTML is deleted');
  } finally { globalThis.fetch = originalFetch; }
});

/* ---------------- search title and a chosen share image ---------------- */

const basicsPost = { ...basePost, type: 'basics', typeLabel: '시장 입문', coverImage: `covers/${basePost.id}.webp`, shareCardImage: `covers/share/${basePost.id}.jpg` };
const cardPath = `covers/share/${basePost.id}.jpg`;
const cardEntries = (tree) => tree.filter((entry) => entry.path === cardPath);

test('the search title is set, cleared, and dropped when the post becomes a Daily or a Weekly', async () => {
  let calls = githubMock([basicsPost]);
  try {
    const { response } = await run({ type: 'basics', seoTitle: '레버리지 ETF 음의 복리: 왜 2배가 아닌가 | Snowshagal' });
    assert.equal(response.status, 200);
    assert.equal(postsFromTree(treeFrom(calls))[0].seoTitle, '레버리지 ETF 음의 복리: 왜 2배가 아닌가');
  } finally { globalThis.fetch = originalFetch; }

  calls = githubMock([{ ...basicsPost, seoTitle: '이전 검색 제목' }]);
  try {
    const { response } = await run({ type: 'basics', seoTitle: '' });
    assert.equal(response.status, 200);
    assert.equal(Object.hasOwn(postsFromTree(treeFrom(calls))[0], 'seoTitle'), false);
  } finally { globalThis.fetch = originalFetch; }

  // An older client that does not send the field keeps what is stored.
  calls = githubMock([{ ...basicsPost, seoTitle: '이전 검색 제목' }]);
  try {
    const { response } = await run({ type: 'basics' });
    assert.equal(response.status, 200);
    assert.equal(postsFromTree(treeFrom(calls))[0].seoTitle, '이전 검색 제목');
  } finally { globalThis.fetch = originalFetch; }

  calls = githubMock([{ ...basicsPost, seoTitle: '이전 검색 제목' }]);
  try {
    const { response } = await run({ type: 'weekly', seoTitle: '이전 검색 제목' });
    assert.equal(response.status, 200);
    assert.equal(Object.hasOwn(postsFromTree(treeFrom(calls))[0], 'seoTitle'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('replacing the share image stores the chosen JPEG in the post’s card slot and marks it custom', async () => {
  const calls = githubMock([basicsPost]);
  try {
    const { response } = await run({ type: 'basics', shareImageAction: 'replace', shareImage: jpegFile(1200, 630) });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.deepEqual(cardEntries(tree).map((entry) => entry.sha), ['cover-blob-sha']);
    const saved = postsFromTree(tree)[0];
    assert.equal(saved.shareCardImage, cardPath);
    assert.equal(saved.shareCardSource, 'custom');
    assert.equal(saved.coverImage, basicsPost.coverImage, 'the cover is untouched');
  } finally { globalThis.fetch = originalFetch; }
});

test('a chosen share image survives replacing or removing the cover', async () => {
  const custom = { ...basicsPost, shareCardSource: 'custom' };
  let calls = githubMock([custom]);
  try {
    const { response } = await run({
      type: 'basics', coverAction: 'replace',
      cover: new File(['new'], 'new.webp', { type: 'image/webp' }),
      coverThumbnail: new File(['thumb'], 'cover-450.webp', { type: 'image/webp' }),
      shareCard: jpegFile(1200, 630, 'share-card.jpg')
    });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.equal(cardEntries(tree).length, 0, 'neither overwritten nor deleted');
    const saved = postsFromTree(tree)[0];
    assert.equal(saved.shareCardImage, cardPath);
    assert.equal(saved.shareCardSource, 'custom');
  } finally { globalThis.fetch = originalFetch; }

  calls = githubMock([custom]);
  try {
    const { response } = await run({ type: 'basics', coverAction: 'remove' });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.ok(tree.some((entry) => entry.path === custom.coverImage && entry.sha === null), 'the cover itself is removed');
    assert.equal(cardEntries(tree).length, 0);
    const saved = postsFromTree(tree)[0];
    assert.equal(Object.hasOwn(saved, 'coverImage'), false);
    assert.equal(saved.shareCardImage, cardPath);
    assert.equal(saved.shareCardSource, 'custom');
  } finally { globalThis.fetch = originalFetch; }

  // A card the cover made still goes with the cover, as before.
  calls = githubMock([basicsPost]);
  try {
    const { response } = await run({ type: 'basics', coverAction: 'remove' });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.deepEqual(cardEntries(tree).map((entry) => entry.sha), [null]);
    assert.equal(Object.hasOwn(postsFromTree(tree)[0], 'shareCardImage'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('going back to the automatic card recomposes it from the cover, or falls back when there is none', async () => {
  const custom = { ...basicsPost, shareCardSource: 'custom' };
  let calls = githubMock([custom]);
  try {
    const { response } = await run({ type: 'basics', shareImageAction: 'auto', shareCard: jpegFile(1200, 630, 'share-card.jpg') });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.deepEqual(cardEntries(tree).map((entry) => entry.sha), ['cover-blob-sha']);
    const saved = postsFromTree(tree)[0];
    assert.equal(saved.shareCardImage, cardPath);
    assert.equal(Object.hasOwn(saved, 'shareCardSource'), false);
  } finally { globalThis.fetch = originalFetch; }

  // No cover to compose from: the chosen image goes and the brand card is used.
  const { coverImage: _cover, ...noCover } = custom;
  calls = githubMock([noCover]);
  try {
    const { response } = await run({ type: 'basics', shareImageAction: 'auto' });
    assert.equal(response.status, 200);
    const tree = treeFrom(calls);
    assert.deepEqual(cardEntries(tree).map((entry) => entry.sha), [null]);
    const saved = postsFromTree(tree)[0];
    assert.equal(Object.hasOwn(saved, 'shareCardImage'), false);
    assert.equal(Object.hasOwn(saved, 'shareCardSource'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('a share image that is not a 1200x630 JPEG, or one sent without choosing to replace, is refused', async () => {
  for (const [fields, error] of [
    [{ shareImageAction: 'replace', shareImage: jpegFile(800, 418) }, 'BAD_SHARE_IMAGE'],
    [{ shareImageAction: 'replace' }, 'BAD_SHARE_IMAGE'],
    [{ shareImageAction: 'keep', shareImage: jpegFile(1200, 630) }, 'UNEXPECTED_SHARE_IMAGE'],
    [{ shareImageAction: 'delete' }, 'INVALID_SHARE_IMAGE_ACTION']
  ]) {
    const calls = githubMock([basicsPost]);
    try {
      const { response, data } = await run({ type: 'basics', ...fields });
      assert.equal(response.status, 400, error);
      assert.equal(data.error, error);
      assert.equal(calls.length, 0);
    } finally { globalThis.fetch = originalFetch; }
  }
});

test('the repository files read back are decoded without a callback per byte', () => {
  // A mapping callback per byte over the multi-megabyte search index took a
  // manage update past the Worker CPU limit (Cloudflare 1102, answered as 503).
  for (const file of ['functions/api/manage.js', 'functions/api/publish.js']) {
    const source = fs.readFileSync(path.join(rootDir, file), 'utf8');
    const decoder = /function decodeBase64Utf8\([^)]*\) \{[\s\S]*?\n\}/.exec(source)?.[0];
    assert.ok(decoder, `${file} declares decodeBase64Utf8`);
    assert.doesNotMatch(decoder, /Uint8Array\.from\(\s*\w+\s*,/, file);
  }
});
