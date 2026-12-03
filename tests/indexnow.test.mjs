import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { INDEXNOW_KEY, INDEXNOW_KEY_LOCATION, engineRequest, main } from '../scripts/indexnow.mjs';
import { ORIGIN, POINTER, changesBetween, detectChanges, fingerprint, intentionsAt, ownUrl } from '../scripts/indexnow-changes.mjs';
import { confirmProductionDeployment, deploymentOrigin, productionProbe, retryAfter } from '../scripts/indexnow-production.mjs';
import { encodeState, githubJournal, initialState, inspectJournal, reconcile, retrySelection } from '../scripts/indexnow-state.mjs';

const beforeSha = 'a'.repeat(40);
const afterSha = 'b'.repeat(40);
const newestSha = 'c'.repeat(40);
const reference = 'https://531c4c1e.market-research-site.pages.dev';
const a = ORIGIN + '/reports/a';
const b = ORIGIN + '/reports/en/b';
const fx = ORIGIN + '/tools/asian-currency-comparison/';
const pos = { id: 'a', href: 'reports/a.html', title: 'A', type: 'daily', lang: 'ko', reportDate: '2026-12-02', tags: ['market', 'futures'] };
const en = { ...pos, id: 'b', href: 'reports/en/b.html', title: 'B', lang: 'en', translationGroup: 'a' };
const doc = (canonical, body = '<article>First body</article>', head = '') =>
  `<!doctype html><html lang="ko"><head><title>Title</title><link href="${canonical}" rel="canonical">${head}</head><body>${body}${canonical.includes('/reports/') ? '<script src="/assets/report-shell.js?v=test" data-translation-href=""></script>' : ''}</body></html>`;
function snapshot(posts = [], files = {}) {
  const tree = {
    'data/posts.json': JSON.stringify(posts),
    ...Object.fromEntries(posts.map(p => [p.href, doc(p.lang === 'ko' ? a : b)])), ...files
  };
  return { paths: new Set(Object.keys(tree)), read: path => tree[path] ?? null };
}
function entry(url = a, version = 'v1', type = 'added', extra = {}) {
  return { url, version: fingerprint(version), type, kind: 'report', ...extra };
}
const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...headers } });
const code = (status, headers) => new Response(null, { status, headers });
function pair(live, deployed, more = {}) {
  return productionProbe({
    reference,
    fetchImpl: async value => {
      const url = new URL(value);
      if (more[url.pathname]) return more[url.pathname]();
      return (url.origin === ORIGIN ? live : deployed)();
    }
  });
}

test('keeps the deployed key and rejects non-public and noncanonical operational URLs', async () => {
  assert.equal((await readFile(new URL('../' + INDEXNOW_KEY + '.txt', import.meta.url), 'utf8')).trim(), INDEXNOW_KEY);
  assert.equal(INDEXNOW_KEY_LOCATION, ORIGIN + '/' + INDEXNOW_KEY + '.txt');
  for (const address of [reference + '/reports/a', 'https://admin.snowshagal.com/reports/a', ORIGIN + '/admin/',
    ORIGIN + '/api/manage', a + '?draft=1', a + '#section', 'http://snowshagal.com/reports/a',
    ORIGIN + '/reports/%2Fadmin', 'https://snowshagal.com@other.example/reports/a']) {
    assert.equal(ownUrl(address), '');
    assert.throws(() => engineRequest(entry(address), () => assert.fail('unexpected network')));
  }
  await assert.rejects(main(['--run'], { env: { INDEXNOW_ENABLED: 'true', GITHUB_REF: 'refs/heads/fix/reliability' },
    fetchImpl: () => assert.fail('unexpected network') }), /enabled IndexNow/);
  await assert.rejects(main(['--sitemap']), /Unsupported/);
});

test('adds KO and EN reports and each corresponding Daily Market route', () => {
  const actual = detectChanges(snapshot(), snapshot([pos, en]), [pos.href, en.href]);
  assert.deepEqual(actual.map(item => [item.url, item.kind]), [[a, 'report'], [ORIGIN + '/market/2026-12-02/', 'session'],
    [b, 'report'], [ORIGIN + '/en/market/2026-12-02/', 'session']]);
});

