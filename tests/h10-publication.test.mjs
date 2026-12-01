import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { hash } from '../scripts/h10-source.mjs';
import { attemptFor, releaseSchedule } from '../assets/asian-currency-schedule.mjs';
import { collect } from '../scripts/collect-asian-currency.mjs';
import { gitPublication, loadCandidate, dataRoot, deploymentId } from '../scripts/h10-publication-git.mjs';
import { publicationTick } from '../scripts/prepare-h10-publication.mjs';
import { acquirePublicationLock, archiveAbsentLock, inspectPublicationLock, openState } from '../scripts/h10-publication-state.mjs';

const date = value => new Date(value);
const first = date('2026-12-07T21:16:00Z');
const retry = date('2026-12-07T21:46:00Z');
const later = date('2026-12-07T23:25:00Z');
const old = 'b'.repeat(64);
const clean = value => JSON.stringify(value) + '\n';

async function temp(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'h10-publication-'));
  t.after(() => fs.rm(directory,{ recursive:true,force:true }));
  return directory;
}

async function stage(directory,{ revised=false } = {}) {
  const rows = [['2026-11-27','100.0000','150.0000','25.0000'],['2026-11-30',revised?'102.0000':'101.0000','151.0000','26.0000']];
  const contents = clean(rows), id = hash(contents);
  const manifest = { officialDate:'2026-12-07', retrievedAt:first.toISOString(), valuesHash:hash(contents), last:'2026-11-30',
    history:[],recent:{id,from:rows[0][0],to:rows.at(-1)[0]},correction:revised ? { changes:[{ date:'2026-11-30' }] } : null };
  const edition = clean(manifest), version = hash(edition);
  await fs.mkdir(path.join(directory,'v'),{ recursive:true });
  await fs.mkdir(path.join(directory,'rows'),{ recursive:true });
  await fs.writeFile(path.join(directory,'v',version+'.json'),edition);
  await fs.writeFile(path.join(directory,'rows',id+'.json'),contents);
  await fs.writeFile(path.join(directory,'current.json'),clean({version}));
  return { version, manifest };
}

function fake() {
  const notes = { base:'main-0', baseVersion:old, head:null, pull:null, verifiedBases:[], pushes:[], seeds:[], smokeRuns:0, creates:0, productionChecks:0, response:null };
  return Object.assign(notes, {
    main:async()=>notes.base,
    seed:async(base,directory)=>{
      notes.seeds.push(base);
      await fs.mkdir(directory,{ recursive:true });
      await fs.writeFile(path.join(directory,'current.json'),clean({version:notes.baseVersion}));
      return notes.baseVersion;
    },
    showVersion:async()=>notes.baseVersion,
    getPull:async()=>notes.pull,
    remoteHead:async()=>notes.head,
    cleanup:async()=>{},
    build:async(base,parent,candidate)=>[base,candidate.version].join(':'),
    verify:async(base)=>{ notes.verifiedBases.push(base); await notes.onVerify?.(); },
    push:async(branch,head)=>{
      notes.pushes.push({branch,head});
      notes.head=head;
      if(notes.pull)notes.pull.headRefOid=head;
    },
    createDraft:async ()=>{
      notes.creates++;
      notes.pull={ state:'OPEN', isDraft:true, number:1, url:'https://example.test/pull/1', headRefOid:notes.head };
      return notes.pull;
    },
    checks:async ()=>{
      if(notes.checkError)throw new Error('Cloudflare temporarily unavailable');
      return notes.response;
    },
    smoke:async()=>{ notes.smokeRuns++; await notes.onSmoke?.(); },
    production:async(head,candidate,base)=>{ notes.productionChecks++; notes.productionTarget={ head,candidate,base }; return notes.deploy; },
    pointerCommit:async()=>notes.pointerHead
  });
}
const checks = { gate:'gate-1', deployment:'deployment-1', origin:'https://preview.test' };

test('New York slots correctly cross ICT midnight, DST and a US holiday', () => {
  assert.equal(attemptFor(first).id,'2026-12-07/1');
  assert.equal(attemptFor(retry).id,'2026-12-07/2');
  assert.equal(attemptFor(later),null);
  assert.equal(releaseSchedule(date('2026-07-06T19:00:00Z')).attempts[0],'2026-07-06T20:15:00.000Z');
  assert.equal(releaseSchedule(date('2026-09-07T19:00:00Z')).date,'2026-09-08');
});

