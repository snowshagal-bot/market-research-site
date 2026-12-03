import { runPublication } from '../functions/api/publish.js';
import { runManagement } from '../functions/api/manage.js';
import { COMMIT_SHA, MAX_PUBLICATION_BYTES } from '../functions/api/_publication-queue.js';

const repository = 'snowshagal-bot/market-research-site';
const endpoint = 'https://admin.snowshagal.com/api/publication-runner';

const codeOnly = value => /^[A-Z0-9_]{1,90}$/.test(value || '') ? value : 'PUBLICATION_FAILED';

export async function processPublicationJob(job, { rpc, github, readChunk, token }) {
  const patchRef = sha => github('/git/refs/heads/main', { method: 'PATCH', body: { sha, force: false }, write: true });
  const current = async () => (await github('/git/ref/heads/main')).object.sha;
  const record = (action, fields = {}) => rpc({ action, id: job.id, lease: job.lease, ...fields });
  try {
    if (job.flag === 'committed') {
      const checks = (await github(`/commits/${job.candidate_sha}/check-runs?per_page=100`)).check_runs
        .filter(check => check.head_sha === job.candidate_sha);
      const pages = checks.find(check => check.name === 'Cloudflare Pages' && check.app?.slug === 'cloudflare-workers-and-pages');
      const smoke = checks.find(check => check.name === 'Production Deployment Smoke' && check.app?.slug === 'github-actions');
      const gates = checks.filter(check => check.name === 'Repository Verification' && check.app?.slug === 'github-actions');
      if (pages?.conclusion === 'success' && smoke?.conclusion === 'success' && gates.some(check => check.conclusion === 'success')) {
        return await record('deployed');
      }
      if ([pages, smoke].some(check => check?.status === 'completed' && check.conclusion !== 'success')) {
        return await record('failed', { code: 'DEPLOYMENT_CHECK_FAILED' });
      }
      // A correction's ordinary push Gate may fail on the protected source.
      // Only the existing owner dispatch can establish successful verification.
      return await record('defer', { code: 'DEPLOYMENT_OR_APPROVAL_PENDING' });
    }

    if (COMMIT_SHA.test(job.candidate_sha || '')) {
      const tip = await current();
      if (tip === job.candidate_sha) return await record('committed');
      if (tip === job.parent_sha) {
        if (job.can_write === false) return await record('failed', { code: 'PUBLICATION_AUTHORIZATION_REVOKED' });
        if (job.attempts > 3) return await record('failed', { code: 'PUBLICATION_ATTEMPTS_EXHAUSTED' });
        await record('candidate', { parent: tip, sha: job.candidate_sha, result: JSON.parse(job.result) });
        await patchRef(job.candidate_sha);
        return await record('committed');
      }
      const compared = await github(`/compare/${job.candidate_sha}...${tip}?per_page=1`);
      if (compared.status === 'ahead' || compared.status === 'identical') return await record('committed');
      if (compared.status !== 'diverged' && compared.status !== 'behind') throw new Error('Unexpected ancestry');
    }
    if (job.can_write === false) return await record('failed', { code: 'PUBLICATION_AUTHORIZATION_REVOKED' });
    if (job.attempts > 3) return await record('failed', { code: 'PUBLICATION_ATTEMPTS_EXHAUSTED' });

    const chunks = [];
    let size = 0;
    if (!Number.isInteger(job.chunks) || job.chunks < 1 || job.chunks > 22) throw new Error('Invalid chunk count');
    for (let seq = 0; seq < job.chunks; seq++) {
      const bytes = await readChunk({ action: 'chunk', id: job.id, lease: job.lease, seq });
      size += bytes.byteLength;
      if (size > MAX_PUBLICATION_BYTES) return await record('failed', { code: 'FILE_TOO_LARGE' });
      chunks.push(bytes);
    }
    const form = await new Response(new Blob(chunks), { headers: { 'content-type': job.content_type } }).formData();
    const worker = job.operation === 'publish' ? runPublication : job.operation === 'manage' ? runManagement : null;
    if (!worker) return await record('failed', { code: 'INVALID_OPERATION' });
    const readText = (path, ref) => github('/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + ref, { raw: true });
    const result = await worker(form, { GITHUB_TOKEN: token }, {
      readText,
      recordCandidate: (parent, sha, result) => record('candidate', { parent, sha, result }),
      async checkEdit(currentSha, target, partners) {
        if (currentSha === job.admission_sha) return true;
        if (!COMMIT_SHA.test(job.admission_sha)) throw new Error('Invalid admission SHA');
        const old = await readText('data/posts.json', job.admission_sha);
        const byId = new Map(JSON.parse(old).map(post => [post.id, post]));
        return [target, ...partners].every(post => JSON.stringify(byId.get(post.id)) === JSON.stringify(post));
      }
    });
    if (result.ok) return await record('committed');
    const code = codeOnly((await result.json().catch(() => ({}))).error);
    if (result.status >= 500 || code === 'REPOSITORY_CHANGED') return await record('retry', { code });
    return await record('failed', { code });
  } catch {
    return record(job.flag === 'committed' ? 'defer' : 'retry', { code: 'PUBLICATION_UPSTREAM_UNAVAILABLE' });
  }
}

async function main() {
  const token = process.env.PUBLICATION_PUSH_TOKEN;
  const readToken = process.env.GITHUB_TOKEN;
  const key = process.env.PUBLICATION_RUNNER_KEY;
  if (process.env.GITHUB_REPOSITORY !== repository || process.env.GITHUB_REF !== 'refs/heads/main'
    || !token || !readToken || !key) throw new Error('Publication runner configuration is unavailable');
  const rpcResponse = async input => {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify(input)
    });
    if (!response.ok) throw new Error('Publication queue HTTP ' + response.status);
    return response;
  };
  const rpc = async input => (await rpcResponse(input)).json();
  const readChunk = async input => (await rpcResponse(input)).arrayBuffer();
  const github = async (path, { method = 'GET', body, raw = false, write = false } = {}) => {
    const response = await fetch('https://api.github.com/repos/' + repository + path, {
      method, signal: AbortSignal.timeout(25_000), redirect: 'error',
      headers: { authorization: 'Bearer ' + (write ? token : readToken), 'content-type': 'application/json',
        accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    if (!response.ok) throw new Error('Publication GitHub HTTP ' + response.status);
    return raw ? response.text() : response.json();
  };
  const deadline = Date.now() + 8 * 60_000;
  for (let i = 0; i < 12 && Date.now() < deadline; i++) {
    const { job } = await rpc({ action: 'claim' });
    if (!job) break;
    const result = await processPublicationJob(job, { rpc, github, readChunk, token });
    console.log('Publication queue state:', result.state);
  }
}

if (process.argv[1]?.endsWith('publication-runner.mjs')) {
  main().catch(() => { console.error('Publication runner failed; queue recovery will reconcile the request.'); process.exitCode = 1; });
}
