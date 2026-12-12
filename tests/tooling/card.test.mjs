// issue-tracking.md "Board": scripts/tooling/card.mjs changes a card's labels (REST) and its board column (GraphQL) in one
// command. gh is injected: the fake records every call, so the tests assert what would be written.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main, planCard, tickBody, tickPlan } from "../../scripts/tooling/card.mjs";

const REPO = "repos/advertruongthinh-code/TruongThinhWebsite-ops";
const COLUMNS = ["Up next", "In progress", "Needs owner", "Blocked", "Done"];

function fakeGh({ labels = [], state = "open", body = "", boardError = null, extra = {} } = {}) {
  const writes = [];
  const columns = [];
  const calls = [];
  const gh = (args, input) => {
    calls.push(args);
    assert.equal(args[0], "api");
    const data = input ? JSON.parse(input) : null;
    if (args[1] === "graphql") {
      if (boardError) throw new Error(boardError);
      if (data.query.includes("addProjectV2ItemById")) {
        assert.equal(data.variables.content, "NODE");
        return JSON.stringify({ data: { addProjectV2ItemById: { item: { id: "ITEM" } } } });
      }
      if (data.query.includes("updateProjectV2ItemFieldValue")) {
        assert.equal(data.variables.item, "ITEM");
        assert.equal(data.variables.field, "FIELD");
        columns.push(COLUMNS[Number(data.variables.option.slice(1))]);
        return JSON.stringify({ data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: "ITEM" } } } });
      }
      const options = COLUMNS.map((name, i) => ({ id: `o${i}`, name }));
      return JSON.stringify({ data: { node: { field: { id: "FIELD", options } } } });
    }
    const method = args.includes("-X") ? args[args.indexOf("-X") + 1] : "GET";
    const path = args.find((a) => a.startsWith("repos/"));
    const issue = { number: 5, node_id: "NODE", state, body, labels: labels.map((name) => ({ name })), html_url: "https://x/issues/5", ...extra };
    if (method === "GET") return JSON.stringify(issue);
    writes.push([`${method} ${path.replace(REPO, "")}`, data]);
    return JSON.stringify(method === "POST" && path === `${REPO}/issues` ? issue : {});
  };
  const out = [];
  return { gh, writes, columns, calls, out, log: (line) => out.push(line) };
}

const run = (fake, ...argv) => main(argv, { gh: fake.gh, log: fake.log });

/** @type {[string, string, string[], string[]][]} */
const MOVES = [
  ["in-progress", "In progress", ["status:in-progress"], ["status%3Aup-next"]],
  ["needs-owner", "Needs owner", ["status:in-progress", "needs:owner"], ["status%3Aup-next"]],
  ["blocked", "Blocked", ["status:blocked"], ["status%3Aup-next"]],
];
for (const [state, column, added, removed] of MOVES) {
  test(`move ${state} swaps the status labels and moves the card to ${column}`, () => {
    const fake = fakeGh({ labels: ["status:up-next", "tier:3", "type:task"] });
    run(fake, "move", "5", state);
    assert.deepEqual(fake.writes, [
      ["POST /issues/5/labels", { labels: added }],
      ...removed.map((name) => [`DELETE /issues/5/labels/${name}`, null]),
    ]);
    assert.deepEqual(fake.columns, [column]);
  });
}

test("move in-progress takes a card back from the owner: only needs:owner goes", () => {
  const fake = fakeGh({ labels: ["status:in-progress", "needs:owner", "type:task"] });
  run(fake, "move", "5", "in-progress");
  assert.deepEqual(fake.writes, [["DELETE /issues/5/labels/needs%3Aowner", null]]);
  assert.deepEqual(fake.columns, ["In progress"]);
});

test("move done closes the card, drops status and needs labels and warns about unticked steps", () => {
  const fake = fakeGh({ labels: ["status:in-progress", "needs:owner", "tier:1"], body: "- [x] a\n- [ ] b" });
  run(fake, "move", "5", "done");
  assert.deepEqual(fake.writes, [
    ["PATCH /issues/5", { state: "closed", state_reason: "completed" }],
    ["DELETE /issues/5/labels/status%3Ain-progress", null],
    ["DELETE /issues/5/labels/needs%3Aowner", null],
  ]);
  assert.deepEqual(fake.columns, ["Done"]);
  assert.match(fake.out.join("\n"), /1 unticked/);
});

