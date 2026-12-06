#!/usr/bin/env node
// Backup for the tool cleanup window (plan_con_lai T22, design 13, plan_notes 12 R1-feas-10). Copies every listed path
// into <parent of the main checkout>/TruongThinh-Website-backup-<id>/, with size and sha256 per file, and never opens a
// secret or login file: the exclusion is the guard's SECRET_FILE plus the login and token names below, so no command
// line names one. Links (junctions) are recorded, not followed. Runs only from the main checkout, so the folder never
// lands next to a worktree. The manifest is also written to .tmp/backup/<id>.manifest.json, because the guard blocks
// every path inside the backup folder; verify and restore take the id, never the folder.
//   node scripts/tooling/setup/backup.mjs create --paths <file with one absolute path per line> [--id <id>]
//   node scripts/tooling/setup/backup.mjs verify <id>     sha256 of every backup copy against the manifest
//   node scripts/tooling/setup/backup.mjs restore <id>    copy every file back to its source path, recreate links
// SETUP_ROOT and SETUP_BACKUP_BASE (the folder that receives the backup) are for tests.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKUP_PREFIX, SECRET_FILE } from '../pre-tool-guard.mjs';
import { mainCheckout } from './mcp.mjs';

// Login and token files the guard does not block everywhere (it would block src/worker/auth.mjs or any hosts.yml), left
// out of a backup by name at any depth, file or folder. .npmrc can carry a registry token.
const LOGIN_NAME = /^(auth\.json|hosts\.yml|\.npmrc|mcp-oauth.*|.*token.*|.*oauth.*)$/i;
export const leftOut = (path) => SECRET_FILE.test(path) || LOGIN_NAME.test(basename(path));

const root = resolve(process.env.SETUP_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
const base = resolve(process.env.SETUP_BACKUP_BASE || dirname(root));
const destOf = (id) => join(base, `${BACKUP_PREFIX}${id}`);
const manifestOf = (id) => join(root, '.tmp', 'backup', `${id}.manifest.json`);
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
// C:\Users\x\.claude -> <dest>/C/Users/x/.claude; /home/u/.claude -> <dest>/home/u/.claude
const mapped = (dest, source) => join(dest, ...resolve(source).replace(/^([A-Za-z]):/, '$1').split(/[\\/]+/).filter(Boolean));

function checkId(id) {
  if (!/^[A-Za-z0-9_-]+$/.test(String(id))) throw new Error(`backup id ${id}: use letters, digits, - and _ only`);
}

function create(listFile, id) {
  checkId(id);
  const repo = mainCheckout(root);
  if (!repo || repo.linked) throw new Error(`run backup.mjs from the main checkout, not ${root}: the backup folder goes next to it`);
  const dest = destOf(id);
  // The guard must cover the folder (it leaves the 2026-11-29 backup readable), or an agent could read the copies.
  if (!SECRET_FILE.test(join(dest, 'manifest.json'))) throw new Error(`backup id ${id}: the guard does not cover ${dest}; pick another --id`);
  if (existsSync(dest)) throw new Error(`backup ${id} already exists; pick another --id`);
  const manifest = { id, createdAt: new Date().toISOString(), files: [], links: [], excluded: [],
    restore: `node scripts/tooling/setup/backup.mjs restore ${id}`, verify: `node scripts/tooling/setup/backup.mjs verify ${id}` };
  const visit = (path) => {
    if (leftOut(path)) {
      manifest.excluded.push(path);
      return;
    }
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      manifest.links.push({ source: path, target: readlinkSync(path), type: process.platform === 'win32' ? 'junction' : 'dir' });
    } else if (stat.isDirectory()) {
      for (const entry of readdirSync(path)) visit(join(path, entry));
    } else if (stat.isFile()) {
      const backup = mapped(dest, path);
      mkdirSync(dirname(backup), { recursive: true });
      copyFileSync(path, backup);
      const hash = sha256(path);
      if (sha256(backup) !== hash) throw new Error(`copy differs from source: ${path}`);
      manifest.files.push({ source: path, backup, size: stat.size, sha256: hash });
    }
  };
  for (const line of readFileSync(listFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
    if (!existsSync(line)) manifest.excluded.push(`${line} (missing)`);
    else visit(resolve(line));
  }
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  mkdirSync(dirname(manifestOf(id)), { recursive: true });
  writeFileSync(manifestOf(id), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Backup ${id}: ${manifest.files.length} files, ${manifest.links.length} links, ${manifest.excluded.length} left out. Manifest: ${manifestOf(id)}`);
}

const load = (id) => {
  checkId(id);
  return JSON.parse(readFileSync(manifestOf(id), 'utf8'));
};

function verify(id) {
  const bad = load(id).files.filter((f) => !existsSync(f.backup) || sha256(f.backup) !== f.sha256).map((f) => f.source);
  if (bad.length) throw new Error(`sha256 mismatch or missing copy for ${bad.length} file(s): ${bad.slice(0, 20).join(', ')}`);
  console.log(`Backup ${id}: every copy matches its sha256.`);
}

function restore(id) {
  const manifest = load(id);
  for (const f of manifest.files) {
    mkdirSync(dirname(f.source), { recursive: true });
    copyFileSync(f.backup, f.source);
  }
  for (const link of manifest.links.filter((l) => !existsSync(l.source))) symlinkSync(link.target, link.source, link.type);
  console.log(`Restored ${manifest.files.length} files and ${manifest.links.length} links from backup ${id}.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : null);
  try {
    if (command === 'create') create(option('--paths'), option('--id') ?? new Date().toISOString().slice(0, 10).replace(/-/g, ''));
    else if (command === 'verify') verify(rest[0]);
    else if (command === 'restore') restore(rest[0]);
    else throw new Error('usage: backup.mjs create --paths <file> [--id <id>] | verify <id> | restore <id>');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
