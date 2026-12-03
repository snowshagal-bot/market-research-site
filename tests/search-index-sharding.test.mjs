import { readSearchFixture } from './helpers/search-fixtures.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { searchIndexArtifacts, searchPublicationEntries } from '../functions/api/_search-index.js';
import { readCanonicalShards, readSearchShardManifest, searchShardPlan, SHARD_MANIFEST } from '../functions/api/_search-shards.js';
import { bootSearch, bodySrc, metaSrc, QUERY_CORPUS } from './helpers/search-harness.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const index = JSON.parse(await readSearchFixture('data/search-index.json'));
const catalogue = JSON.parse(await read('data/posts.json'));
const fileMap = files => new Map(files.map(file => [file.path, file.content]));
const getReader = files => path => {
  if (!files.has(path)) throw Object.assign(new Error('Missing ' + path), { status: 404 });
  return files.get(path);
};

test('shards preserve canonical bytes, order and catalogue identity across incremental rewrites', async () => {
  const before = await searchShardPlan(index, catalogue);
  const files = fileMap(before.output);
  assert.deepEqual(await readCanonicalShards(getReader(files), catalogue), index);
  assert.deepEqual(await readSearchShardManifest(getReader(files), index), before.manifest);

  const row = index.find(row => row.bodyText.length > 100);
  const edit = { ...row, bodyText: '\u{1F4CA}' + row.bodyText.slice(2) };
  const edited = index.map(item => item === row ? edit : item);
  const incremental = await searchShardPlan(edited, catalogue, before.manifest, [row.id]);
  const rebuilt = await searchShardPlan(edited, catalogue);
  assert.deepEqual(incremental.manifest, rebuilt.manifest);
  assert.notEqual(incremental.manifest.revision, before.manifest.revision);
  assert.equal(incremental.output.filter(file => file.path.includes('/search-index-canonical/')).length, 1);
  assert.equal(incremental.output.filter(file => file.path.includes('/search-index-v3/')).length, 1);
  for (const path of incremental.removed) files.delete(path);
  for (const [path, content] of fileMap(incremental.output)) files.set(path, content);
  assert.deepEqual(files, fileMap(rebuilt.output));
  assert.deepEqual(await readCanonicalShards(getReader(files), catalogue), edited);

  const publication = await searchPublicationEntries(edited, catalogue, before.manifest, [row.id]);
  assert.ok(publication.some(entry => entry.path === SHARD_MANIFEST && entry.content));
  assert.ok(incremental.removed.every(path => publication.some(entry => entry.path === path && entry.sha === null)));
  const noChange = await searchShardPlan(edited, catalogue, rebuilt.manifest, [row.id]);
  assert.deepEqual(noChange.output, []);
  assert.deepEqual(noChange.removed, []);
});

test('integrity rejects corrupt bytes, catalogue mismatches, duplicate and missing records', async () => {
  const selected = index.slice(0, 3);
  const posts = catalogue.filter(post => selected.some(row => row.id === post.id));
  const { output } = await searchShardPlan(selected, posts);
  const files = fileMap(output);
  const damaged = output.find(file => file.path.includes('/search-index-canonical/'));
  files.set(damaged.path, damaged.content.replace(/.$/m, ' '));
  await assert.rejects(readCanonicalShards(getReader(files), posts), /damaged/);
  files.delete(damaged.path);
  await assert.rejects(readCanonicalShards(getReader(files), posts), /Missing/);
  await assert.rejects(searchShardPlan([selected[0], selected[0], selected[2]], posts), /duplicate/);
  await assert.rejects(searchShardPlan(selected.slice(1), posts), /membership/);
  await assert.rejects(searchShardPlan(selected.map(row => ({ ...row, url: '/unrelated' })), posts), /identity/);
  await assert.rejects(searchShardPlan(selected.map(row => ({ ...row, title: 'Wrong title' })), posts), /metadata/);
  const manifest = JSON.parse(files.get(SHARD_MANIFEST));
  manifest.revision = 'a'.repeat(64);
  files.set(SHARD_MANIFEST, JSON.stringify(manifest));
  await assert.rejects(readSearchShardManifest(getReader(files), selected), /differs/);
});