test("move out of done reopens a closed card", () => {
  const fake = fakeGh({ state: "closed", labels: ["type:bug"] });
  run(fake, "move", "5", "up-next");
  assert.deepEqual(fake.writes, [
    ["PATCH /issues/5", { state: "open" }],
    ["POST /issues/5/labels", { labels: ["status:up-next"] }],
  ]);
  assert.deepEqual(fake.columns, ["Up next"]);
});

test("a board the token cannot write (cloud thread) still changes the labels and says so", () => {
  const fake = fakeGh({ labels: ["status:up-next"], boardError: "gh: Resource not accessible" });
  run(fake, "move", "5", "blocked");
  assert.equal(fake.writes.length, 2);
  assert.match(fake.out.join("\n"), /board not updated.*Resource not accessible/);
});

test("sync puts each card in the column its state and labels say, writing no label", () => {
  /** @type {[{ labels: string[], state?: string }, string][]} */
  const cases = [
    [{ labels: ["status:up-next"] }, "Up next"],
    [{ labels: ["status:in-progress"] }, "In progress"],
    [{ labels: ["status:in-progress", "needs:owner"] }, "Needs owner"],
    [{ labels: ["status:blocked"] }, "Blocked"],
    [{ labels: ["status:in-progress"], state: "closed" }, "Done"],
  ];
  for (const [options, column] of cases) {
    const fake = fakeGh(options);
    run(fake, "sync", "5");
    assert.deepEqual(fake.columns, [column]);
    assert.deepEqual(fake.writes, []);
  }
});

test("sync leaves an open issue without a status label off the board", () => {
  const fake = fakeGh({ labels: ["type:task"] });
  run(fake, "sync", "5");
  assert.ok(!fake.calls.some((args) => args[1] === "graphql"));
  assert.match(fake.out.join("\n"), /no status label/);
});

const bodyFile = (text) => {
  const file = join(mkdtempSync(join(tmpdir(), "card-")), "body.md");
  writeFileSync(file, text);
  return file;
};

test("create needs a type, labels the card and puts it in Up next without the template frontmatter", () => {
  const file = bodyFile("---\nname: Task\nlabels: [\"type:task\"]\n---\nMục tiêu: một câu\n");
  const fake = fakeGh();
  run(fake, "create", "--type", "bug", "--title", "Lỗi: x", "--body-file", file, "--label", "tier:2");
  assert.deepEqual(fake.writes, [["POST /issues", { title: "Lỗi: x", body: "Mục tiêu: một câu\n", labels: ["type:bug", "status:up-next", "tier:2"] }]]);
  assert.deepEqual(fake.columns, ["Up next"]);
});

test("create refuses a missing or unknown type and a second status or type label, before calling GitHub", () => {
  const file = bodyFile("x\n");
  for (const argv of [
    ["--title", "t", "--body-file", file],
    ["--type", "chore", "--title", "t", "--body-file", file],
    ["--type", "task", "--title", "t", "--body-file", file, "--label", "type:bug"],
    ["--type", "task", "--title", "t", "--body-file", file, "--label", "status:blocked"],
  ]) {
    const fake = fakeGh();
    assert.throws(() => run(fake, "create", ...argv));
    assert.deepEqual(fake.calls, []);
  }
});

test("an unknown state, a missing number and an ops pull request write nothing", () => {
  for (const argv of [["move", "5", "doing"], ["move", "x", "blocked"], ["sync"], ["drop", "5"]]) {
    const fake = fakeGh();
    assert.throws(() => run(fake, ...argv));
    assert.deepEqual(fake.writes, []);
  }
  const pull = fakeGh({ extra: { pull_request: {} } });
  assert.throws(() => run(pull, "move", "5", "blocked"), /pull request/);
  assert.deepEqual(pull.writes, []);
});

