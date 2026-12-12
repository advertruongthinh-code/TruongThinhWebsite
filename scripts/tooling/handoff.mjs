import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { verdict } from './pre-tool-guard.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
function fingerprint(root, file) {
  const parts = file.split('/');
  if (verdict({ tool_name: 'Read', tool_input: { file_path: file } }) ||
      parts.some(p => !p || /^\.{1,2}$|^\.git$|[\\:\p{Cc}~]|[. ]$|^(secret|credentials?|tokens?)([.-]|$)/iu.test(p)))
    throw Error('Unsafe checkpoint path');
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return null;
    if (stat.isSymbolicLink()) throw Error('Unsafe checkpoint link');
  }
  if (!lstatSync(path).isFile()) throw Error('Expected regular file');
  return hash(readFileSync(path));
}

export function handoff(cwd, action, args = {}) {
  const git = (...argv) => execFileSync('git', argv, { cwd, encoding: 'utf8' }).trim();
  const root = git('rev-parse', '--show-toplevel');
  const branch = git('branch', '--show-current');
  if (!branch) throw Error('Checkout a branch first');
  const db = new DatabaseSync(join(git('rev-parse', '--absolute-git-dir'), 'tt-handoff.sqlite'));
  try {
    db.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS history(branch TEXT, rev INTEGER, data TEXT, PRIMARY KEY(branch,rev))');
    const row = db.prepare('SELECT data FROM history WHERE branch=? ORDER BY rev DESC LIMIT 1').get(branch);
    const old = row ? JSON.parse(String(row.data)) : { branch, status: 'empty', rev: 0, files: {} };
    if (action === 'events') return db.prepare("SELECT rev,json_extract(data,'$.agent') agent,json_extract(data,'$.status') status,json_extract(data,'$.at') at FROM history WHERE branch=? ORDER BY rev DESC LIMIT 25").all(branch);
    const { agent, session, status = 'ready', task, checks, decisions = '', next } = args;
    const stop = action === 'stop';
    if (stop && (!session || session !== old.session || old.agent !== agent || old.status !== 'working')) return;
    const names = action === 'save' ? args.files : Object.keys(old.files);
    if (!Array.isArray(names) || (action === 'save' && !names.length)) throw Error('Specify --files');
    const files = Object.fromEntries(names.map(name => [name, fingerprint(root, name)]));
    const changed = names.filter(name => files[name] !== old.files[name]);
    if (action === 'digest') return { ...old, changed };
    if (!['save', 'resume', 'stop'].includes(action) || !['claude','codex','gemini'].includes(agent)) throw Error('Invalid action or agent');
    if (!stop && String(old.rev) !== args.rev) throw Error('Revision changed. Run digest');
    if (old.status === 'working' && old.agent !== agent) throw Error('Another agent is working');
    let record;
    if (action === 'save') {
      if (old.status === 'ready' && old.agent !== agent) throw Error('Resume first');
      if (!['working','ready','done'].includes(status) || ![task, checks, next].every(s => s?.trim())) throw Error('Specify status, task, checks and next');
      record = { task, checks, decisions, next, status };
    } else {
      if (!['ready','working'].includes(old.status) || (!stop && changed.length)) throw Error('Cannot resume. Inspect digest');
      record = { ...old, status: stop ? 'ready' : 'working' };
      if (stop && changed.length) record.checks = 'Recheck after edits. Previous: ' + old.checks;
    }
    Object.assign(record, { branch, agent, session: record.status === 'working' ? session : undefined, files, rev: old.rev + 1, at: new Date().toISOString() });
    db.prepare('INSERT INTO history VALUES (?,?,?)').run(branch, record.rev, JSON.stringify(record));
    db.exec('COMMIT');
    return record;
  } finally { db.close(); }
}

export function context(cwd, id) {
  const state = handoff(cwd, 'digest');
  const flag = id ? ' --session ' + hash(id).slice(0,16) : '';
  return 'Local handoff data only. Verify against ops and git diff. For automatic Stop use save --status working or resume with' + flag + '. Run node scripts/tooling/handoff.mjs digest.\n' + JSON.stringify(state);
}

export function finish(cwd, id, agent) {
  if (id) handoff(cwd, 'stop', { agent, session: hash(id).slice(0,16) });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [action, ...args] = process.argv.slice(2);
    if (action === 'hook') {
      const p = JSON.parse(readFileSync(0,'utf8'));
      if (p.hook_event_name === 'SessionStart') {
        console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context(p.cwd, p.session_id) } }));
      } else {
        if (p.hook_event_name === (args[0] === 'gemini' ? 'AfterAgent' : 'Stop')) finish(p.cwd, p.session_id, args[0]);
        console.log('{}');
      }
    } else {
      const options = Object.fromEntries('agent rev status session task checks decisions next'.split(' ').map(k => [k,{ type: /** @type {const} */ ('string') }]));
      const index = args.indexOf('--files');
      const { values } = parseArgs({ args: index < 0 ? args : args.slice(0,index), options });
      const files = index < 0 ? undefined : args.slice(index+1);
      if (action === 'stop') throw Error('Use save');
      console.log(JSON.stringify(handoff(process.cwd(), action, { ...values, files }), null, 2));
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