test('detects body changes and meaningful metadata independently of metadata tag order', () => {
  const old = snapshot([pos, en]);
  const sameTags = { ...pos, tags: [...pos.tags].reverse(), updatedAt: 'new' };
  const opts = { [pos.href]: doc(a, '<article>Corrected figure</article>') };
  assert.deepEqual(detectChanges(old, snapshot([sameTags, en], opts), [pos.href]).map(item => item.url), [a]);
  assert.deepEqual(detectChanges(old, snapshot([sameTags, en]), ['data/posts.json']), []);
  assert.deepEqual(detectChanges(old, snapshot([pos, { ...en, title: 'New title' }]), ['data/posts.json']).map(item => item.url), [b]);
});

test('leaves common header, CSS/cache-busting and build-only changes out', () => {
  const staticPath = 'tools/index.html';
  const address = ORIGIN + '/tools/';
  const src = doc(address, '<header>Before</header><main><h1>Tools</h1></main>', '<link href="/assets/site.css?v=old" rel="stylesheet">');
  const next = src.replace('Before', 'After').replace('v=old', 'v=new');
  const first = doc(a, '<p>Same</p>', '<script src="/assets/report-shell.js?v=old"></script><meta name="build-time" content="yesterday">');
  const second = first.replace('v=old', 'v=new').replace('yesterday', 'tomorrow');
  assert.deepEqual(detectChanges(snapshot([pos], { [staticPath]: src, [pos.href]: first }),
    snapshot([pos], { [staticPath]: next, [pos.href]: second }), [staticPath, pos.href, 'assets/site.css']), []);
  assert.equal(detectChanges(snapshot([], { [staticPath]: src }),
    snapshot([], { [staticPath]: next.replace('Tools</h1>', 'New Tool</h1>') }), [staticPath])[0].url, address);
});

test('offers new and corrected H.10 editions for both locales but skips the same edition', () => {
  const paths = ['tools/asian-currency-comparison/index.html', 'en/tools/asian-currency-comparison/index.html'];
  const make = version => snapshot([], { [POINTER]: JSON.stringify({ version }),
    ...Object.fromEntries(paths.map(path => [path, doc(ORIGIN + '/' + path.replace('index.html', ''), '<main>Exchange Rates</main>')])) });
  const old = make('8'.repeat(64));
  const current = make('9'.repeat(64));
  assert.equal(detectChanges(snapshot(), old, [POINTER, ...paths]).length, 2);
  assert.equal(detectChanges(old, current, [POINTER]).filter(item => item.edition === '9'.repeat(64)).length, 2);
  assert.deepEqual(detectChanges(current, current, [POINTER]), []);
});

test('explicit Git deletion and redirect intent, with no guessed removal or cross-host move', () => {
  const old = snapshot([pos]);
  assert.equal(detectChanges(old, snapshot(), [pos.href])[0].type, 'removed');
  assert.throws(() => detectChanges(old, snapshot([], { [pos.href]: doc(a) }), []), /still has source/);
  const moved = { ...pos, href: 'reports/moved.html' };
  const files = { '_redirects': '/reports/a /reports/moved 301' };
  const changed = detectChanges(old, snapshot([moved], files), [pos.href, moved.href, '_redirects']);
  assert.equal(changed.find(item => item.url === a).target, ORIGIN + '/reports/moved');
  assert.equal(changed.find(item => item.url === a).type, 'moved');
  assert.throws(() => detectChanges(old, snapshot([], { [pos.href]: doc(a), '_redirects': '/reports/a https://other.test/reports/b 301' }), []), /still has source/);
});

test('unreadable previous commit and catalog fail closed', () => {
  assert.throws(() => changesBetween(beforeSha, afterSha), /cursor is unreadable/);
  assert.throws(() => detectChanges(snapshot([], { 'data/posts.json': null }), snapshot([pos]), [pos.href]), /Missing data\/posts/);
});

