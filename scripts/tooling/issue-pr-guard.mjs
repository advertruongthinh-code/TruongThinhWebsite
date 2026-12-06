// HK13 and HK14 (AGENTS.md "Theo dõi việc"; docs/operations/hooks.md): checks the body of `gh issue create|edit`,
// `gh pr create|edit` and `card.mjs create` before the command runs. The body checks are the same functions qa:docs runs
// in CI (scripts/docs/agents-rules.mjs); this hook only catches a bad body earlier. It reads commands that run through
// the shell tool; `gh api`, a command nested in `bash -c` or `pwsh -Command` is not seen, and qa:docs is the last line.
import { readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { issueBodyErrors, prBodyErrors, prTitleErrors } from '../docs/issue-pr-rules.mjs';

// A `gh` or `card.mjs` command only counts at a command position, so a commit message that mentions one is not read.
const COMMAND = /(?:^|[\n;&|(])[ \t]*(?:gh[ \t]+(issue|pr)[ \t]+(create|new|edit)|(?:node[ \t]+)?\S*card\.mjs[ \t]+(create))\b([^\n]*(?:(?:\\|`)\n[^\n]*)*)/g;
// Anything that writes a file in the same command: a heredoc, a redirect, Set-Content and the like.
const WRITES = /<<|\b(Set-Content|Add-Content|Out-File|WriteAll(Text|Lines|Bytes)|tee)\b|(^|[^\w>-])>{1,2}[ \t]*[^\s&]/;

// Quote-aware split of the rest of one command line into words; stops at an unquoted `;`, `&&`, `||` or `|`.
function words(text) {
  const out = [];
  let word = null;
  let quote = '';
  const flush = () => { if (word !== null) out.push(word); word = null; };
  const s = text.replace(/(?:\\|`)\r?\n/g, ' ');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = '';
      else word += c;
    } else if (c === '"' || c === "'") { quote = c; word ??= ''; }
    else if (/\s/.test(c)) flush();
    else if (c === ';' || c === '|' || (c === '&' && s[i + 1] === '&')) break;
    else word = (word ?? '') + c;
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
  const path = file.replace(/^\/([a-z])\//i, '$1:/');
  try { return readFileSync(isAbsolute(path) ? path : join(cwd, path), 'utf8'); } catch { return null; }
};

// The reason to block the command, or null.
export function issuePrVerdict(command, cwd = process.cwd()) {
  for (const m of String(command).matchAll(COMMAND)) {
    const [, kind = 'issue', verb = 'create', , rest] = m;
    const create = verb !== 'edit';
    const label = kind === 'pr' ? 'HK14 PR' : 'HK13 issue';
    const f = flags(words(rest));
    const tag = `docs/operations/hooks.md#${kind === 'pr' ? 'HK14' : 'HK13'}`;
    const labels = (f.get('--label') ?? []).filter((v) => typeof v === 'string').flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean);
    if (m[3]) labels.push(`type:${f.get('--type')?.[0]}`);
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
    if (typeof bodyFile === 'string') {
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
