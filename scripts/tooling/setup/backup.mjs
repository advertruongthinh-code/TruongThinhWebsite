#!/usr/bin/env node
// Backup for the tool cleanup window (plan_con_lai T22, design 13, plan_notes 12 R1-feas-10). Copies every listed path
// into <main checkout>/.local/backups/TruongThinh-Website-backup-<id>/ (ignored by Git and Graphify), with size and sha256 per file, and leaves out every
// secret, login or token file: the guard's SECRET_FILE, the login and token names below, and files whose first 64 KB
// look like they carry a token. No command line names one. Links (junctions) are recorded, not followed. Runs only from
// the main checkout, so the folder never lands in a worktree. verify and restore read the manifest inside the backup
// folder, which the guard keeps agents from writing; the copy in .tmp/backup/<id>.manifest.json is only for reading.
// They also find a backup made before 2026-12-12 next to the main checkout, and locate every copy from its source
// path, so a backup folder can be moved as a whole (docs/operations/local-layout.md).
//   node scripts/tooling/setup/backup.mjs create --paths <file with one absolute path per line> [--id <id>]
//   node scripts/tooling/setup/backup.mjs verify <id>     sha256 of every backup copy against the manifest
//   node scripts/tooling/setup/backup.mjs restore <id>    check every entry, then copy files back and recreate links
// SETUP_ROOT and SETUP_BACKUP_BASE (the folder that receives the backup) are for tests.
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, rmSync, symlinkSync,
  writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BACKUP_PREFIX, OTHER_SPELLING, SECRET_FILE } from '../pre-tool-guard.mjs';
import { mainCheckout } from './mcp.mjs';
import { inside, realPath } from './paths.mjs';

// Login, token and session files the guard does not block everywhere (it would block src/worker/auth.mjs or any
// hosts.yml), left out by name at any depth, file or folder. .npmrc can carry a registry token.
const LOGIN_NAME = /^(auth\.json|hosts\.yml|\.npmrc|mcp-oauth.*|.*(token|oauth|credential|secret|password|session|cookie).*)$/i;
// Text that looks like a credential: a bearer or Basic authorization, an API key, client secret, AWS secret, token,
// password or secret setting (JSON, YAML, INI), registry auth, a URL with user and password, OpenAI, Stripe, GitHub,
// GitLab, npm, Google, AWS and Slack token shapes, a JWT, a PEM block. Over-matching only
// keeps a file out of the backup (and so out of the cleanup), it never loses one. Every repeat is bounded, so the scan
// is linear in the text.
const TOKEN_TEXT = new RegExp([
  'bearer', 'authorization:\\s{0,20}basic', 'api[_-]?key', 'client_secret', 'aws_secret_access_key', 'token["\']?\\s{0,20}[=:]',
  'password["\']?\\s{0,20}[:=]', 'secret["\']?\\s{0,20}[:=]', '"auth"\\s{0,20}:', ':\\/\\/[^\\s/:@]{1,200}:[^\\s/@]{1,200}@',
  '\\bsk-[A-Za-z0-9_-]{20}', '\\bsk_live_[A-Za-z0-9]{16}', '\\bgh[po]_[A-Za-z0-9]{20}', 'github_pat_', '\\bglpat-[A-Za-z0-9_-]{20}',
  '\\bnpm_[A-Za-z0-9]{36}', '\\bAIza[0-9A-Za-z_-]{35}', '\\bAKIA[0-9A-Z]{16}', '\\bxox[abp]-', 'eyJ[A-Za-z0-9_-]{8,200}\\.eyJ', '-----BEGIN ',
].join('|'), 'i');
const SCAN_BYTES = 1024 * 1024;
const scanBuffer = Buffer.alloc(SCAN_BYTES);
export const leftOutByName = (path) => SECRET_FILE.test(path) || LOGIN_NAME.test(basename(path)) || OTHER_SPELLING.test(path);

// The first 1 MB as single-byte text, and as UTF-16 in both byte orders when it holds zero bytes (Windows PowerShell
// writes UTF-16 with a byte order mark).
export function tokenLike(file) {
  const fd = openSync(file, 'r');
  let bytes;
  try {
    bytes = scanBuffer.subarray(0, readSync(fd, scanBuffer, 0, SCAN_BYTES, 0));
  } finally {
    closeSync(fd);
  }
  const texts = [bytes.toString('latin1')];
  if (bytes.includes(0)) {
    const even = bytes.subarray(0, bytes.length - (bytes.length % 2));
    texts.push(even.toString('utf16le'), Buffer.from(even).swap16().toString('utf16le'));
  }
  return texts.some((text) => TOKEN_TEXT.test(text));
}

