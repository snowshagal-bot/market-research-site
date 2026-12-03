import { readFile } from 'node:fs/promises';
import { LEGACY_SEARCH_PATHS, searchIndexArtifacts } from '../../functions/api/_search-index.js';
import { readCanonicalShards, searchBrowserReferences, SHARD_MANIFEST } from '../../functions/api/_search-shards.js';

const read = file => readFile(new URL('../../' + file, import.meta.url), 'utf8');
let legacyFixtures;

async function deriveLegacyFixtures() {
  const manifest = JSON.parse(await read(SHARD_MANIFEST));
  if (manifest.storage !== 'sharded-only') throw new Error('Missing compatibility search artifact in dual mode');
  const posts = JSON.parse(await read('data/posts.json'));
  const rows = await readCanonicalShards(read, posts, manifest);
  return new Map(searchIndexArtifacts(rows, posts, searchBrowserReferences(manifest)).map(file => [file.path, file.content]));
}

// Recreate old reader inputs in memory in a sharded-only checkout. The repo
// Gate independently verifies the real v3 assets and rejects tracked legacy files.
export async function readSearchFixture(file) {
  try { return await read(file); }
  catch (error) {
    if (error.code !== 'ENOENT' || !LEGACY_SEARCH_PATHS.includes(file)) throw error;
    legacyFixtures ??= deriveLegacyFixtures();
    return (await legacyFixtures).get(file);
  }
}
