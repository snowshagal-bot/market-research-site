import { runPublication } from '../functions/api/publish.js';
import { runManagement } from '../functions/api/manage.js';
import { COMMIT_SHA, MAX_PUBLICATION_BYTES } from '../functions/api/_publication-queue.js';
import { APPROVER_ID, REPOSITORY_ID } from './editorial-correction-verification.mjs';

const repository = 'snowshagal-bot/market-research-site';
const endpoint = 'https://admin.snowshagal.com/api/publication-runner';

const codeOnly = value => /^[A-Z0-9_]{1,90}$/.test(value || '') ? value : 'PUBLICATION_FAILED';
const approvedStep = /^Owner-verified editorial range ([a-f0-9]{40})\.\.([a-f0-9]{40})$/;

async function findEditorialApproval(job, github) {
  if (!COMMIT_SHA.test(job.parent_sha) || !COMMIT_SHA.test(job.candidate_sha)) return null;
  const runs = await github('/actions/workflows/verify.yml/runs?branch=main&event=workflow_dispatch&status=success&per_page=30');
  const includes = async (from, to) => from === to || (await github(`/compare/${from}...${to}?per_page=1`)).status === 'ahead';
  for (const run of runs.workflow_runs) {
    if (!Number.isSafeInteger(run.id) || run.repository?.id !== REPOSITORY_ID || run.actor?.id !== APPROVER_ID
      || run.event !== 'workflow_dispatch' || run.head_branch !== 'main' || run.path !== '.github/workflows/verify.yml'
      || run.status !== 'completed' || run.conclusion !== 'success' || !COMMIT_SHA.test(run.head_sha)
      || !Number.isFinite(Date.parse(run.created_at)) || Date.parse(run.created_at) < Math.floor(job.created / 1000) * 1000) continue;
    const { jobs } = await github(`/actions/runs/${run.id}/jobs?filter=latest&per_page=30`);
    for (const check of jobs) {
      if (check.name !== 'Repository Verification' || check.conclusion !== 'success' || check.head_sha !== run.head_sha) continue;
      for (const step of check.steps || []) {
        const range = step.conclusion === 'success' && approvedStep.exec(step.name);
        if (!range) continue;
        const [, base, head] = range;
        if (job.candidate_sha !== base && await includes(base, job.parent_sha) && await includes(job.candidate_sha, head)) {
          return { runId: run.id, base, head, checkout: run.head_sha };
        }
      }
    }
  }
  return null;
}

export async function processPublicationJob(job, { rpc, github, readChunk, token }) {
  const patchRef = sha => github('/git/refs/heads/main', { method: 'PATCH', body: { sha, force: false }, write: true });
  const current = async () => (await github('/git/ref/heads/main')).object.sha;
  const record = (action, fields = {}) => rpc({ action, id: job.id, lease: job.lease, ...fields });
  try {
    if (job.flag === 'committed') {
      const result = JSON.parse(job.result ?? '{}');
      const checks = (await github(`/commits/${job.candidate_sha}/check-runs?per_page=100`)).check_runs
        .filter(check => check.head_sha === job.candidate_sha);
      const pages = checks.find(check => check.name === 'Cloudflare Pages' && check.app?.slug === 'cloudflare-workers-and-pages');
      const smoke = checks.find(check => check.name === 'Production Deployment Smoke' && check.app?.slug === 'github-actions');
      const gates = checks.filter(check => check.name === 'Repository Verification' && check.app?.slug === 'github-actions');
      if (pages?.conclusion === 'success' && smoke?.conclusion === 'success') {
        if (job.operation === 'manage' && result.publicationKind === 'editorial-correction') {
          const approval = await findEditorialApproval(job, github);
          if (approval) return await record('deployed', { approval });
        } else if ((job.operation === 'publish' || result.publicationKind === 'metadata')
          && gates.some(check => check.conclusion === 'success')) {
          return await record('deployed');
        }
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
        const result = JSON.parse(job.result);
        if (job.operation === 'manage' && !['metadata', 'editorial-correction'].includes(result.publicationKind)) {
          return await record('failed', { code: 'DELETION_APPROVAL_REQUIRED' });
        }
        if (job.can_write === false) return await record('failed', { code: 'PUBLICATION_AUTHORIZATION_REVOKED' });
        if (job.attempts > 3) return await record('failed', { code: 'PUBLICATION_ATTEMPTS_EXHAUSTED' });
        await record('candidate', { parent: tip, sha: job.candidate_sha, result });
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
    const response = await result.json().catch(() => ({}));
    const code = codeOnly(response.error);
    if (result.status >= 500 || code === 'REPOSITORY_CHANGED') return await record('retry', { code });
    return await record('failed', { code, ...(code === 'DELETION_APPROVAL_REQUIRED' ? { review: response.review } : {}) });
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
