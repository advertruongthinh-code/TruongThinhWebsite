// Handoff notes and their hooks (#1668, docs/hooks.md HK23): save, overview, the heavy-tier edit gate, the Stop reminder and
// the statusLine, in a throwaway Git repository with a fake gh.
import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isHeavyFile } from "../../scripts/docs/agents-rules.mjs";
import { answer } from "../../scripts/tooling/hooks/handoff.mjs";
import { commentBody, gateReason, overview, progress, readNote, resume, save, status } from "../../scripts/tooling/handoff.mjs";
import { gitRepo } from "./git-fixture.mjs";

// A repository of this project's shape on branch claude/x, with a commit naming card #7.
function project(t) {
  const repo = gitRepo(t, "tt-handoff-");
  repo.run("checkout", "-q", "-b", "claude/x");
  repo.commit("scripts/tooling/handoff.mjs", "// stand-in\n", "work\n\nCard: https://github.com/advertruongthinh-code/TruongThinhWebsite/issues/7");
  return repo;
}

// A fake gh: the card body, the marked comment (none at first, then id 55), and every call recorded.
function fakeGh({ cards = [], prs = [] } = {}) {
  const calls = [];
  // Someone else's comment with the same marker is never edited.
  let comments = [JSON.stringify([9, "other", "<!-- handoff:claude/x -->\nnot mine"])];
  const run = (cwd, ...args) => {
    calls.push(args);
    assert.equal(args[0], "api", "REST only: a cloud thread has no GraphQL, so no gh issue or gh pr");
    if (args[1].includes("/issues?")) return JSON.stringify(cards);
    if (args[1].includes("/pulls?")) return JSON.stringify(prs);
    if (args[1] === "user") return "me";
    if (args.includes("--jq")) return comments.join("\n");
    if (args.includes("-X")) { comments = [comments[0], JSON.stringify([55, "me", args.at(-1).slice("body=".length)])]; return "{}"; }
    return JSON.stringify({ body: "- [x] a\n- [ ] b\n- [ ] c" });
  };
  return { run, calls };
}

test("progress counts ticked boxes; the card comment carries the branch marker", () => {
  assert.equal(progress("- [x] a\n* [X] b\n- [ ] c\ntext"), "2/3");
  const body = commentBody({ branch: "claude/x", saved: "2026-12-20T10:00:00.000Z", done: "A", next: "B", blocked: "" });
  assert.match(body, /^<!-- handoff:claude\/x -->\n/);
  assert.match(body, /- Xong: A\n- Tiếp: B$/);
});