test('oversized ID bucket splits without clipping text or moving another bucket', async () => {
  const template = index[0];
  const body = '시장을 📈 '.repeat(90_000);
  const rows = Array.from({ length: 40 }, (_, i) => ({
    ...template, id: 'overflow-' + i, url: '/reports/overflow-' + i, bodyText: body + i
  }));
  const original = catalogue.find(post => post.id === template.id);
  const posts = rows.map(row => ({ ...original, id: row.id, href: row.url.slice(1) + '.html' }));
  const first = await searchShardPlan(rows, posts);
  assert.ok(Object.values(first.manifest.canonical).some(refs => refs.length > 1));
  assert.ok(Object.values(first.manifest.bodies).some(refs => refs.length > 1));
  const files = fileMap(first.output);
  assert.deepEqual(await readCanonicalShards(getReader(files), posts), rows);
  const updated = [{ ...rows[0], bodyText: '새 본문' }, ...rows.slice(1)];
  const next = await searchShardPlan(updated, posts, first.manifest, [rows[0].id]);
  const full = await searchShardPlan(updated, posts);
  assert.deepEqual(next.manifest, full.manifest);
  for (const [group, refs] of Object.entries(first.manifest.canonical)) {
    if (!refs.some(ref => ref.ids.includes(rows[0].id))) assert.deepEqual(next.manifest.canonical[group], refs);
  }
});

const supplied = artifacts => Object.fromEntries(artifacts.map(file => ['/' + file.path, file.content]));
async function settleAll(search) {
  while (search.pending.length) await search.settle(search.pending[0].src);
}

test('the real search dialog joins one locale atomically and preserves ranking, snippets and highlights', async () => {
  const plan = await searchShardPlan(index, catalogue);
  const legacy = supplied(searchIndexArtifacts(index, catalogue));
  const v3 = supplied([...searchIndexArtifacts(index, catalogue, plan.browser), ...plan.output]);
  for (const lang of ['ko', 'en']) {
    const query = lang === 'ko' ? '잔존만기' : 'indicating';
    const baseline = await bootSearch({ lang, files: legacy });
    const candidate = await bootSearch({ lang, files: v3 });
    assert.deepEqual(candidate.requests, []);
    for (const search of [baseline, candidate]) {
      await search.open();
      assert.deepEqual(search.requests, [metaSrc(lang)]);
      await settleAll(search);
      await search.type(query);
      assert.equal(search.empty.hidden, true);
    }
    assert.ok(!candidate.requests.includes(bodySrc(lang)));
    const first = candidate.pending[0];
    assert.match(first.integrity, /^sha256-/);
    await candidate.settle(first.src);
    assert.equal(candidate.window.SEARCH_INDEX_BODY, undefined, 'partial data is never searchable');
    await Promise.all([settleAll(baseline), settleAll(candidate)]);
    assert.ok(candidate.resultIds().length > 0);
    for (const [, phrase] of QUERY_CORPUS[lang]) {
      await baseline.type(phrase);
      await candidate.type(phrase);
      assert.deepEqual(candidate.resultIds(), baseline.resultIds(), phrase);
      assert.deepEqual(candidate.snapshot(), baseline.snapshot(), phrase);
    }
    const broken = await bootSearch({ lang, files: v3 });
    await broken.open();
    await settleAll(broken);
    await broken.type(query);
    const pending = broken.pending[0];
    await broken.settle(pending.src, { fail: true });
    await settleAll(broken);
    assert.equal(broken.window.SEARCH_INDEX_BODY, undefined);
    assert.equal(broken.empty.hidden, true);
  }
});
