// Hooks of the handoff note (scripts/tooling/handoff.mjs, docs/hooks.md HK23), one entry for every event; never blocks a
// tool and never holds a stop. SessionStart: the overview as context. PreCompact: an automatic note (no network). Stop: a
// message for the owner when the worktree has uncommitted heavy-tier files newer than its note, once per session and
// again at most every 30 minutes. No event name: the statusLine, `#<card> x/y` of the branch.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isHeavyFile } from "../../docs/agents-rules.mjs";
import { overview, save, status, unsavedHeavy, where } from "../handoff.mjs";
import { workRoot } from "../pre-tool-guard.mjs";

const QUIET = 30 * 60e3;

export const MESSAGES = {
  stop: "Reminder HK23 handoff: uncommitted heavy-tier files are newer than the handoff note",
};

// The hook's stdout for one payload ('' for nothing). `run` replaces gh in tests.
/** @param {any} payload @param {{ run?: (cwd: string, ...args: string[]) => string, now?: number }} [options] */
export function answer(payload, { run, now = Date.now() } = {}) {
  // A cloud thread works in /home/user, outside the clone: workRoot then answers the clone this script sits in.
  const dir = workRoot({ cwd: payload.cwd || payload.workspace?.current_dir || process.cwd() });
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
    // When this session was last reminded, kept next to the notes.
    const seen = join(where(dir).notes, ".stop-reminded.json");
    let said = {};
    try { said = JSON.parse(readFileSync(seen, "utf8")); } catch { /* none yet */ }
    const session = String(payload.session_id ?? "");
    if (now - (said[session] ?? -Infinity) < QUIET) return "";
    mkdirSync(join(seen, ".."), { recursive: true });
    writeFileSync(seen, JSON.stringify({ ...Object.fromEntries(Object.entries(said).filter(([, at]) => now - at < 24 * 3600e3)), [session]: now }));
    return JSON.stringify({ systemMessage: `${MESSAGES.stop} (${files.slice(0, 3).join(", ")}${files.length > 3 ? ", ..." : ""}). Run node scripts/tooling/handoff.mjs save --done "<what is done>" --next "<next step>" (docs/hooks.md#HK23).` });
  }
  return event ? "" : status(dir);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const out = answer(JSON.parse(readFileSync(0, "utf8") || "{}"));
    if (out) process.stdout.write(`${out}\n`);
  } catch { /* a hook that fails stays silent: the session goes on */ }
}