test('Daily publish during collection is preserved by preparing against the updated base', async t => {
  const directory = await temp(t), git = fake();
  git.response=checks;
  const result = await publicationTick({directory,git,now:first,sourceCollector:async({root})=>{
    git.base='daily-1';
    await stage(root);
    return {status:'written'};
  }});
  assert.equal(result.status,'draft-verified');
  assert.equal(result.base,'daily-1');
  assert.deepEqual(git.seeds,['main-0']);
  assert.deepEqual(git.verifiedBases,['daily-1']);
  assert.equal(git.pushes.length,1);
  assert.equal(git.creates,1);
});

test('Manual publish during Gate prevents a stale push and resumes outside the collection window', async t => {
  const directory = await temp(t), git = fake();
  let reads=0;
  const run = now => publicationTick({directory,git,now,sourceCollector:async({root})=>{
    reads++;
    await stage(root);
    return {status:'written'};
  }});
  git.onVerify=()=>{git.base='manual-1'; git.onVerify=null;};
  assert.equal((await run(first)).status,'main-advanced');
  assert.equal(git.pushes.length,0);
  git.response=checks;
  assert.equal((await run(later)).status,'draft-verified');
  assert.deepEqual(git.verifiedBases,['main-0','manual-1']);
  assert.equal(reads,1);
});

test('Main advancement during Smoke and after verified Draft triggers new Gate on the same branch', async t => {
  const directory = await temp(t), git = fake();
  git.response=checks;
  git.onSmoke=()=>{git.base='manual-1';git.onSmoke=null;};
  const run = now => publicationTick({directory,git,now,sourceCollector:async({root})=>{
    await stage(root);
    return {status:'written'};
  }});
  assert.equal((await run(first)).status,'review-changed-after-smoke');
  assert.equal((await run(later)).status,'draft-verified');
  git.base='daily-2';
  assert.equal((await run(later)).status,'draft-verified');
  assert.deepEqual(git.verifiedBases,['main-0','manual-1','daily-2']);
  assert.equal(git.creates,1);
  assert.equal(new Set(git.pushes.map(x=>x.branch)).size,1);
});

test('GitHub outage, failed Preview and Lost PR-creation acknowledgment resume without duplicate push or PR', async t => {
  const directory = await temp(t), git = fake();
  let reads=0;
  const messages=[];
  const run = now => publicationTick({directory,git,now,notify:message=>messages.push(message),sourceCollector:async({root})=>{
    reads++;
    await stage(root);
    return {status:'written'};
  }});
  const getPull=git.getPull, createDraft=git.createDraft;
  git.getPull=async()=>{throw new Error('GitHub (HTTP 503)');};
  await assert.rejects(run(first),/HTTP 503/);
  await assert.rejects(run(later),/HTTP 503/);
  assert.equal(messages.length,1);
  git.getPull=getPull;
  git.createDraft=async(...args)=>{await createDraft(...args);throw new Error('response lost');};
  await assert.rejects(run(later),/response lost/);
  git.createDraft=createDraft;
  git.checkError=true;
  await assert.rejects(run(later),/Cloudflare temporarily unavailable/);
  git.checkError=false;
  git.response=checks;
  assert.equal((await run(later)).status,'draft-verified');
  assert.equal((await run(later)).status,'draft-verified');
  assert.equal(reads,1);
  assert.equal(git.pushes.length,1);
  assert.equal(git.creates,1);
  assert.equal(git.smokeRuns,1);
});

test('A Production checkpoint failure is reconciled read-only from the same merged PR', async t => {
  const directory = await temp(t), git = fake();
  git.response=checks;
  const run = now => publicationTick({directory,git,now,notify:()=>{},sourceCollector:async({root})=>{
    await stage(root);
    return {status:'written'};
  }});
  assert.equal((await run(first)).status,'draft-verified');
  git.pull.state='MERGED';
  git.pull.mergeCommit={oid:'merge-1'};
  git.deploy={outcome:'confirmed',mergeSha:'merge-1',deployment:'production-1'};
  const stateIO=async dir=>{
    const context=await openState(dir), save=context.save;
    context.save=async()=>{ if(context.state.completed.length)throw new Error('disk write interrupted'); await save(); };
    return context;
  };
  await assert.rejects(publicationTick({directory,git,now:later,stateIO}),/disk write interrupted/);
  assert.equal((await run(later)).status,'production-confirmed');
  assert.equal((await openState(directory)).state.completed.length,1);
  assert.equal(git.productionChecks,2);
  assert.equal(git.pushes.length,1);
});

test('A completed spool pointer survives a process interruption before recording collection', async t => {
  const directory = await temp(t), git = fake();
  let reads=0;
  const run = now => publicationTick({directory,git,now,notify:()=>{},sourceCollector:async({root})=>{
    reads++;
    await stage(root);
    throw new Error('interrupted after pointer swap');
  }});
  await assert.rejects(run(first),/pointer swap/);
  git.response=checks;
  assert.equal((await run(later)).status,'draft-verified');
  assert.equal(reads,1);
});

