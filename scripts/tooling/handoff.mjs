// Handoff notes (AGENTS.md "Card, label, board", #1668; ported in short from PrintWork's handoff.ps1): one note per branch,
// the short-term memory of a thread, tied to its card, the long-term memory. Notes live in .dev/handoff/ of the main
// checkout, so every worktree of the clone shares them; `save` also keeps one marked comment on the card up to date.
//   node scripts/tooling/handoff.mjs save --done "<what is done>" --next "<next step>" [--blocked "<what blocks>"] [--card <n>]
//   node scripts/tooling/handoff.mjs overview | resume [--card <n>] | status
// Hooks (scripts/tooling/hooks/handoff.mjs, docs/hooks.md HK23) print the overview at session start, save an automatic note
// before a compaction, remind at Stop, and the guard refuses a first heavy-tier edit on a branch without a note.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { CARD_REPO, cardId } from "../docs/agents-rules.mjs";

const MARK = (branch) => `<!-- handoff:${branch} -->`;
const sh = (cmd, args, cwd, timeout = 5000) => execFileSync(cmd, args, { cwd, encoding: "utf8", timeout, stdio: ["ignore", "pipe", "ignore"] }).trim();
const git = (cwd, ...args) => sh("git", args, cwd);
const gh = (cwd, ...args) => sh("gh", args, cwd, 8000);

// The worktree of `dir`, its branch and the notes folder of the clone (null outside a Git checkout or on a detached HEAD).
export function where(dir) {
  try {
    const top = git(dir, "rev-parse", "--show-toplevel");
    const branch = git(top, "rev-parse", "--abbrev-ref", "HEAD");
    const common = git(top, "rev-parse", "--path-format=absolute", "--git-common-dir");
    return branch === "HEAD" ? null : { top, branch, notes: join(dirname(common), ".dev", "handoff") };
  } catch {
    return null;
  }
}

const fileOf = (notes, branch) => join(notes, `${branch.replace(/[^\w.-]/g, "_")}.json`);
export const readNote = (notes, branch) => {
  try { return JSON.parse(readFileSync(fileOf(notes, branch), "utf8")); } catch { return null; }
};
const writeNote = (notes, note) => {
  mkdirSync(notes, { recursive: true });
  writeFileSync(fileOf(notes, note.branch), `${JSON.stringify(note, null, 2)}\n`);
};

// Ticked and total boxes of a card body, as "x/y".
export const progress = (body) => {
  const boxes = String(body ?? "").split(/\r?\n/).filter((l) => /^\s*[-*] \[[ xX]\] /.test(l));
  return `${boxes.filter((l) => /\[[xX]\]/.test(l)).length}/${boxes.length}`;
};

export const commentBody = (note) => [
  MARK(note.branch),
  `Handoff \`${note.branch}\` (${note.saved.slice(0, 16).replace("T", " ")} UTC)`,
  `- Xong: ${note.done}`, ...(note.blocked ? [`- Vướng: ${note.blocked}`] : []), `- Tiếp: ${note.next}`,
].join("\n");

// The Card: line of a commit on the branch (since origin/main, or main in a clone without a remote).
const branchCard = (top) => {
  for (const base of ["origin/main", "main"]) {
    try { return cardId(git(top, "log", "--format=%B", `${base}..HEAD`)); } catch { /* next base */ }
  }
  return null;
};

// The marked comment `save` keeps on the card, as [id, login, body]. Only this account's own comment counts; the filter runs
// here, so no branch name reaches a jq program.
const cardComment = (run, top, card, branch) => {
  const me = run(top, "api", "user", "--jq", ".login");
  return run(top, "api", `repos/${CARD_REPO}/issues/${card}/comments`, "--paginate", "--jq", ".[] | [.id, .user.login, .body] | @json").split("\n").filter(Boolean)
    .map((line) => JSON.parse(line)).find(([, login, text]) => login === me && String(text).startsWith(MARK(branch)));
};

// `posted` is the comment text this machine last put on the card (a note saved offline is not there yet; a note of an older
// version has no `posted`). Any other text on the card was written by another machine.
const posted = (note) => note?.posted ?? (note?.saved ? commentBody(note) : "");
const fromElsewhere = (text, note) => text.replace(/\r\n/g, "\n").trim() !== posted(note).trim();

