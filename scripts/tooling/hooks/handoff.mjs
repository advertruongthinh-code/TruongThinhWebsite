// Hooks of the handoff note (scripts/tooling/handoff.mjs, docs/hooks.md HK23), one entry for every event; never blocks a
// tool. SessionStart: the overview as context. PreCompact: an automatic note (no network). Stop: once per stop, ask the
// agent to save a note when the worktree has uncommitted heavy-tier files newer than its note (Codex: a message only, its
// Stop answer format is untested). No event name: the statusLine, `#<card> x/y` of the branch.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isHeavyFile } from "../../docs/agents-rules.mjs";
import { overview, save, status, unsavedHeavy } from "../handoff.mjs";

export const MESSAGES = {
  stop: "Reminder HK23 handoff: uncommitted heavy-tier files are newer than the handoff note",
};

// The hook's stdout for one payload ('' for nothing). `run` replaces gh in tests.
/** @param {any} payload @param {{ codex?: boolean, run?: (cwd: string, ...args: string[]) => string }} [options] */
export function answer(payload, { codex = false, run } = {}) {
  const dir = payload.cwd || payload.workspace?.current_dir || process.cwd();
  const event = payload.hook_event_name;
  if (event === "SessionStart") {
    const text = overview(dir, run ? { run } : {});
    return text ? JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }) : "";
  }
  if (event === "PreCompact") {
    save(dir, { auto: true });
    return "";
  }
  if (event === "Stop") {
    const files = unsavedHeavy(dir, isHeavyFile);
    if (!files.length) return "";
    const text = `${MESSAGES.stop} (${files.slice(0, 3).join(", ")}${files.length > 3 ? ", ..." : ""}). Run node scripts/tooling/handoff.mjs save --done "<what is done>" --next "<next step>" (docs/hooks.md#HK23).`;
    return JSON.stringify(payload.stop_hook_active || codex ? { systemMessage: text } : { decision: "block", reason: text });
  }
  return event ? "" : status(dir);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const out = answer(JSON.parse(readFileSync(0, "utf8") || "{}"), { codex: process.argv.includes("--provider") && process.argv.includes("codex") });
    if (out) process.stdout.write(`${out}\n`);
  } catch { /* a hook that fails stays silent: the session goes on */ }
}