const root = resolve(process.env.SETUP_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
const base = resolve(process.env.SETUP_BACKUP_BASE || join(root, '.local', 'backups'));
const destOf = (id) => join(base, `${BACKUP_PREFIX}${id}`);
// Where verify and restore look: the current folder, else the parent of the main checkout, where backups went before.
const foundDest = (id) => [destOf(id), join(dirname(root), `${BACKUP_PREFIX}${id}`)].find((d) => existsSync(join(d, 'manifest.json'))) ?? destOf(id);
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
  const lines = readFileSync(listFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  for (const line of lines) {
    if (OTHER_SPELLING.test(line)) throw new Error(`${line}: names an NTFS stream or an 8.3 short name; list the long path`);
  }
  const roots = lines.map((line) => resolve(line));
  const manifest = { id, createdAt: new Date().toISOString(), roots, files: [], links: [], excluded: [],
    restore: `node scripts/tooling/setup/backup.mjs restore ${id}`, verify: `node scripts/tooling/setup/backup.mjs verify ${id}` };
  const visit = (path) => {
    if (leftOutByName(path)) {
      manifest.excluded.push(path);
      return;
    }
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      manifest.links.push({ source: path, target: readlinkSync(path), type: process.platform === 'win32' ? 'junction' : 'dir' });
    } else if (stat.isDirectory()) {
      for (const entry of readdirSync(path)) visit(join(path, entry));
    } else if (stat.isFile()) {
      if (tokenLike(path)) {
        manifest.excluded.push(path);
        return;
      }
      const backup = mapped(dest, path);
      mkdirSync(dirname(backup), { recursive: true });
      copyFileSync(path, backup);
      const hash = sha256(path);
      if (sha256(backup) !== hash) throw new Error(`copy differs from source: ${path}`);
      manifest.files.push({ source: path, backup, size: stat.size, sha256: hash });
    }
  };
  try {
    for (const line of roots) {
      if (!existsSync(line)) manifest.excluded.push(`${line} (missing)`);
      else visit(line);
    }
    mkdirSync(dest, { recursive: true });
    writeFileSync(join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    mkdirSync(dirname(manifestOf(id)), { recursive: true });
    writeFileSync(manifestOf(id), JSON.stringify(manifest, null, 2) + '\n');
  } catch (error) {
    // No half backup, and none without both manifests: the folder did not exist before this run, so the same id can be
    // used again.
    rmSync(dest, { recursive: true, force: true });
    throw error;
  }
  console.log(`Backup ${id}: ${manifest.files.length} files, ${manifest.links.length} links, ${manifest.excluded.length} left out. Manifest: ${manifestOf(id)}`);
}

const load = (id) => {
  checkId(id);
  return JSON.parse(readFileSync(join(foundDest(id), 'manifest.json'), 'utf8'));
};

// The copy of a source sits where create put it, relative to the folder the backup is in now; the absolute `backup`
// path in the manifest is only a record of where it was made.
const copyOf = (dest, f) => mapped(dest, f.source);

function verify(id) {
  const dest = foundDest(id);
  const bad = load(id).files.filter((f) => !existsSync(copyOf(dest, f)) || sha256(copyOf(dest, f)) !== f.sha256).map((f) => f.source);
  if (bad.length) throw new Error(`sha256 mismatch or missing copy for ${bad.length} file(s): ${bad.slice(0, 20).join(', ')}`);
  console.log(`Backup ${id}: every copy matches its sha256.`);
}

// Every entry is checked before anything is written, so a forged manifest copies nothing: a copy comes from inside the
// backup folder and matches its sha256; a file or link goes back only inside a path the backup was made from, never to a
// name the backup leaves out; a link points only inside those paths.
function restore(id) {
  const manifest = load(id);
  const dest = foundDest(id);
  const roots = manifest.roots ?? [];
  // Inside a backed-up path as written and once every link on the way is resolved: a folder that became a junction
  // since the backup does not carry a write elsewhere. `real` resolves the last part too (a file that is now a link).
  const allowed = (path, real = realPath(path)) => roots.some((r) => inside(path, r) && inside(real, realPath(r))) && !leftOutByName(path);
  const problems = [];
  for (const f of manifest.files) {
    const copy = copyOf(dest, f);
    if (!inside(copy, dest) || !inside(realPath(copy), realPath(dest))) problems.push(`${f.source}: its copy ${copy} is outside ${dest}`);
    else if (!existsSync(copy) || sha256(copy) !== f.sha256) problems.push(`${f.source}: its copy does not match the sha256`);
    if (!allowed(f.source)) problems.push(`${f.source}: outside the backed-up paths or a name the backup leaves out`);
  }
  for (const link of manifest.links) {
    const target = resolve(dirname(link.source), link.target);
    // The link itself is resolved only up to its folder: an existing link is left as it is.
    if (!allowed(link.source, join(realPath(dirname(link.source)), basename(link.source))) || !allowed(target)) problems.push(`link ${link.source} -> ${link.target} leaves the backed-up paths or names a left-out file`);
  }
  if (problems.length) throw new Error(`restore refused, nothing copied:\n  ${problems.slice(0, 20).join('\n  ')}`);
  for (const f of manifest.files) {
    mkdirSync(dirname(f.source), { recursive: true });
    copyFileSync(copyOf(dest, f), f.source);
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
