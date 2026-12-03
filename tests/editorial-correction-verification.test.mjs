import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { editorialDispatch, verifyEditorialRange } from '../scripts/editorial-correction-verification.mjs';
import { gitOutput, modifiedReportSources } from '../scripts/report-source-invariant.mjs';
import { calculateReadingMinutes, extractReportText } from '../scripts/build-search-index.mjs';
import { LEGACY_SEARCH_PATHS, searchIndexArtifactWriters } from '../functions/api/_search-index.js';
import { searchShardPlan } from '../functions/api/_search-shards.js';

const files = [];
after(() => files.forEach(dir => rmSync(dir, { recursive: true, force: true })));
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'editorial-verification-'));
  files.push(dir);
  return dir;
};
const ko = 'reports/환율.html';
const en = 'reports/en/fx.html';
const html = text => '<!doctype html><html><body><p>' + text + '</p></body></html>\n';
const initial = html('Initial example');
const correction = html('A corrected <a href="/tools/">currency example</a>');
const digest = input => createHash('sha256').update(input).digest('hex');
const manifest = (path, before = initial, after = correction) => ({ path, before: digest(before), after: digest(after) });

function write(cwd, path, text) {
  const target = join(cwd, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function dataFiles(cwd, posts, search) {
  const json = JSON.stringify(posts, null, 2);
  write(cwd, 'data/posts.json', json + '\n');
  write(cwd, 'data/posts.js', 'window.RESEARCH_POSTS = ' + json + ';\n');
  for (const artifact of searchIndexArtifactWriters(search, posts)) write(cwd, artifact.path, artifact.build());
}

function fixture() {
  const cwd = temp();
  const git = (...args) => gitOutput(cwd, ...args).toString().trim();
  git('init', '-q');
  for (const [key, value] of Object.entries({
    'user.name': 'snowshagal-bot', 'user.email': 'snowshagal@gmail.com',
    'commit.gpgsign': 'false', 'core.autocrlf': 'false'
  })) git('config', key, value);
  const commit = (name = 'Update FX report') => {
    git('add', '-A');
    git('commit', '-qm', name);
    return git('rev-parse', 'HEAD');
  };
  const posts = [ko, en].map((href, i) => ({
    id: i ? 'en-id' : 'ko-id', href, lang: i ? 'en' : 'ko',
    ...(i ? { translationGroup: 'ko-id' } : {}),
    type: 'basics', typeLabel: i ? 'Market Basics' : '시장 입문', title: 'FX report',
    date: '2026-11-27', reportDate: '2026-11-27', registeredDate: '2026-11-26',
    registeredAt: '2026-11-26T09:37:42.817Z', subtitle: '', description: 'Research',
    tags: ['fx', 'macro-data'], readingMinutes: 1
  }));
  const search = posts.map(p => ({
    id: p.id, lang: p.lang, category: p.type, typeLabel: p.typeLabel, title: p.title,
    subtitle: p.subtitle, date: p.reportDate, registeredAt: p.registeredAt, summary: p.description,
    tags: p.tags, readingMinutes: p.readingMinutes, url: '/' + p.href.replace(/\.html$/, ''), coverImage: '',
    bodyText: extractReportText(initial, { editorialCorrection: true }), glossaryTerms: []
  }));
  for (const path of [ko, en]) write(cwd, path, initial);
  write(cwd, 'data/tags.json', JSON.stringify({ fx: { group:'market' }, 'macro-data': { group:'macro' } }));
  write(cwd, 'assets/site.js', 'export const example = true;\n');
  dataFiles(cwd, posts, search);
  const base = commit('Publish a translated pair');
  function prepare(i = 0, replacement = correction) {
    const post = posts[i];
    post.updatedAt = '2026-11-30T10:00:00.000Z';
    post.readingMinutes = calculateReadingMinutes(replacement, post.lang, post.type);
    search[i].readingMinutes = post.readingMinutes;
    search[i].bodyText = extractReportText(replacement, { editorialCorrection: true });
    write(cwd, post.href, replacement);
    dataFiles(cwd, posts, search);
  }
  const verify = (head, reports = [manifest(ko)], checkedOutHead = git('rev-parse', 'HEAD')) =>
    verifyEditorialRange({ cwd, base, head, reports }, checkedOutHead);
  return { cwd, git, base, commit, posts, search, prepare, verify, rewriteData: () => dataFiles(cwd, posts, search) };
}

test('valid management correction and generated metadata pass only the approved range check', async () => {
  const f = fixture();
  f.prepare();
  const head = f.commit();
  assert.deepEqual(modifiedReportSources(f.base, { cwd: f.cwd }), [ko]);
  assert.deepEqual(await f.verify(head), [head]);
  await assert.rejects(f.verify(head, [manifest(ko, initial, html('other'))]), /approved before\/after SHA-256/);
  await assert.rejects(f.verify(head, [manifest(en)]), /unexpected path/);
  await assert.rejects(f.verify(head, [manifest(ko)], f.base), /outside the checked-out main history/);
});

test('a publisher-shaped author and message with an unapproved HTML edit remain prohibited', async () => {
  const f = fixture();
  write(f.cwd, ko, correction);
  const head = f.commit('Update FX report');
  assert.deepEqual(modifiedReportSources(f.base, { cwd: f.cwd }), [ko]);
  await assert.rejects(f.verify(head), /post lists/);
});

test('an approved correction remains anchored when a later publication advances checkout', async () => {
  const f = fixture();
  f.prepare();
  const correctionHead = f.commit();
  write(f.cwd, 'reports/later-publication.html', html('An unrelated new report'));
  const laterHead = f.commit('Publish an unrelated report');
  assert.deepEqual(await f.verify(correctionHead, [manifest(ko)], laterHead), [correctionHead]);
  await assert.rejects(f.verify(laterHead, [manifest(ko)], laterHead), /one entry per/);
});

test('an approved range rejects unrelated source changes, deletions, moves and leftover conflicts', async t => {
  for (const [name, alter, err] of [
    ['mixed code', f => write(f.cwd, 'assets/site.js', 'export const example = false;\n'), /unexpected path/],
    ['other report deleted', f => f.git('rm', en), /deletion or move/],
    ['other report moved', f => f.git('mv', en, 'reports/en/renamed.html'), /deletion or move/],
    ['conflict marker', f => f.prepare(0, html('left\n<<<<<<< HEAD\nright')), /conflict marker/]
  ]) await t.test(name, async () => {
    const f = fixture();
    f.prepare();
    alter(f);
    const head = f.commit();
    const replacement = name === 'conflict marker' ? html('left\n<<<<<<< HEAD\nright') : correction;
    await assert.rejects(f.verify(head, [manifest(ko, initial, replacement)]), err);
  });
});

test('mismatched post and search artifacts fail even with an exact approved report hash', async t => {
  for (const [name, alter, err] of [
    ['publication date', f => { f.posts[0].reportDate = '2026-11-28'; f.rewriteData(); }, /immutable post/],
    ['locale', f => { f.posts[0].lang = 'en'; f.rewriteData(); }, /immutable post/],
    ['translation group', f => { f.posts[0].translationGroup = 'other'; f.rewriteData(); }, /immutable post/],
    ['unrelated post', f => { f.posts[1].title = 'other'; f.rewriteData(); }, /translation metadata/],
    ['posts.js mismatch', f => write(f.cwd, 'data/posts.js', 'window.RESEARCH_POSTS = [];\n'), /posts.js differs/],
    ['self-consistent but wrong search text', f => { f.search[0].bodyText = 'fake'; f.rewriteData(); }, /search row differs/],
    ['out-of-sync search body shard', f => write(f.cwd, 'data/search-index-body-ko.js', 'window.SEARCH_INDEX_BODY = {};\n'), /search artifact differs/],
    ['removed search ID', f => { f.search.pop(); f.rewriteData(); }, /post\/search IDs/]
  ]) await t.test(name, async () => {
    const f = fixture();
    f.prepare();
    alter(f);
    await assert.rejects(f.verify(f.commit()), err);
  });
});

test('ordered consecutive corrections validate bilingual tag projection and residual protection', async () => {
  const f = fixture();
  f.prepare();
  f.posts.forEach(p => { p.tags = ['macro-data', 'fx']; });
  f.search.forEach(entry => { entry.tags = ['macro-data', 'fx']; });
  f.rewriteData();
  const first = f.commit();
  f.prepare(1);
  const second = f.commit();
  const manifests = [manifest(ko), manifest(en)];
  assert.deepEqual(await f.verify(second, manifests), [first, second]);
  await assert.rejects(f.verify(second, manifests.slice(1)), /one entry per/);
  await assert.rejects(f.verify(second, manifests.toReversed()), /unexpected path/);
  write(f.cwd, ko, html('another edit'));
  f.git('add', '--', ko);
  assert.deepEqual(modifiedReportSources(second, {cwd:f.cwd}), [ko]);
  await assert.rejects(f.verify('a'.repeat(40), manifests), /outside the checked-out main history/);
});

test('approved correction may replace exactly its regenerated, content-addressed shards', async t => {
  for (const storage of [undefined, 'sharded-only']) await t.test(storage || 'dual', async () => {
    const f = fixture();
    const old = await searchShardPlan(f.search, f.posts, undefined, [], storage);
    const save = plan => {
      for (const { path, content } of plan.output) write(f.cwd, path, content);
      for (const writer of searchIndexArtifactWriters(f.search, f.posts, plan.browser, Boolean(storage))) {
        write(f.cwd, writer.path, writer.build());
      }
      if (storage) for (const path of LEGACY_SEARCH_PATHS) rmSync(join(f.cwd, path), { force: true });
    };
    save(old);
    const base = f.commit('Enable sharded search in the isolated fixture');
    f.prepare();
    const next = await searchShardPlan(f.search, f.posts, old.manifest, [f.search[0].id]);
    save(next);
    for (const path of next.removed) f.git('rm', '--', path);
    const head = f.commit();
    const verify = head => verifyEditorialRange({ cwd: f.cwd, base, head, reports: [manifest(ko)] }, head);
    assert.deepEqual(await verify(head), [head]);
    write(f.cwd, 'data/search-index-v3/' + 'a'.repeat(64) + '.js', 'unrelated\n');
    f.git('add', '-A');
    f.git('commit', '--amend', '--no-edit');
    await assert.rejects(verify(f.git('rev-parse', 'HEAD')), /unexpected search shard files/);
  });
});

test('the explicit authorization checks the GitHub workflow, event, repository and owner', () => {
  const cwd = temp();
  const eventPath = join(cwd, 'event.json');
  const approval = { base: 'a'.repeat(40), head: 'b'.repeat(40), reports: [manifest(ko)] };
  const event = {
    ref: 'refs/heads/main', repository: {id: 1328765863}, sender: {id: 295577222},
    inputs: {editorial_base: approval.base, editorial_head: approval.head, editorial_reports: JSON.stringify(approval.reports)}
  };
  writeFileSync(eventPath, JSON.stringify(event));
  const env = {
    GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REPOSITORY_ID: '1328765863', GITHUB_ACTOR_ID: '295577222', GITHUB_EVENT_PATH: eventPath,
    GITHUB_WORKFLOW_REF: 'snowshagal-bot/market-research-site/.github/workflows/verify.yml@refs/heads/main'
  };
  assert.deepEqual(editorialDispatch(env), approval);
  for (const overrides of [
    { GITHUB_ACTIONS: '' }, { GITHUB_EVENT_NAME: 'push' }, { GITHUB_EVENT_NAME: 'pull_request' },
    { GITHUB_ACTOR_ID: '999', GITHUB_ACTOR: 'snowshagal-bot' }, { GITHUB_REPOSITORY_ID: '999' },
    { GITHUB_REF: 'refs/heads/feature' }, { GITHUB_WORKFLOW_REF: 'an unrelated workflow' }
  ]) assert.throws(() => editorialDispatch({...env, ...overrides}), /repository-owner dispatch/);
  writeFileSync(eventPath, JSON.stringify({...event, sender: {id: 999, login: 'snowshagal-bot'}}));
  assert.throws(() => editorialDispatch(env), /payload/);
});
