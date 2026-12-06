// Reading the session transcript (payload transcript_path, JSON lines) for the hooks that depend on what the owner wrote
// (HK4 "miễn routing", HK11 "dùng ultracode") or on what a turn did (HK9). Transcripts run to tens of MB and a hook has
// 10 s, so only the tail is read: first 2 MB, then 16 MB when the tail holds no answer.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';

export const TAILS = [2 * 1024 * 1024, 16 * 1024 * 1024];

// The last `bytes` of the file as parsed records; a first line cut in half is dropped. Throws when the file is unreadable.
export function readTail(file, bytes) {
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buffer = Buffer.alloc(size - start);
    readSync(fd, buffer, 0, buffer.length, start);
    const lines = buffer.toString('utf8').split('\n');
    if (start > 0) lines.shift();
    const records = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try { records.push(JSON.parse(line)); } catch { /* a line still being written */ }
    }
    return { records, whole: start === 0 };
  } finally {
    closeSync(fd);
  }
}

// Runs `pick(records)` on growing tails until it answers (not undefined) or the whole file or the last tail was read.
export function fromTail(file, pick) {
  for (const bytes of TAILS) {
    const { records, whole } = readTail(file, bytes);
    const answer = pick(records);
    if (answer !== undefined || whole) return answer;
  }
  return undefined;
}

export const textOf = (record) => {
  const content = record?.message?.content;
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '';
};
const isToolResult = (record) => Array.isArray(record?.message?.content) && record.message.content.some((b) => b?.type === 'tool_result');
// Harness text that arrives as a user record without an origin: notifications, reminders, CI events, local command output,
// and the summary a compaction writes (it quotes old owner messages, so it never counts).
const HARNESS_TEXT = /^\s*(<[\w-]+>|This session is being continued)/;

// A message the owner typed (design: TH-11; shapes read from transcripts 2026-12-06). The desktop app marks it
// origin.kind "human"; notifications, peers (SendMessage) and synthetic turns carry another origin. A record without an
// origin (CLI) counts only in a transcript that marks no origin at all (`marked`), and only when nothing marks it as
// harness text.
export function isOwnerMessage(record, marked = false) {
  if (record?.type !== 'user' || record.isMeta || record.isSidechain || isToolResult(record)) return false;
  if (record.origin) return record.origin.kind === 'human';
  if (marked || record.promptSource === 'system' || (record.turnOrigin && record.turnOrigin !== 'human')) return false;
  return !HARNESS_TEXT.test(textOf(record));
}
// A slash command the owner typed: his latest message, though it grants nothing.
const isTypedCommand = (record) => record?.type === 'user' && !record.isMeta && (!record.origin || record.origin.kind === 'human')
  && (!record.turnOrigin || record.turnOrigin === 'human') && /^\s*<command-name>/.test(textOf(record));
// Harness reminders the app adds inside the owner's own record are not his words.
const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;

// The text of the owner's latest message ('' for a typed slash command), or null when the records hold none.
export function latestOwnerMessage(records) {
  const marked = records.some((r) => r?.origin);
  for (let i = records.length - 1; i >= 0; i--) {
    if (isOwnerMessage(records[i], marked)) return textOf(records[i]).replace(REMINDER, '');
    if (isTypedCommand(records[i])) return '';
  }
  return null;
}

// The owner's latest message in a transcript file; null when none is found. Throws when the file is unreadable.
export const ownerMessageIn = (file) => fromTail(file, (records) => latestOwnerMessage(records) ?? undefined) ?? null;
