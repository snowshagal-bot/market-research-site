import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { collect } from './collect-asian-currency.mjs';
import { attemptFor, releaseSchedule } from '../assets/asian-currency-schedule.mjs';
import { gitPublication, loadCandidate } from './h10-publication-git.mjs';
import { acquirePublicationLock, archiveAbsentLock, inspectPublicationLock, noteAlert, openState, readJson } from './h10-publication-state.mjs';

const slotMinutes = 15;
const inside = (directory, item) => {
  const relative = path.relative(directory, item);
  return relative === '' || (!path.isAbsolute(relative) && !relative.startsWith('..' + path.sep) && relative !== '..');
};
const candidateDirectory = (directory, slot) => {
  if (!/^\d{4}-\d{2}-\d{2}\/[123]$/.test(slot)) throw new Error('Invalid H.10 slot in state');
  return path.join(directory, 'stage-' + slot.replace('/', '-'));
};
const branchOf = version => 'automation/h10-' + version;

function observeMissed(state, now) {
  const notices = [];
  for (const time of [new Date(+now - 7 * 86400000), now]) {
    const plan = releaseSchedule(time);
    const past = plan.attempts.map((time,index) => ({ time, id:plan.date + '/' + (index+1) }))
      .filter(item => item.time >= state.startedAt && Date.parse(item.time) + slotMinutes * 60000 <= +now);
    for (const item of past) {
      if (!state.slots[item.id]) state.slots[item.id] = { status:'missed', time:item.time, at:now.toISOString() };
    }
    const outcomes = plan.attempts.map((_,index) => state.slots[plan.date + '/' + (index+1)]?.status);
    if (past.length === 3 && !outcomes.some(status => ['collected','unchanged'].includes(status))) {
      const key = plan.date + '/no-complete-release';
      if (!state.alerts[key] && noteAlert(state,key,'No complete H.10 edition in the scheduled windows',now)) notices.push(key);
    }
  }
  return notices;
}

async function acceptCandidate(context, item, candidate, now) {
  const { state, save } = context;
  item.stage = 'collected';
  item.version = candidate.version;
  item.officialDate = candidate.manifest.officialDate;
  item.valuesHash = candidate.manifest.valuesHash;
  item.changedObservations = candidate.manifest.correction?.changes.length ?? 0;
  state.slots[item.slot] = { ...state.slots[item.slot], status:'collected', at:now.toISOString() };
  await save();
}

async function collectSlot(context, git, now, attempt, sourceCollector) {
  const { state, directory, save } = context;
  const item = { slot:attempt.id, stage:'collecting', sourceVersion:null };
  state.pending = item;
  state.slots[attempt.id] = { status:'started', time:attempt.time, at:now.toISOString() };
  await save();
  const stage = candidateDirectory(directory, attempt.id);
  const start = await git.main();
  item.sourceVersion = await git.seed(start, stage);
  await save();
  let result;
  try {
    // The outer ledger claims the slot. Manual mode here permits checking for
    // official same-date corrections during a later scheduled window.
    result = await sourceCollector({ root:stage, write:true, now });
  } catch (error) {
    state.slots[attempt.id].status = 'source-error';
    await save();
    throw error;
  }
  if (result.status !== 'written') {
    state.slots[attempt.id].status = result.status;
    state.pending = null;
    await save();
    return { status:result.status, slot:attempt.id };
  }
  const candidate = await loadCandidate(stage);
  await acceptCandidate(context,item,candidate,now);
  return { status:'collected', slot:attempt.id, version:candidate.version };
}

async function recoverCollection(context, now) {
  const { state,directory,save } = context;
  const item = state.pending;
  const stage = candidateDirectory(directory,item.slot);
  const current = await readJson(path.join(stage,'current.json'));
  if (item.sourceVersion && current?.version && current.version !== item.sourceVersion) {
    await acceptCandidate(context,item,await loadCandidate(stage),now);
    return;
  }
  // No pointer swap means the source attempt did not complete. Leave its
  // receipt in place and permit the next official slot to start a new attempt.
  const slot = state.slots[item.slot];
  if (!slot.status || slot.status === 'started') slot.status = 'interrupted';
  state.pending = null;
  await save();
}

