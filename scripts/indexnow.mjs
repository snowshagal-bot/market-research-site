#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { changesBetween, ORIGIN, ownUrl } from './indexnow-changes.mjs';
import { confirmProductionDeployment, productionProbe } from './indexnow-production.mjs';
import { ENDPOINTS, githubJournal, reconcile } from './indexnow-state.mjs';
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
    if (['--dry-run', '--run', '--retry-failed', '--help'].includes(arg)) opts[arg] = true;
    else if (['--before', '--after', '--endpoint'].includes(arg) && args[i + 1] && !args[i + 1].startsWith('--')) opts[arg] = args[++i];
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
    && !opts['--retry-failed'] && !opts['--endpoint']) {
    const entries = changesBetween(opts['--before'], opts['--after']);
    for (const entry of entries) log(JSON.stringify(entry));
    log(`IndexNow plan only: ${entries.length} URL(s), no requests sent.`);
    return 0;
  }
  if (!opts['--run'] || opts['--dry-run'] || opts['--before'] || opts['--after']
    || env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REF !== 'refs/heads/main'
    || env.GITHUB_REPOSITORY !== repository || env.INDEXNOW_ENABLED !== 'true')
    throw new Error('Live submission requires the explicitly enabled IndexNow Actions job on main.');

  const journal = githubJournal({
    repository, issue: env.INDEXNOW_STATE_ISSUE, token: env.GITHUB_TOKEN, fetchImpl
  });
  const result = await reconcile({
    journal, initialSha: env.INDEXNOW_START_SHA, latest: latestMain,
    deployment: async sha => confirmProductionDeployment(await waitForCloudflareDeployment({
      repository, sha, token: env.GITHUB_TOKEN, fetchImpl
    }), sha, env.INDEXNOW_CLOUDFLARE_READ_TOKEN, fetchImpl),
    detect: (before, after) => { fetchMain(); return changesBetween(before, after); },
    probeFor: reference => productionProbe({ reference, fetchImpl }),
    send: entry => engineRequest(entry, fetchImpl),
    endpoint: opts['--endpoint'], retryFailed: opts['--retry-failed'], log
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
