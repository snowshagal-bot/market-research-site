import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { dataRoot, gitPublication } from '../scripts/h10-publication-git.mjs';
import { hash } from '../scripts/h10-source.mjs';

const pointer = '/' + dataRoot + '/current.json';
const listing = ['/tools/asian-currency-comparison/', '/en/tools/asian-currency-comparison/'];
const deployment = '012c4fde-30ff-4c11-9784-047792c3ce44';

function edition(officialDate, retrievedAt, quote, correction = null) {
  const manifest = { officialDate,retrievedAt,valuesHash:hash(String(quote)),correction };
  const bytes = JSON.stringify(manifest) + '\n';
  return { version:hash(bytes),manifest,bytes };
}

test('Production adapter requires acceptance of the approved edition or a verified newer edition', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'h10-production-check-'));
  t.after(() => fs.rm(directory,{ recursive:true,force:true }));
  const worktree=path.join(directory,'publisher');
  const git=(...args)=>execFileSync('git',args,{cwd:directory,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim();
  git('init','-b','main');
  git('config','user.name','H10 acceptance fixture');
  git('config','user.email','h10@example.test');
  git('config','core.autocrlf','false');
  await fs.mkdir(path.join(directory,dataRoot,'v'),{recursive:true});
  const previous=edition('2026-11-30','2026-11-30T21:16:00Z',100);
  const approved=edition('2026-12-07','2026-12-07T21:16:00Z',101);
  const correction=edition('2026-12-07','2026-12-07T21:46:00Z',102,{previous:approved.version,changes:[{date:'2026-12-04'}]});
  const newer=edition('2026-12-14','2026-12-14T21:16:00Z',103);
  const external=edition('2026-12-21','2026-12-21T21:16:00Z',104);
  const versionPath = item => '/' + dataRoot + '/v/' + item.version + '.json';
  const commit = async item => {
    await fs.writeFile(path.join(directory,pointer.slice(1)),JSON.stringify({version:item.version})+'\n');
    await fs.writeFile(path.join(directory,versionPath(item).slice(1)),item.bytes);
    git('add','--',dataRoot);
    git('commit','-m',item.manifest.officialDate+' '+item.version.slice(0,12));
    return git('rev-parse','HEAD');
  };
  const previousHead=await commit(previous);
  const approvedHead=await commit(approved);
  const sameDayHead=await commit(correction);
  const newerHead=await commit(newer);
  await fs.writeFile(path.join(directory,'daily.txt'),'new Daily content');
  git('add','--','daily.txt');
  git('commit','-m','Later Daily publication');
  const mainHead=git('rev-parse','HEAD');
  git('worktree','add','--detach',worktree,mainHead);

  function fixture({ active=approved, koa=active, ena=active, secondPointer=active, overrides={}, replaceManifest=null } = {}) {
    const requestLog=[];
    let pointerReads=0;
    const fetchApi = async endpoint => {
      requestLog.push(endpoint);
      const url=new URL('https://api.github.test/'+endpoint);
      if(url.pathname.startsWith('/commits/')){
        const head=url.pathname.split('/')[2];
        return {check_runs:[{
          name:'Cloudflare Pages',head_sha:head,app:{slug:'cloudflare-workers-and-pages'},
          status:'completed',conclusion:'success',details_url:'https://dash.cloudflare.com/?to=/account/pages/view/market-research-site/'+deployment,
          ...overrides[head]?.pages
        }]};
      }
      assert.equal(url.searchParams.get('branch'),'main');
      assert.equal(url.searchParams.get('event'),'push');
      const head=url.searchParams.get('head_sha');
      const gate=url.pathname.includes('/verify.yml/');
      const run = gate ? overrides[head]?.gate : overrides[head]?.smoke;
      return {workflow_runs:[{
        name:gate?'Verification Gate':'Deployment Smoke',head_sha:head,head_branch:'main',event:'push',
        status:'completed',conclusion:'success',html_url:'https://github.test/runs/'+(gate?'gate':'smoke'),
        ...run
      }]};
    };
    const fetchAsset = async (url,options) => {
      const location = new URL(url);
      assert.equal(location.origin,'https://snowshagal.com');
      assert.equal(options.headers['cache-control'],'no-cache');
      const relative=location.pathname;
      requestLog.push(relative);
      if(relative===pointer){
        const edition=pointerReads++ ? secondPointer : active;
        return Response.json({version:edition.version});
      }
      if(listing.includes(relative)){
        const edition=relative===listing[0]?koa:ena;
        return new Response('<html><body class="currency" data-fx-edition="'+edition.version+'"></body></html>');
      }
      const manifest=[approved,previous,correction,newer,external].find(item=>versionPath(item)===relative);
      if(!manifest)return new Response('missing',{status:404});
      return new Response(manifest===replaceManifest?'corrupted immutable object':manifest.bytes);
    };
    const adapter=gitPublication(worktree,{ isolated:true,fetchApi,fetchAsset });
    return {adapter,requestLog};
  }

  await t.test('confirmed uses the approved main SHA and revalidates pointer, both HTML files and the manifest',async ()=>{
    const {adapter,requestLog}=fixture();
    const result=await adapter.production(approvedHead,approved,mainHead);
    assert.equal(result.outcome,'confirmed');
    assert.equal(result.mergeSha,approvedHead);
    assert.equal(result.publicVersion,approved.version);
    assert.equal(result.deployment,deployment);
    assert.ok(result.gate.endsWith('/gate') && result.smoke.endsWith('/smoke'));
    assert.equal(requestLog.filter(x=>x===pointer).length,2);
    for(const route of [...listing,versionPath(approved)])assert.ok(requestLog.includes(route));
  });

  await t.test('skips public acceptance until the approved main Gate is present and passed',async ()=>{
    for(const gate of [{status:'in_progress',conclusion:null},{event:'pull_request'},{head_branch:'preview'},{head_sha:previousHead}]){
      const {adapter,requestLog}=fixture({overrides:{[approvedHead]:{gate}}});
      assert.equal(await adapter.production(approvedHead,approved,mainHead),null);
      assert.ok(!requestLog.includes(pointer));
    }
  });

  await t.test('a failed main Gate, Smoke or deploy cannot be hidden by newer public data',async ()=>{
    for(const [kind,message] of [['gate','main Verification Gate'],['smoke','Production Deployment Smoke'],['pages','Cloudflare Pages']]){
      const {adapter,requestLog}=fixture({active:newer,overrides:{[approvedHead]:{[kind]:{conclusion:'failure'}}}});
      await assert.rejects(adapter.production(approvedHead,approved,mainHead),new RegExp(message+' failed'));
      assert.ok(!requestLog.includes(pointer));
    }
  });

  await t.test('rejects a missing approved edition at the given merge or an unapproved main reference',async ()=>{
    const {adapter}=fixture();
    await assert.rejects(adapter.production(previousHead,approved,mainHead),/does not point to the H.10 candidate/);
    await assert.rejects(adapter.production(approvedHead,approved,previousHead),/merge-base/);
  });

  await t.test('an archived immutable object cannot stand in for a stale public pointer or stale HTML',async ()=>{
    await assert.rejects(fixture({active:previous}).adapter.production(approvedHead,approved,mainHead),/neither the approved edition nor a later edition/);
    for(const mismatch of [{koa:previous},{ena:previous}]){
      const {adapter}=fixture(mismatch);
      await assert.rejects(adapter.production(approvedHead,approved,mainHead),/initial KO\/EN HTML and public pointer disagree/);
    }
    await assert.rejects(fixture({secondPointer:newer}).adapter.production(approvedHead,approved,mainHead),/pointer changed during acceptance/);
  });

  await t.test('validates actual immutable bytes for both the approved and newer versions',async ()=>{
    await assert.rejects(fixture({replaceManifest:approved}).adapter.production(approvedHead,approved,mainHead),/immutable manifest hash differs/);
    await assert.rejects(fixture({active:newer,replaceManifest:newer}).adapter.production(approvedHead,approved,mainHead),/immutable manifest hash differs/);
  });

  await t.test('coherent later release and same-day correction are distinctly superseded',async ()=>{
    for(const [active,expectedHead] of [[newer,newerHead],[correction,sameDayHead]]){
      const {adapter}=fixture({active});
      const result=await adapter.production(approvedHead,approved,mainHead);
      assert.equal(result.outcome,'superseded');
      assert.equal(result.mergeSha,approvedHead);
      assert.equal(result.publicVersion,active.version);
      assert.equal(result.supersededBy.mergeSha,expectedHead);
    }
  });

  await t.test('newer HTML and data still require their own successful main checks',async ()=>{
    await assert.rejects(fixture({active:external}).adapter.production(approvedHead,approved,mainHead),/nor a later edition on main/);
    assert.equal(await fixture({active:newer,overrides:{[newerHead]:{smoke:{status:'in_progress',conclusion:null}}}}).adapter.production(approvedHead,approved,mainHead),null);
    await assert.rejects(fixture({active:newer,overrides:{[newerHead]:{gate:{conclusion:'failure'}}}}).adapter.production(approvedHead,approved,mainHead),/main Verification Gate failed/);
  });
});