// save: the note, then the one marked comment on the card (edited, never a second one) and the card's x/y for statusLine.
// `auto` (PreCompact) keeps the agent's text, makes no network call and does not count as a note for the HK23 gate.
export function save(dir, { done = "", next = "", blocked = "", card = "", auto = false } = {}, { run = gh, now = new Date() } = {}) {
  const at = where(dir);
  if (!at) throw new Error("handoff: not on a branch of a Git checkout");
  const old = readNote(at.notes, at.branch) ?? {};
  const note = { ...old, branch: at.branch, card: card || old.card || branchCard(at.top) || "" };
  if (auto) {
    note.auto = now.toISOString();
    note.dirty = git(at.top, "status", "--porcelain").split("\n").filter(Boolean).length;
    writeNote(at.notes, note);
    return { note, said: "auto note saved" };
  }
  if (!done.trim() || !next.trim()) throw new Error('handoff: save needs --done "<what is done>" and --next "<next step>"');
  Object.assign(note, { done: done.trim(), next: next.trim(), blocked: blocked.trim(), saved: now.toISOString() });
  note.posted = posted(old);
  let said = "note saved";
  if (note.card) {
    try {
      const repo = `repos/${CARD_REPO}/issues/${note.card}`;
      note.progress = progress(JSON.parse(run(at.top, "api", repo)).body);
      const [id, , before] = cardComment(run, at.top, note.card, note.branch) ?? [];
      const body = `body=${commentBody(note)}`;
      if (id) run(at.top, "api", "-X", "PATCH", `repos/${CARD_REPO}/issues/comments/${id}`, "-f", body);
      else run(at.top, "api", "-X", "POST", `${repo}/comments`, "-f", body);
      note.posted = commentBody(note);
      said += `, comment on card #${note.card} ${id ? "edited" : "added"}`;
      if (id && fromElsewhere(before, old)) said += `; it replaced the note of another machine:\n${before}`;
    } catch (error) {
      said += `; card #${note.card} not updated (${String(error.message).split("\n")[0]})`;
    }
  }
  writeNote(at.notes, note);
  return { note, said };
}

// One line per thing worth knowing at session start, at most `max` lines: cards in progress with x/y, worktrees with their
// branch, PR and card, saved notes. Notes whose PR merged or whose branch is gone are deleted.
// At most 8 items of a list, so the session-start context stays short.
const few = (items) => `${items.slice(0, 8).join("; ")}${items.length > 8 ? `; +${items.length - 8}` : ""}`;