test('binds the successful check to the active Cloudflare Production deployment', async () => {
  const id = '531c4c1e-5977-42ca-bf30-b4e730984ffa';
  const detailsUrl = 'https://dash.cloudflare.com/?to=/d080131229ccd3a98eb5babb532cc35a/pages/view/market-research-site/' + id;
  assert.equal(deploymentOrigin({ id, detailsUrl }), reference);
  assert.throws(() => deploymentOrigin({ id, detailsUrl: detailsUrl.replace('dash.cloudflare.com', 'other.test') }), /identify/);
  assert.throws(() => deploymentOrigin({ id, detailsUrl: detailsUrl.replace('market-research-site', 'other-site') }), /identify/);
  const active = { id, url: reference, environment: 'production', aliases: [ORIGIN],
    deployment_trigger: { metadata: { commit_hash: afterSha } }, latest_stage: { status: 'success' } };
  const reply = row => async () => Response.json({ success: true, result: { production_branch: 'main', canonical_deployment: row } });
  assert.equal(await confirmProductionDeployment({ id, detailsUrl }, afterSha, 'fixture', reply(active)), reference);
  await assert.rejects(confirmProductionDeployment({ id, detailsUrl }, afterSha, 'fixture', reply({ ...active, environment: 'preview' })), /not the active Production/);
  await assert.rejects(confirmProductionDeployment({ id, detailsUrl }, afterSha, 'fixture',
    reply({ ...active, id: 'deadbeef-5977-42ca-bf30-b4e730984ffa', url: 'https://deadbeef.market-research-site.pages.dev' })), /not the active Production/);
  await assert.rejects(confirmProductionDeployment({ id, detailsUrl }, newestSha, 'fixture', reply(active)), /not the active Production/);
  await assert.rejects(confirmProductionDeployment({ id, detailsUrl }, afterSha, '', reply(active)), /read token/);
});

test('holds incomplete, noindex, wrong canonical, stale, unexpected redirect and unavailable HTML', async () => {
  const complete = () => html(doc(a));
  assert.equal((await pair(complete, () => html(doc(a), 200, { 'x-robots-tag': 'noindex' }))(entry())).ready, true);
  for (const live of [
    () => html(doc(a).replace('</html>', '')),
    () => html(doc(a, '<article>Old version</article>')),
    () => html(doc(a, '<p>noindex</p>', '<meta name="bingbot" content="noindex">')),
    () => html(doc(a), 200, { 'x-robots-tag': 'noindex, follow' }),
    () => html(doc(b)),
    () => code(301, { location: a }),
    () => code(404),
    () => code(503),
    () => { throw Error('offline'); }
  ]) assert.equal((await pair(live, complete)(entry())).ready, false);
});

test('requires an intentional 404/410 or validated redirect and complete destination', async () => {
  const removed = entry(a, 'gone', 'removed');
  assert.equal((await pair(() => code(404), () => code(410))(removed)).ready, true);
  assert.equal((await pair(() => code(503), () => code(404))(removed)).ready, false);
  assert.equal((await pair(() => code(404), () => html(doc(a)))(removed)).ready, false);
  const moved = entry(a, 'redirect', 'moved', { target: b });
  const pages = { '/reports/en/b': () => html(doc(b)) };
  assert.equal((await pair(() => code(301, { location: b }), () => code(308, { location: reference + '/reports/en/b' }), pages)(moved)).ready, true);
  assert.equal((await pair(() => code(302, { location: b }), () => code(301, { location: b }), pages)(moved)).ready, false);
  assert.equal((await pair(() => code(301, { location: ORIGIN + '/admin/' }), () => code(301, { location: b }), pages)(moved)).ready, false);
});

test('checks Market date, matching Daily link, and public H.10 pointer and HTML edition', async () => {
  const market = ORIGIN + '/market/2026-12-02/';
  const session = entry(market, 'session', 'added', { kind: 'session', date: '2026-12-02', report: a });
  const view = `<main id="market-date-root" data-market-date="2026-12-02"><div class="market-dashboard"><a class="market-report-cta" href="/reports/a">Daily</a></div></main>`;
  assert.equal((await pair(() => html(doc(market, view)), () => html(doc(market, view)))(session)).ready, true);
  assert.equal((await pair(() => code(503), () => html(doc(market, view)))(session)).ready, false);
  const version = 'f'.repeat(64);
  const rendered = () => html(doc(fx, '<main>2026-11-27</main>').replace('<body>', '<body data-fx-edition="' + version + '">'));
  const pending = entry(fx, version, 'updated', { kind: 'tool', edition: version });
  assert.equal((await pair(rendered, rendered, { ['/' + POINTER]: () => Response.json({ version }) })(pending)).ready, true);
  assert.equal((await pair(rendered, rendered, { ['/' + POINTER]: () => Response.json({ version: 'old' }) })(pending)).ready, false);
});