test('An operator-owned review and a manually published identical candidate cause no extra write', async t => {
  const directory=await temp(t), git=fake();
  git.response=checks;
  const starting=await publicationTick({directory,git,now:first,sourceCollector:async ({root})=>{
    await stage(root);
    return {status:'written'};
  }});
  assert.equal(starting.status,'draft-verified');
  const {state}=await openState(directory);
  git.pull.isDraft=false;
  git.base='new-manual-main';
  assert.equal((await publicationTick({directory,git,now:later})).status,'operator-review');
  git.pull=null;
  git.baseVersion=state.pending.version;
  git.pointerHead='manual-merge-1';
  assert.equal((await publicationTick({directory,git,now:later})).status,'awaiting-production');
  git.deploy={outcome:'confirmed',mergeSha:'manual-merge-1'};
  assert.equal((await publicationTick({directory,git,now:later})).status,'production-confirmed');
  assert.equal(git.productionTarget.head,'manual-merge-1');
  assert.equal(git.pushes.length,1);
});

test('Reconciliation records a later official edition as superseded rather than as the active edition', async t => {
  const directory=await temp(t), git=fake();
  git.response=checks;
  await publicationTick({directory,git,now:first,sourceCollector:async ({root})=>{
    await stage(root);
    return {status:'written'};
  }});
  git.pull.state='MERGED';
  git.pull.mergeCommit={oid:'merge-1'};
  git.deploy={outcome:'superseded',mergeSha:'merge-1',publicVersion:'newer',supersededBy:{mergeSha:'merge-2'}};
  assert.equal((await publicationTick({directory,git,now:later})).status,'production-superseded');
  const {state}=await openState(directory);
  assert.equal(state.completed[0].outcome,'superseded');
  assert.equal(state.completed[0].publicVersion,'newer');
  assert.equal(state.pending,null);
  assert.equal(git.pushes.length,1);
});

test('A missed run and an unchanged result do not duplicate slots or deploy', async t => {
  const directory = await temp(t), git = fake();
  const runner = now=>publicationTick({directory,git,now,sourceCollector:async()=>({status:'unchanged'})});
  assert.equal((await runner(date('2026-12-07T21:00:00Z'))).status,'outside-collection-slot');
  assert.equal((await runner(retry)).status,'unchanged');
  assert.equal((await runner(retry)).status,'slot-already-attempted');
  const {state}=await openState(directory);
  assert.equal(state.slots['2026-12-07/1'].status,'missed');
  assert.equal(state.slots['2026-12-07/2'].status,'unchanged');
  assert.equal(git.pushes.length,0);
});

test('Same-date official corrections with no new day can prepare an edition on the next slot', async t => {
  const directory = await temp(t), git = fake();
  git.response=checks;
  await publicationTick({directory,git,now:first,sourceCollector:async()=>({status:'unchanged'})});
  assert.equal((await publicationTick({directory,git,now:retry,sourceCollector:async({root})=>{
    await stage(root,{revised:true});
    return {status:'written'};
  }})).status,'draft-verified');
  const {state}=await openState(directory);
  assert.equal(state.pending.changedObservations,1);
  assert.equal(git.pushes.length,1);
});

test('The real collector stages an official correction with no new date and deduplicates repeat bytes', async t => {
  const directory=await temp(t);
  const officialDate='2026-12-07';
  const days=[];
  for(let current=date('2000-01-03T00:00:00Z'); current<date('2026-12-05T00:00:00Z'); current=date(+current+86400000)) {
    if(current.getUTCDay()%6!==0)days.push(current.toISOString().slice(0,10));
  }
  const source=corrected=>['100.0000','150.0000','30.0000'].map((quote,index)=>({date:officialDate,
    rows:days.map(day=>[day,corrected&&index===0&&day==='2026-12-04'?'101.0000':quote]),rawHash:'fixture-'+index}));
  const original=await collect({ root:directory, write:true,now:first,getSource:async()=>source(false) });
  const fixed=await collect({ root:directory, write:true,now:retry,getSource:async()=>source(true) });
  const unchanged=await collect({ root:directory, write:true,now:later,getSource:async()=>source(true) });
  assert.equal(original.status,'written');
  assert.equal(fixed.status,'written');
  assert.notEqual(fixed.version,original.version);
  assert.equal(fixed.manifest.last,original.manifest.last);
  assert.equal(fixed.manifest.correction.changes.length,1);
  assert.equal(fixed.manifest.correction.previous,original.version);
  assert.equal(unchanged.status,'unchanged');
  assert.equal(unchanged.version,fixed.version);
  assert.equal((await loadCandidate(directory)).version,fixed.version);
  assert.ok(await fs.stat(path.join(directory,'v',original.version+'.json')));
});