export function overview(dir, { run = gh, max = 12 } = {}) {
  const at = where(dir);
  if (!at) return "";
  const lines = ["Handoff (node scripts/tooling/handoff.mjs save|resume, docs/hooks.md#HK23):"];
  let prs = null;
  try {
    // REST, not `gh issue` and `gh pr`: a cloud thread cannot call GraphQL. The issues list also holds pull requests.
    const cards = JSON.parse(run(at.top, "api", `repos/${CARD_REPO}/issues?labels=status:in-progress&state=open&per_page=50`, "--jq", "[.[] | {number, title, body, pull_request}]"))
      .filter((issue) => !issue.pull_request);
    if (cards.length) lines.push(`Card đang làm: ${few(cards.map((c) => `#${c.number} ${progress(c.body)} ${c.title.slice(0, 40)}`))}`);
    prs = JSON.parse(run(at.top, "api", `repos/${CARD_REPO}/pulls?state=all&per_page=100`, "--jq", '[.[] | {number, headRefName: .head.ref, state: (if .merged_at then "merged" else .state end)}]'));
  } catch { lines.push("(gh không đọc được: chỉ ghi chú local)"); }
  // GitHub lists the newest PR first: the first one per branch is its current PR.
  const prOf = (branch) => prs?.find((p) => p.headRefName === branch);
  const branches = git(at.top, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("branch refs/heads/")).map((l) => l.slice(18));
  const tree = branches.filter((b) => b !== "main").map((b) => {
    // PR bodies are not listed (they make gh slow at session start): the card comes from the branch's note.
    const pr = prOf(b);
    const card = readNote(at.notes, b)?.card;
    return `${b}${pr ? ` → PR #${pr.number} ${pr.state}` : ""}${card ? ` → card #${card}` : ""}`;
  });
  if (tree.length) lines.push(`Worktree: ${few(tree)}`);
  const notes = existsSync(at.notes) ? readdirSync(at.notes).filter((f) => f.endsWith(".json")) : [];
  for (const file of notes) {
    const note = (() => { try { return JSON.parse(readFileSync(join(at.notes, file), "utf8")); } catch { return null; } })();
    if (!note?.branch) continue;
    let gone = prOf(note.branch)?.state === "merged";
    try { git(at.top, "rev-parse", "--verify", "--quiet", `refs/heads/${note.branch}`); } catch { gone = true; }
    if (gone) {
      rmSync(join(at.notes, file), { force: true });
      continue;
    }
    if (note.next) lines.push(`Ghi chú ${note.branch}${note.card ? ` (#${note.card} ${note.progress ?? ""})` : ""}, ${String(note.saved).slice(5, 16).replace("T", " ")}: tiếp ${note.next.slice(0, 100)}${note.blocked ? `; vướng ${note.blocked.slice(0, 60)}` : ""}`);
  }
  return lines.length > 1 ? lines.slice(0, max).join("\n") : "";
}

// The note of the branch, or the card's comment when another machine (a cloud thread, another PC) wrote it; both when this
// machine also has a note that never reached the card.
export const resume = (dir, { run = gh, card: asked = "" } = {}) => {
  const at = where(dir);
  const note = at && readNote(at.notes, at.branch);
  const card = at && (asked || note?.card || branchCard(at.top));
  let unread = "";
  let other = "";
  if (card) {
    try {
      const comment = cardComment(run, at.top, card, at.branch);
      if (comment && fromElsewhere(comment[2], note)) other = `card #${card}, ${comment[2].slice(MARK(at.branch).length).trim()}`;
    } catch (error) {
      unread = `; card #${card} could not be read (${String(error.message).split("\n")[0]})`;
    }
  }
  if (other && (!note?.saved || posted(note) === commentBody(note))) return other;
  if (!note?.saved) return `handoff: no note for ${at?.branch ?? "this checkout"}${unread || (card ? "" : "; name its card: resume --card <n>")}`;
  return [...(other ? [other, "Ghi chú local chưa lên card:"] : []), `${note.branch}${note.card ? ` card #${note.card} ${note.progress ?? ""}` : ""} (${note.saved})`, `Xong: ${note.done}`,
    ...(note.blocked ? [`Vướng: ${note.blocked}`] : []), `Tiếp: ${note.next}${unread}`].join("\n");
};

// statusLine: `#<card> x/y` of the branch, from the note only (no network).
export const status = (dir) => {
  const at = where(dir);
  const note = at && readNote(at.notes, at.branch);
  return note?.card ? `#${note.card} ${note.progress ?? ""}`.trim() : "";
};

// Uncommitted heavy-tier files of the worktree newer than its note (the Stop reminder), as repo paths.
export function unsavedHeavy(dir, isHeavy) {
  const at = where(dir);
  if (!at) return [];
  const note = readNote(at.notes, at.branch);
  const since = note?.saved ? Date.parse(note.saved) : 0;
  return git(at.top, "-c", "core.quotePath=false", "status", "--porcelain", "--no-renames", "--untracked-files=all").split("\n").filter(Boolean).map((l) => l.slice(3))
    .filter((f) => isHeavy(f)).filter((f) => { try { return statSync(join(at.top, f)).mtimeMs > since; } catch { return true; } });
}

// HK23: the reason to refuse the first edit of a heavy-tier file on a branch with no saved note, or null.
export function gateReason(file, cwd, isHeavy) {
  const path = resolve(cwd, file);
  let top = dirname(path);
  while (!existsSync(join(top, ".git")) && dirname(top) !== top) top = dirname(top);
  const rel = path.slice(top.length + 1).replaceAll("\\", "/");
  // Only this project has the tool; any other checkout passes.
  if (!existsSync(join(top, ".git")) || !existsSync(join(top, "scripts", "tooling", "handoff.mjs")) || !isHeavy(rel)) return null;
  const at = where(top);
  return !at || readNote(at.notes, at.branch)?.saved ? null : `${rel} is heavy tier and branch ${at.branch} has no handoff note`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === "save") {
      const { values } = parseArgs({ args: rest, options: { done: { type: "string" }, next: { type: "string" }, blocked: { type: "string" }, card: { type: "string" } } });
      if (values.card && !/^\d+$/.test(values.card)) throw new Error(`handoff: --card "${values.card}" is not a number`);
      console.log(`handoff: ${save(process.cwd(), values).said}`);
    } else if (command === "resume") {
      const { values } = parseArgs({ args: rest, options: { card: { type: "string" } } });
      if (values.card && !/^\d+$/.test(values.card)) throw new Error(`handoff: --card "${values.card}" is not a number`);
      console.log(resume(process.cwd(), values));
    } else if (command === "overview") console.log(overview(process.cwd()) || "handoff: nothing to show");
    else if (command === "status") console.log(status(process.cwd()));
    else throw new Error("usage: handoff.mjs save --done <text> --next <text> [--blocked <text>] [--card <n>] | overview | resume [--card <n>] | status");
  } catch (error) {
    console.error(String(error.message));
    process.exitCode = 1;
  }
}
