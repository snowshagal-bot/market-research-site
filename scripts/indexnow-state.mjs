import { gzipSync, gunzipSync } from 'node:zlib';
import { ownUrl } from './indexnow-changes.mjs';
import { retryAfter } from './indexnow-production.mjs';

export const ENDPOINTS = Object.freeze({
  bing: 'https://www.bing.com/indexnow',
  naver: 'https://searchadvisor.naver.com/indexnow'
});
const limit = 8;
const minute = 60000;
const historyLimit = 256;
const bodyLimit = 60000;
const prefix = 'Snowshagal IndexNow state v1\n';
const hash = /^[a-f0-9]{64}$/;
const sha = /^[a-f0-9]{40}$/;

export function initialState(cursor) {
  if (!sha.test(cursor)) throw new Error('Set the approved full IndexNow initial main SHA.');
  return { schema: 1, cursor, entries: [], cooldown: {} };
}

export function encodeState(state) {
  const body = prefix + gzipSync(JSON.stringify(state)).toString('base64');
  if (body.length > bodyLimit) throw new Error('IndexNow journal at capacity. Preserve outstanding entries and contact the operator.');
  return body;
}

function decodeState(body) {
  if (body === 'Snowshagal IndexNow state v1: uninitialized') return null;
  if (typeof body !== 'string' || !body.startsWith(prefix)) throw new Error('IndexNow journal marker missing.');
  const state = JSON.parse(gunzipSync(Buffer.from(body.slice(prefix.length), 'base64'), { maxOutputLength: 2_000_000 }));
  if (state.schema !== 1 || !sha.test(state.cursor) || !Array.isArray(state.entries)
    || !state.cooldown || !Object.values(state.cooldown).every(Number.isFinite)
    || new Set(state.entries.map(entry => entry.url)).size !== state.entries.length
    || state.entries.some(entry => ownUrl(entry.url) !== entry.url || !hash.test(entry.version)
      || (entry.target && ownUrl(entry.target) !== entry.target)
      || !sha.test(entry.deploymentSha) || !Object.hasOwn(ENDPOINTS, entry.endpoint)
      || !['pending', 'accepted', 'failed'].includes(entry.state)
      || !Number.isSafeInteger(entry.attempts) || !Number.isSafeInteger(entry.probes)
      || !Number.isFinite(entry.next))
    ) throw new Error('Invalid IndexNow journal. Recover it before submitting.');
  return state;
}

export function githubJournal({ repository, issue, token, fetchImpl = fetch }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !/^\d+$/.test(issue) || !token)
    throw new Error('GitHub repository, IndexNow state issue number and workflow token are required.');
  const address = `https://api.github.com/repos/${repository}/issues/${issue}`;
  const request = async (method, body) => {
    const response = await fetchImpl(address, {
      method, redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: {
        accept: 'application/vnd.github+json',
        authorization: 'Bearer ' + token,
        'content-type': 'application/json',
        'x-github-api-version': '2022-11-28'
      },
      ...(body ? { body: JSON.stringify({ body }) } : {})
    });
    if (!response.ok) throw new Error('IndexNow journal ' + method + ' HTTP ' + response.status);
    const result = await response.json();
    if (String(result.number) !== String(issue) || result.pull_request || typeof result.body !== 'string'
      || !result.url?.startsWith(`https://api.github.com/repos/${repository}/issues/`))
      throw new Error('IndexNow journal response did not identify the configured repository issue.');
    return result.body;
  };
  return {
    load: async () => decodeState(await request('GET')),
    save: async state => {
      const body = encodeState(state);
      if (await request('PATCH', body) !== body) throw new Error('IndexNow journal write could not be verified.');
    }
  };
}

function enqueue(state, entries, deploymentSha, endpoint, now) {
  const byUrl = new Map(state.entries.map(entry => [entry.url, entry]));
  for (const entry of entries) {
    const previous = byUrl.get(entry.url);
    if (previous?.version === entry.version) continue;
    byUrl.set(entry.url, {
      ...entry, deploymentSha, endpoint, state: 'pending', attempts: 0, probes: 0,
      lastAttemptAt: null, lastStatus: null, next: now
    });
  }
  const waiting = [];
  const receipts = [];
  for (const entry of byUrl.values()) {
    if (entry.state === 'accepted') receipts.push(entry);
    else waiting.push({ ...entry, deploymentSha });
  }
  receipts.sort((left, right) => right.lastAttemptAt - left.lastAttemptAt);
  return { ...state, cursor: deploymentSha, entries: [...waiting, ...receipts.slice(0, historyLimit)] };
}

