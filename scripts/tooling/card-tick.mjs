#!/usr/bin/env node
// Ticks (or unticks with --undo) exactly one checklist box of an ops card, so the owner follows progress as it happens
// (AGENTS.md "Theo dõi việc"; modelled on PrintWork issue-check.ps1). The box "Owner nghiệm thu" is ticked only with the
// owner's own words: --quote "<his sentence>" posts a comment with the quote and the date.
//   node scripts/tooling/card-tick.mjs <issue number> "<text of the box>" [--undo] [--quote "<owner sentence>"]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { OPS_REPO, PROGRESS_STEPS } from '../docs/agents-rules.mjs';

const ACCEPTANCE = PROGRESS_STEPS.at(-1);

// The body with the one matching box changed. Throws unless exactly one box matches.
export function tickBody(body, item, undo = false) {
  // NFC on both sides: a box typed with combining marks still matches.
  const lines = body.normalize('NFC').split('\n');
  const from = undo ? /^\s*[-*] \[[xX]\] / : /^\s*[-*] \[ \] /;
  const hits = lines.map((l, i) => (from.test(l) && l.includes(item.normalize('NFC')) ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) throw new Error(`card-tick: expected one ${undo ? 'ticked' : 'unticked'} box containing "${item}", found ${hits.length}`);
  lines[hits[0]] = lines[hits[0]].replace(undo ? /\[[xX]\]/ : /\[ \]/, undo ? '[ ]' : '[x]');
  return { body: lines.join('\n'), line: lines[hits[0]].trim() };
}

// tickBody plus the acceptance rule: the result carries the comment to post, or null.
export function tickPlan(body, item, { undo = false, quote = '', date = new Date().toISOString().slice(0, 10) } = {}) {
  const result = tickBody(body, item, undo);
  // Judged on the box that matched, not on the words the caller typed: "nghiệm thu" ticks the same box.
  const acceptance = result.line.includes(ACCEPTANCE);
  if (acceptance && !undo && !quote.trim()) throw new Error(`card-tick: the box "${ACCEPTANCE}" needs --quote "<the owner's sentence>"`);
  return { ...result, comment: acceptance && !undo ? `${ACCEPTANCE}: owner đồng ý ngày ${date}.\n\n${quote.trim().split(/\r?\n/).map((l) => `> ${l}`).join('\n')}` : null };
}

const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { undo: { type: 'boolean' }, quote: { type: 'string' } } });
  const [number, item] = positionals;
  if (!/^\d+$/.test(number ?? '') || !item) throw new Error('usage: card-tick.mjs <issue number> "<text of the box>" [--undo] [--quote "<owner sentence>"]');
  const view = () => JSON.parse(gh(['issue', 'view', number, '-R', OPS_REPO, '--json', 'body,updatedAt']));
  const before = view();
  const result = tickPlan(before.body.replace(/\r\n/g, '\n'), item, values);
  // Narrows the window for a lost update, does not close it: GitHub has no conditional write for an issue body.
  if (view().updatedAt !== before.updatedAt) throw new Error(`card-tick: issue ${number} changed while ticking; run again`);
  const dir = mkdtempSync(join(tmpdir(), 'card-tick-'));
  try {
    const file = join(dir, 'body.md');
    writeFileSync(file, result.body);
    gh(['issue', 'edit', number, '-R', OPS_REPO, '--body-file', file]);
    if (result.comment) {
      writeFileSync(file, result.comment);
      gh(['issue', 'comment', number, '-R', OPS_REPO, '--body-file', file]);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log(`ops#${number}: ${result.line}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
