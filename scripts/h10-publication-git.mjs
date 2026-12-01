import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { hash } from './h10-source.mjs';

const exec = promisify(execFile);
const repository = 'snowshagal-bot/market-research-site';
export const dataRoot = 'data/asian-currency-comparison';
const pointer = dataRoot + '/current.json';
const toolPages = ['tools/asian-currency-comparison/index.html', 'en/tools/asian-currency-comparison/index.html'];
const toolRoutes = toolPages.map(page => page.replace(/index\.html$/, ''));
const listPages = ['tools/index.html', 'en/tools/index.html'];
const id = /^[a-f0-9]{64}$/;
const versionFile = version => dataRoot + '/v/' + version + '.json';
const rowFile = version => dataRoot + '/rows/' + version + '.json';
const shaPattern = /^[a-f0-9]{40}$/;
const newline = text => text.trim().split(/\r?\n/).filter(Boolean);

export async function loadCandidate(stage) {
  const current = JSON.parse(await fs.readFile(path.join(stage, 'current.json'), 'utf8'));
  if (!id.test(current.version)) throw new Error('Invalid H.10 candidate pointer');
  const manifestPath = versionFile(current.version);
  const read = relative => fs.readFile(path.join(stage, relative.slice(dataRoot.length + 1)));
  const bytes = await read(manifestPath);
  if (hash(bytes) !== current.version) throw new Error('Invalid H.10 candidate manifest hash');
  const manifest = JSON.parse(bytes);
  if (!Array.isArray(manifest.history) || !manifest.recent || !id.test(manifest.valuesHash)) {
    throw new Error('Invalid H.10 manifest shape');
  }
  const refs = [...manifest.history, manifest.recent];
  const rows = [];
  const objects = new Map([[manifestPath, bytes]]);
  for (const ref of refs) {
    if (!id.test(ref.id)) throw new Error('Invalid H.10 row file identifier');
    const name = rowFile(ref.id);
    const body = await read(name);
    if (hash(body) !== ref.id) throw new Error('Invalid H.10 candidate row hash');
    const list = JSON.parse(body);
    if (!Array.isArray(list) || list[0]?.[0] !== ref.from || list.at(-1)?.[0] !== ref.to) {
      throw new Error('H.10 chunk covers an unexpected date range');
    }
    rows.push(...list);
    objects.set(name, body);
  }
  if (rows.some((row, i) => i && row[0] <= rows[i - 1][0]) ||
      hash(JSON.stringify(rows) + '\n') !== manifest.valuesHash) {
    throw new Error('H.10 candidate observations fail validation');
  }
  return { version: current.version, manifest, objects };
}

export function deploymentId(detailsUrl) {
  const value = new URL(detailsUrl);
  if (value.origin !== 'https://dash.cloudflare.com') throw new Error('Unexpected Cloudflare dashboard host');
  const match = value.searchParams.get('to')?.match(/\/pages\/view\/market-research-site\/([a-f0-9-]{36})$/);
  if (!match) throw new Error('Cloudflare check did not identify a Pages deployment');
  return match[1];
}

