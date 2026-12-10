#!/usr/bin/env node
// Agent pre-tool guard (AGENTS.md SSoT, owner 2026-11-21): blocks reading secret files and history-destroying Git
// commands before the agent runs them. Best effort only: a script that opens a secret by itself is not seen here;
// the qa:docs secret checks are the gate. Reads the hook payload on stdin and answers in the caller's format:
// Claude Code (tool_name/tool_input: exit 2 with the reason on stderr) or Antigravity (toolCall.args: JSON decision).
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

// The body of a heredoc whose `<<` starts at i: { start, end, after } (start: after the opening line, end: the newline
// before the closing line, after: past the closing line), or null. issue-pr-guard.mjs reads heredocs the same way.
const HEREDOC = /<<-?[ \t]*(['"]?)(\w+)\1[^\n]*\n/y;
export function heredocAt(text, i) {
  if (text[i] !== '<' || text[i + 1] !== '<' || text[i - 1] === '<' || text[i + 2] === '<') return null;
  HEREDOC.lastIndex = i;
  const h = HEREDOC.exec(text);
  if (!h) return null;
  // Same rule as closeKey(): spaces or tabs around the delimiter, a carriage return at the end.
  const close = new RegExp(`\n[ \t]*${h[2]}[ \t]*\r?(?=\n|$)`, 'g');
  close.lastIndex = i + h[0].length - 1;
  const t = close.exec(text);
  return t ? { start: i + h[0].length, end: t.index, after: t.index + t[0].length } : null;
}

// Commands that run the text handed to them: a quoted word after one of these is read as a command line of its own.
const RUNNERS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish', 'pwsh', 'powershell', 'cmd', 'ssh', 'eval', 'sudo', 'doas', 'su', 'env',
  'xargs', 'wsl', 'nohup', 'exec', 'command', 'nice', 'timeout', 'time', 'watch', 'start', 'runas', 'iex', 'invoke-expression', 'source']);
const baseName = (word) => String(word).split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
const isRunner = (word) => RUNNERS.has(baseName(word));
// A runner anywhere in the command line: a heredoc body is then read as commands, wherever the pipe or the sourcing sits
// (cat <<EOF | bash, ( cat <<EOF ... ) | sh, source /dev/stdin <<EOF, . /dev/stdin <<EOF).
const hasRunner = (command) => command.split(/[\s|;&(){}]+/).some(isRunner) || /(^|[\n;&|({][ \t]*)\.[ \t]/.test(command);

// A line as a heredoc closer: without a carriage return at the end and without spaces or tabs around (heredocAt's rule).
function closeKey(line) {
  let end = line.endsWith('\r') ? line.length - 1 : line.length;
  let start = 0;
  while (start < end && (line[start] === ' ' || line[start] === '\t')) start++;
  while (end > start && (line[end - 1] === ' ' || line[end - 1] === '\t')) end--;
  return line.slice(start, end);
}

// Every heredoc of a command line in one pass (security confirm-review of 6995cd86: a search per heredoc grew with the
// square of the length and let a long command outlast the hook's 10 s): closing lines come from an index of the lines,
// and one heredoc per opening line is read (bash stacks more; their bodies are then read as commands). Quotes are not
// known here, so commandSegments only uses the spans it meets outside quotes. Map(index of << -> { start, end, after }).
function heredocSpans(command) {
  const closers = new Map();
  for (let nl = command.indexOf('\n'); nl !== -1; nl = command.indexOf('\n', nl + 1)) {
    const next = command.indexOf('\n', nl + 1);
    const key = closeKey(command.slice(nl + 1, next === -1 ? command.length : next));
    if (!closers.has(key)) closers.set(key, []);
    closers.get(key).push(nl);
  }
  // The first newline index in an ascending list that is at least `min`.
  const firstFrom = (list, min) => {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] < min) lo = mid + 1;
      else hi = mid;
    }
    return list[lo];
  };
  const spans = new Map();
  let from = 0;
  let i = command.indexOf('<<');
  while (i !== -1) {
    const eol = command.indexOf('\n', i);
    if (eol === -1) break;
    if (command[i - 1] === '<' || command[i + 2] === '<') {
      i = command.indexOf('<<', i + 1);
      continue;
    }
    HEREDOC.lastIndex = i;
    const h = HEREDOC.exec(command);
    const start = h ? i + h[0].length : -1;
    const nl = h ? firstFrom(closers.get(h[2]) ?? [], start - 1) : undefined;
    if (nl !== undefined) {
      const next = command.indexOf('\n', nl + 1);
      const after = next === -1 ? command.length : next;
      spans.set(i, { start, end: nl, after });
      from = after;
    }
    i = command.indexOf('<<', Math.max(eol + 1, from));
  }
  return spans;
}

