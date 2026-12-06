#!/usr/bin/env node
// Agent pre-tool guard (AGENTS.md SSoT, owner 2026-11-21): blocks reading secret files and history-destroying Git
// commands before the agent runs them. Best effort only: a script that opens a secret by itself is not seen here;
// the qa:docs secret checks are the gate. Reads the hook payload on stdin and answers in the caller's format:
// Claude Code (tool_name/tool_input: exit 2 with the reason on stderr) or Antigravity (toolCall.args: JSON decision).
import { pathToFileURL } from 'node:url';

// Secret file names; scripts/docs/agents-rules.mjs reuses this for the tracked-file check and setup/backup.mjs for the
// files a backup leaves out. .credentials.json (Claude Code), oauth_creds.json (Gemini) and .git-credentials are secret
// wherever they sit; auth.json and hosts.yml only under their own parent folder (.codex/auth.json, gh/hosts.yml, and
// GitHub CLI/hosts.yml, where gh keeps its login on Windows), so src/worker/auth.mjs or a hosts.yml elsewhere stay
// readable. mcp-oauth* and the tool backup folder are secret with every path inside them (design 13, plan_notes 12
// R1-feas-10: in place before the backup of the tool cleanup), except the backup of 2026-11-29, made before this guard,
// that the owner still restores from.
// .netrc, _netrc, .pypirc and ~/.claude.json (with its .backup copies) hold registry or account tokens.
//
// Every regex here runs on agent-controlled text inside a 10 s hook, so each must stay linear: no two quantifiers that
// can match the same characters next to each other, no `[...]+$` on user text. Windows spellings (trailing dots and
// spaces, `.` segments, trailing separators, NTFS streams) are not chased with more regex: normalizePath() rewrites a
// path or command word to its plain spelling in one pass, and every rule runs on the raw and the normalized text.
export const BACKUP_PREFIX = 'TruongThinh-Website-backup-';
export const SECRET_FILE = /(^|[\\/])(\.env(?!\.example$)[^\\/]*|\.dev\.vars[^\\/]*|id_(rsa|ed25519|ecdsa)[^\\/]*|cf-token-admin|[^\\/]+\.(keytab|pem|key|p12|pfx|sqlite3?|db)|\.credentials\.json|oauth_creds\.json|\.git-credentials|[._]netrc|\.pypirc|\.claude\.json[^\\/:]*|\.codex[\\/]auth\.json|(gh|GitHub CLI)[\\/]hosts\.yml)$|(^|[\\/])(mcp-oauth[^\\/]*|TruongThinh-Website-backup-(?!20261129([\\/]|$))[^\\/]*)([\\/]|$)/i;
const SECRET_WORD = /(^|[\s"'=:\\/(])(\.env(?!\.example\b)(\.[\w-]+)*|\.dev\.vars(\.[\w-]+)*|[\w.-]*\.(keytab|pem|p12|pfx)|id_(rsa|ed25519|ecdsa)\w*|cf-token-admin|\.credentials\.json|oauth_creds\.json|\.git-credentials|[._]netrc|\.pypirc|\.claude\.json(\.[\w-]+)*|\.codex[\\/]auth\.json|(gh|GitHub CLI)[\\/]hosts\.yml)(?=$|[\s"';,|&)<>:\\/])|(^|[\s"'=:\\/(])(mcp-oauth[\w.-]*|TruongThinh-Website-backup-(?!20261129(?=$|[\s"';,|&)<>\\/]))[\w.-]*)(?=$|[\s"';,|&)<>\\/:])/i;
// Windows reaches any file by other spellings that the names above cannot see: an NTFS stream (a ':' after the drive
// letter) or an 8.3 short name (CREDEN~1.JSO, CODEX~1). A path in either form is refused whatever it names; scripts
// that read a path list (setup/backup.mjs) refuse it too.
export const OTHER_SPELLING = /^[A-Za-z]:[^:]*:|^(?![A-Za-z]:)[^:]*:|(^|[\\/])[^\\/]*~\d/;
// In a command, a short name is a token with ~N before an extension of up to 3 characters or a path separator, or an
// uppercase name of up to 6 characters with ~N (ENV~1 is .env, GIT-CR~1 is .git-credentials). Git revisions stay
// allowed: HEAD~1 is excepted, branch names and commit ids are lowercase (main~1..main, abc~1:docs/x). A lowercase short
// name with no extension (env~1) is not caught (TOOLING.md). The token class leaves out every character that can start a
// token, so the match is linear in the command length.
// A package range (react@~18.2) is not a short name: the ~ follows @.
const SHORT_NAME_WORD = /(^|[\s"'=:\\/(])(?:[^\s"'=:\\/(<>|]*(?<!@)~\d+(?:\.[A-Za-z0-9]{1,3}(?=$|[\s"';,|&)<>:\\/])|[\\/])|(?!HEAD~)[A-Z0-9_-]{1,6}~\d+(?=$|[\s"';,|&)<>:\\/]))/;
// The hook has 10 s (.claude/settings.json) and a timed-out hook lets the tool run, so a longer command plus paths is
// refused before anything else is read (TOOLING.md).
export const MAX_INSPECTED = 65536;

// The plain spelling Windows opens for one path: separators as /, trailing dots and spaces cut from every segment, `.`
// and empty segments dropped, `..` folded into the segment before it (and dropped at the root of an absolute path). One
// pass with loops, no regex on the text.
export function plainPath(text) {
  const slashed = String(text).split('\\').join('/');
  const code = slashed.charCodeAt(0) | 32;
  const drive = slashed[1] === ':' && code >= 97 && code <= 122 ? slashed.slice(0, 2) : '';
  const rest = slashed.slice(drive.length);
  const absolute = Boolean(drive) || rest.startsWith('/');
  const segments = [];
  for (const part of rest.split('/')) {
    let end = part.length;
    if (part !== '..') while (end > 0 && (part[end - 1] === '.' || part[end - 1] === ' ')) end--;
    if (end === 0) continue;
    if (part !== '..') segments.push(part.slice(0, end));
    else if (segments.length && segments[segments.length - 1] !== '..' && !HOME_MARK.has(segments[segments.length - 1])) segments.pop();
    else if (!absolute || segments.length) segments.push('..');
  }
  return drive + (rest.startsWith('/') ? '/' : '') + segments.join('/');
}
// A `..` never folds a home marker away: ~/.. stays visible to the search-root check.
const HOME_MARK = new Set(['~', '$HOME', '%USERPROFILE%', '$env:USERPROFILE', '${env:USERPROFILE}']);

// A path or command word may hold more than one path around ':' (PowerShell -Path:x, $env:USERPROFILE\x, \\.\C:\x, an
// NTFS stream name::$DATA). Every ':'-separated piece is read as its own path; a drive letter stays with the piece after
// it. Returns the plain spellings, empty ones dropped.
const DRIVE_END = /(^|[\\/])[A-Za-z]$/;
export function plainPieces(text) {
  const parts = String(text).split(':');
  const pieces = [];
  for (let i = 0; i < parts.length; i++) {
    const next = parts[i + 1];
    if (next !== undefined && (next[0] === '\\' || next[0] === '/') && DRIVE_END.test(parts[i])) {
      pieces.push(`${parts[i]}:${next}`);
      i++;
    } else {
      pieces.push(parts[i]);
    }
  }
  return pieces.map(plainPath).filter(Boolean);
}

// The shell commands of a command line, each as its words: quotes kept together and removed, a line continuation (\ or
// ` before a line end) joined, a command ending at a line end, ;, &, |, ( or ). One pass, no regex on the text.
const COMMAND_END = new Set(['\n', ';', '|', '&', '(', ')']);
const WORD_BREAK = new Set([' ', '\t', '\r', '<', '>', ',', '=', '`']);
function commandSegments(command) {
  const segments = [];
  let words = [];
  let word = '';
  let quote = '';
  const endWord = () => {
    if (word) words.push(word);
    word = '';
  };
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = '';
      else word += ch;
    } else if ((ch === '\\' || ch === '`') && (command[i + 1] === '\n' || (command[i + 1] === '\r' && command[i + 2] === '\n'))) {
      endWord();
      i += command[i + 1] === '\r' ? 2 : 1;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (COMMAND_END.has(ch)) {
      endWord();
      if (words.length) segments.push(words);
      words = [];
    } else if (WORD_BREAK.has(ch)) {
      endWord();
    } else {
      word += ch;
    }
  }
  endWord();
  if (words.length) segments.push(words);
  return segments;
}
const commandWords = (command) => commandSegments(command).flat();
// The command again with every word in its plain spellings, quoted when one holds a space.
const normalizeCommand = (command) => commandWords(command).flatMap(plainPieces)
  .map((word) => (/\s/.test(word) ? `"${word}"` : word)).join(' ');

// A Grep or Glob search rooted at a home folder, its credential folders, a drive or system root reads files Read refuses.
// A home marker followed by .. (the folder above home) counts too.
const CREDENTIAL_ROOT = /^(?:(?:~|\$HOME|\$env:USERPROFILE|\$\{env:USERPROFILE\}|%USERPROFILE%|[a-z]:\/Users\/[^/]+|\/home\/[^/]+|\/Users\/[^/]+|\/root)(?:\/(?:\.claude|\.codex|\.gemini|\.ssh|\.aws|\.azure|\.docker|\.kube|\.gnupg|\.config|\.config\/gh|AppData|AppData\/Roaming|AppData\/Roaming\/GitHub CLI)|\/\.\.(?:\/.*)?)?|%APPDATA%(?:\/GitHub CLI)?|[a-z]:\/?|\/|[a-z]:\/Users|\/home|\/Users)$/i;
const SEARCH_TOOLS = /^(Grep|Glob|grep_search|find_by_name)$/;
// A search root as the folder it names: folded through .., and resolved against the working folder when relative.
const ROOTED = /^(?:[a-z]:|\/|~|\$|%)/i;
function searchRoot(text, cwd) {
  const plain = plainPath(text);
  return ROOTED.test(plain) || !cwd ? plain : plainPath(`${cwd}/${plain}`);
}
// The folder a Glob pattern starts from: its segments before the first one with a wildcard, or the drive or file system
// root when the pattern starts there with a wildcard (/**, C:*).
function globRoot(pattern) {
  const plain = plainPath(pattern);
  const segments = plain.split('/');
  const wild = segments.findIndex((segment) => /[*?[{]/.test(segment));
  return (wild === -1 ? segments : segments.slice(0, wild)).join('/') || plain.match(/^(?:[a-z]:)?\/?/i)[0];
}
// Git rules read the words of each shell command (commandSegments): a flag in quotes, glued to ;, && or |, or after a
// line continuation is still the flag; a later command's flag and a commit message are not. Word comparisons, no regex.
const FORCE = new Set(['-f', '--force', '--force-with-lease']);
const MESSAGE_OPTION = new Set(['-m', '--message', '-F', '--file']);
const isGit = (word) => ['git', 'git.exe'].includes(word.split(/[\\/]/).pop().toLowerCase());
// A quoted word that holds whitespace may be a command handed to another shell or runner (bash -c '...', cmd /c "...",
// ssh host '...'): it is read as a command line of its own, up to WRAP_DEPTH levels, so each character is read at most
// WRAP_DEPTH + 1 times.
const WRAP_DEPTH = 3;
function gitRuleHit(segments, depth = 0) {
  for (const words of segments) {
    const args = [];
    for (let i = 0; i < words.length; i++) {
      if (MESSAGE_OPTION.has(words[i])) i++;
      else args.push(words[i]);
    }
    if (depth < WRAP_DEPTH) {
      for (const arg of args) {
        const nested = /\s/.test(arg) ? gitRuleHit(commandSegments(arg), depth + 1) : null;
        if (nested) return nested;
      }
    }
    if (args.includes('--no-verify')) return '--no-verify skips the Git hooks';
    const git = args.findIndex(isGit);
    if (git === -1) continue;
    const flags = args.slice(git + 2);
    if (args[git + 1] === 'push' && flags.some((flag) => FORCE.has(flag))) return 'force-push rewrites pushed history';
    if (args[git + 1] === 'reset' && flags.includes('--hard')) return 'git reset --hard discards work';
  }
  return null;
}
// Name rules read the command as written and in its plain spellings.
const NAME_RULES = [
  [SECRET_WORD, 'the command names a secret file (.env, .dev.vars, keytab, private key, bootstrap token, login file, tool backup)'],
  [SHORT_NAME_WORD, 'the command names a file by an 8.3 short name, which can hide a secret file name'],
];

export function verdict(payload) {
  const input = payload?.tool_input ?? payload?.toolCall?.args ?? {};
  // Codex exec_command sends `cmd` as an argv array or a string.
  const cmd = Array.isArray(input.cmd) ? input.cmd.join(' ') : input.cmd;
  const command = String(input.command || input.CommandLine || cmd || '');
  // Antigravity's file tools name the argument `Path`. A Grep glob, and a Glob pattern, name files like a path does.
  const tool = String(payload?.tool_name ?? payload?.toolCall?.name ?? '');
  const searchRoots = [input.path, input.Path].filter(Boolean).map(String);
  const paths = [input.file_path, ...searchRoots, input.notebook_path, input.relative_path, input.glob, tool === 'Glob' ? input.pattern : null]
    .filter(Boolean).map(String);
  // Raw lengths first: nothing longer is normalized or matched.
  if (command.length + paths.reduce((sum, p) => sum + p.length, 0) > MAX_INSPECTED) {
    return `Blocked: the command or path is longer than ${MAX_INSPECTED} characters, more than the guard checks in time. Put long content in a file (Write tool) and pass its path.`;
  }
  const commands = command ? [command, normalizeCommand(command)] : [];
  const gitHit = command ? gitRuleHit(commandSegments(command)) : null;
  if (gitHit) return `Blocked: ${gitHit}. Ask the owner if this is really needed.`;
  const hit = NAME_RULES.find(([re]) => commands.some((text) => re.test(text)));
  if (hit) return `Blocked: ${hit[1]}. Ask the owner if this is really needed.`;
  const spellings = paths.flatMap((p) => [p, ...plainPieces(p)]);
  if (spellings.some((p) => SECRET_FILE.test(p))) return 'Blocked: secret files are never read by agents. Ask the owner if this is really needed.';
  if (paths.some((p) => OTHER_SPELLING.test(p))) return 'Blocked: an NTFS stream or 8.3 short name can hide a secret file name; use the long path. Ask the owner if this is really needed.';
  const cwd = String(payload?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  // A relative Glob pattern starts from the Glob path when one is given.
  const roots = searchRoots.map((p) => searchRoot(p, cwd));
  const patternRoot = tool === 'Glob' && input.pattern ? globRoot(String(input.pattern)) : '';
  if (patternRoot) roots.push(searchRoot(patternRoot, roots[0] ?? cwd));
  if (SEARCH_TOOLS.test(tool) && roots.some((p) => CREDENTIAL_ROOT.test(p))) {
    return 'Blocked: a search over a home, credential or root folder can print secret files. Search a project folder instead; ask the owner if this is really needed.';
  }
  return null;
}

// HK13, HK14 (issue-pr-guard.mjs): a bad issue or PR body is caught before the command runs. Loaded on demand because
// cloud-setup.sh copies this file alone into the user settings; there the module is missing and the check is skipped
// (qa:docs is the last line). A failure here never blocks a command.
export async function bodyVerdict(payload) {
  const input = payload?.tool_input ?? payload?.toolCall?.args ?? {};
  const command = String(input.command || input.CommandLine || (Array.isArray(input.cmd) ? input.cmd.join(' ') : input.cmd) || '');
  if (!/\b(gh|card\.mjs)\b/.test(command)) return null;
  try {
    const { issuePrVerdict } = await import('./issue-pr-guard.mjs');
    return issuePrVerdict(command, payload?.cwd || process.cwd());
  } catch { return null; }
}

// Session markers (docs/operations/TOOLING.md "Hook phiên", owner 2026-11-30 Mức 4): the guard notes when a session
// queried Graphify and Serena or asked an independent reviewer, in .tmp/hooks/<session>.json. An edit of site or CMS
// source before both lookups gets a reminder. Reminders only warn for now (owner 2026-11-30: nhắc trước, chặn sau 1
// tuần); every reminder is logged to .tmp/hooks/reminders.log so the switch to blocking can be judged on real counts.
const SOURCE = /^src\/.+\.(m?js|cjs|ts|tsx|css|html)$/i;
const EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit|mcp__serena__(replace_symbol_body|insert_after_symbol|insert_before_symbol|rename_symbol|safe_delete_symbol|replace_content|replace_in_files))$/;
export const REVIEW_ROLES = /code-reviewer|test-engineer|security-auditor|web-performance-auditor|ponytail-review/;
// Tools that change the session record; every other tool (Read, Grep, Bash...) skips the file entirely.
export const RECORDED = (tool) => EDIT_TOOLS.test(tool) || tool === 'Agent' || /^mcp__(graphify|serena)__/.test(tool);

// Repository-relative path with forward slashes, or null when the file is outside the repository. A relative path is
// resolved against `cwd` (the hook payload's working directory) first.
export function repoPath(file, root, cwd = root) {
  if (!file) return null;
  const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/$/, '');
  let f = norm(file);
  if (!/^([a-z]:)?\//i.test(f)) f = `${norm(cwd)}/${f.replace(/^\.\//, '')}`;
  const r = norm(root);
  return f.toLowerCase().startsWith(`${r.toLowerCase()}/`) ? f.slice(r.length + 1) : null;
}

// Updates the session record and returns a reminder for the agent, or null. `state` is the parsed record;
// `exists(dir)` tells whether a repository directory exists (Graphify and Serena are exempt where they are not set up).
export function sessionNote(payload, state, { root, cwd = root, exists, head }) {
  const tool = String(payload?.tool_name ?? '');
  const input = payload?.tool_input ?? {};
  if (tool.startsWith('mcp__graphify__')) state.graphify = true;
  else if (tool.startsWith('mcp__serena__') && !EDIT_TOOLS.test(tool)) state.serena = true;
  else if (tool === 'Agent' && REVIEW_ROLES.test(String(input.subagent_type ?? ''))) {
    state.reviews = [...new Set([...(state.reviews ?? []), head()])];
    // Edits up to this review are covered; the Stop gate reminds only about edits made after it.
    state.reviewedEdits = state.sourceEdits ?? 0;
  }
  if (!EDIT_TOOLS.test(tool)) return null;
  const file = repoPath(input.file_path ?? input.notebook_path ?? input.relative_path, root, cwd);
  if (!file || !SOURCE.test(file)) return null;
  state.sourceEdits = (state.sourceEdits ?? 0) + 1;
  const missing = [
    !state.graphify && exists('graphify-out') && 'Graphify (blast radius)',
    !state.serena && exists('.serena') && 'Serena (symbols, references)',
  ].filter(Boolean);
  return missing.length ? `Reminder: ${file} is site or CMS source; query ${missing.join(' and ')} before editing it (TOOLING.md "Hook phiên").` : null;
}

async function recordSession(payload) {
  if (!RECORDED(String(payload.tool_name))) return null;
  const { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, appendFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const root = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
  const dir = join(root, '.tmp', 'hooks');
  const file = join(dir, `${String(payload.session_id || 'unknown').replace(/[^\w-]/g, '')}.json`);
  let state = {};
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) state = parsed;
  } catch { /* first call of the session, or a record cut short */ }
  const before = JSON.stringify(state);
  const { execFileSync } = await import('node:child_process');
  const head = () => {
    try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 3000 }).trim(); } catch { return 'unknown'; }
  };
  const note = sessionNote(payload, state, { root, cwd: payload.cwd || root, exists: (d) => existsSync(join(root, d)), head });
  if (JSON.stringify(state) !== before) {
    // Write a sibling file then rename it, so a parallel call never reads a half-written record.
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}`;
    writeFileSync(tmp, JSON.stringify(state));
    renameSync(tmp, file);
  }
  if (note) appendFileSync(join(dir, 'reminders.log'), `${new Date().toISOString()}\t${payload.session_id ?? ''}\tsource-lookup\t${note}\n`);
  return note;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = null;
  try { payload = JSON.parse(raw || 'null'); } catch { /* unreadable payload: allow */ }
  const reason = verdict(payload) ?? await bodyVerdict(payload);
  if (payload?.toolCall) {
    process.stdout.write(JSON.stringify(reason ? { decision: 'deny', reason } : { decision: 'allow' }));
  } else if (reason) {
    process.stderr.write(reason);
    process.exitCode = 2;
  } else if (payload?.tool_name && !process.argv.includes('--codex')) {
    // Codex (--codex, .codex/hooks.json) runs the guard on Bash only and marks a hook output with unsupported fields
    // as failed, so it gets the block above but no session record or reminder.
    // Never let the session record break a tool call: any failure here only drops the reminder.
    const note = await recordSession(payload).catch(() => null);
    // No permissionDecision: "allow" would skip the owner's permission prompt; the reminder only adds context.
    if (note) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: note } }));
  }
}
