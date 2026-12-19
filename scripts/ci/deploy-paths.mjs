// The files whose change deploys staging (static-release R11) are defined once: on.push.paths of deploy-demo.yml. The batched
// schedule (scripts/tooling/pc-ci/README.md "Ngân sách") and the deploy paths test read that list from here.
//   node scripts/ci/deploy-paths.mjs --since <commit>   prints changed=true|false for <commit>..HEAD, also to $GITHUB_OUTPUT
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { matchesGlob } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEPLOY_WORKFLOW = '.github/workflows/deploy-demo.yml';

// Items of the `paths:` list under on.push, quoted or not.
export function deployPaths(yaml) {
  const push = yaml.match(/^ {2}push:\n((?: {4}.*\n)+)/m)?.[1] ?? '';
  const list = push.match(/^ {4}paths:\n((?: {6}- .*\n)+)/m)?.[1] ?? '';
  const globs = [...list.matchAll(/^ {6}- ["']?([^"'\n]+?)["']?\s*$/gm)].map((m) => m[1]);
  if (!globs.length) throw new Error(`deploy-paths: no on.push.paths list in ${DEPLOY_WORKFLOW}`);
  return globs;
}

export const siteChanged = (files, globs) => files.some((file) => globs.some((glob) => matchesGlob(file, glob)));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const since = process.argv[process.argv.indexOf('--since') + 1];
  if (!/^[0-9a-f]{40}$/.test(since ?? '')) throw new Error('deploy-paths: --since needs a full commit sha');
  const files = execFileSync('git', ['diff', '--name-only', since, 'HEAD'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const line = `changed=${siteChanged(files, deployPaths(readFileSync(DEPLOY_WORKFLOW, 'utf8')))}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
}
