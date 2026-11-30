import { spawnSync } from 'node:child_process';

export function gitOutput(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0 || result.error) {
    throw new Error(`git ${args.join(' ')} failed: ${result.error?.message || result.stderr?.toString().trim() || result.signal}`);
  }
  return result.stdout;
}

// Additions are valid publication. Disabling rename detection exposes a move
// as a deletion of the original path. Compare layers independently so a
// working-tree revert cannot hide a staged or committed edit.
export function reportSourceDiffArgs(...refs) {
  return ['diff', '--no-renames', '--name-only', '-z', '--diff-filter=MDTUXB', ...refs, '--', 'reports/'];
}

export function modifiedReportSources(baseRef, { cwd }) {
  const layers = [[baseRef, 'HEAD'], ['--cached', 'HEAD'], []];
  return [...new Set(layers.flatMap(refs =>
    gitOutput(cwd, ...reportSourceDiffArgs(...refs)).toString('utf8').split('\0').filter(Boolean)
  ))];
}

// `git diff --check` problems the gate fails on. Report HTML is published exactly as it
// was uploaded, so whitespace inside reports/ is not the
// gate's to judge: a trailing space in a new report used to turn the gate red on every
// such publish with nothing to fix. Conflict markers still fail everywhere, reports too.
// Each problem is a `path:line: message` header followed by the offending `+` lines.
export function diffCheckProblems(output) {
  const problems = [];
  let skipping = false;
  for (const line of String(output || '').split(/\r?\n/)) {
    const header = line.startsWith('+') ? null : line.match(/^(.+?):(\d+): (.+)$/);
    if (header) skipping = header[1].startsWith('reports/') && !/conflict marker/i.test(header[3]);
    if (!skipping && line) problems.push(line);
  }
  return problems.join('\n');
}