async function complete(context, item, now, details) {
  context.state.completed.push({ version:item.version, officialDate:item.officialDate,
    valuesHash:item.valuesHash, finishedAt:now.toISOString(), ...details });
  context.state.pending = null;
  await context.save();
}

async function reconcileProduction(context, git, now, item, candidate, base, head, pull) {
  const record = await git.production(head,candidate,base);
  if (!record) return { status:'awaiting-production', mergeSha:head, pull:pull?.url };
  await complete(context,item,now,{ pull:pull?.url, ...record });
  return { status:record.outcome === 'superseded' ? 'production-superseded' : 'production-confirmed', ...record };
}

async function advance(context, git, now) {
  const { state,directory,save } = context;
  const item = state.pending;
  const candidate = await loadCandidate(candidateDirectory(directory,item.slot));
  if (candidate.version !== item.version || candidate.manifest.valuesHash !== item.valuesHash) {
    throw new Error('Pending H.10 state does not match the staged edition');
  }
  const branch = branchOf(candidate.version);
  const base = await git.main();
  const baseVersion = await git.showVersion(base);
  let pull = await git.getPull(branch);
  if (pull?.state === 'MERGED') {
    return reconcileProduction(context,git,now,item,candidate,base,pull.mergeCommit?.oid,pull);
  }
  if (baseVersion === candidate.version) {
    const head = await git.pointerCommit(base);
    return reconcileProduction(context,git,now,item,candidate,base,head);
  }
  if (pull?.state === 'CLOSED') throw new Error('The H.10 draft was closed by an operator');
  if (baseVersion !== item.sourceVersion) throw new Error('Main contains another H.10 edition. Preserve it and review this candidate.');
  if (pull && !pull.isDraft) return { status:'operator-review', pull:pull.url };
  const parent = await git.remoteHead(branch);
  if (pull && (!parent || pull.headRefOid !== parent)) return { status:'awaiting-remote-ref', pull:pull.url };
  if (item.confirmed?.base === base && item.confirmed.head === parent && pull) {
    return { status:'draft-verified', ...item.confirmed };
  }

  // Clear only the runner's own interrupted edits before taking ownership of
  // a new base. Publish on one forward-only edition branch.
  await git.cleanup(item.editingBase,candidate);
  item.editingBase = base;
  item.stage = 'preparing';
  await save();
  const head = await git.build(base,parent,candidate,base);
  if (item.verified?.base !== base || item.verified.head !== head) {
    await git.verify(base,head,candidate);
    item.verified = { base,head,at:now.toISOString() };
    item.stage = 'local-verified';
    await save();
  }
  if (await git.main() !== base) return { status:'main-advanced', checkedBase:base };
  if (head !== parent) {
    // Recheck the draft immediately before a branch update.
    const current = await git.getPull(branch);
    if (current && (current.state !== 'OPEN' || !current.isDraft || current.headRefOid !== parent)) {
      return { status:'remote-review-changed', pull:current.url };
    }
    await git.push(branch,head);
  }
  if (!pull) pull = await git.getPull(branch) ?? await git.createDraft(branch,candidate);
  if (!pull?.isDraft || pull.state !== 'OPEN' || pull.headRefOid !== head) {
    return { status:'awaiting-draft', head };
  }
  item.draft = { number:pull.number, url:pull.url, head, base };
  item.stage = 'draft-pending-checks';
  await save();
  const ready = await git.checks(head,pull.number);
  if (!ready) return { status:'awaiting-checks', ...item.draft };
  await git.smoke(ready,head,candidate);
  const latest = await git.main();
  const current = await git.getPull(branch);
  if (latest !== base || !current?.isDraft || current.state !== 'OPEN' || current.headRefOid !== head) {
    return { status:'review-changed-after-smoke', head, checkedBase:base };
  }
  item.confirmed = { ...item.draft, ...ready, at:now.toISOString() };
  item.stage = 'draft-verified';
  await save();
  return { status:'draft-verified', ...item.confirmed };
}

