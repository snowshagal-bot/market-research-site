import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';

export async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function atomicJson(file, value) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  const handle = await fs.open(temporary, 'wx');
  try {
    try {
      await handle.writeFile(JSON.stringify(value, null, 2) + '\n');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(temporary, file);
  } finally {
    await fs.unlink(temporary).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

export async function openState(directory) {
  await fs.mkdir(directory, { recursive: true });
  const file = path.join(directory, 'state.json');
  const state = await readJson(file) ?? {
    schema: 1, pending: null, slots: {}, alerts: {}, completed: []
  };
  if (state.schema !== 1 || !state.slots || !state.alerts || !Array.isArray(state.completed)) {
    throw new Error('Unrecognized H.10 publication state');
  }
  return { directory, state, save: () => atomicJson(file, state) };
}

export async function inspectPublicationLock(directory) {
  const lock = path.join(directory, '.publication-lock');
  try { await fs.stat(lock); } catch (error) {
    if (error.code === 'ENOENT') return { status: 'clear' };
    throw error;
  }
  const owner = await readJson(path.join(lock, 'owner.json'));
  if (owner?.host !== hostname() || !Number.isSafeInteger(owner?.pid) || owner.pid < 1) {
    return { status: 'owner-unverified', owner };
  }
  try {
    process.kill(owner.pid, 0);
    return { status: 'owner-live-or-pid-reused', owner };
  } catch (error) {
    return { status: error.code === 'ESRCH' ? 'owner-absent' : 'owner-unverified', owner };
  }
}

export async function acquirePublicationLock(directory) {
  await fs.mkdir(directory, { recursive: true });
  const lock = path.join(directory, '.publication-lock');
  try { await fs.mkdir(lock); } catch (error) {
    if (error.code === 'EEXIST') return null;
    throw error;
  }
  const file = path.join(lock, 'owner.json');
  await atomicJson(file, { host: hostname(), pid: process.pid, startedAt: new Date().toISOString() });
  return async () => {
    await fs.unlink(file);
    await fs.rmdir(lock);
  };
}

export async function archiveAbsentLock(directory) {
  const current = await inspectPublicationLock(directory);
  if (current.status !== 'owner-absent') throw new Error('H.10 lock owner must be confirmed absent');
  const lock = path.join(directory, '.publication-lock');
  const archive = path.join(directory, 'lock-' + current.owner.startedAt.replace(/[^0-9]/g, '') + '-' + current.owner.pid);
  // The operator must keep the scheduler disabled during explicit recovery.
  await fs.rename(lock, archive);
  return { status: 'lock-archived', archive };
}

export function noteAlert(state, key, message, now) {
  const previous = state.alerts[key];
  const timestamp = now.toISOString();
  state.alerts[key] = {
    firstAt: previous?.firstAt ?? timestamp, lastAt: timestamp,
    count: (previous?.count ?? 0) + 1, message
  };
  return !previous;
}