function harness(overrides = {}) {
  let saved = initialState(beforeSha);
  let time = 1_800_000_000_000;
  let head = afterSha;
  const posts = [];
  const api = {
    journal: { load: async () => structuredClone(saved), save: async state => { saved = structuredClone(state); } },
    latest: async () => head,
    deployment: async () => reference,
    verifyDeployment: async () => reference,
    intentions: () => item => item,
    detect: (from, to) => from === to ? [] : [entry(), entry(b)],
    probeFor: () => async () => ({ ready: true, status: 200 }),
    send: async item => { posts.push(item.url); return code(200); },
    now: () => time,
    log: () => {},
    ...overrides
  };
  return { api, posts, state: () => saved, advance: minutes => { time += minutes * 60000; },
    move: sha => { head = sha; }, run: extra => reconcile({ ...api, ...extra }) };
}

test('waits for deployment success and reconciles a newer deployment after supersession', async () => {
  const h = harness();
  await assert.rejects(h.run({ deployment: async () => { throw Error('deploy failed'); } }), /deploy failed/);
  assert.equal(h.state().cursor, beforeSha);
  const seen = [];
  await h.run({ deployment: async sha => {
    seen.push(sha);
    if (sha === afterSha) { h.move(newestSha); throw Error('superseded deployment'); }
    return reference;
  } });
  assert.deepEqual(seen, [afterSha, newestSha]);
  assert.equal(h.state().cursor, newestSha);
  assert(h.state().entries.every(item => item.deploymentSha === newestSha));
});

test('persists partially accepted work, honors Retry-After and retries without sending accepted URLs', async () => {
  const h = harness();
  const sent = [];
  const send = async item => {
    sent.push(item.url);
    return item.url === b && sent.length === 2 ? code(429, { 'retry-after': '7200' }) : code(item.url === a ? 202 : 200);
  };
  assert.deepEqual(await h.run({ send }), { accepted: 1, pending: 1, failed: 0 });
  assert.equal(h.state().entries.find(item => item.url === a).receipt, 'key-validation-pending');
  h.advance(60);
  await h.run({ send });
  assert.equal(sent.length, 2);
  h.advance(61);
  assert.deepEqual(await h.run({ send }), { accepted: 2, pending: 0, failed: 0 });
  assert.deepEqual(sent, [a, b, b]);
  assert.equal(h.state().entries.find(item => item.url === b).receipt, 'accepted');
  assert.equal(retryAfter(code(503, { 'retry-after': 'Thu, 03 Dec 2026 04:00:00 GMT' }), 0), Date.parse('2026-12-03T04:00Z'));
});

test('keeps a failed public probe as pending and an unaccepted 422 as failed', async () => {
  const h = harness({ probeFor: () => async item => item.url === a
    ? { ready: false, status: 503, reason: 'not ready' } : { ready: true, status: 200 }, send: async () => code(422) });
  assert.deepEqual(await h.run(), { accepted: 0, pending: 1, failed: 1 });
  h.advance(100);
  assert.deepEqual(await h.run(), { accepted: 0, pending: 1, failed: 1 });
  assert.equal(h.state().entries.find(item => item.url === b).attempts, 1);
});

test('crash after the request keeps the attempt durable and respects its retry hold', async () => {
  const h = harness();
  const journal = h.api.journal;
  let saves = 0;
  await assert.rejects(h.run({ journal: { ...journal, save: async value => {
    if (++saves === 3) throw Error('lost after POST');
    await journal.save(value);
  } } }), /lost after POST/);
  assert.equal(h.state().entries.find(item => item.url === a).receipt, 'in-flight');
  await h.run();
  assert.deepEqual(h.posts, [a, b]);
  h.advance(16);
  await h.run();
  assert.deepEqual(h.posts, [a, b, a]);
});

test('catches consecutive pushes, replaces stale pending versions and deduplicates duplicate execution', async () => {
  const h = harness();
  await h.run({ probeFor: () => async () => ({ ready: false, status: 503 }) });
  h.move(newestSha);
  const detect = (from, to) => from === to ? [] : [entry(a, 'v2', 'updated')];
  await h.run({ detect });
  assert.deepEqual(h.posts, [a]);
  const pending = h.state().entries.find(item => item.url === b);
  assert.equal(pending.deploymentSha, newestSha);
  assert.equal(pending.state, 'pending');
  await h.run({ detect });
  assert.deepEqual(h.posts, [a]);
});