test("HK23: a heavy-tier edit waits for a saved note of its branch; an automatic note does not count", (t) => {
  const repo = project(t);
  const gate = (file) => gateReason(file, repo.dir, isHeavyFile);
  assert.match(gate("scripts/ci/x.mjs"), /scripts\/ci\/x\.mjs is heavy tier and branch claude\/x has no handoff note/);
  assert.match(gate("src/worker/auth.ts"), /heavy tier/);
  assert.match(gate(join(repo.dir, ".github", "workflows", "ci.yml")), /heavy tier/);
  assert.equal(gate("src/site/app.js"), null, "not heavy");
  save(repo.dir, { auto: true });
  assert.ok(gate("scripts/ci/x.mjs"), "an automatic note is not a handoff");
  const gh = fakeGh();
  const first = save(repo.dir, { done: "gate written", next: "write tests" }, { run: gh.run });
  assert.equal(first.note.card, "7", "card from the branch's Card: line");
  assert.equal(first.note.progress, "1/3");
  assert.match(first.said, /comment on card #7 added/);
  assert.equal(gate("scripts/ci/x.mjs"), null);
  const again = save(repo.dir, { done: "tests written", next: "docs" }, { run: gh.run });
  assert.match(again.said, /edited/);
  const writes = gh.calls.filter((args) => args.includes("-X"));
  assert.deepEqual(writes.map((args) => args[2]), ["POST", "PATCH"], "one comment, edited the second time");
  assert.match(writes[1].at(-1), /^body=<!-- handoff:claude\/x -->/);
  assert.match(writes[1][3], /issues\/comments\/55$/, "its own comment, not another account's with the same marker");
  assert.ok(!gh.calls.some((args) => args.some((a) => /select|startswith/.test(a))), "no branch name inside a jq program");
  assert.match(resume(repo.dir), /card #7 1\/3[\s\S]*Tiếp: docs/);
  assert.equal(status(repo.dir), "#7 1/3");
  assert.throws(() => save(repo.dir, { done: "x" }, { run: gh.run }), /needs --done/);
});

test("overview: cards in progress, worktrees, notes; a note whose PR merged or whose branch is gone is deleted", (t) => {
  const repo = project(t);
  const gh = fakeGh({ cards: [{ number: 7, title: "Merge an toàn", body: "- [x] a\n- [ ] b" }] });
  save(repo.dir, { done: "a", next: "b step", card: "7" }, { run: gh.run });
  repo.run("checkout", "-q", "-b", "claude/old");
  save(repo.dir, { done: "a", next: "old step" }, { run: gh.run });
  repo.run("checkout", "-q", "-b", "claude/gone");
  save(repo.dir, { done: "a", next: "gone step" }, { run: gh.run });
  repo.run("checkout", "-q", "claude/x");
  repo.run("branch", "-q", "-D", "claude/gone");
  const prs = [{ number: 9, state: "merged", headRefName: "claude/old" }, { number: 8, state: "open", headRefName: "claude/x" }];
  const text = overview(repo.dir, { run: fakeGh({ cards: [{ number: 7, title: "Merge an toàn", body: "- [x] a\n- [ ] b" }, { number: 8, title: "Its PR", body: "", pull_request: {} }], prs }).run });
  assert.doesNotMatch(text, /Its PR/, "the issues list also returns pull requests");
  assert.match(text, /Card đang làm: #7 1\/2 Merge an toàn/);
  assert.match(text, /Worktree: claude\/x → PR #8 open → card #7/);
  assert.match(text, /Ghi chú claude\/x \(#7 1\/3\).*tiếp b step/);
  assert.doesNotMatch(text, /old step|gone step/);
  const notes = join(repo.dir, ".dev", "handoff");
  assert.ok(!existsSync(join(notes, "claude_old.json")) && !existsSync(join(notes, "claude_gone.json")), "merged and gone notes deleted");
  assert.ok(readNote(notes, "claude/x"));
  const offline = overview(repo.dir, { run: () => { throw new Error("gh missing"); } });
  assert.match(offline, /gh không đọc được[\s\S]*Ghi chú claude\/x/);
});

test("resume in a fresh clone prints the note from the card comment of this account", (t) => {
  const repo = project(t);
  const gh = fakeGh();
  assert.match(resume(repo.dir, { run: gh.run }), /^handoff: no note for claude\/x$/, "another account's comment does not count");
  save(repo.dir, { done: "a", next: "b" }, { run: gh.run });
  const notes = join(repo.dir, ".dev", "handoff", "claude_x.json");
  const pc = readFileSync(notes, "utf8");
  rmSync(notes);
  assert.match(resume(repo.dir, { run: gh.run }), /^card #7, Handoff [\s\S]*Xong: a\n- Tiếp: b$/);
  assert.match(save(repo.dir, { done: "c", next: "d" }, { run: gh.run }).said, /it replaced the note of another machine:\n[\s\S]*Tiếp: b$/, "the old text is shown before it is lost");
  assert.doesNotMatch(save(repo.dir, { done: "e", next: "f" }, { run: gh.run }).said, /another machine/);
  // Back on the first machine, whose note is now the older one.
  writeFileSync(notes, pc);
  assert.match(resume(repo.dir, { run: gh.run }), /^card #7, [\s\S]*Tiếp: f$/);
  assert.match(save(repo.dir, { done: "g", next: "h" }, { run: gh.run }).said, /another machine:[\s\S]*Tiếp: f$/);
  const offline = { run: () => { throw new Error("offline"); } };
  // A note saved while the card could not be reached is newer than this machine's own comment.
  save(repo.dir, { done: "i", next: "k" }, offline);
  assert.match(resume(repo.dir, { run: gh.run }), /^claude\/x card #7 [\s\S]*Tiếp: k$/);
  assert.doesNotMatch(save(repo.dir, { done: "g", next: "h" }, { run: gh.run }).said, /another machine/);
  // Another machine wrote to the card, then this one saved offline: both are shown.
  gh.run("", "api", "x", "-X", "PATCH", "-f", "body=<!-- handoff:claude/x -->\ncloud note");
  save(repo.dir, { done: "l", next: "m" }, offline);
  assert.match(resume(repo.dir, { run: gh.run }), /^card #7, cloud note\nGhi chú local chưa lên card:\n[\s\S]*Tiếp: m$/);
  assert.match(resume(repo.dir, offline), /Tiếp: m; card #7 could not be read \(offline\)$/);
  rmSync(notes);
  // The first note of a machine that cannot reach the card is not on it either.
  save(repo.dir, { done: "n", next: "o" }, offline);
  assert.match(resume(repo.dir, { run: gh.run }), /^card #7, cloud note\nGhi chú local chưa lên card:\n[\s\S]*Tiếp: o$/);
  rmSync(notes);
  assert.match(resume(repo.dir, offline), /^handoff: no note for claude\/x; card #7 could not be read \(offline\)$/);
  repo.run("checkout", "-q", "main");
  repo.run("checkout", "-q", "-b", "claude/y");
  assert.match(resume(repo.dir, { run: gh.run }), /no note for claude\/y; name its card/);
  assert.match(resume(repo.dir, { run: gh.run, card: "7" }), /^handoff: no note for claude\/y$/);
});

test("hooks: SessionStart context, PreCompact auto note, Stop says once per session (then every 30 minutes) when heavy files changed, statusLine", (t) => {
  const repo = project(t);
  const gh = fakeGh();
  assert.equal(answer({ hook_event_name: "Stop", cwd: repo.dir }), "", "nothing changed");
  repo.put("scripts/ci/x.mjs", "change\n");
  const now = Date.now();
  const stop = JSON.parse(answer({ hook_event_name: "Stop", cwd: repo.dir, session_id: "s1" }, { now }));
  assert.equal(stop.decision, undefined, "a stop is never held");
  assert.match(stop.systemMessage, /^Reminder HK23 handoff: .*scripts\/ci\/x\.mjs/);
  assert.equal(answer({ hook_event_name: "Stop", cwd: repo.dir, session_id: "s1" }, { now: now + 60_000 }), "", "once per session");
  assert.ok(answer({ hook_event_name: "Stop", cwd: repo.dir, session_id: "s2" }, { now }), "another session is told");
  assert.ok(answer({ hook_event_name: "Stop", cwd: repo.dir, session_id: "s1" }, { now: now + 31 * 60_000 }), "again after 30 minutes");
  utimesSync(join(repo.dir, "scripts/ci/x.mjs"), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
  save(repo.dir, { done: "x", next: "y" }, { run: gh.run });
  assert.equal(answer({ hook_event_name: "Stop", cwd: repo.dir }), "", "saved after the change");
  assert.equal(answer({ hook_event_name: "PreCompact", cwd: repo.dir }), "");
  assert.ok(readNote(join(repo.dir, ".dev", "handoff"), "claude/x").auto);
  assert.equal(answer({ workspace: { current_dir: repo.dir } }), "#7 1/3");
  const start = JSON.parse(answer({ hook_event_name: "SessionStart", cwd: repo.dir }, { run: gh.run }));
  assert.match(start.hookSpecificOutput.additionalContext, /^Handoff [\s\S]*Ghi chú claude\/x/);
});

test("a session outside the clone (a cloud thread in /home/user) still gets the overview of the project", (t) => {
  const repo = project(t);
  save(repo.dir, { done: "a", next: "b step" }, { run: fakeGh().run });
  const before = process.env.CLAUDE_PROJECT_DIR;
  process.env.CLAUDE_PROJECT_DIR = repo.dir;
  t.after(() => { if (before === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = before; });
  const start = answer({ hook_event_name: "SessionStart", cwd: tmpdir() }, { run: fakeGh().run });
  assert.match(JSON.parse(start).hookSpecificOutput.additionalContext, /tiếp b step/);
});

test("HK23 through the guard: Edit of a heavy file blocks until save; Codex apply_patch paths count from cwd", async (t) => {
  const { sessionVerdict } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const repo = project(t);
  const edit = (file_path) => sessionVerdict({ tool_name: "Edit", tool_input: { file_path }, cwd: repo.dir });
  assert.match((await edit(join(repo.dir, "scripts", "ci", "x.mjs"))).block, /^Blocked HK23 handoff: .*\(docs\/hooks\.md#HK23\)\.$/);
  assert.equal((await edit(join(repo.dir, "src", "site", "a.js"))).block, undefined);
  const patch = { tool_name: "apply_patch", tool_input: { input: "*** Begin Patch\n*** Update File: tests/ci-suites.json\n@@\n-a\n+b\n*** End Patch" }, cwd: repo.dir };
  assert.match((await sessionVerdict(patch)).block, /HK23/);
  save(repo.dir, { done: "x", next: "y" }, { run: fakeGh().run });
  assert.equal((await edit(join(repo.dir, "scripts", "ci", "x.mjs"))).block, undefined);
});
