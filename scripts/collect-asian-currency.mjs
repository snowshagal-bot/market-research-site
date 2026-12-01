import { mkdir, readFile, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { common, method, shiftDays } from '../assets/asian-currency-model.mjs';
import { attemptFor, releaseSchedule, scheduledOn, weekStart } from '../assets/asian-currency-schedule.mjs';
import { combine, fetchSource, hash, source } from './h10-source.mjs';

const encode = value => JSON.stringify(value) + '\n';
const defaultRoot = fileURLToPath(new URL('../data/asian-currency-comparison/', import.meta.url));
const cutoffDays = 400;

async function readJson(root, file) {
  try { return JSON.parse(await readFile(path.join(root, file), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

async function atomicWrite(root, file, body) {
  const target = path.join(root, file);
  const temporary = target + '.' + randomUUID() + '.tmp';
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(temporary, body, { flag: 'wx' });
  try { await rename(temporary, target); }
  finally { await unlink(temporary).catch(() => {}); }
}

export function revisions(previous, next) {
  const lookup = new Map(next.map(row => [row[0], row]));
  const changes = [];
  for (const old of previous) {
    const replacement = lookup.get(old[0]);
    if (!replacement) throw new Error('H.10 lost historical date ' + old[0]);
    for (let index = 1; index <= 3; index++) {
      if (replacement[index] === 0 && old[index] !== 0) throw new Error('H.10 lost historical source row ' + old[0]);
      if (replacement[index] === null && typeof old[index] === 'string') throw new Error('H.10 withdrew historical quote ' + old[0]);
      if (old[index] !== replacement[index] && (old[index] === null || replacement[index] === null
          || Number(old[index]) !== Number(replacement[index]))) {
        changes.push({ date: old[0], code: source[index - 1].code, before: old[index], after: replacement[index] });
      }
    }
  }
  return changes;
}

async function claimSlot(stateDir, attempt) {
  if (!stateDir) throw new Error('Scheduled writes require --state-dir outside the publication directory');
  await mkdir(stateDir, { recursive: true });
  try {
    await writeFile(path.join(stateDir, attempt.id.replace('/', '-') + '.json'), encode(attempt), { flag: 'wx' });
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  }
}

export async function inspectLock(root) {
  let owner;
  try { owner = await readJson(root, '.collector-lock/owner.json'); }
  catch (error) {
    if (error instanceof SyntaxError) return { status: 'incomplete-owner-record' };
    throw error;
  }
  if (!owner || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) return { status: 'unknown-owner-or-no-lock' };
  try {
    process.kill(owner.pid, 0);
    return { status: 'owner-running-or-pid-reused', ...owner };
  } catch (error) {
    return { status: error.code === 'ESRCH' ? 'owner-process-absent' : 'owner-unverified', ...owner };
  }
}

export async function collect({ root = defaultRoot, stateDir, getSource = fetchSource, now = new Date(), write = false, scheduled = false } = {}) {
  const schedule = releaseSchedule(now);
  const attempt = scheduled ? attemptFor(now) : null;
  if (scheduled && !attempt) return { status: 'outside-window', schedule };
  if (write) await mkdir(root, { recursive: true });
  const lock = path.join(root, '.collector-lock');
  if (write) await mkdir(lock);
  try {
    if (write) await writeFile(path.join(lock, 'owner.json'), encode({ pid: process.pid, startedAt: now.toISOString() }), { flag: 'wx' });
    const current = await readJson(root, 'current.json');
    const prior = current && await readJson(root, 'v/' + current.version + '.json');
    if (current && !prior) throw new Error('Current H.10 version is missing');
    if (scheduled && prior && weekStart(prior.officialDate) === weekStart(attempt.date)) {
      return { status: 'already-current', schedule };
    }
    if (scheduled && write && !await claimSlot(stateDir, attempt)) return { status: 'slot-already-attempted', schedule };
    const data = await getSource();
    const { officialDate, rows, first, last } = combine(data, now, scheduledOn);
    if (prior && officialDate < prior.officialDate) throw new Error('H.10 official release moved backwards');
    if (weekStart(officialDate) > weekStart(schedule.due)) throw new Error('H.10 source is ahead of the expected publication week');
    if (prior && weekStart(officialDate) < weekStart(schedule.due) && weekStart(prior.officialDate) < weekStart(schedule.due)) {
      return { status: 'awaiting-release', schedule, officialDate };
    }
    const valuesHash = hash(encode(rows));
    const series = source.map(({ code, id, unit, url }) => ({ code, id, unit, url }));
    const definition = 'New York noon buying rates for cable transfers, local currency units per US dollar';
    const observationFrequency = 'daily';
    const publicationFrequency = 'weekly';
    if (prior?.valuesHash === valuesHash && prior.officialDate === officialDate && prior.method === method
      && prior.definition === definition && prior.observationFrequency === observationFrequency
      && prior.publicationFrequency === publicationFrequency && encode(prior.series) === encode(series)) {
      return { status: 'unchanged', version: current.version, schedule };
    }
    const previousRows = prior ? (await Promise.all([...prior.history, prior.recent].map(async item => {
      const body = await readFile(path.join(root, 'rows', item.id + '.json'), 'utf8');
      if (hash(body) !== item.id) throw new Error('Prior H.10 chunk fails its hash');
      return JSON.parse(body);
    }))).flat() : [];
    const changes = revisions(previousRows, rows);
    const files = new Map();
    const chunk = group => {
      const json = encode(group), id = hash(json);
      files.set('rows/' + id + '.json', json);
      return { id, from: group[0][0], to: group.at(-1)[0] };
    };
    const past = new Map(), recent = [];
    for (const row of rows) {
      if (row[0] >= shiftDays(last, -cutoffDays)) recent.push(row);
      else {
        const year = row[0].slice(0, 4);
        if (!past.has(year)) past.set(year, []);
        past.get(year).push(row);
      }
    }
    const manifest = {
      schema: 1, method, officialDate, scheduledAt: scheduledOn(officialDate), retrievedAt: now.toISOString(),
      first, last, lastSourceDate: rows.at(-1)[0], valuesHash, definition, observationFrequency, publicationFrequency,
      calendarZone: 'America/New_York', series, responseHashes: data.map(item => item.rawHash),
      counts: {
        dates: rows.length, common: rows.filter(common).length,
        series: source.map((_, i) => ({
          valid: rows.filter(row => typeof row[i + 1] === 'string').length,
          nd: rows.filter(row => row[i + 1] === null).length, absent: rows.filter(row => row[i + 1] === 0).length
        }))
      },
      history: [...past.values()].map(chunk), recent: chunk(recent),
      correction: changes.length ? { previous: current.version, detectedAt: now.toISOString(), changes } : null
    };
    const body = encode(manifest), version = hash(body);
    if (write) {
      for (const [file, contents] of files) {
        const existing = await readFile(path.join(root, file), 'utf8').catch(error => {
          if (error.code === 'ENOENT') return null;
          throw error;
        });
        if (existing === null) await atomicWrite(root, file, contents);
        else if (existing !== contents) throw new Error('Immutable H.10 object differs from its address');
      }
      await atomicWrite(root, 'v/' + version + '.json', body);
      await atomicWrite(root, 'current.json', encode({ version }));
    }
    return { status: write ? 'written' : 'validated', schedule, version, manifest };
  } finally {
    if (write) {
      await unlink(path.join(lock, 'owner.json')).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await rmdir(lock);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = args.indexOf('--output');
  const state = args.indexOf('--state-dir');
  const output = option < 0 ? defaultRoot : path.resolve(args[option + 1]);
  const stateDir = state < 0 ? undefined : path.resolve(args[state + 1]);
  if (args.includes('--schedule-plan')) console.log(JSON.stringify(releaseSchedule(new Date()), null, 2));
  else if (args.includes('--inspect-lock')) console.log(JSON.stringify(await inspectLock(output), null, 2));
  else {
    const write = args.includes('--write');
    if (write && option < 0) throw new Error('--write requires an explicit --output directory');
    try {
      const relativeState = stateDir && path.relative(output, stateDir);
      if (stateDir && !relativeState.startsWith('..' + path.sep) && !path.isAbsolute(relativeState)) {
        throw new Error('--state-dir must be outside --output');
      }
      const result = await collect({ root: output, stateDir, write, scheduled: args.includes('--scheduled') });
      console.log(JSON.stringify(result, null, 2));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