test('edition replay and dry-run do not submit or mutate state', async () => {
  const h = harness();
  const original = h.state();
  await h.run({ dryRun: true, send: () => assert.fail('unexpected POST') });
  assert.deepEqual(h.state(), original);
  await h.run();
  h.move(newestSha);
  await h.run({ detect: () => [entry()] });
  assert.deepEqual(h.posts, [a, b]);
});

test('journals only the configured GitHub issue and fails closed on an invalid record', async () => {
  const state = initialState(beforeSha);
  const root = 'https://api.github.com/repos/snowshagal-bot/market-research-site/issues/123';
  let body = 'Snowshagal IndexNow state v1: uninitialized';
  const journal = githubJournal({ repository: 'snowshagal-bot/market-research-site', issue: '123', token: 'fake-token',
    fetchImpl: async (url, request) => {
      assert.equal(url, root);
      if (request.method === 'PATCH') body = JSON.parse(request.body).body;
      return Response.json({ url: root, number: 123, body });
    }
  });
  assert.equal(await journal.load(), null);
  await journal.save(state);
  assert.equal(body, encodeState(state));
  assert.deepEqual(await journal.load(), state);
  body = 'unexpected';
  await assert.rejects(journal.load(), /marker missing/);
});

test('uses the Bing endpoint alone by default and retains the Naver alternative', async () => {
  const requested = [];
  for (const endpoint of ['bing', 'naver']) await engineRequest({ url: a, endpoint }, async (url, opts) => {
    requested.push(url);
    assert.equal(opts.method, 'POST');
    assert.deepEqual(JSON.parse(opts.body).urlList, [a]);
    assert.equal(JSON.parse(opts.body).keyLocation, INDEXNOW_KEY_LOCATION);
    return code(200);
  });
  assert.deepEqual(requested, ['https://www.bing.com/indexnow', 'https://searchadvisor.naver.com/indexnow']);
  const workflow = await readFile(new URL('../.github/workflows/indexnow.yml', import.meta.url), 'utf8');
  assert.match(workflow, /branches: \[main\]/);
  assert.match(workflow, /vars\.INDEXNOW_ENABLED == 'true'/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /--dry-run --before/);
  assert.doesNotMatch(workflow, /--sitemap/);
});

test('blocks identical catalog fallback 200s and accepts managed no-cache HTML', async () => {
  const managed = doc(a);
  const fallback = managed.replace(' data-translation-href=""', '');
  const original = () => html(fallback, 200, { 'cache-control': 'no-store' });
  assert.equal((await pair(original, original)(entry())).ready, false);
  const overridden = () => html(fallback, 200, { 'cache-control': 'no-cache, must-revalidate' });
  assert.equal((await pair(overridden, overridden)(entry())).ready, false);
  const guarded = () => html(managed, 200, { 'cache-control': 'max-age=0, no-store' });
  assert.equal((await pair(guarded, guarded)(entry())).ready, false);
  const current = () => html(managed, 200, { 'cache-control': 'no-cache, must-revalidate' });
  assert.equal((await pair(current, current)(entry())).ready, true);
});

test('a rollback after the public probe on the same main SHA sends nothing and restores the attempt', async () => {
  const h = harness();
  await assert.rejects(h.run({ verifyDeployment: async (ref, sha) => {
    assert.equal(ref, reference);
    assert.equal(sha, afterSha);
    throw new Error('requested deployment no longer active');
  } }), /no longer active/);
  assert.deepEqual(h.posts, []);
  const waiting = h.state().entries.find(item => item.url === a);
  assert.equal(waiting.state, 'pending');
  assert.equal(waiting.attempts, 0);
  assert.equal(waiting.receipt, undefined);
});

test('withdrawn redirects cancel pending work and changed redirects replace the target', async () => {
  const baseline = snapshot([pos, en]);
  const redirect = snapshot([en], { _redirects: '/reports/a /reports/en/b 301' });
  const initial = detectChanges(baseline, redirect, [pos.href, '_redirects']);
  assert.equal(initial[0].target, b);
  const withdraw = snapshot([en]);
  const replacedUrl = ORIGIN + '/reports/target';
  const replaced = snapshot([en], { _redirects: '/reports/a /reports/target 301' });
  for (const revision of [withdraw, replaced]) {
    const h = harness();
    await h.run({ detect: () => initial, probeFor: () => async () => ({ ready: false, status: 503 }) });
    h.move(newestSha);
    h.advance(20);
    const probed = [];
    await h.run({
      detect: () => detectChanges(redirect, revision, ['_redirects']),
      intentions: () => intentionsAt(revision),
      probeFor: () => async item => { probed.push(item.target); return { ready: true, status: 200 }; }
    });
    assert.deepEqual(probed, revision === withdraw ? [] : [replacedUrl]);
    assert.deepEqual(h.posts, revision === withdraw ? [] : [a]);
  }
});

