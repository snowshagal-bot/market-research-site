import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createMockAuthEnv, MockD1 } from './helpers/auth-test-helper.mjs';
import { onRequestPost as publish } from '../functions/api/publish.js';
import { onRequestGet as status } from '../functions/api/publication-job.js';
import { onRequestPost as runner } from '../functions/api/publication-runner.js';
import { processPublicationJob } from '../scripts/publication-runner.mjs';

const origin = 'https://admin.snowshagal.com';
const parent = 'a'.repeat(40);
const candidate = 'b'.repeat(40);
const bridgeKey = 'local-publication-bridge-for-offline-tests';
const migration = await readFile(new URL('../migrations/publication/0001_queue.sql', import.meta.url), 'utf8');

test('authenticated staging deduplicates, escrows raw bytes, leases one job and recovers a committed candidate', async t => {
  const db = new MockD1();
  await db.exec(migration);
  const env = await createMockAuthEnv({ PUBLICATION_DB: db, PUBLICATION_RUNNER_ENABLED: 'true',
    PUBLICATION_DISPATCH_TOKEN: 'local-dispatch', PUBLICATION_RUNNER_KEY: bridgeKey });
  t.after(() => { db.close(); env.AUTH_DB.close(); });
  const previousFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = previousFetch; });
  const calls = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.github.com');
    calls.push(url.pathname);
    if (url.pathname.endsWith('/git/ref/heads/main')) return Response.json({ object: { sha: parent } });
    assert.ok(url.pathname.endsWith('/publication-runner.yml/dispatches'));
    assert.deepEqual(JSON.parse(init.body), { ref: 'main' });
    return new Response(null, { status: 204 });
  };
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  const submit = (id, hostname = origin, csrf = env._authSession.csrfToken) => {
    const form = new FormData();
    form.set('title', 'Private title');
    form.set('file', new File(['x'.repeat(1024 ** 2) + 'private-html'], 'private.html', { type: 'text/html' }));
    return publish({ env, request: new Request(hostname + '/api/publish', { method: 'POST', body: form,
      headers: { ...env._authSession.headers, origin: hostname, 'x-csrf-token': csrf, 'x-publication-id': id } }) });
  };
  const bridgeRequest = (body, bearer = bridgeKey, host = origin) => runner({
    env, request: new Request(host + '/api/publication-runner', { method: 'POST',
      headers: { authorization: 'Bearer ' + bearer }, body: JSON.stringify(body) }) });
  const rpc = async body => {
    const response = await bridgeRequest(body);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };

  assert.equal((await submit(first, origin, 'bad-csrf')).status, 403);
  assert.equal((await submit(first, 'https://test.market-research-site.pages.dev')).status, 403);
  assert.equal((await bridgeRequest({ action: 'claim' }, 'wrong')).status, 401);
  assert.equal((await bridgeRequest({ action: 'claim' }, bridgeKey, 'https://snowshagal.com')).status, 404);
  assert.equal(calls.length, 0);
  for (const id of [first, first, second]) assert.equal((await submit(id)).status, 202);
  assert.equal(calls.filter(path => path.endsWith('/dispatches')).length, 2);
  const browser = await status({ env, request: new Request(origin + '/api/publication-job?id=' + first,
    { headers: { cookie: env._authSession.cookieHeader } }) });
  assert.deepEqual(await browser.json(), { requestId: first, state: 'queued' });

  const { job } = await rpc({ action: 'claim' });
  assert.equal(job.id, first);
  assert.equal(job.chunks, 2);
  assert.equal((await rpc({ action: 'claim' })).job, null);
  for (let seq = 0; seq < 2; seq++) {
    const bytes = await bridgeRequest({ action: 'chunk', id: job.id, lease: job.lease, seq });
    assert.equal(bytes.status, 200);
    if (seq === 1) assert.match(await bytes.text(), /private-html/);
    else assert.equal((await bytes.arrayBuffer()).byteLength, 1024 ** 2);
  }
  await rpc({ action: 'candidate', id: first, lease: job.lease, parent, sha: candidate, result: { ok: true, commitSha: candidate } });
  await db.prepare('UPDATE publication_jobs SET lease_until=0 WHERE id=?').bind(first).run();
  const secondAttempt = (await rpc({ action: 'claim' })).job;
  assert.notEqual(secondAttempt.lease, job.lease);
  const rejected = await bridgeRequest({ action: 'committed', id: first, lease: job.lease });
  assert.equal(rejected.status, 409);
  const downstream = await processPublicationJob(secondAttempt, {
    rpc,
    github: async route => {
      assert.equal(route, '/git/ref/heads/main');
      return { object: { sha: candidate } };
    },
    readChunk: async () => { throw new Error('must not stage it again'); }
  });
  assert.equal(downstream.state, 'committed');
  assert.equal((await db.prepare('SELECT count(*) AS n FROM publication_chunks WHERE id=?').bind(first).first()).n, 0);
  assert.equal((await rpc({ action: 'claim' })).job.id, second);
});

test('post-commit monitoring requires the same SHA and allows later owner Gate success', async () => {
  const job = { id: crypto.randomUUID(), lease: crypto.randomUUID(), flag: 'committed', candidate_sha: candidate };
  const check = (name, conclusion, slug = 'github-actions', sha = candidate) => ({
    name, conclusion, head_sha: sha, app: { slug }, status: 'completed'
  });
  async function observed(checks) {
    return processPublicationJob(job, {
      rpc: async input => input.action,
      github: async path => {
        assert.match(path, new RegExp(candidate));
        return { check_runs: checks };
      }
    });
  }
  const pages = check('Cloudflare Pages', 'success', 'cloudflare-workers-and-pages');
  const smoke = check('Production Deployment Smoke', 'success');
  const gate = check('Repository Verification', 'success');
  assert.equal(await observed([pages, smoke, check('Repository Verification', 'success', 'github-actions', parent)]), 'defer');
  assert.equal(await observed([pages, smoke, check('Repository Verification', 'failure')]), 'defer');
  assert.equal(await observed([pages, smoke, check('Repository Verification', 'failure'), gate]), 'deployed');
  assert.equal(await observed([{ ...pages, conclusion: 'failure' }, smoke, gate]), 'failed');
});

test('recovery after an unrelated main update recognizes an ancestor and never repushes it', async () => {
  const newer = 'c'.repeat(40);
  const job = { id: crypto.randomUUID(), lease: crypto.randomUUID(), flag: 'working',
    candidate_sha: candidate, parent_sha: parent, attempts: 3 };
  const routes = [];
  const github = async route => {
    routes.push(route);
    if (route === '/git/ref/heads/main') return { object: { sha: newer } };
    assert.equal(route, '/compare/' + candidate + '...' + newer + '?per_page=1');
    return { status: 'ahead' };
  };
  assert.equal(await processPublicationJob(job, { github, rpc: async input => input.action }), 'committed');
  assert.equal(routes.length, 2);
});
