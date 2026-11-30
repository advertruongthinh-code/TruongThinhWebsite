#!/usr/bin/env node
// Advisor audit (agent-rule-model-routing.md "Advisor", owner 2026-11-30, ops#22): reads a Claude Code transcript and
// tells whether the thread called the advisor as the rule asks. The transcript is the evidence, not a line the agent
// writes. Its format is internal to Claude Code: unknown entries are skipped, and the hooks that use this only remind
// (owner 2026-11-30: "nhắc trước, chặn sau 1 tuần"). `node advisor-audit.mjs <transcript.jsonl>` prints the PR line.
import { pathToFileURL } from 'node:url';

// Code files whose edits by a Sonnet thread need the Opus advisor (routing rows: Motion/UI in src/site, red e2e fixes).
// Content and media under src/site are not Motion/UI. Windows paths are case-insensitive.
export const ADVISOR_ZONE = /(^|\/)(src\/site\/.+\.(m?js|cjs|ts|tsx|css|html)|tests\/.+\.e2e\.[cm]?[jt]s)$/i;
const slash = (p) => String(p ?? '').replace(/\\/g, '/');
export const editedFile = (input = {}) => slash(input.file_path ?? input.notebook_path ?? input.relative_path);

// The owner asks for the advisor in his own words ("gọi advisor", "dùng advisor opus"). Not a request: a negation before
// it ("đừng gọi advisor"), or a question ("sao em lại gọi advisor?", "em có gọi advisor không").
const ASK = /(gọi|dùng|hỏi|call|ask|use)\s+(\S+\s+){0,2}advisor/gi;
const NEGATION = /(đừng|không|ko|chưa|never|don't|do not|no)\s+(\S+\s+)?$/i;
export function asksAdvisor(text) {
  for (const m of String(text).matchAll(ASK)) {
    if (NEGATION.test(text.slice(Math.max(0, m.index - 24), m.index))) continue;
    const sentence = text.slice(m.index).split(/[.!\n]/)[0];
    if (/\?|\b(không|ko)\s*$/i.test(sentence)) continue;
    return true;
  }
  return false;
}

// Text the owner typed: prompts the app marks as human, and messages queued mid-turn. A subagent's brief (no origin),
// app events and task notifications are not the owner.
function ownerText(entry) {
  if (entry.type === 'attachment' && entry.attachment?.type === 'queued_command') return String(entry.attachment.prompt ?? '');
  if (entry.type !== 'user' || entry.isMeta || entry.origin?.kind !== 'human') return '';
  const content = entry.message?.content;
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : '';
}

// `editTools` is the edit-tool pattern of pre-tool-guard.mjs, passed in: importing the guard from here would deadlock
// the guard's own lazy import of this module.
export function advisorAudit(jsonl, editTools) {
  const audit = { model: 'unknown', available: false, advisorModel: null, calls: [], zoneEdits: [], requests: [] };
  for (const line of String(jsonl).split(/\r?\n/)) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (!entry || typeof entry !== 'object') continue;
    if (entry.type === 'attachment' && entry.attachment?.type === 'advisor_tool') {
      audit.available = entry.attachment.available === true;
      audit.advisorModel = entry.attachment.model ?? audit.advisorModel;
    }
    const text = ownerText(entry);
    if (text && !text.trimStart().startsWith('<') && asksAdvisor(text)) audit.requests.push(entry.timestamp ?? '');
    if (entry.type !== 'assistant') continue;
    const model = entry.message?.model;
    if (model && !model.startsWith('<')) audit.model = model;
    for (const block of Array.isArray(entry.message?.content) ? entry.message.content : []) {
      // Each call keeps the model that made it: the owner may switch models mid-session.
      if (block.type === 'server_tool_use' && block.name === 'advisor') audit.calls.push({ id: block.id, at: entry.timestamp, model: audit.model });
      const file = editedFile(block.input);
      if (block.type === 'tool_use' && editTools.test(block.name) && ADVISOR_ZONE.test(file)) audit.zoneEdits.push({ file, at: entry.timestamp });
    }
  }
  return audit;
}

// Calls the agent made on its own: not after an owner request, and by an Opus or Fable thread or to a Fable advisor.
const selfCalls = (audit) => audit.calls.filter((c) => !audit.requests.some((r) => r <= c.at)
  && (/opus|fable/.test(c.model) || /fable/.test(audit.advisorModel ?? '')));

// Reminders for one hook moment. phase "edit": before an edit of `file`; phase "stop": the thread is ending its turn.
// `warned` lists advisor calls already reported, `editWarned` the zone edit already reminded about.
export function advisorNotes(audit, { phase, file, warned = [], editWarned = null }) {
  const sonnet = /sonnet/.test(audit.model);
  const notes = [];
  if (phase === 'edit' && sonnet && audit.available && ADVISOR_ZONE.test(slash(file)) && !audit.calls.length) {
    notes.push('ask the Opus advisor before editing site source or an e2e test (agent-rule-model-routing.md, Motion/UI and red e2e rows)');
  }
  const last = audit.zoneEdits.at(-1)?.at;
  if (phase === 'stop' && sonnet && audit.available && last && last !== editWarned && !audit.calls.some((c) => c.at > last)) {
    notes.push('ask the Opus advisor again after the last edit of site source or an e2e test, before reporting done');
  }
  const own = selfCalls(audit).filter((c) => !warned.includes(c.id));
  if (phase === 'stop' && own.length) {
    const models = [...new Set(own.map((c) => c.model))].join(', ');
    notes.push(`${models} called the ${audit.advisorModel ? `${audit.advisorModel} ` : ''}advisor ${own.length} times without the owner's request; only Sonnet and Haiku threads call the Opus advisor on their own (agent-rule-model-routing.md "Advisor")`);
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
  } else {
    const { EDIT_TOOLS } = await import('./pre-tool-guard.mjs');
    process.stdout.write(`${summaryLine(advisorAudit(readFileSync(file, 'utf8'), EDIT_TOOLS))}\n`);
  }
}