test('rechecks a pending Market session against the latest Daily ID, path and date', async () => {
  const baseline = snapshot([pos]);
  const initial = detectChanges(snapshot(), baseline, [pos.href]).filter(item => item.kind === 'session');
  const newPost = { ...pos, href: 'reports/daily-relocated.html' };
  const moved = snapshot([newPost], { _redirects: '/reports/a /reports/daily-relocated 301' });
  const deleted = snapshot();
  for (const revision of [moved, deleted]) {
    const h = harness();
    await h.run({ detect: () => initial, probeFor: () => async () => ({ ready: false, status: 404 }) });
    h.move(newestSha);
    h.advance(20);
    const probed = [];
    await h.run({ detect: () => [], intentions: () => intentionsAt(revision),
      probeFor: () => async item => { probed.push(item.report); return { ready: true, status: 200 }; } });
    assert.deepEqual(probed, revision === moved ? [ORIGIN + '/reports/daily-relocated'] : []);
    if (revision === moved) assert.notEqual(h.state().entries[0].version, initial[0].version);
    else assert.equal(h.state().entries.length, 0);
  }
});

test('a stale pending version cannot submit merely because both deployed responses agree', async () => {
  const baseline = snapshot([pos]);
  const initial = detectChanges(snapshot(), baseline, [pos.href]).filter(item => item.kind === 'report');
  const current = snapshot([pos], { [pos.href]: doc(a, '<p>Changed</p>') });
  const h = harness();
  await h.run({ detect: () => initial, probeFor: () => async () => ({ ready: false, status: 503 }) });
  h.move(newestSha);
  h.advance(20);
  await h.run({ detect: () => [], intentions: () => intentionsAt(current) });
  assert.deepEqual(h.posts, []);
  assert.equal(h.state().entries.length, 0);
});

test('inspection exposes URL and fingerprint, and a Naver retry changes only the exact reviewed failed entry', async () => {
  const h = harness();
  await h.run({ send: async () => code(422) });
  const [first, other] = inspectJournal(h.state());
  assert.equal(first.url, a);
  assert.equal(first.state, 'failed');
  const select = value => retrySelection(JSON.stringify([{ url: first.url, version: value }]));
  assert.throws(() => retrySelection('[]'), /reviewed URL/);
  await assert.rejects(h.run({ endpoint: 'naver', retry: select(fingerprint('stale')) }), /no longer matches/);
  const sent = [];
  await h.run({ endpoint: 'naver', retry: select(first.version), send: async row => {
    sent.push([row.url, row.endpoint]);
    return code(200);
  } });
  assert.deepEqual(sent, [[a, 'naver']]);
  assert.deepEqual(inspectJournal(h.state()), [other]);
});

test('keeps room for outstanding records when retaining 256 accepted reports', async () => {
  const rows = JSON.parse(await readFile(new URL('../data/posts.json', import.meta.url), 'utf8'));
  const reports = rows.filter(row => row.href?.startsWith('reports/') && row.href.endsWith('.html')).slice(0, 288);
  assert.equal(reports.length, 288);
  const entries = reports.map((post, i) => ({
    url: new URL('/' + post.href.slice(0, -5), ORIGIN).href,
    kind: 'report', type: 'updated', version: fingerprint('fixture-record', post.id),
    deploymentSha: fingerprint('fixture-deployment', post.id).slice(0, 40),
    endpoint: 'bing', attempts: 1 + i % 3, probes: 0, lastAttemptAt: 1_800_000_000_000 - i * 17_100_000,
    lastStatus: i < 256 ? 200 : 503, state: i < 256 ? 'accepted' : 'pending',
    receipt: i < 256 ? 'accepted' : 'unaccepted', next: i < 256 ? 0 : 1_800_000_000_000
  }));
  const body = encodeState({ ...initialState(afterSha), entries });
  assert(body.length < 45000, 'at least 15,000 characters of operating margin');
});