// The shell commands of a command line, each as its words: quotes kept together and removed, a line continuation (\ or
// ` before a line end) joined, a command ending at a line end, ;, &, |, ( or ). A heredoc body is text, not commands,
// unless a shell runner takes it. `=` splits an option from its value (--force-with-lease=x) but not key=value
// (-c user.email=x). One pass, no regex on the text.
const COMMAND_END = new Set(['\n', ';', '|', '&', '(', ')']);
const WORD_BREAK = new Set([' ', '\t', '\r', '<', '>', ',', '=', '`']);
// Heredoc bodies the parser meets are skipped as text; then the runner check runs once on the command without those
// bodies, and a runner anywhere (cat <<EOF | bash, ( ... ) | sh, source) means a second parse that reads every body. A
// runner word inside a body (a commit message saying "time") does not count. Two passes at most, both linear.
function commandSegments(command) {
  const first = parseSegments(command, true);
  if (!first.skipped.length) return first.segments;
  let outside = '';
  let from = 0;
  for (const body of first.skipped) {
    outside += command.slice(from, body.start);
    from = body.after;
  }
  return hasRunner(outside + command.slice(from)) ? parseSegments(command, false).segments : first.segments;
}
function parseSegments(command, skipBodies) {
  const segments = [];
  const skipped = [];
  let words = [];
  let word = '';
  let quote = '';
  let skip = null;
  /** @type {Map<number, { start: number, end: number, after: number }> | null} */
  let heredocs = null;
  // Whether the word starts with -, kept aside: asking the growing string itself on every character is quadratic.
  let option = false;
  const add = (ch) => {
    if (!word) option = ch === '-';
    word += ch;
  };
  const endWord = () => {
    if (word) words.push(word);
    word = '';
  };
  for (let i = 0; i < command.length; i++) {
    if (skip && i === skip.start) {
      i = skip.after - 1;
      skip = null;
      continue;
    }
    const ch = command[i];
    if (quote) {
      if (ch === quote) quote = '';
      else add(ch);
    } else if ((ch === '\\' || ch === '`') && (command[i + 1] === '\n' || (command[i + 1] === '\r' && command[i + 2] === '\n'))) {
      endWord();
      i += command[i + 1] === '\r' ? 2 : 1;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (COMMAND_END.has(ch)) {
      endWord();
      if (words.length) segments.push(words);
      words = [];
    } else if (ch === '=' && !option) {
      add(ch);
    } else if (WORD_BREAK.has(ch)) {
      endWord();
      if (ch === '<' && !skip && skipBodies) {
        heredocs ??= heredocSpans(command);
        const body = heredocs.get(i);
        if (body) {
          skip = body;
          skipped.push(body);
        }
      }
    } else {
      add(ch);
    }
  }
  endWord();
  if (words.length) segments.push(words);
  return { segments, skipped };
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
// Every block or reminder of a hook starts with its code and ends with its row in docs/operations/hooks.md. Defined
// here because this file must run without the modules of ./hooks/; hooks/rules.mjs re-exports it.
export const hookMessage = (code, prefix, advice) => `${prefix}${advice ? `. ${advice}` : ''} (docs/operations/hooks.md#${code}).`;
const ASK = 'Ask the owner if this is really needed';
// The fixed start of every block of this file (tests/tooling/hooks-doc.test.mjs holds each to a row of hooks.md).
export const MESSAGES = {
  long: 'Blocked HK1 guard: the command or path is longer than the guard checks in time',
  secretName: 'Blocked HK1 secret: the command names a secret file',
  shortName: 'Blocked HK1 secret: the command names a file by an 8.3 short name',
  secretFile: 'Blocked HK1 secret: secret files are never read by agents',
  otherSpelling: 'Blocked HK1 secret: an NTFS stream or 8.3 short name can hide a secret file name',
  search: 'Blocked HK1 secret: a search over a home, credential or root folder can print secret files',
  token: 'Blocked HK1 token: the command prints the GitHub token or a stored credential',
  noVerify: 'Blocked HK2 git: --no-verify skips the Git hooks',
  commitNoVerify: 'Blocked HK2 git: commit -n skips the Git hooks',
  hooksPath: 'Blocked HK2 git: changing core.hooksPath turns the Git hooks off',
  configKey: 'Blocked HK2 git: this git config key changes what push, hooks or aliases do',
  configEnv: 'Blocked HK2 git: GIT_CONFIG_*, HOME or XDG_CONFIG_HOME swap the config git reads',
  gitDir: 'Blocked HK2 git: writing a git config file or under .git/hooks changes the Git hooks',
  force: 'Blocked HK2 git: force-push rewrites pushed history',
  mirror: 'Blocked HK2 git: push --mirror overwrites every remote branch',
  resetHard: 'Blocked HK2 git: git reset --hard discards work',
  merge: 'Blocked HK3 merge: only the owner and the Automerge workflow merge PRs',
  autoMerge: 'Blocked HK3 merge: auto-merge merges without the owner gate',
  pushMain: 'Blocked HK3 merge: pushing main skips the PR and the owner gate',
  visibility: 'Blocked HK3 merge: only the owner changes the repository visibility',
  ownerGate: 'Blocked HK3 merge: only Owner gate writes the owner-gate status',
  waiver: 'Blocked HK7 pre-push: only the owner writes the ponytail waiver',
  transcript: 'Blocked HK11 transcript: session transcripts are written by Claude Code only',
  hookError: 'Reminder hook error: a session hook failed and let the call through',
  sourceLookup: 'Reminder HK5 lookup: site or CMS source edited before the lookups',
  hk11Error: 'Blocked HK11 ultracode: the hook could not read the owner\'s latest message',
};

// Shell rules read the words of each shell command (commandSegments): a flag in quotes, glued to ;, && or |, or after a
// line continuation is still the flag; a later command's flag and a commit message are not. Git and gh are read by
// subcommand after their global options. Word comparisons, no regex on the whole command.
export const SHELL_TOOLS = /^(Bash|PowerShell|mcp__terminal__run_in_terminal)$/;
const MESSAGE_OPTION = new Set(['-m', '--message', '-F', '--file']);
const MESSAGE_SUBS = new Set(['commit', 'tag', 'merge', 'notes', 'stash']);
const named = (...names) => (word) => names.includes(baseName(word));
const isGit = named('git');
const isGh = named('gh');
// A long option written short: git accepts any unambiguous prefix (--har for --hard, --forc for --force).
const abbreviates = (word, option, shortest) => word.length >= shortest && option.startsWith(word);
// Global options of git that take the next word (the = of --git-dir=x splits it off too).
const GIT_VALUE = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env', '--super-prefix']);
function gitParts(args, at) {
  const configs = [];
  let dir;
  let i = at + 1;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-c' || args[i] === '--config-env') configs.push(args[i + 1] ?? '');
    else if (/^-c./.test(args[i])) configs.push(args[i].slice(2));
    if (args[i] === '-C') dir = args[i + 1];
    i += GIT_VALUE.has(args[i]) ? 2 : 1;
  }
  return { sub: args[i], rest: args.slice(i + 1), configs: configs.map((c) => c.toLowerCase().split('=')[0]), dir };
}
const HOOKS_PATH = 'core.hookspath';
// Config keys that move hooks, change what a push sends, or hide a command behind another name.
const HIDING_KEY = /^(alias\..+|include\.path|includeif\..+\.path|push\.default|extensions\.worktreeconfig)$/;
const PUSH_KEY = /^remote\..+\.push$/;
const configRule = (key) => (key === HOOKS_PATH ? 'hooksPath' : HIDING_KEY.test(key) ? 'configKey' : PUSH_KEY.test(key) ? 'pushMain' : null);
const CONFIG_READ = new Set(['--get', '--get-all', '--get-regexp', '--get-urlmatch', '--get-color', '--get-colorbool', 'get', '--list', '-l', 'list']);
const CONFIG_WRITE = new Set(['--unset', '--unset-all', '--add', '--replace-all', 'set', 'unset', '--edit', '-e']);
const PUSH_VALUE = new Set(['-o', '--push-option', '--repo', '--receive-pack', '--exec']);
// Commit options whose next word is their value, not a file to commit (evidence.mjs reads the files).
export const COMMIT_VALUE = new Set(['--author', '--date', '-C', '-c', '--reuse-message', '--reedit-message', '--fixup', '--squash', '-t',
  '--template', '--trailer', '--cleanup', '--pathspec-from-file']);

function gitHit(args, at, branch) {
  const { sub, rest, configs, dir } = gitParts(args, at);
  const fromConfig = configs.map(configRule).find(Boolean);
  if (fromConfig) return fromConfig;
  if (sub === 'config') {
    const words = rest.map((w) => w.toLowerCase());
    // Found by the key itself: options with a value (--file x, --type path) come before it.
    const k = words.findIndex(configRule);
    const rule = configRule(words[k] ?? '');
    if (rule && !words.some((w) => CONFIG_READ.has(w)) && (words.some((w) => CONFIG_WRITE.has(w)) || k < words.length - 1)) return rule;
  }
  if (sub === 'credential' || sub === 'credential-manager') return 'token';
  if (sub === 'commit') {
    for (const word of rest) {
      if (!/^-[A-Za-z]+$/.test(word)) continue;
      // Letters after one that takes a value (-m, -F, -C, -c, -t, and the glued -u<mode>, -S<key>) are that value.
      const letters = word.slice(1).split(/[mFCctuS]/)[0];
      if (letters.includes('n')) return 'commitNoVerify';
    }
  }
  if (sub === 'reset' && rest.some((w) => abbreviates(w, '--hard', 4))) return 'resetHard';
  if (sub === 'push' && !rest.some((w) => w === '--dry-run' || w === '-n')) {
    const positional = [];
    let force = false;
    let mirror = false;
    let every = false;
    for (let j = 0; j < rest.length; j++) {
      const word = rest[j];
      if (PUSH_VALUE.has(word)) j++;
      else if (word.startsWith('--')) {
        force ||= abbreviates(word, '--force', 5) || abbreviates(word, '--force-with-lease', 8);
        mirror ||= abbreviates(word, '--mirror', 5);
        every ||= word === '--all' || word === '--branches';
      } else if (/^-[A-Za-z]+$/.test(word)) force ||= word.includes('f');
      else positional.push(word);
    }
    const refspecs = positional.slice(1);
    if (force || refspecs.some((r) => r.startsWith('+'))) return 'force';
    if (mirror) return 'mirror';
    // The destination of a refspec: after its colon, HEAD and @ meaning the current branch; main by its last segment.
    const current = () => branch(dir);
    const target = (r) => {
      const dest = r.split(':').pop();
      return dest === 'HEAD' || dest === '@' ? current() : dest;
    };
    if (every || refspecs.some((r) => r === ':' || r.includes('*') || /^((refs\/)?heads\/)?main$/.test(target(r)))) return 'pushMain';
    if (!refspecs.length && !rest.includes('--tags') && current() === 'main') return 'pushMain';
  }
  return null;
}

// gh <global flags> <area> <action>: -R and --repo take a value.
function ghParts(args, at) {
  const skip = (i) => {
    while (i < args.length && args[i].startsWith('-')) i += args[i] === '-R' || args[i] === '--repo' ? 2 : 1;
    return i;
  };
  const a = skip(at + 1);
  const b = skip(a + 1);
  return { area: args[a], action: args[b], rest: args.slice(b + 1), words: args.slice(a + 1) };
}
function ghHit(args, at) {
  const { area, action, rest, words } = ghParts(args, at);
  if (area === 'auth' && (action === 'token' || action === 'git-credential')) return 'token';
  if (area === 'auth' && action === 'status' && rest.some((w) => /^-[a-z]*t[a-z]*$/i.test(w) || abbreviates(w, '--show-token', 7))) return 'token';
  if (area === 'pr' && action === 'merge') return 'merge';
  if (area === 'repo' && action === 'edit' && rest.includes('--enable-auto-merge')) return 'autoMerge';
  if (area === 'repo' && action === 'edit' && rest.some((w) => w === '--visibility' || w.startsWith('--visibility='))) return 'visibility';
  if (area === 'alias' && action === 'set' && rest.some((w) => /\b(merge|api)\b/.test(w))) return 'merge';
  if (area === 'api') {
    if (words.some((w) => /mergePullRequest|mergeBranch/.test(w))) return 'merge';
    if (words.some((w) => /enablePullRequestAutoMerge/.test(w))) return 'autoMerge';
    // GraphQL mutations that move a branch name it in variables the hook does not follow, so each of them is blocked.
    if (words.some((w) => /\b(updateRefs?|createRef|createCommitOnBranch)\b/.test(w))) return 'pushMain';
    // A GraphQL query from a file cannot be read here.
    if (words[0] === 'graphql' && words.some((w) => w === '--input' || /^[^=]*=@|^@/.test(w))) return 'merge';
    if (words.some((w, i) => /^allow_auto_merge=(true|1)$/i.test(w) || (w === 'allow_auto_merge' && /^(true|1)$/i.test(words[i + 1] ?? '')))) return 'autoMerge';
    // gh takes the last method flag.
    const method = words.map((w, i) => (w === '-X' || w === '--method' ? words[i + 1] : /^-X(.+)$/.exec(w)?.[1])).filter(Boolean).at(-1) ?? '';
    // Fields as key=v, from field flags only (a -t, --jq or -H value is no field): -f key=v, --field key=v, --field=key=v,
    // and a glued -fkey=v, kept whole or cut at its = by the word split.
    const fields = words.flatMap((w, i) => {
      if (/^(-[fF]|--field|--raw-field)$/.test(w)) return [words[i + 1] ?? ''];
      if (/^-[fF][^=]+$/.test(w)) return [`${w.slice(2)}=${words[i + 1] ?? ''}`];
      const glued = /^(?:-[fF]|--(?:raw-)?field=)([^=]+=.*)$/.exec(w);
      return glued ? [glued[1]] : [];
    });
    const field = (re) => fields.some((f) => re.test(f));
    // A body (--input) or a field value (key=@file) from a file cannot be read here.
    const fromFile = words.some((w) => w.startsWith('--input')) || field(/^[^=]*=@/);
    // An explicit method other than GET writes; without one, fields mean a write.
    const writes = method ? method.toUpperCase() !== 'GET' : fromFile || words.some((w) => /^(-[fF]|--field|--raw-field)/.test(w));
    if (!writes) return null;
    // Paths as GitHub reads them: no query or fragment, no scheme and host, percent-decoded.
    const paths = words.map((w) => {
      const p = w.split(/[?#]/)[0].replace(/^https?:\/\/[^/]+/i, '');
      try { return decodeURIComponent(p); } catch { return p; }
    });
    const path = (re) => paths.some((p) => re.test(p));
    // Merging without a PR, or moving main or the default branch another way (design ops#63, "Bảo vệ main" 4): main's ref,
    // a new ref named main, a file written on the default branch, a branch renamed to or from main, a new default branch.
    if (path(/(^|\/)(pulls\/[^/]+\/merge|merges)$/)) return 'merge';
    if (path(/(^|\/)git\/refs\/heads\/main$/) || (path(/(^|\/)git\/refs$/) && (fromFile || field(/^ref=refs\/heads\/main$/)))) return 'pushMain';
    // gh keeps the last value of a repeated field.
    const branch = fields.filter((f) => f.startsWith('branch=')).at(-1) ?? '';
    if (path(/(^|\/)contents\/./) && (fromFile || !/^branch=(?!(refs\/heads\/)?main$)./.test(branch))) return 'pushMain';
    if (path(/(^|\/)branches\/main\/rename$/) || (path(/(^|\/)branches\/[^/]+\/rename$/) && (fromFile || field(/^new_name=main$/)))) return 'pushMain';
    const repoRoot = path(/^\/?repos\/[^/]+\/[^/]+\/?$/);
    if (repoRoot && field(/^default_branch=/)) return 'pushMain';
    if (repoRoot && (fromFile || field(/^(visibility|private)=/))) return 'visibility';
    if (path(/(^|\/)statuses\/[^/]+$/) && (fromFile || field(/^context=owner-gate$/))) return 'ownerGate';
  }
  return null;
}

// Words that set git config through the environment (GIT_CONFIG_COUNT, _KEY_n, _VALUE_n, GIT_CONFIG_PARAMETERS).
// A GIT_CONFIG* variable, HOME or XDG_CONFIG_HOME set for a command or exported (HOME=x git ..., export GIT_CONFIG_GLOBAL=x,
// $env:HOME = x) changes the config git reads. Naming one (grep GIT_CONFIG) is no assignment.
const HOME_SET = /^(HOME|XDG_CONFIG_HOME|GIT_CONFIG\w*)=/i;
const HOME_ENV = /^\$env:(HOME|XDG_CONFIG_HOME|GIT_CONFIG\w*)(=.*)?$/i;
const TOKEN_WORD = /oauth_token|\$\{?(env:)?(GH_TOKEN|GITHUB_TOKEN)\b/i;
// Commands that write files, for the paths only the owner, Git or Claude Code write.
const WRITERS = new Set(['cp', 'mv', 'rm', 'ln', 'tee', 'install', 'rsync', 'chmod', 'dd', 'truncate', 'copy-item', 'move-item', 'remove-item',
  'set-content', 'add-content', 'out-file', 'new-item', 'del', 'copy', 'move', 'ren', 'rename-item', 'cpi', 'mi', 'ri', 'sc', 'ac']);
// Commands that leave their source in place (mv and its kin remove it, so every word of theirs counts).
const COPIERS = new Set(['cp', 'ln', 'install', 'rsync', 'copy-item', 'cpi', 'copy']);
const slashed = (text) => String(text).split('\\').join('/');
/** @type {Array<[RegExp, string]>} */
export const PROTECTED = [
  [/(^|\/)\.git\/(hooks(\/|$)|config(\.worktree)?$)|(^|\/)\.gitconfig$|(^|\/)\.config\/git\/config$/i, 'gitDir'],
  [/(^|\/)\.claude\/projects\/.+\.jsonl$/i, 'transcript'],
  [/(^|\/)\.tmp\/hooks\/ponytail-waiver$/i, 'waiver'],
];
// The protected path a command writes: through a redirect, or as an argument of a writing command.
function protectedWrite(command) {
  const redirects = [...slashed(command).matchAll(/>{1,2}[ \t]*["']?([^\s"';&|]+)/g)].map((m) => m[1]);
  // sed writes only in place (-i, --in-place).
  const writes = (words) => WRITERS.has(baseName(words[0] ?? '')) || (baseName(words[0] ?? '') === 'sed' && words.some((w) => /^(-[A-Za-z]*i|--in-place)/.test(w)));
  // cp, mv and the like write only their destination, the last word that is no option.
  // cp -t <dir> and --target-directory <dir> name the destination before the sources.
  const targets = (words) => {
    if (!COPIERS.has(baseName(words[0]))) return words;
    const t = words.findIndex((w) => w === '-t' || w === '--target-directory');
    return t !== -1 ? [words[t + 1] ?? ''] : words.slice(1).filter((w) => !w.startsWith('-')).slice(-1);
  };
  const written = [...redirects, ...commandSegments(command).filter(writes).flatMap(targets)].map((p) => plainPath(slashed(p)));
  return PROTECTED.find(([re]) => written.some((p) => re.test(p)))?.[1] ?? null;
}

// The words of every command, wrapped ones first (a quoted word with whitespace after a shell runner, up to WRAP_DEPTH
// levels, so each character is read at most WRAP_DEPTH + 1 times). The message of a git subcommand that takes one
// (-m, -F, --file, and a cluster ending in m or F such as -am) is left out; the guard rules (HK1-HK3) and the commit
// gate (HK5) read the same commands.
const WRAP_DEPTH = 3;
function* commandArgs(command, depth = 0) {
  for (const words of commandSegments(String(command ?? ''))) {
    const args = [];
    const git = words.findIndex(isGit);
    const sub = git === -1 ? -1 : words.length - gitParts(words, git).rest.length - 1;
    const takesMessage = MESSAGE_SUBS.has(words[sub]);
    for (let i = 0; i < words.length; i++) {
      if (takesMessage && i > sub && MESSAGE_OPTION.has(words[i])) i++;
      else if (takesMessage && i > sub && /^-[A-Za-z]+[mF]$/.test(words[i])) args.push(words[i++]);
      else args.push(words[i]);
    }
    const runner = args.findIndex(isRunner);
    if (depth < WRAP_DEPTH && runner !== -1) for (const arg of args.slice(runner + 1)) if (/\s/.test(arg)) yield* commandArgs(arg, depth + 1);
    yield args;
  }
}
// The first rule a command breaks, as a MESSAGES key, or null.
function commandRuleHit(command, branch) {
  for (const args of commandArgs(command)) {
    if (args.some((w) => w.length >= 6 && '--no-verify'.startsWith(w))) return 'noVerify';
    if (args.some((w, i) => HOME_SET.test(w) || (HOME_ENV.test(w) && (w.includes('=') || (args[i + 1] ?? '').startsWith('='))))) return 'configEnv';
    if (args.some((w) => TOKEN_WORD.test(w)) || (baseName(args[0] ?? '') === 'printenv' && args.some((w) => /^(GH|GITHUB)_TOKEN$/.test(w)))) return 'token';
    const git = args.findIndex(isGit);
    const gh = args.findIndex(isGh);
    const hit = (git !== -1 && gitHit(args, git, branch)) || (gh !== -1 && ghHit(args, gh));
    if (hit) return hit;
  }
  return protectedWrite(command);
}
// Every git call of a command line as { sub, rest }, for hooks that act on a commit or push.
export const gitInvocations = (command) => [...commandArgs(command)].filter((args) => args.some(isGit))
  .map((args) => gitParts(args, args.findIndex(isGit))).map(({ sub, rest }) => ({ sub, rest }));
const block = (key, advice = ASK) => hookMessage(/HK\d+/.exec(MESSAGES[key])[0], MESSAGES[key], advice);
// Name rules read the command as written and in its plain spellings.
/** @type {Array<[RegExp, string]>} */
const NAME_RULES = [
  [SECRET_WORD, 'secretName'],
  [SHORT_NAME_WORD, 'shortName'],
];

// The repository of a folder, or '' when it is none.
export function gitTop(dir) {
  if (!dir) return '';
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
}
const SCRIPT_CLONE = resolve(fileURLToPath(new URL('../..', import.meta.url)));
// Where the session's project lives: CLAUDE_PROJECT_DIR, else the repository of the payload's working folder, else the
// clone this script sits in (a cloud thread runs user hooks with the variable empty and the working folder /home/user).
export const projectRoot = (payload) => process.env.CLAUDE_PROJECT_DIR || gitTop(payload?.cwd) || SCRIPT_CLONE;
// Where git commands of the payload run: its own repository (a worktree), else the project.
export const workRoot = (payload) => gitTop(payload?.cwd) || projectRoot(payload);

// The current branch of a folder (-C relative to the shell's working folder `cwd`), read only for a push that names no
// refspec or names HEAD.
const currentBranch = (payload) => (dir) => {
  try {
    // The repository is looked up only when a push needs its branch.
    const root = workRoot(payload);
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir ? resolve(payload?.cwd || root, dir) : root, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
};

// MCP servers loaded through a plugin carry the plugin name: mcp__plugin_<plugin>_<server>__<tool>. Plugin names are
// kebab-case, so the first underscore after the prefix ends the plugin name. Anything else stays as it is.
export function normalizeTool(name) {
  const text = String(name ?? '');
  const m = /^mcp__plugin_([^_]+)_([^_].*?)__(.+)$/.exec(text);
  return m ? `mcp__${m[2]}__${m[3]}` : text;
}
const WRITE_TOOLS = /^(Write|Edit|MultiEdit|NotebookEdit|write_file|edit_file)$/;

export function verdict(payload, { branch = /** @type {((dir?: string) => string) | undefined} */ (undefined) } = {}) {
  const input = payload?.tool_input ?? payload?.toolCall?.args ?? {};
  const command = String(input.command || input.CommandLine || '');
  // Antigravity's file tools name the argument `Path`. A Grep glob, and a Glob pattern, name files like a path does.
  const tool = normalizeTool(payload?.tool_name ?? payload?.toolCall?.name ?? '');
  // Any MCP tool that merges; one that turns auto-merge on or off is blocked only when it turns it on.
  if (/^mcp__.*merge/i.test(tool) && (!/auto_?merge/i.test(tool) || input.enabled !== false)) return block(/auto_?merge/i.test(tool) ? 'autoMerge' : 'merge');
  const searchRoots = [input.path, input.Path].filter(Boolean).map(String);
  const paths = [input.file_path, ...searchRoots, input.notebook_path, input.relative_path, input.glob, tool === 'Glob' ? input.pattern : null]
    .filter(Boolean).map(String);
  // Raw lengths first: nothing longer is normalized or matched.
  if (command.length + paths.reduce((sum, p) => sum + p.length, 0) > MAX_INSPECTED) {
    return block('long', `Over ${MAX_INSPECTED} characters: put long content in a file (Write tool) and pass its path`);
  }
  if (WRITE_TOOLS.test(tool)) {
    const file = plainPath(slashed(input.file_path ?? input.notebook_path ?? input.Path ?? ''));
    const hit = PROTECTED.find(([re]) => re.test(file))?.[1] ?? (payload?.transcript_path && file === slashed(payload.transcript_path) ? 'transcript' : null);
    if (hit) return block(hit);
  }
  const commands = command ? [command, normalizeCommand(command)] : [];
  const cwd = String(payload?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  const rule = command ? commandRuleHit(command, branch ?? currentBranch(payload)) : null;
  if (rule) return block(rule);
  const hit = NAME_RULES.find(([re]) => commands.some((text) => re.test(text)));
  if (hit) return block(hit[1]);
  const spellings = paths.flatMap((p) => [p, ...plainPieces(p)]);
  if (spellings.some((p) => SECRET_FILE.test(p))) return block('secretFile');
  if (paths.some((p) => OTHER_SPELLING.test(p))) return block('otherSpelling', `Use the long path. ${ASK}`);
  // A relative Glob pattern starts from the Glob path when one is given.
  const roots = searchRoots.map((p) => searchRoot(p, cwd));
  const patternRoot = tool === 'Glob' && input.pattern ? globRoot(String(input.pattern)) : '';
  if (patternRoot) roots.push(searchRoot(patternRoot, roots[0] ?? cwd));
  if (SEARCH_TOOLS.test(tool) && roots.some((p) => CREDENTIAL_ROOT.test(p))) return block('search', `Search a project folder instead. ${ASK}`);
  return null;
}

// HK13, HK14 (issue-pr-guard.mjs): a bad issue or PR body is caught before the command runs. Loaded on demand so this file runs
// alone; when the module is missing the check is skipped (qa:docs is the last line). A failure here never blocks a command.
export async function bodyVerdict(payload) {
  const input = payload?.tool_input ?? payload?.toolCall?.args ?? {};
  const command = String(input.command || input.CommandLine || '');
  if (!/\b(gh|card\.mjs)\b/.test(command)) return null;
  try {
    const { issuePrVerdict } = await import('./issue-pr-guard.mjs');
    return issuePrVerdict(command, payload?.cwd || process.cwd());
  } catch { return null; }
}

// Session record (HK5, HK8): the guard counts source edits and the independent reviews of a session in
// .tmp/hooks/<session>.json. Lookups are recorded once, by hooks/post-tool.mjs in the evidence record (owner 2026-12-07, Q4
// on ops#58); an edit of site or CMS source before both lookups gets a reminder, logged to .tmp/hooks/reminders.log.
// Site and CMS source (HK5); hooks/rules.mjs reads it from here.
export const SOURCE = /^src\/.+\.(m?js|cjs|ts|tsx|css|html)$/i;
// serena_repl runs code that can write files (TH-04), so it counts as an edit, never as a lookup.
const EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit|mcp__serena__(replace_symbol_body|insert_after_symbol|insert_before_symbol|rename_symbol|safe_delete_symbol|replace_content|replace_in_files|serena_repl))$/;
export const isEditTool = (name) => EDIT_TOOLS.test(normalizeTool(name));
export const REVIEW_ROLES = /code-reviewer|test-engineer|security-auditor|web-performance-auditor|ponytail-review/;
// Tools that change the session record; every other tool (Read, Grep, Bash...) skips the file entirely.
export const RECORDED = (name) => {
  const tool = normalizeTool(name);
  return EDIT_TOOLS.test(tool) || tool === 'Agent';
};

// Where every hook keeps its session files: .tmp/hooks of the project (projectRoot).
export const stateDir = (payload, root = projectRoot(payload)) => join(root, '.tmp', 'hooks');
export const sessionId = (payload) => String(payload?.session_id || 'unknown').replace(/[^\w-]/g, '');
// One line of a .tmp/hooks log; logging never blocks.
export function logLine(payload, name, line) {
  try {
    mkdirSync(stateDir(payload), { recursive: true });
    appendFileSync(join(stateDir(payload), name), `${new Date().toISOString()}\t${payload?.session_id ?? ''}\t${line}\n`);
  } catch { /* the hook goes on */ }
}

// Lookup evidence (HK5, HK10): hooks/post-tool.mjs appends one line { side, ok, error } per finished lookup to
// <session>.evidence.jsonl, so parallel calls never overwrite each other. Folded into { graphify, serena, web, broken }.
export const evidenceFile = (payload) => join(stateDir(payload), `${sessionId(payload)}.evidence.jsonl`);
export function foldEvidence(lines) {
  const state = {};
  for (const { side, ok, error } of lines) {
    if (ok) state[side] = true;
    else state.broken = { ...state.broken, [side]: error };
  }
  return state;
}
export function readEvidence(payload) {
  try {
    return foldEvidence(readFileSync(evidenceFile(payload), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } }));
  } catch { return {}; }
}

// Repository-relative path with forward slashes, or null when the file is outside the repository. A relative path is
// resolved against `cwd` (the hook payload's working directory) first. A file inside a worktree of the checkout
// (.claude/worktrees/<name>/) is read relative to that worktree (ops#34).
export function repoPath(file, root, cwd = root) {
  if (!file) return null;
  const norm = (p) => String(p).replace(/\\/g, '/').replace(/\/$/, '');
  let f = norm(file);
  if (!/^([a-z]:)?\//i.test(f)) f = `${norm(cwd)}/${f.replace(/^\.\//, '')}`;
  const r = norm(root);
  if (!f.toLowerCase().startsWith(`${r.toLowerCase()}/`)) return null;
  return f.slice(r.length + 1).replace(/^\.claude\/worktrees\/[^/]+\//, '');
}

// Updates the session record and returns a reminder for the agent, or null. `state` is the parsed record, `evidence`
// the folded lookups; `exists(dir)` tells whether a repository directory exists (no Graphify or Serena set up there).
export function sessionNote(payload, state, { root, cwd = root, exists, head, evidence = /** @type {{ graphify?: boolean, serena?: boolean }} */ ({}) }) {
  const tool = normalizeTool(payload?.tool_name);
  const input = payload?.tool_input ?? {};
  if (tool === 'Agent' && REVIEW_ROLES.test(String(input.subagent_type ?? ''))) {
    state.reviews = [...new Set([...(state.reviews ?? []), head()])];
    // Edits up to this review are covered; the Stop gate reminds only about edits made after it.
    state.reviewedEdits = state.sourceEdits ?? 0;
  }
  if (!EDIT_TOOLS.test(tool)) return null;
  const file = repoPath(input.file_path ?? input.notebook_path ?? input.relative_path, root, cwd);
  if (!file || !SOURCE.test(file)) return null;
  state.sourceEdits = (state.sourceEdits ?? 0) + 1;
  const missing = [
    !evidence.graphify && exists('graphify-out') && 'Graphify (blast radius)',
    !evidence.serena && exists('.serena') && 'Serena (symbols, references)',
  ].filter(Boolean);
  return missing.length ? hookMessage('HK5', `${MESSAGES.sourceLookup}: ${file}`, `Query ${missing.join(' and ')} before editing it; a commit or push without them is blocked`) : null;
}

function recordSession(payload) {
  if (!RECORDED(String(payload.tool_name))) return null;
  const root = projectRoot(payload);
  const file = join(stateDir(payload), `${sessionId(payload)}.json`);
  let state = {};
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) state = parsed;
  } catch { /* first call of the session, or a record cut short */ }
  const before = JSON.stringify(state);
  const head = () => {
    try { return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 3000 }).trim(); } catch { return 'unknown'; }
  };
  const note = sessionNote(payload, state, { root, cwd: payload.cwd || root, exists: (d) => existsSync(join(root, d)), head, evidence: readEvidence(payload) });
  if (JSON.stringify(state) !== before) {
    // Write a sibling file then rename it, so a parallel call never reads a half-written record.
    mkdirSync(stateDir(payload), { recursive: true });
    const tmp = `${file}.${process.pid}`;
    writeFileSync(tmp, JSON.stringify(state));
    renameSync(tmp, file);
  }
  if (note) logLine(payload, 'reminders.log', `source-lookup\t${note}`);
  return note;
}

// A hook that failed: logged to .tmp/hooks/hook-errors.log (HK6 reports it at the next session start) and returned as a
// reminder; the call goes through (design question 7: HK1-HK4, HK5, HK10, HK12 pass with a warning).
export function hookFailed(code, error, payload) {
  const text = hookMessage(code, MESSAGES.hookError, `${code}: ${String(error?.message ?? error).split('\n')[0]}`);
  logLine(payload, 'hook-errors.log', `${code}\t${text}`);
  return text;
}

// Session hooks that need more than this file: HK4 (Agent), HK11 (Workflow), HK5 and HK10 (git commit, push), HK12
// (memory). Loaded on demand from ./hooks/. Returns { block } or { note }.
export async function sessionVerdict(payload) {
  const tool = normalizeTool(payload?.tool_name);
  if (tool === 'Workflow') {
    try {
      const [{ ownerMessageIn }, { ultracodeVerdict }] = await Promise.all([import('./hooks/transcript.mjs'), import('./hooks/ultracode.mjs')]);
      return { block: ultracodeVerdict(ownerMessageIn(payload.transcript_path)) };
    } catch (error) {
      // HK11 is the one hook that blocks when it fails: CI cannot see a Workflow run (design question 6).
      return { block: hookMessage('HK11', `${MESSAGES.hk11Error} (${String(error?.message ?? error).split('\n')[0]})`, 'Ask the owner to write "dùng ultracode" again, or work without the Workflow tool') };
    }
  }
  if (tool === 'Agent') {
    try {
      const [{ ownerMessageIn }, { subagentVerdict }] = await Promise.all([import('./hooks/transcript.mjs'), import('./hooks/subagent.mjs')]);
      const routes = JSON.parse(readFileSync(new URL('./routes.json', import.meta.url), 'utf8'));
      // No transcript only means no "miễn routing": the call is judged on its own words.
      let owner = '';
      try { owner = ownerMessageIn(payload.transcript_path) ?? ''; } catch { /* no transcript */ }
      const reason = subagentVerdict(payload.tool_input ?? {}, { routes, owner });
      if (!reason && /\bleo:/i.test(String(payload.tool_input?.description ?? ''))) logLine(payload, 'routing.log', `leo\t${payload.tool_input.description}`);
      return { block: reason };
    } catch (error) {
      return { note: hookFailed('HK4', error, payload) };
    }
  }
  if (SHELL_TOOLS.test(tool) && /\bgit\b/.test(String(payload.tool_input?.command ?? ''))) {
    try {
      const { commandGate } = await import('./hooks/evidence.mjs');
      /** @type {string[]} */
      const notes = [];
      const result = commandGate(payload, { readState: () => readEvidence(payload), log: (note) => notes.push(note) });
      for (const note of notes) logLine(payload, 'reminders.log', `lookup-exempt\t${note}`);
      return { block: result?.block ?? null, note: notes.join('\n') || undefined };
    } catch (error) {
      return { note: hookFailed('HK5', error, payload) };
    }
  }
  if (/^(Write|Edit|MultiEdit)$/.test(tool)) {
    try {
      const { memoryVerdict } = await import('./hooks/memory.mjs');
      return { block: memoryVerdict(payload) };
    } catch (error) {
      return { note: hookFailed('HK12', error, payload) };
    }
  }
  return {};
}

// The answer for one payload: { stdout, stderr, exitCode } in the caller's format. `check` is the rule set (tests replace
// it to make it fail).
export async function decide(payload, { check = verdict } = {}) {
  /** @type {{ block?: string | null, note?: string }} */
  let session = {};
  let reason = null;
  // A guard that fails lets the call through with a reminder (docs/operations/hooks.md, Khi hook lỗi).
  try {
    reason = check(payload) ?? await bodyVerdict(payload);
  } catch (error) {
    session = { note: hookFailed('HK1', error, payload) };
  }
  if (!reason && payload?.tool_name) {
    const found = await sessionVerdict(payload);
    session = { block: found.block, note: [session.note, found.note].filter(Boolean).join('\n') || undefined };
    reason = session.block ?? null;
  }
  if (payload?.toolCall) {
    const answer = reason ? { decision: 'deny', reason } : { decision: 'allow', ...(session.note && { reason: session.note }) };
    return { stdout: JSON.stringify(answer), stderr: '', exitCode: 0 };
  }
  if (reason) return { stdout: '', stderr: reason, exitCode: 2 };
  if (!payload?.tool_name) return { stdout: '', stderr: '', exitCode: 0 };
  // Never let the session record break a tool call: any failure here only drops the reminder.
  let note = null;
  try { note = recordSession(payload); } catch { /* the reminder is dropped */ }
  const context = [session.note, note].filter(Boolean).join('\n');
  // No permissionDecision: "allow" would skip the owner's permission prompt; the reminder only adds context.
  const stdout = context ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: context } }) : '';
  return { stdout, stderr: '', exitCode: 0 };
}

// Not a top-level await: the modules of ./hooks/ import this file, so it must finish loading before main() imports them.
async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let payload = null;
  try { payload = JSON.parse(raw || 'null'); } catch { /* unreadable payload: allow */ }
  const { stdout, stderr, exitCode } = await decide(payload);
  if (stdout) process.stdout.write(stdout);
  if (stderr) process.stderr.write(stderr);
  process.exitCode = exitCode;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
