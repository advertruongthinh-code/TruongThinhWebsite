// HK13 and HK14 (AGENTS.md "Theo dõi việc"; docs/operations/hooks.md): checks the body of `gh issue create|edit`,
// `gh pr create|edit` and `card.mjs create` before the command runs. The body checks are the same functions qa:docs runs
// in CI (scripts/docs/agents-rules.mjs); this hook only catches a bad body earlier. It reads commands that run through
// the shell tool; `gh api`, a command nested in `bash -c` or `pwsh -Command` is not seen, and qa:docs is the last line.
import { readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { issueBodyErrors, prBodyErrors, prTitleErrors } from '../docs/issue-pr-rules.mjs';
import { heredocAt } from './pre-tool-guard.mjs';

// A `gh` or `card.mjs` command only counts at a command position, so a commit message that mentions one is not read.
const COMMAND = /(?:^|[\n;&|(])[ \t]*(?:gh[ \t]+(issue|pr)[ \t]+(create|new|edit)|(?:node[ \t]+)?[^\s;&|()]*card\.mjs[ \t]+(create))\b(?=([^\n]*))/g;
// A body file is read before the owner sees a permission prompt: a network path, a device or a huge file is never opened.
const MAX_BODY_BYTES = 1_000_000;
const MAX_COMMAND_CHARS = 20_000;
// Anything that writes a file in the same command: a heredoc, a redirect, Set-Content and the like.
const WRITES = /<<|\b(Set-Content|Add-Content|Out-File|WriteAll(Text|Lines|Bytes)|tee)\b|(^|[^\w>-])>{1,2}[ \t]*[^\s&]/;

// The command with everything inside quotes, comments, heredocs and here-strings replaced by `_` (newlines and the quote
// marks stay), so positions match the original. A heredoc or comment start only counts outside quotes and comments.
const HERESTRING = /@(['"])[ \t]*\r?\n/y;
function maskQuotes(text) {
  let quote = '';
  let comment = false;
  let out = '';
  const blank = (s) => s.replace(/[^\n]/g, '_');
  // By UTF-16 index, so the result keeps the length of the original.
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quote) {
      if (c === quote) { quote = ''; out += c; } else out += c === '\n' ? c : '_';
      continue;
    }
    if (comment) {
      if (c === '\n') comment = false;
      out += c === '\n' ? c : '_';
      continue;
    }
    // A `#` that starts a word (after a space or ; & | ( ) begins a shell comment: it may hold a lone apostrophe.
    if (c === '#' && (i === 0 || /[\s;&|(]/.test(text[i - 1]))) { comment = true; out += '_'; continue; }
    let body = null;
    const heredoc = c === '<' ? heredocAt(text, i) : null;
    if (heredoc) {
      const s = Math.min(heredoc.start, heredoc.end);
      out += text.slice(i, s) + blank(text.slice(s, heredoc.end)) + text.slice(heredoc.end, heredoc.after);
      i = heredoc.after - 1;
      continue;
    } else if (c === '@') {
      HERESTRING.lastIndex = i;
      const h = HERESTRING.exec(text);
      if (h) body = { start: i + h[0].length, end: new RegExp(`\n${h[1]}@`, 'g') };
    }
    if (body) {
      body.end.lastIndex = body.start - 1;
      const t = body.end.exec(text);
      if (t) { out += text.slice(i, Math.min(body.start, t.index)) + blank(text.slice(body.start, t.index)) + t[0]; i = t.index + t[0].length - 1; continue; }
    }
    if (c === '"' || c === "'") quote = c;
    out += c;
  }
  return out;
}

// Quote-aware split of the rest of one command line into words; stops at an unquoted `;`, `&&`, `||` or `|`.
function words(text) {
  const out = [];
  let word = null;
  let quote = '';
  let depth = 0;
  const flush = () => { if (word !== null) out.push(word); word = null; };
  const s = text.replace(/(?:\\|`)\r?\n/g, ' ');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = '';
      else word += c;
    } else if (c === '"' || c === "'") { quote = c; word ??= ''; }
    else if (/\s/.test(c)) flush();
    else if (c === ')' && depth === 0) break;
    else if (depth === 0 && (c === ';' || c === '|' || (c === '&' && s[i + 1] === '&'))) break;
    else {
      // A balanced `$( ... )` or `( ... )` argument stays inside its word.
      if (c === '(') depth += 1;
      if (c === ')') depth -= 1;
      word = (word ?? '') + c;
    }
  }
  flush();
  return out;
}

// Flag values of a word list: `--label a,b -l c` and `--title=x` forms.
function flags(list) {
  const values = new Map();
  const add = (name, value) => values.set(name, [...(values.get(name) ?? []), value]);
  const alias = { '-l': '--label', '-t': '--title', '-b': '--body', '-F': '--body-file', '--add-label': '--label' };
  for (let i = 0; i < list.length; i += 1) {
    const [raw, inline] = list[i].startsWith('--') && list[i].includes('=') ? [list[i].slice(0, list[i].indexOf('=')), list[i].slice(list[i].indexOf('=') + 1)] : [list[i], null];
    const name = alias[raw] ?? raw;
    if (!name.startsWith('-')) continue;
    if (inline !== null) add(name, inline);
    else if (['--label', '--title', '--body', '--body-file', '--type'].includes(name) && i + 1 < list.length) { add(name, list[i + 1]); i += 1; }
    else add(name, true);
  }
  return values;
}

const readable = (file, cwd) => {
  if (/^[\\/]{2}/.test(file)) return null;
  const path = file.replace(/^\/([a-z])\//i, '$1:/');
  const full = isAbsolute(path) ? path : join(cwd, path);
  try {
    const stat = statSync(full);
    return stat.isFile() && stat.size <= MAX_BODY_BYTES ? readFileSync(full, 'utf8') : null;
  } catch { return null; }
};

// The reason to block the command, or null.
export function issuePrVerdict(original, cwd = process.cwd()) {
  // A line continued with `\` or a backtick is one command; a very long command is left to qa:docs.
  // The join keeps every position (spaces of the same length), so the masked text lines up with the original.
  const joined = (text) => text.replace(/[\\`]\r?\n/g, (m) => ' '.repeat(m.length));
  const command = joined(String(original));
  if (command.length > MAX_COMMAND_CHARS) return null;
  // Quoted text is blanked (same length) before the command is looked for: `git commit -m "... (gh pr create) ..."` is no command.
  const masked = joined(maskQuotes(String(original)));
  for (const m of masked.matchAll(COMMAND)) {
    // A `cd` earlier in the same command moves a relative --body-file path out of reach: only that read is skipped.
    const moved = /(?:^|[\n;&|(])[ \t]*(?:cd|chdir|pushd|sl|set-location|push-location)\b/i.test(masked.slice(0, m.index));
    const [, kind = 'issue', verb = 'create'] = m;
    const rest = command.slice(m.index + m[0].length, m.index + m[0].length + m[4].length);
    const create = verb !== 'edit';
    const label = kind === 'pr' ? 'HK14 PR' : 'HK13 issue';
    const f = flags(words(rest));
    const tag = `docs/operations/hooks.md#${kind === 'pr' ? 'HK14' : 'HK13'}`;
    const labels = (f.get('--label') ?? []).filter((v) => typeof v === 'string').flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean);
    if (m[3] && typeof f.get('--type')?.[0] === 'string') labels.push(`type:${f.get('--type')[0]}`);
    const title = f.get('--title')?.[0];
    const errors = [];
    if (kind === 'pr' && typeof title === 'string') errors.push(...prTitleErrors(title));
    const bodyFile = f.get('--body-file')?.[0];
    const inline = f.has('--body');
    const tier = Math.max(0, ...labels.filter((l) => /^tier:\d$/.test(l)).map((l) => Number(l.slice(5))));
    // A small card may be created with an inline body; everything else carries a checked body file.
    const needsFile = kind === 'pr' ? create || inline : create ? tier >= 2 || labels.includes('type:plan') : inline;
    if (needsFile && typeof bodyFile !== 'string') {
      return `Blocked ${label}: the body must come from --body-file written in an earlier, separate command, with the path written out in full; no inline --body (${tag}).`;
    }
    if (typeof bodyFile === 'string' && moved && !isAbsolute(bodyFile.replace(/^\/([a-z])\//i, '$1:/'))) {
      // Not read: the path is relative to a directory this hook cannot see. The labels are still checked.
      if (create && kind === 'issue') errors.push(...issueBodyErrors('', { labels }).filter((e) => e.startsWith('issue labels')));
    } else if (typeof bodyFile === 'string') {
      const body = readable(bodyFile, cwd);
      if (body === null) return `Blocked ${label}: cannot read body file '${bodyFile}'. Use the path as written from the session directory (not a variable, stdin or /tmp) (${tag}).`;
      const before = String(command).slice(0, m.index);
      const name = bodyFile.split(/[\\/]/).pop();
      if (WRITES.test(before) && before.includes(name)) return `Blocked ${label}: write the body file in a separate command, then run this one (${tag}).`;
      errors.push(...(kind === 'pr' ? prBodyErrors(body) : issueBodyErrors(body, { labels: create ? labels : null })));
    } else if (create && kind === 'issue') errors.push(...issueBodyErrors('', { labels }).filter((e) => e.startsWith('issue labels')));
    if (errors.length) return `Blocked ${label}: ${errors.join('; ')} (${tag}).`;
  }
  return null;
}
