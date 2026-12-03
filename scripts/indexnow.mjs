#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changesBetween, intentionsAt, ORIGIN, ownUrl, tree } from './indexnow-changes.mjs';
import { confirmProductionDeployment, productionProbe } from './indexnow-production.mjs';
import { ENDPOINTS, githubJournal, inspectJournal, reconcile, retrySelection } from './indexnow-state.mjs';
import { waitForCloudflareDeployment } from './wait-for-cloudflare-deployment.mjs';

export const INDEXNOW_KEY = 'e3a7311e145f89bfae40b28bc392c102';
export const INDEXNOW_HOST = 'snowshagal.com';
export const INDEXNOW_KEY_LOCATION = `${ORIGIN}/${INDEXNOW_KEY}.txt`;
const repository = 'snowshagal-bot/market-research-site';

export function indexNowPayload(address) {
  if (ownUrl(address) !== address) throw new Error('Not an eligible Snowshagal public URL.');
  return { host: INDEXNOW_HOST, key: INDEXNOW_KEY, keyLocation: INDEXNOW_KEY_LOCATION, urlList: [address] };
}

export function engineRequest(entry, fetchImpl = fetch) {
  const body = JSON.stringify(indexNowPayload(entry.url));
  if (!Object.hasOwn(ENDPOINTS, entry.endpoint)) throw new Error('Unknown endpoint.');
  return fetchImpl(ENDPOINTS[entry.endpoint], {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { 'content-type': 'application/json; charset=utf-8' }, body
  });
}

function latestMain() {
  const output = execFileSync('git', ['ls-remote', 'origin', 'refs/heads/main'], { encoding: 'utf8', timeout: 20000 });
  const sha = output.match(/^([a-f0-9]{40})\s+refs\/heads\/main\s*$/)?.[1];
  if (!sha) throw new Error('Could not resolve origin/main.');
  return sha;
}

function fetchMain() {
  execFileSync('git', ['fetch', '--no-tags', 'origin', 'refs/heads/main'], { timeout: 90000 });
}

function readArgs(args) {
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (['--dry-run', '--run', '--inspect', '--help'].includes(arg)) opts[arg] = true;
    else if (['--before', '--after', '--endpoint', '--retry-entries'].includes(arg) && args[i + 1] && !args[i + 1].startsWith('--')) opts[arg] = args[++i];
    else throw new Error('Unsupported IndexNow argument: ' + arg);
  }
  return opts;
}

export async function main(args = process.argv.slice(2), { env = process.env, log = console.log, fetchImpl = fetch } = {}) {
  const opts = readArgs(args);
  if (opts['--help']) {
    log('IndexNow audit: --dry-run --before <sha> --after <sha>. Live mode is restricted to the enabled main workflow. See docs/DEPLOYMENT.md.');
    return 0;
  }
  if (opts['--dry-run'] && !opts['--run'] && opts['--before'] && opts['--after']
    && !opts['--retry-entries'] && !opts['--inspect'] && !opts['--endpoint']) {
    const entries = changesBetween(opts['--before'], opts['--after']);
    for (const entry of entries) log(JSON.stringify(entry));
    log(`IndexNow plan only: ${entries.length} URL(s), no requests sent.`);
    return 0;
  }
  const productionJob = env.GITHUB_ACTIONS === 'true' && env.GITHUB_REF === 'refs/heads/main'
    && env.GITHUB_REPOSITORY === repository;
  const journalOptions = { repository, issue: env.INDEXNOW_STATE_ISSUE, token: env.GITHUB_TOKEN, fetchImpl };
  if (opts['--inspect'] && productionJob && Object.keys(opts).length === 1) {
    const records = inspectJournal(await githubJournal(journalOptions).load());
    for (const record of records) log(JSON.stringify(record));
    log(`IndexNow inspection: ${records.length} outstanding URL(s), no changes saved.`);
    return 0;
  }
  if (!opts['--run'] || opts['--inspect'] || opts['--dry-run'] || opts['--before'] || opts['--after']
    || (opts['--endpoint'] && !opts['--retry-entries']) || !productionJob || env.INDEXNOW_ENABLED !== 'true')
    throw new Error('Live submission requires the explicitly enabled IndexNow Actions job on main.');

  const journal = githubJournal(journalOptions);
  const retry = opts['--retry-entries'] ? retrySelection(opts['--retry-entries']) : [];
  let check;
  const active = sha => confirmProductionDeployment(check, sha, env.INDEXNOW_CLOUDFLARE_READ_TOKEN, fetchImpl);
  const result = await reconcile({
    journal, initialSha: env.INDEXNOW_START_SHA, latest: latestMain,
    deployment: async sha => {
      check = await waitForCloudflareDeployment({ repository, sha, token: env.GITHUB_TOKEN, fetchImpl });
      return active(sha);
    },
    detect: (before, after) => { fetchMain(); return changesBetween(before, after); },
    intentions: sha => intentionsAt(tree(sha)),
    probeFor: reference => productionProbe({ reference, fetchImpl }),
    verifyDeployment: (reference, sha) => active(sha),
    send: entry => engineRequest(entry, fetchImpl),
    endpoint: opts['--endpoint'], retry, log
  });
  log(JSON.stringify(result));
  return result.pending || result.failed || result.superseded ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(code => { process.exitCode = code; }, error => {
    console.error('IndexNow:', error.message);
    process.exitCode = 1;
  });
}