test('A stranded Windows task lock can be archived only when its registered process is absent', async t => {
  const directory = await temp(t), git = fake();
  const release=await acquirePublicationLock(directory);
  assert.equal((await publicationTick({directory,git,now:first})).status,'locked');
  await assert.rejects(archiveAbsentLock(directory),/confirmed absent/);
  await release();
  const lock=path.join(directory,'.publication-lock');
  const child=spawn(process.execPath,['-e','']);
  await once(child,'close');
  await fs.mkdir(lock);
  await fs.writeFile(path.join(lock,'owner.json'),clean({ pid:child.pid, host:os.hostname(), startedAt:first.toISOString() }));
  assert.equal((await inspectPublicationLock(directory)).status,'owner-absent');
  assert.equal((await archiveAbsentLock(directory)).status,'lock-archived');
  assert.equal((await inspectPublicationLock(directory)).status,'clear');
});

test('Local Git candidate preserves a concurrent Daily file and never replaces the old branch tip', async t => {
  const directory = await temp(t), repo=path.join(directory,'main'), mirror=path.join(directory,'remote'), worktree=path.join(directory,'worktree');
  const run=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
  await fs.mkdir(repo);
  run(repo,'init','-b','main');
  run(repo,'config','user.name','H10 fixture');
  run(repo,'config','user.email','h10@example.test');
  run(repo,'init','--bare',mirror);
  run(repo,'remote','add','origin',mirror);
  const write=async (p,body)=>{
    await fs.mkdir(path.dirname(path.join(repo,p)),{recursive:true});
    await fs.writeFile(path.join(repo,p),body);
  };
  await write(dataRoot+'/current.json',clean({version:old}));
  await write(dataRoot+'/v/'+old+'.json','previous immutable object');
  await write(dataRoot+'/rows/'+old+'.json','previous immutable row data');
  await write('reports/original.html','original');
  for(const prefix of ['','en/'])await write(prefix+'tools/asian-currency-comparison/index.html','old edition');
  await write('scripts/build-asian-currency-pages.mjs',`
import fs from 'node:fs';
const { version }=JSON.parse(fs.readFileSync('${dataRoot}/current.json','utf8'));
for (const p of ['tools/asian-currency-comparison/index.html','en/tools/asian-currency-comparison/index.html']) {
 if (process.argv.includes('--check')) { if (fs.readFileSync(p,'utf8')!==version)process.exitCode=1; }
 else fs.writeFileSync(p,version);
}`);
  run(repo,'add','.');
  run(repo,'commit','-m','Base');
  run(repo,'push','origin','main');
  run(repo,'worktree','add','--detach',worktree,'HEAD');
  const git=gitPublication(worktree,{isolated:true});
  const start=await git.main(), spool=path.join(directory,'spool');
  await git.seed(start,spool);
  await stage(spool);
  const candidate=await loadCandidate(spool);
  const firstHead=await git.build(start,null,candidate);
  const branch='automation/h10-fixture';
  await git.push(branch,firstHead);
  const oldRemote=await git.remoteHead(branch);
  assert.equal(oldRemote,firstHead);
  await write('reports/daily.html','concurrent Daily report');
  await write('data/posts.json','concurrent report registry');
  run(repo,'add','.');
  run(repo,'commit','-m','Concurrent Daily');
  run(repo,'push','origin','main');
  const next=await git.main(), second=await git.build(next,oldRemote,candidate);
  assert.equal(run(repo,'rev-parse',second+'^1'),next);
  assert.equal(run(repo,'rev-parse',second+'^2'),firstHead);
  assert.equal(run(repo,'show',second+':reports/daily.html'),'concurrent Daily report');
  assert.equal(run(repo,'show',second+':data/posts.json'),'concurrent report registry');
  assert.equal(run(repo,'show',second+':'+dataRoot+'/v/'+old+'.json'),'previous immutable object');
  await git.push(branch,second);
  assert.equal(await git.remoteHead(branch),second);
  assert.equal(await git.main(),next);
  assert.equal(await git.build(next,second,candidate),second);
});

test('Pages check details must name the existing project and a Cloudflare deployment', () => {
  assert.equal(deploymentId('https://dash.cloudflare.com/?to=/account/pages/view/market-research-site/012c4fde-30ff-4c11-9784-047792c3ce44'),'012c4fde-30ff-4c11-9784-047792c3ce44');
  assert.throws(()=>deploymentId('https://example.test/?to=/account/pages/view/market-research-site/012c4fde-30ff-4c11-9784-047792c3ce44'));
});