export function gitPublication(worktree, { isolated = false, fetchApi, fetchAsset = fetch } = {}) {
  const run = async (executable, args, env = {}) => {
    const { stdout } = await exec(executable, args, {
      cwd: worktree, windowsHide: true, timeout: 180_000, maxBuffer: 12 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0', ...env }
    });
    return stdout;
  };
  const git = (...args) => run('git', args);
  const gh = (...args) => {
    if (isolated) throw new Error('GitHub is disabled in the local Git fixture');
    return run('gh', args);
  };
  const node = (args, env) => run(process.execPath, args, env);
  const api = fetchApi ?? (async endpoint => JSON.parse(await gh('api', 'repos/' + repository + '/' + endpoint)));
  const showVersion = async ref => JSON.parse(await git('show', ref + ':' + pointer)).version;
  const status = async () => (await git('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'))
    .split('\0').filter(Boolean).map(entry => entry.slice(3));

  async function assertDedicated() {
    const root = await fs.realpath((await git('rev-parse','--show-toplevel')).trim());
    if (root !== await fs.realpath(worktree) || !(await fs.stat(path.join(worktree, '.git'))).isFile() ||
        (await git('rev-parse', '--abbrev-ref', 'HEAD')).trim() !== 'HEAD') {
      throw new Error('Use a dedicated, detached Git worktree for H.10');
    }
    if (!isolated) {
      const url = (await git('remote','get-url','--push','origin')).trim();
      if (!/^(?:https:\/\/github\.com\/|git@github\.com:)snowshagal-bot\/market-research-site(?:\.git)?$/.test(url)) {
        throw new Error('Unexpected H.10 GitHub destination');
      }
      const readUrl = (await git('remote','get-url','origin')).trim();
      if (readUrl !== url) throw new Error('H.10 origin fetch and push URLs differ');
    }
  }

  async function main() {
    await assertDedicated();
    await git('fetch', '--no-tags', 'origin', 'refs/heads/main');
    return (await git('rev-parse', 'FETCH_HEAD')).trim();
  }

  async function seed(base, stage) {
    if ((await status()).length) throw new Error('H.10 worktree contains edits before collection');
    await git('switch', '--detach', base);
    await fs.cp(path.join(worktree, dataRoot), stage, { recursive: true });
    return showVersion(base);
  }

  async function remoteHead(branch) {
    const ref = 'refs/heads/' + branch;
    const remote = (await git('ls-remote', '--heads', 'origin', ref)).trim();
    if (!remote) return null;
    await git('fetch', '--no-tags', 'origin', ref);
    const current = (await git('rev-parse', 'FETCH_HEAD')).trim();
    if (!shaPattern.test(current)) throw new Error('Invalid remote H.10 branch SHA');
    return current;
  }

  async function cleanup(base, candidate) {
    const dirty = await status();
    if (!dirty.length) return;
    if (!base || (await git('rev-parse','HEAD')).trim() !== base) {
      throw new Error('H.10 worktree contains unclaimed edits');
    }
    const generated = [...toolPages, ...listPages];
    const allowed = new Set([pointer, ...candidate.objects.keys(), ...generated, ...generated.map(file => file + '.tmp')]);
    if (dirty.some(file => !allowed.has(file))) throw new Error('Unrelated edits in H.10 worktree');
    const tracked = new Set((await git('ls-tree','-r','--name-only','-z',base)).split('\0'));
    const restore = dirty.filter(file => tracked.has(file));
    if (restore.length) await git('restore','--source',base,'--staged','--worktree','--',...restore);
    for (const file of dirty.filter(file => !tracked.has(file))) {
      const staged = await fs.readFile(path.join(worktree,file)).catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (staged && candidate.objects.has(file) && !staged.equals(candidate.objects.get(file))) {
        throw new Error('Unexpected bytes in untracked H.10 object');
      }
      await git('restore','--staged','--',file).catch(error => {
        if (!String(error.stderr).includes('pathspec')) throw error;
      });
      if (staged) await fs.unlink(path.join(worktree,file));
    }
  }

  async function retainObjects(candidate) {
    for (const [relative, bytes] of candidate.objects) {
      const file = path.join(worktree, relative);
      try {
        await fs.writeFile(file, bytes, { flag: 'wx' });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (!(await fs.readFile(file)).equals(bytes)) throw new Error('Existing H.10 object differs: ' + relative);
      }
    }
    await fs.writeFile(path.join(worktree, pointer), JSON.stringify({ version: candidate.version }) + '\n');
  }

  async function patchScope(ref, tip, candidate) {
    const paths = newline(await git('diff','--name-status','--no-renames',ref,tip,'--'));
    const allowed = new Set([pointer, ...toolPages, ...candidate.objects.keys()]);
    for (const change of paths) {
      const [action, relative] = change.split('\t');
      if (!allowed.has(relative) || (action !== 'A' && !(action === 'M' &&
          (relative === pointer || toolPages.includes(relative))))) {
        throw new Error('H.10 candidate edits a protected file: ' + change);
      }
    }
    if (!paths.some(change => change === 'M\t' + pointer)) {
      throw new Error('H.10 candidate has no new pointer');
    }
  }

  async function build(base, parent, candidate, editingBase) {
    await cleanup(editingBase, candidate);
    await git('switch','--detach',base);
    if (parent) {
      if (await showVersion(parent) !== candidate.version) throw new Error('Unexpected remote H.10 edition');
      const oldBase = (await git('rev-parse',parent + '^1')).trim();
      await patchScope(oldBase,parent,candidate);
      if (oldBase === base) {
        await git('switch','--detach',parent);
        return parent;
      }
    }
    await retainObjects(candidate);
    await node(['scripts/build-asian-currency-pages.mjs']);
    await node(['scripts/build-asian-currency-pages.mjs','--check']);
    const changed = await status();
    if (changed.some(file => ![pointer,...toolPages,...candidate.objects.keys()].includes(file))) {
      throw new Error('H.10 build altered unrelated paths');
    }
    await git('add','--',...changed);
    await git('diff','--cached','--check');
    const tree = (await git('write-tree')).trim();
    await patchScope(base,tree,candidate);
    const date = candidate.manifest.retrievedAt;
    const commit = (await run('git',['commit-tree',tree,'-p',base,...(parent ? ['-p',parent] : []),'-m',
      'Prepare official H.10 edition ' + candidate.manifest.officialDate],{ GIT_AUTHOR_DATE:date,GIT_COMMITTER_DATE:date })).trim();
    await git('switch','--detach',commit);
    if ((await status()).length) throw new Error('H.10 worktree is not clean after the candidate commit');
    return commit;
  }

  async function verify(base, head, candidate) {
    await patchScope(base,head,candidate);
    if ((await git('rev-parse',head + '^1')).trim() !== base || (await status()).length) {
      throw new Error('H.10 verification is not based on the selected main');
    }
    await git('switch','--detach',head);
    await node(['scripts/verify.mjs'], { VERIFY_BASE_REF: base });
  }

  async function getPull(branch) {
    const matches = JSON.parse(await gh('pr','list','--repo',repository,'--head',branch,'--base','main','--state','all',
      '--json','number,url,isDraft,state,headRefOid,headRepositoryOwner,mergeCommit'));
    const own = matches.filter(pr => pr.headRepositoryOwner?.login === repository.split('/')[0]);
    if (own.length > 1) throw new Error('Multiple H.10 pull requests share a publication branch');
    return own[0] ?? null;
  }

  async function createDraft(branch, candidate) {
    await gh('pr','create','--repo',repository,'--base','main','--head',branch,'--draft','--title',
      'H.10 official edition ' + candidate.manifest.officialDate, '--body',
      'Official H.10 edition `' + candidate.version + '`. Last common observation: ' +
      candidate.manifest.last + '. Production review and merge remain manual.');
    return getPull(branch);
  }

  async function checkRuns(head) {
    return (await api('commits/' + head + '/check-runs?per_page=100')).check_runs;
  }

  async function checks(head, pullNumber) {
    const [runs, pages, pull] = await Promise.all([
      api('actions/workflows/verify.yml/runs?head_sha=' + head + '&event=pull_request&per_page=100'),
      checkRuns(head),api('pulls/' + pullNumber)
    ]);
    if (pull.head.sha !== head || pull.base.ref !== 'main' || !pull.draft) return null;
    const gate = runs.workflow_runs.find(run => run.name === 'Verification Gate' &&
      run.head_sha === head && run.head_branch === pull.head.ref && run.event === 'pull_request');
    const preview = pages.find(item => item.name === 'Cloudflare Pages' && item.head_sha === head);
    const success = item => item?.status === 'completed' && item.conclusion === 'success';
    const failure = item => item?.status === 'completed' && item.conclusion !== 'success';
    if (failure(gate) || failure(preview)) throw new Error('H.10 remote Gate or Cloudflare Preview failed');
    if (!success(gate) || !success(preview)) return null;
    const id = deploymentId(preview.details_url);
    return { deployment: id, gate: gate.html_url, origin: 'https://' + id.slice(0,8) + '.market-research-site.pages.dev' };
  }

  async function smoke(result, head, candidate) {
    if ((await status()).length) throw new Error('Unexpected edits before Preview Smoke');
    await git('switch','--detach',head);
    await node(['scripts/smoke-site.mjs','--origin',result.origin,'--mode','preview']);
    const read = async relative => {
      const response = await fetch(result.origin + '/' + relative, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
      if (!response.ok) throw new Error('H.10 Preview returned ' + response.status + ' for ' + relative);
      return response.text();
    };
    const [asset, ...pages] = await Promise.all([read(pointer), ...toolRoutes.map(read)]);
    if (JSON.parse(asset).version !== candidate.version ||
        pages.some(html => !html.includes('data-fx-edition="' + candidate.version + '"'))) {
      throw new Error('H.10 Preview does not serve a coherent edition');
    }
  }

  async function mainWorkflow(workflow, name, head) {
    const query = '?branch=main&event=push&head_sha=' + head + '&per_page=10';
    const result = await api('actions/workflows/' + workflow + '/runs' + query);
    return result.workflow_runs.find(run => run.name === name && run.head_sha === head &&
      run.head_branch === 'main' && run.event === 'push');
  }

  async function productionChecks(head) {
    const [gate, smoke, runs] = await Promise.all([
      mainWorkflow('verify.yml','Verification Gate',head),
      mainWorkflow('deployment-smoke.yml','Deployment Smoke',head),
      checkRuns(head)
    ]);
    const pages = runs.find(run => run.name === 'Cloudflare Pages' && run.head_sha === head &&
      run.app?.slug === 'cloudflare-workers-and-pages');
    const checks = [['main Verification Gate',gate],['Production Deployment Smoke',smoke],['Cloudflare Pages',pages]];
    for (const [name,run] of checks) {
      if (run?.status === 'completed' && run.conclusion !== 'success') {
        throw new Error('H.10 Production ' + name + ' failed for ' + head + ' (' + run.conclusion + ')');
      }
    }
    if (!checks.every(([,run]) => run?.status === 'completed' && run.conclusion === 'success')) return null;
    return { mergeSha:head, deployment:deploymentId(pages.details_url), gate:gate.html_url, smoke:smoke.html_url };
  }

  async function publicAsset(relative) {
    const response = await fetchAsset('https://snowshagal.com/' + relative, {
      signal:AbortSignal.timeout(15_000), redirect:'error', headers:{ 'cache-control':'no-cache' }
    });
    if (!response.ok) throw new Error('H.10 Production returned ' + response.status + ' for ' + relative);
    return response;
  }

  async function publicVersion() {
    const { version } = await (await publicAsset(pointer)).json();
    if (!id.test(version)) throw new Error('Invalid public H.10 pointer');
    return version;
  }

  async function publicManifest(version) {
    const bytes = Buffer.from(await (await publicAsset(versionFile(version))).arrayBuffer());
    if (hash(bytes) !== version) throw new Error('H.10 Production immutable manifest hash differs: ' + version);
    return JSON.parse(bytes);
  }

  async function publicEdition() {
    const version = await publicVersion();
    const pages = await Promise.all(toolRoutes.map(async route => (await publicAsset(route)).text()));
    if (await publicVersion() !== version) throw new Error('H.10 Production pointer changed during acceptance');
    if (pages.some(html => html.match(/<body\b[^>]*\bdata-fx-edition="([a-f0-9]{64})"/i)?.[1] !== version)) {
      throw new Error('H.10 Production initial KO/EN HTML and public pointer disagree');
    }
    return version;
  }

  async function pointerCommit(base, version, after) {
    const range = after ? after + '..' + base : base;
    const commits = newline(await git('log','--first-parent','--format=%H',range,'--',pointer));
    if (!after) return commits[0] ?? null;
    for (const commit of commits) if (await showVersion(commit) === version) return commit;
    return null;
  }

  async function production(head, candidate, base) {
    if (!shaPattern.test(head) || !shaPattern.test(base)) throw new Error('Missing H.10 approval merge or main SHA');
    await git('merge-base','--is-ancestor',head,base);
    if (await showVersion(head) !== candidate.version) throw new Error('Approved main commit does not point to the H.10 candidate');
    const checks = await productionChecks(head);
    if (!checks) return null;

    const active = await publicEdition();
    const original = await publicManifest(candidate.version);
    if (active === candidate.version) return { outcome:'confirmed', ...checks, publicVersion:active };

    const newerHead = await pointerCommit(base,active,head);
    if (!newerHead) throw new Error('H.10 Production pointer is neither the approved edition nor a later edition on main');
    const newer = await publicManifest(active);
    const correction = newer.officialDate === original.officialDate && newer.valuesHash !== original.valuesHash &&
      newer.retrievedAt > original.retrievedAt && newer.correction?.changes?.length > 0;
    if (!(newer.officialDate > original.officialDate || correction)) {
      throw new Error('H.10 Production pointer does not identify a newer official release or correction');
    }
    const newerChecks = await productionChecks(newerHead);
    if (!newerChecks) return null;
    return { outcome:'superseded', ...checks, publicVersion:active, supersededBy:newerChecks };
  }

  return { main, seed, showVersion, remoteHead, cleanup, build, verify, getPull, createDraft, checks, smoke, production, pointerCommit,
    push: (branch, head) => git('push','origin',head + ':refs/heads/' + branch) };
}