// Owner 2026-12-10 (ops#81): a card has one checklist, `## Tiến độ`, with the technical steps.
const progress = "## Tiến độ\n- [ ] Dời spec\n- [ ] Sửa link\n";

test("tickBody ticks one box and refuses ambiguous or missing ones", () => {
  const body = "## Tiến độ\n- [ ] Đã rõ yêu cầu\n- [x] Đã làm xong\n- [ ] Đã kiểm và review\n- [ ] B1 code\n- [ ] B1 docs\n";
  assert.match(tickBody(body, "Đã rõ yêu cầu").body, /- \[x\] Đã rõ yêu cầu/);
  assert.match(tickBody(body, "Đã làm xong", true).body, /- \[ \] Đã làm xong/);
  assert.throws(() => tickBody(body, "B1"), /found 2/);
  assert.throws(() => tickBody(body, "không có"), /found 0/);
  assert.throws(() => tickBody(body, "Đã làm xong"), /found 0/, "already ticked");
  assert.equal(tickBody(body, "B1 code").body.split("\n").filter((l) => l.startsWith("- [x]")).length, 2);
});

test("a box ticks without a quote; a quote, when given, becomes a dated comment", () => {
    assert.equal(tickPlan(progress, "Dời spec", {}).comment, null);
  const r = tickPlan(progress, "Sửa link", { quote: "ok phát hành", date: "2026-12-06" });
  assert.match(r.body, /- \[x\] Sửa link/);
  assert.match(r.comment, /ok phát hành/);
  assert.match(r.comment, /2026-12-06/);
});

test("boxes compare equal in NFC and NFD", () => {
  const nfd = (s) => s.normalize("NFD");
  assert.match(tickBody(nfd("- [ ] Đã rõ yêu cầu\n"),"Đã rõ yêu cầu").body, /\[x\]/);
});

test("the owner's quote is quoted line by line", () => {
    const r = tickPlan(progress, "Dời spec", { quote: "dòng một\ndòng hai", date: "2026-12-06" });
  assert.match(r.comment, /> dòng một\n> dòng hai/);
});

test("tick writes the body once and posts the owner quote as a comment", () => {
  const fake = fakeGh({ body: progress, extra: { updated_at: "t1" } });
  run(fake, "tick", "5", "Sửa link", "--quote", "ok");
  assert.match(fake.writes[0][1].body, /- \[x\] Sửa link/);
  assert.equal(fake.writes[0][0], "PATCH /issues/5");
  assert.equal(fake.writes[1][0], "POST /issues/5/comments");
  assert.deepEqual(fake.out, ["ops#5: - [x] Sửa link"]);
  assert.throws(() => run(fakeGh({ body: progress }), "tick", "5"), /text of a box/);
});

const PLAN = `# Gộp card-tick vào card.mjs

Một công cụ card thay hai.

## Các bước

1. Chép **tickBody** sang \`card.mjs\`
   - chi tiết không thành ô
2. Sửa caller
### 3. Xóa file cũ
`;

test("a Claude Code plan becomes a title, a goal and one box per top-level numbered step", () => {
  assert.deepEqual(planCard(PLAN), {
    title: "Gộp card-tick vào card.mjs",
    body: "Mục tiêu: Một công cụ card thay hai.\n\n## Tiến độ\n- [ ] Chép tickBody sang `card.mjs`\n- [ ] Sửa caller\n- [ ] Xóa file cũ\n",
  });
  assert.throws(() => planCard("# T\n\nchỉ có chữ\n"), /numbered step/);
});

test("create --from-plan files the plan card; --title wins and a body file cannot be given too", () => {
  const plan = bodyFile(PLAN);
  const fake = fakeGh();
  run(fake, "create", "--type", "plan", "--from-plan", plan, "--title", "Tên khác");
  assert.equal(fake.writes[0][1].title, "Tên khác");
  assert.match(fake.writes[0][1].body, /^Mục tiêu: .*\n\n## Tiến độ\n- \[ \] Chép/);
  const both = fakeGh();
  assert.throws(() => run(both, "create", "--type", "plan", "--from-plan", plan, "--body-file", plan), /one of/);
  assert.deepEqual(both.calls, []);
});
