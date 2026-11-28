import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';

const rootUrl = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, rootUrl));

const expectedCovers = new Map([
  ['2026-08-10-daily-1evguss', 'covers/2026-08-10-daily-1evguss.webp'],
  ['2026-08-week1-weekly', 'covers/2026-08-week1-weekly.webp'],
  ['2026-08-09-sovereign-ai', 'covers/2026-08-09-sovereign-ai.webp']
]);

test('post cover metadata stays synchronized and points to supported static images', async () => {
  const jsonPosts = JSON.parse(await read('data/posts.json'));
  const script = (await read('data/posts.js')).toString('utf8');
  const scriptPosts = JSON.parse(script.slice(script.indexOf('['), script.lastIndexOf(']') + 1));

  assert.deepEqual(scriptPosts, jsonPosts);
  for (const [id, coverImage] of expectedCovers) {
    const post = jsonPosts.find(candidate => candidate.id === id);
    assert.ok(post, `missing representative post ${id}`);
    assert.equal(post.coverImage, coverImage);
    await access(new URL(coverImage, rootUrl));

    const image = await read(coverImage);
    assert.equal(image.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(image.subarray(8, 12).toString('ascii'), 'WEBP');
  }

  for (const post of jsonPosts.filter(candidate => Object.hasOwn(candidate, 'coverImage'))) {
    assert.match(post.coverImage, /^covers\/[A-Za-z0-9._-]+\.(?:jpe?g|png|webp)$/i);
    await access(new URL(post.coverImage, rootUrl));
    const image = await read(post.coverImage);
    if (/\.png$/i.test(post.coverImage)) assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    if (/\.jpe?g$/i.test(post.coverImage)) assert.equal(image.subarray(0, 2).toString('hex'), 'ffd8');
    if (/\.webp$/i.test(post.coverImage)) {
      assert.equal(image.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(image.subarray(8, 12).toString('ascii'), 'WEBP');
    }
  }
});

test('coverless posts leave the editorial lead as text without a broken image', async () => {
  await import('../assets/locale.js');
  await import('../assets/home-editorial.js');
  const edition = globalThis.HOME_EDITORIAL.renderEdition([{href:'reports/coverless.html', type:'research', title:'A coverless report'}], 'ko');
  assert.match(edition, /A coverless report/);
  assert.doesNotMatch(edition, /<img |class="edition-lead-visual"/);
});
