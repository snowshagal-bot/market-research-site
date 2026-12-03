import { constantTimeEqual } from '../_auth.js';
import { isAdminHost } from '../_host-policy.js';

export const JOB_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const COMMIT_SHA = /^[a-f0-9]{40}$/;
export const MAX_PUBLICATION_BYTES = 22 * 1024 ** 2;
export const PUBLICATION_OWNER_ID = 295577222;
const CHUNK_BYTES = 1024 ** 2;
const LEASE_MS = 12 * 60_000;
const DELIVERY_MS = 48 * 3600_000;
const repository = 'snowshagal-bot/market-research-site';
const reply = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const fail = (error, status) => reply({ error }, status);
const get = (db, sql, ...params) => db.prepare(sql).bind(...params).first();
const statement = (db, sql, ...params) => db.prepare(sql).bind(...params);
const run = (db, sql, ...params) => statement(db, sql, ...params).run();

export const publicationRunnerEnabled = env => env.PUBLICATION_RUNNER_ENABLED === 'true';
const hasBridgeKey = env => typeof env.PUBLICATION_RUNNER_KEY === 'string' && env.PUBLICATION_RUNNER_KEY.length >= 32;

function publicJob(job) {
  const afterCommit = ['committed', 'deployed'].includes(job.flag)
    || ['DEPLOYMENT_CHECK_FAILED', 'DEPLOYMENT_OR_APPROVAL_PENDING'].includes(job.failure);
  return { requestId: job.id, state: job.flag, commit: afterCommit ? job.candidate_sha : undefined,
    result: job.flag === 'deployed' && job.result ? JSON.parse(job.result) : undefined,
    approval: job.flag === 'deployed' && job.approval ? JSON.parse(job.approval) : undefined,
    review: job.flag === 'failed' && job.review ? JSON.parse(job.review) : undefined,
    failure: job.flag === 'failed' ? job.failure : undefined };
}

export async function replayPublication(request, env, owner, operation) {
  const id = request.headers.get('x-publication-id') || '';
  if (!env.PUBLICATION_DB || !JOB_ID.test(id)) return null;
  try {
    const job = await get(env.PUBLICATION_DB, 'SELECT * FROM publication_jobs WHERE id=?', id);
    if (!job) return null;
    return job.owner === owner && job.operation === operation ? reply(publicJob(job), 202) : fail('PUBLICATION_ID_CONFLICT', 409);
  } catch {
    return fail('PUBLICATION_QUEUE_UNAVAILABLE', 503);
  }
}

