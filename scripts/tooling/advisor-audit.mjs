#!/usr/bin/env node
// Advisor audit (agent-rule-model-routing.md "Advisor", owner 2026-11-30, ops#22): reads a Claude Code transcript and
// tells whether the thread called the advisor as the rule asks. The transcript is the evidence, not a line the agent
// writes. Its format is internal to Claude Code: unknown entries are skipped, and the hooks that use this only remind
// (owner 2026-11-30: nhắc trước, chặn sau 1 tuần). `node advisor-audit.mjs <transcript.jsonl>` prints the PR line.
import { pathToFileURL } from 'node:url';

// Files whose edits by a Sonnet thread need the Opus advisor (routing table: Motion/UI in src/site, red e2e fixes).
export const ADVISOR_ZONE = /(^|\/)(src\/site\/|tests\/.+\.e2e\.[cm]?[jt]s$)/;
const EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit)$/;
// The owner asks for the advisor in his own words ("gọi advisor", "dùng advisor opus"); a question about it is not a request.
const ASKS_ADVISOR = /(gọi|dùng|hỏi|call|ask|use)\s+(\S+\s+){0,2}advisor/i;
const slash = (p) => String(p ?? '').replace(/\\/g, '/');

// Text the owner typed: human prompts and messages queued mid-turn. App events and task notifications start with a tag.
function ownerText(entry) {
  if (entry.type === 'attachment' && entry.attachment?.type === 'queued_command') return String(entry.attachment.prompt ?? '');
  if (entry.type !== 'user' || entry.isMeta || (entry.origin && entry.origin.kind !== 'human')) return '';
  const content = entry.message?.content;
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : '';
}

export function advisorAudit(jsonl) {
  const audit = { model: 'unknown', available: false, calls: [], zoneEdits: [], ownerAsked: false };
  for (const line of String(jsonl).split(/\r?\n/)) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (!entry || typeof entry !== 'object') continue;
    if (entry.type === 'attachment' && entry.attachment?.type === 'advisor_tool') audit.available = entry.attachment.available === true;
    const text = ownerText(entry);
    if (text && !text.trimStart().startsWith('<') && ASKS_ADVISOR.test(text)) audit.ownerAsked = true;
    if (entry.type !== 'assistant') continue;
    const model = entry.message?.model;
    if (model && !model.startsWith('<')) audit.model = model;
    for (const block of Array.isArray(entry.message?.content) ? entry.message.content : []) {
      if (block.type === 'server_tool_use' && block.name === 'advisor') audit.calls.push({ id: block.id, at: entry.timestamp });
      const file = slash(block.input?.file_path ?? block.input?.notebook_path);
      if (block.type === 'tool_use' && EDIT_TOOLS.test(block.name) && ADVISOR_ZONE.test(file)) audit.zoneEdits.push({ file, at: entry.timestamp });
    }
  }
  return audit;
}

// Reminders for one hook moment. phase "edit": before an edit of `file`; phase "stop": the thread is ending its turn.
// `warned` lists advisor calls already reported, so each self-call by an Opus or Fable thread is reported once.
export function advisorNotes(audit, { phase, file, warned = [] }) {
  const sonnet = /sonnet/.test(audit.model);
  const notes = [];
  if (phase === 'edit' && sonnet && audit.available && ADVISOR_ZONE.test(slash(file)) && !audit.calls.length) {
    notes.push('ask the Opus advisor before editing site source or an e2e test (agent-rule-model-routing.md, Motion/UI and red e2e rows)');
  }
  if (phase === 'stop' && sonnet && audit.available && audit.zoneEdits.length) {
    const last = audit.zoneEdits.at(-1).at;
    if (!audit.calls.some((c) => c.at > last)) notes.push('ask the Opus advisor again after the last edit of site source or an e2e test, before reporting done');
  }
  const own = audit.calls.filter((c) => !warned.includes(c.id));
  if (phase === 'stop' && /opus|fable/.test(audit.model) && !audit.ownerAsked && own.length) {
    notes.push(`${audit.model} called the advisor ${own.length} times without the owner's request; only Sonnet and Haiku threads call it on their own (agent-rule-model-routing.md "Advisor")`);
  }
  return notes;
}

export const summaryLine = (audit) => `Advisor: ${audit.calls.length} lần, thread ${audit.model}`;

// The transcript of the thread a hook fired in: a subagent's own file when the payload names one.
export function transcriptOf(payload) {
  if (payload?.agent_transcript_path) return payload.agent_transcript_path;
  const main = payload?.transcript_path;
  if (main && payload?.agent_id) return main.replace(/\.jsonl$/, `/subagents/agent-${payload.agent_id}.jsonl`);
  return main ?? null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readFileSync } = await import('node:fs');
  const file = process.argv[2];
  if (!file) {
    process.stderr.write('usage: node scripts/tooling/advisor-audit.mjs <transcript.jsonl>\n');
    process.exitCode = 1;
  } else process.stdout.write(`${summaryLine(advisorAudit(readFileSync(file, 'utf8')))}\n`);
}