function delay(attempt) {
  return Math.min(24 * 60, 15 * 2 ** Math.max(0, attempt - 1)) * minute;
}

function failure(entry, now, next, { permanent, probes = false }) {
  if (permanent || (probes ? entry.probes : entry.attempts) >= limit) {
    entry.state = 'failed';
    entry.next = 0;
  } else {
    entry.next = Math.max(now + delay(probes ? entry.probes : entry.attempts), next ?? 0);
  }
}

export function summarize(state) {
  const counts = { pending: 0, accepted: 0, failed: 0 };
  for (const entry of state.entries) counts[entry.state]++;
  return counts;
}

export async function reconcile({
  journal, initialSha, latest, deployment, detect, probeFor, send,
  endpoint = 'bing', retryFailed = false, dryRun = false, now = Date.now, log = console.log
}) {
  if (!Object.hasOwn(ENDPOINTS, endpoint)) throw new Error('Unknown IndexNow endpoint.');
  const loaded = await journal.load();
  let state = loaded ?? initialState(initialSha);
  // Read the live main tip again after waiting. A superseded or failed deploy
  // must not move the durable cursor.
  let head;
  let reference;
  for (let attempt = 0; attempt < 4; attempt++) {
    head = await latest();
    if (loaded && !retryFailed && loaded.cursor === head
      && !loaded.entries.some(entry => entry.state === 'pending' && entry.next <= now()
        && (loaded.cooldown[entry.endpoint] ?? 0) <= now())) return summarize(loaded);
    try {
      reference = await deployment(head);
    } catch (error) {
      if (await latest() !== head) continue;
      throw error;
    }
    if (await latest() === head) break;
    reference = null;
  }
  if (!reference) throw new Error('Main moved repeatedly while waiting for its deployment.');
  const entries = detect(state.cursor, head);
  state = enqueue(state, entries, head, endpoint, now());
  if (retryFailed) {
    for (const entry of state.entries.filter(row => row.state === 'failed')) {
      Object.assign(entry, {
        state: 'pending', next: now(), endpoint, probes: 0, attempts: 0
      });
    }
  }
  const save = async () => { if (!dryRun) await journal.save(state); };
  if (!loaded || loaded.cursor !== head || retryFailed) await save();
  const probe = probeFor(reference, head);
  for (const entry of state.entries) {
    if (entry.state !== 'pending' || entry.next > now() || (state.cooldown[entry.endpoint] ?? 0) > now()) continue;
    if (await latest() !== head) return { ...summarize(state), superseded: true };
    const checked = await probe(entry);
    entry.lastProbeAt = now();
    entry.lastPublicStatus = checked.status;
    entry.lastProbe = checked.reason;
    if (!checked.ready) {
      entry.probes++;
      failure(entry, now(), checked.next, { probes: true });
      await save();
      log(`held ${entry.url} HTTP ${checked.status || 'unavailable'} (${checked.reason})`);
      continue;
    }
    if (await latest() !== head) return { ...summarize(state), superseded: true };
    if (dryRun) {
      log(`would submit ${entry.type} ${entry.url} to ${entry.endpoint}`);
      continue;
    }
    entry.probes = 0;
    entry.attempts++;
    entry.lastAttemptAt = now();
    entry.lastStatus = null;
    entry.receipt = 'in-flight';
    entry.next = now() + delay(entry.attempts);
    // A previous POST on the final attempt may have succeeded before the runner
    // died. Leave it for manual inspection instead of attempting indefinitely.
    if (entry.attempts >= limit) entry.state = 'failed';
    await save();

    let response;
    try { response = await send(entry); } catch (_) {}
    const status = response?.status ?? 0;
    entry.lastStatus = status;
    if (status === 200 || status === 202) {
      entry.state = 'accepted';
      entry.receipt = status === 200 ? 'accepted' : 'key-validation-pending';
      entry.next = 0;
    } else {
      entry.receipt = 'unaccepted';
      const next = response ? retryAfter(response, now()) : 0;
      const retryable = status === 0 || status === 429 || status >= 500;
      failure(entry, now(), next, { permanent: !retryable });
      if (status === 429) state.cooldown[entry.endpoint] = Math.max(now() + delay(entry.attempts), next);
    }
    await save();
    log(`${entry.endpoint} ${entry.url} HTTP ${status || 'unavailable'} (${entry.receipt})`);
  }
  return summarize(state);
}