export async function publicationTick({ directory, git, now = new Date(), resumeOnly = false,
  sourceCollector = collect, notify = console.error, stateIO = openState }) {
  const release = await acquirePublicationLock(directory);
  if (!release) {
    const lock = await inspectPublicationLock(directory);
    return { status:'locked', lockStatus:lock.status, owner:lock.owner };
  }
  try {
    const context = await stateIO(directory);
    const { state,save } = context;
    state.startedAt ??= now.toISOString();
    const notices = observeMissed(state,now);
    await save();
    notices.forEach(key => notify(key + ': ' + state.alerts[key].message));
    const attempt = attemptFor(now);
    if (state.pending?.stage === 'collecting') await recoverCollection(context,now);
    if (state.pending) {
      if (attempt && !state.slots[attempt.id]) {
        state.slots[attempt.id] = { status:'publication-pending', at:now.toISOString(), time:attempt.time };
        await save();
      }
      return await runRecorded(context,now,notify,() => advance(context,git,now));
    }
    if (resumeOnly || !attempt) return { status:'outside-collection-slot', alerts:notices };
    if (state.slots[attempt.id]) return { status:'slot-already-attempted', slot:attempt.id };
    return await runRecorded(context,now,notify,async () => {
      const result = await collectSlot(context,git,now,attempt,sourceCollector);
      return result.status === 'collected' ? advance(context,git,now) : result;
    });
  } finally {
    await release();
  }
}

async function runRecorded(context,now,notify,action) {
  try {
    return await action();
  } catch (error) {
    const { state,save } = context;
    const item = state.pending;
    const key = (item?.version ?? item?.slot ?? 'publication') + '/' + (item?.stage ?? 'operation');
    const message = String(error.message).split(/\r?\n/).slice(0,2).join(' ').slice(0,300);
    const first = noteAlert(state,key,message,now);
    await save();
    if (first) notify(key + ': ' + message);
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let taskLog;
  const log = message => taskLog ? fs.appendFile(taskLog, new Date().toISOString() + ' ' + message + '\n') : undefined;
  try {
    const { values } = parseArgs({ options:{
      worktree:{ type:'string' }, 'state-dir':{ type:'string' }, 'prepare-draft':{ type:'boolean' },
      'resume-only':{ type:'boolean' }, inspect:{ type:'boolean' }, 'recover-lock':{ type:'boolean' }
    } });
    if (!values['state-dir']) throw new Error('--state-dir is required');
    const directory = path.resolve(values['state-dir']);
    await fs.mkdir(directory, { recursive:true });
    const stateRoot = await fs.realpath(directory);
    const runner = await fs.realpath(fileURLToPath(new URL('../',import.meta.url)));
    const worktree = values.worktree && await fs.realpath(path.resolve(values.worktree));
    if (inside(runner,stateRoot) || (worktree && (inside(worktree,stateRoot) || inside(runner,worktree) || inside(worktree,runner)))) {
      throw new Error('H.10 state, runner, and publication worktree must be separate');
    }
    let result;
    if (values.inspect) {
      result = { lock:await inspectPublicationLock(stateRoot), ...(await readJson(path.join(stateRoot,'state.json')) ?? { schema:1 }) };
    } else if (values['recover-lock']) {
      result = await archiveAbsentLock(stateRoot);
    } else {
      if (!worktree || !values['prepare-draft']) throw new Error('--worktree and explicit --prepare-draft are required');
      taskLog = path.join(stateRoot,'runner.log');
      const alerts = [];
      try {
        result = await publicationTick({ directory:stateRoot, git:gitPublication(worktree), resumeOnly:values['resume-only'],
          notify:message=>alerts.push(message) });
      } finally {
        for (const message of alerts) await log(message);
      }
      if (result.status === 'locked' && result.lockStatus !== 'owner-live-or-pid-reused') process.exitCode = 1;
      if (result.alerts?.length) process.exitCode = 2;
    }
    const message = JSON.stringify(result);
    await log(message);
    console.log(message);
  } catch (error) {
    const message = String(error.message).split(/\r?\n/).slice(0,2).join(' ');
    await log(message)?.catch(() => {});
    console.error(message);
    process.exitCode = 1;
  }
}
