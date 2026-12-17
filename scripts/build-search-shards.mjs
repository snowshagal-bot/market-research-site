// Cloudflare Pages build command: writes the chunked search index
// (scripts/search-shards.mjs) into data/search-shards/ for this deployment.
//
// It never fails the build. If the index cannot be built the deployment goes
// out without it and the search dialog uses the legacy body files instead.
//
//   node scripts/build-search-shards.mjs [--check]
//
// --check builds in memory and prints sizes without writing.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { buildSearchShards, SEARCH_SHARD_DIR } from './search-shards.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

try {
  const started = Date.now();
  const searchIndex = JSON.parse(fs.readFileSync(path.join(root, 'data/search-index.json'), 'utf8'));
  const posts = JSON.parse(fs.readFileSync(path.join(root, 'data/posts.json'), 'utf8'));
  const files = buildSearchShards(searchIndex, posts);
  if (!check) {
    fs.rmSync(path.join(root, SEARCH_SHARD_DIR), { recursive: true, force: true });
    for (const file of files) {
      const target = path.join(root, file.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content, 'utf8');
    }
  }
  const bytes = files.reduce((sum, file) => sum + Buffer.byteLength(file.content), 0);
  const largest = files.filter(file => file.path.includes('/s/'))
    .map(file => zlib.gzipSync(file.content).length).sort((a, b) => b - a)[0] || 0;
  console.log(`search shards: ${files.length} files, ${(bytes / 1e6).toFixed(1)}MB raw, largest slice ${(largest / 1024).toFixed(1)}KB gzip, ${Date.now() - started}ms${check ? ' (not written)' : ''}`);
} catch (error) {
  console.error('search shards: not built, the dialog will use the legacy body files.', error);
}