async function wake(env) {
  if (!env.PUBLICATION_DISPATCH_TOKEN) return false;
  try {
    const headers = { authorization: 'Bearer ' + env.PUBLICATION_DISPATCH_TOKEN,
      accept: 'application/vnd.github+json', 'content-type': 'application/json' };
    const identity = await fetch('https://api.github.com/user', { headers, redirect: 'error' });
    if (!identity.ok) return false;
    const { id } = await identity.json();
    if (!Number.isSafeInteger(id) || id <= 0 || id === PUBLICATION_OWNER_ID) return false;
    const response = await fetch(`https://api.github.com/repos/${repository}/actions/workflows/publication-runner.yml/dispatches`, {
      method: 'POST', headers, redirect: 'error',
      body: JSON.stringify({ ref: 'main' })
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function enqueuePublication(request, env, owner, operation, readHead) {
  try { return await stagePublication(request, env, owner, operation, readHead); }
  catch { return fail('PUBLICATION_QUEUE_UNAVAILABLE', 503); }
}

async function stagePublication(request, env, owner, operation, readHead) {
  const db = env.PUBLICATION_DB;
  const id = request.headers.get('x-publication-id') || '';
  if (!JOB_ID.test(id)) return fail('PUBLICATION_RELOAD_REQUIRED', 409);
  const previous = await replayPublication(request, env, owner, operation);
  if (previous) return previous;
  if (env.PUBLICATION_INTAKE_PAUSED === 'true') return fail('PUBLICATION_INTAKE_PAUSED', 503);
  if (!db || !hasBridgeKey(env)) return fail('PUBLICATION_NOT_CONFIGURED', 503);
  const contentType = request.headers.get('content-type') || '';
  if (!/^multipart\/form-data;\s*boundary=[\w'()+_,.\/:=?-]{1,200}$/i.test(contentType)) return fail('BAD_FORM', 400);
  if (Number(request.headers.get('content-length')) > MAX_PUBLICATION_BYTES) return fail('FILE_TOO_LARGE', 413);
  const base = await readHead();
  if (!COMMIT_SHA.test(base)) return fail('PUBLICATION_BASE_UNAVAILABLE', 503);
  const now = Date.now();
  const inserted = await get(db, `INSERT INTO publication_jobs(id,owner,operation,content_type,admission_sha,created,flag,next_attempt)
    SELECT ?,?,?,?,?,?,'uploading',? WHERE (SELECT count(*) FROM publication_jobs
    WHERE flag IN ('uploading','queued','working')) < 12 ON CONFLICT(id) DO NOTHING RETURNING id`,
  id, owner, operation, contentType, base, now, now);
  if (!inserted) {
    const concurrent = await get(db, 'SELECT * FROM publication_jobs WHERE id=?', id);
    return concurrent?.owner === owner && concurrent.operation === operation
      ? reply(publicJob(concurrent), 202) : fail('PUBLICATION_QUEUE_BUSY', 409);
  }
  try {
    let size = 0;
    let sequence = 0;
    let offset = 0;
    let chunk = new Uint8Array(CHUNK_BYTES);
    const put = bytes => run(db, 'INSERT INTO publication_chunks(id,seq,bytes) VALUES(?,?,?)', id, sequence++, bytes.buffer);
    for await (const input of request.body) {
      size += input.length;
      if (size > MAX_PUBLICATION_BYTES) throw new RangeError('FILE_TOO_LARGE');
      let cursor = 0;
      while (cursor < input.length) {
        const length = Math.min(CHUNK_BYTES - offset, input.length - cursor);
        chunk.set(input.subarray(cursor, cursor + length), offset);
        cursor += length;
        offset += length;
        if (offset === CHUNK_BYTES) {
          await put(chunk);
          chunk = new Uint8Array(CHUNK_BYTES);
          offset = 0;
        }
      }
    }
    if (!size) throw new RangeError('BAD_FORM');
    if (offset) await put(chunk.slice(0, offset));
    const queued = await get(db, `UPDATE publication_jobs SET flag='queued',chunks=? WHERE id=? AND flag='uploading' RETURNING id`, sequence, id);
    if (!queued) throw new Error('Upload reservation expired');
  } catch (error) {
    const code = error instanceof RangeError ? error.message : 'PUBLICATION_UPLOAD_FAILED';
    await db.batch([
      statement(db, `UPDATE publication_jobs SET flag='failed',failure=?,finished_at=? WHERE id=? AND flag='uploading'`, code, Date.now(), id),
      statement(db, 'DELETE FROM publication_chunks WHERE id=?', id)
    ]);
    return fail(code, code === 'FILE_TOO_LARGE' ? 413 : code === 'BAD_FORM' ? 400 : 503);
  }
  const wakeSent = await wake(env);
  return reply({ requestId: id, state: 'queued', wakeSent }, 202);
}

export async function publicationStatus(db, owner, id) {
  if (!db || !JOB_ID.test(id)) return fail('PUBLICATION_NOT_FOUND', 404);
  const job = await get(db, 'SELECT * FROM publication_jobs WHERE id=? AND owner=?', id, owner);
  return job ? reply(publicJob(job)) : fail('PUBLICATION_NOT_FOUND', 404);
}

export async function publicationRunnerRpc(request, env) {
  if (!isAdminHost(request) || !publicationRunnerEnabled(env) || !env.PUBLICATION_DB
    || !hasBridgeKey(env) || request.headers.has('origin')) return fail('NOT_FOUND', 404);
  if (!constantTimeEqual(request.headers.get('authorization') || '', 'Bearer ' + env.PUBLICATION_RUNNER_KEY)) {
    return fail('UNAUTHORIZED', 401);
  }
  let input;
  try { input = await request.json(); } catch { return fail('BAD_REQUEST', 400); }
  const { action, id, lease } = input || {};
  const db = env.PUBLICATION_DB;
  const now = Date.now();
  if (action === 'claim') {
    await db.batch([
      statement(db, `UPDATE publication_jobs SET flag='failed',failure='UPLOAD_EXPIRED',finished_at=?
        WHERE flag='uploading' AND created<?`, now, now - 3 * LEASE_MS),
      statement(db, `DELETE FROM publication_chunks WHERE id IN
        (SELECT id FROM publication_jobs WHERE flag IN ('deployed','failed','committed'))`),
      statement(db, `DELETE FROM publication_jobs WHERE flag IN ('deployed','failed') AND finished_at<?`, now - 7 * 86400_000)
    ]);
    const job = await get(db, `UPDATE publication_jobs
      SET flag=CASE WHEN flag='committed' THEN flag ELSE 'working' END, lease=?,lease_until=?,
          attempts=attempts+CASE WHEN flag='committed' THEN 0 ELSE 1 END
      WHERE id=(SELECT id FROM publication_jobs WHERE flag IN ('queued','working','committed')
        AND next_attempt<=? AND lease_until<=?
        ORDER BY CASE WHEN flag='committed' THEN 1 ELSE 0 END,created,id LIMIT 1)
      AND NOT EXISTS(SELECT 1 FROM publication_jobs WHERE lease_until>?)
      RETURNING *`, crypto.randomUUID(), now + LEASE_MS, now, now, now);
    if (job?.flag === 'working') {
      const user = env.AUTH_DB && await get(env.AUTH_DB, 'SELECT role,status FROM users WHERE id=?', job.owner);
      job.can_write = user?.role === 'admin' && user.status === 'active';
    }
    return reply({ job: job || null });
  }
  if (!JOB_ID.test(id) || !JOB_ID.test(lease)) return fail('BAD_REQUEST', 400);
  const job = await get(db, 'SELECT * FROM publication_jobs WHERE id=? AND lease=? AND lease_until>?', id, lease, now);
  if (!job) return fail('LEASE_EXPIRED', 409);
  if (action === 'chunk' && job.flag === 'working' && Number.isInteger(input.seq) && input.seq >= 0 && input.seq < job.chunks) {
    const row = await get(db, 'SELECT bytes FROM publication_chunks WHERE id=? AND seq=?', id, input.seq);
    return row ? new Response(new Uint8Array(row.bytes), { headers: { 'cache-control': 'no-store' } }) : fail('CHUNK_MISSING', 404);
  }
  if (action === 'candidate' && job.flag === 'working' && COMMIT_SHA.test(input.parent) && COMMIT_SHA.test(input.sha)) {
    const recorded = await get(db, `UPDATE publication_jobs SET parent_sha=?,candidate_sha=?,result=?
      WHERE id=? AND lease=? AND lease_until>? RETURNING id`, input.parent, input.sha, JSON.stringify(input.result), id, lease, now);
    return recorded ? reply({ ok: true }) : fail('LEASE_EXPIRED', 409);
  }
  const after = { committed: 'committed', deployed: 'deployed', failed: 'failed', retry: 'queued', defer: 'committed' }[action];
  const workingAction = ['committed', 'retry'].includes(action) && job.flag === 'working';
  const deployAction = ['deployed', 'defer'].includes(action) && job.flag === 'committed';
  if (!after || !(workingAction || deployAction || action === 'failed')) return fail('BAD_ACTION', 400);
  if (action === 'committed' && !COMMIT_SHA.test(job.candidate_sha)) return fail('CANDIDATE_REQUIRED', 409);
  const expired = action === 'retry' && (job.attempts >= 3 && !job.candidate_sha || job.attempts >= 6)
    || now - job.created > DELIVERY_MS && action === 'defer';
  const state = expired ? 'failed' : after;
  const failure = state === 'failed' ? String(input.code || 'PUBLICATION_ATTEMPTS_EXHAUSTED').slice(0, 90) : null;
  const approval = state === 'deployed' && input.approval ? JSON.stringify(input.approval) : null;
  const review = failure === 'DELETION_APPROVAL_REQUIRED' && input.review ? JSON.stringify(input.review) : null;
  const finishedAt = state === 'deployed' || state === 'failed' ? now : null;
  const update = statement(db, `UPDATE publication_jobs SET flag=?,failure=?,review=?,approval=?,finished_at=?,next_attempt=?,lease=NULL,lease_until=0
    WHERE id=? AND lease=? AND lease_until>?`, state, failure, review, approval, finishedAt,
  now + (action === 'retry' || action === 'defer' ? 60_000 : 0), id, lease, now);
  const cleanup = ['committed','deployed','failed'].includes(state) ? [
    statement(db, `DELETE FROM publication_chunks WHERE id=? AND
      EXISTS(SELECT 1 FROM publication_jobs WHERE id=? AND flag=? AND lease IS NULL)`, id, id, state)
  ] : [];
  const [saved] = await db.batch([update, ...cleanup]);
  if (!saved.meta.changes) return fail('LEASE_EXPIRED', 409);
  return reply({ ok: true, state });
}
