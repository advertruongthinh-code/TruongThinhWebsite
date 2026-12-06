// docs-system.md R11: AGENTS.md rules checked by qa:docs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { OWNER_REVIEW, bodyEmojiErrors, cardClaimErrors, cardId, cardLevel, debtMarkerErrors, debtMarkerFiles, egmLineErrors, isLongTask, needsReview, openSteps, planErrors, ponytailLineErrors, remainingFindingsErrors, renamedTo, reviewLineErrors, reviewedShas, tierFloor, tierLineErrors, cmsImportErrors, commentLanguageErrors, designLineErrors, diffLines, ownerLockErrors, emojiErrors, isImageMaster, isVietnameseProse, markdownNameErrors, pngOriginErrors, qaLineErrors, secretFileErrors, sameCardErrors, secretTextErrors, secretWorkflowErrors, ssotPathErrors } from "../../scripts/docs/agents-rules.mjs";

const reader = (files) => (file) => files[file];

test("emoji in any text file fails, plain symbols pass", () => {
  const files = { "docs/a.md": "ok -> done\n", "src/site/x.js": "const a = 1;\nconst b = '\u{1F680}';\n" };
  assert.deepEqual(emojiErrors(Object.keys(files), reader(files)).map((e) => e.split(": ")[1]), ["src/site/x.js:2"]);
});

test("Vietnamese prose comments fail, English comments quoting UI copy pass", () => {
  assert.equal(isVietnameseProse("Dormant đến khi owner kích hoạt phase CMS."), true);
  assert.equal(isVietnameseProse('The "Xem lớn hơn" viewer loads its own original.'), false);
  assert.equal(isVietnameseProse("Small connecting words (và, là, trong, từng) are half size on PC, phone keeps uniform size."), false);
  const files = {
    "wrangler.toml": "# Dormant đến khi owner kích hoạt phase CMS.\nname = \"x\"\n",
    // Built from parts so this file does not hold the comment markers it tests.
    "src/site/a.js": [
      "/" + "/ Tạm thời bỏ qua khi chưa có ảnh",
      'const x = 1; /' + '/ keep "Tất cả" first',
      "/" + "* Khối này chỉ chạy",
      "   khi có dữ liệu thật *" + "/",
    ].join("\n"),
    "src/site/b.mjs": "const u = 'https://chạy.vn/ không có ở đây';\n",
  };
  const lines = commentLanguageErrors(Object.keys(files), reader(files)).map((e) => e.split(": ")[1]);
  assert.deepEqual(lines, ["wrangler.toml:1", "src/site/a.js:1", "src/site/a.js:3", "src/site/a.js:4"]);
});

test("src/site importing CMS code fails", () => {
  const files = {
    "src/site/a.mjs": "import { x } from '../worker/api.mjs';\nimport y from './ok.mjs';\n",
    "src/site/b.html": '<script type="module" src="/src/admin/editor.js"></script>',
    "src/worker/c.mjs": "import x from '../site/a.mjs';\n",
  };
  assert.equal(cmsImportErrors(Object.keys(files), reader(files)).length, 2);
});

test("new Markdown files need a descriptive lowercase slug", () => {
  const added = ["docs/specs/media-card.md", "docs/F1-xe.md", "docs/specs/r4-gate.md", "docs/report-2026-11-15.md", "docs/Notes.md", "x/README.md", "docs/specs/_template.md"];
  assert.deepEqual(markdownNameErrors(added).map((e) => e.split(": ")[1]), ["docs/F1-xe.md", "docs/specs/r4-gate.md", "docs/report-2026-11-15.md", "docs/Notes.md"]);
});

test("a PR changing src/site needs a filled Ảnh QA line", () => {
  assert.equal(qaLineErrors(["docs/a.md"], "").length, 0);
  assert.equal(qaLineErrors(["src/site/style.css"], "Ảnh QA (UI): <ảnh đủ dải>").length, 1);
  assert.equal(qaLineErrors(["src/site/style.css"], "Kiểm: ok").length, 1);
  assert.equal(qaLineErrors(["src/site/style.css"], "Ảnh QA (UI): 384 và 1440 https://claude.ai/artifact/x").length, 0);
  assert.equal(qaLineErrors(["src/site/content/news.json"], "Ảnh QA (UI): không đổi UI - chỉ đổi chữ").length, 0);
});

test("every site image master has a PNG row; new masters need png and sha256", () => {
  const dir = "src/site/assets/content/projects/";
  const files = [`${dir}a.webp`, `${dir}a-480.webp`, `${dir}b.webp`, `${dir}c.jpg`, `${dir}a.avif`].filter(isImageMaster);
  assert.deepEqual(files, [`${dir}a.webp`, `${dir}b.webp`, `${dir}c.jpg`]);
  const sha = "a".repeat(64);
  const csv = `anh,png,sha256\nprojects/a,,\nprojects/b,source-assets/b.png,${sha}\n`;
  assert.deepEqual(pngOriginErrors(files, [], csv, "").map((e) => e.split(": ")[1].split(" ")[0]), ["projects/c"]);
  assert.equal(pngOriginErrors([`${dir}a.webp`, `${dir}b.webp`], [`${dir}b.webp`], csv, "").length, 0);
  assert.equal(pngOriginErrors([`${dir}a.webp`], [`${dir}a.webp`], csv, "").length, 1);
  assert.equal(pngOriginErrors([`${dir}a.webp`], [`${dir}a.webp`], csv, "PNG gốc: không có - logo vẽ tay").length, 0);
});

test("ADR and work-state files fail; specs pass", () => {
  assert.deepEqual(ssotPathErrors(["docs/decisions/x.md", "docs/STATE.md", "docs/specs/seo.md"]).length, 2);
});

test("secret files fail, .env.example and SQL migrations pass", () => {
  const files = [".env", "src/.env.local", ".dev.vars", "ops/ad.keytab", "k/id_ed25519", "c/server.pem", "data/site.sqlite", ".env.example", "src/db/migrations/0001.sql", "docs/key-terms.md"];
  assert.deepEqual(secretFileErrors(files).map((e) => e.split(": ")[1].split(" ")[0]), files.slice(0, 7));
});

test("token-shaped text fails, ordinary words pass", () => {
  // Built from parts so this test file holds no token.
  const files = {
    "a.mjs": "const k = 's" + "k-" + "A".repeat(24) + "';\n",
    "b.yml": "token: gh" + "p_" + "a".repeat(36) + "\n",
    "c.txt": "-----BEGIN OPENSSH " + "PRIVATE KEY-----\n",
    "d.css": ".kiosk-posm { --mask-ink-overflow: 1px; }\n",
  };
  assert.deepEqual(secretTextErrors(Object.keys(files), reader(files)).map((e) => e.split(": ")[1]), ["a.mjs:1", "b.yml:1", "c.txt:1"]);
  assert.ok(!secretTextErrors(["a.mjs"], reader(files))[0].includes("AAAA"));
});

// Plan T26 (R4-feas-4): the Design line links the approved card or the owner's direct order; the old `Mức 0:` form is gone.
test("application source needs a Design line with an https link", () => {
  const ops = "https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/3";
  assert.equal(designLineErrors(["docs/specs/seo.md"], "").length, 0);
  assert.equal(designLineErrors(["src/search/index.mjs"], "").length, 1);
  assert.equal(designLineErrors(["src/site/a.js"], "Mức 0: sửa lỗi chính tả").length, 1, "Mức 0 is no longer a design line");
  assert.equal(designLineErrors(["src/site/a.js"], "Design: Mức 0: x").length, 1, "Design: Mức 0 has no link");
  assert.equal(designLineErrors(["src/site/a.js"], "Design: docs/specs/seo.md").length, 1, "a repository path is not a link");
  assert.equal(designLineErrors(["src/worker/a.mjs"], `Design: ${ops}`).length, 0);
  assert.equal(designLineErrors(["src/site/a.js"], `Design: lệnh trực tiếp - ${ops}#issuecomment-1 - sửa chữ nút`).length, 0);
  assert.equal(designLineErrors(["src/site/a.js"], "Design: lệnh trực tiếp - owner nói trong chat - sửa chữ").length, 1, "the direct order needs a link");
  assert.equal(designLineErrors(["src/site/a.js"], "Design: <link design đã duyệt>").length, 1, "template placeholder");
});

// Plan T26 (plan_notes 4 R1-feas-4): a PR with files outside NOT_LOC, GENERATED, IMAGE needs `Review: pass <SHA>`; findings always fail.
test("review line: code needs Review: pass <SHA> <link>, findings fail", () => {
  const sha = "0123abcd";
  const link = "https://github.com/o/r/pull/5#pullrequestreview-1";
  assert.equal(reviewLineErrors(["scripts/a.mjs"], "").length, 1, "code without a review line");
  assert.deepEqual(reviewLineErrors(["scripts/a.mjs"], `Review: pass ${sha} ${link}`), []);
  assert.deepEqual(reviewLineErrors(["src/site/content/news.json"], `x\nReview: pass ${"f".repeat(40)} ${link}\n`), [], "JSON data counts and a full SHA passes");
  assert.equal(reviewLineErrors(["src/site/content/news.json"], "").length, 1, "JSON data is not exempt");
  assert.deepEqual(reviewLineErrors(["docs/a.md", "pnpm-lock.yaml", "src/site/assets/content/a-480.webp", "design-system/components/bundle.css"], ""), [], "docs, lockfile, images and generated files need no review");
  assert.equal(reviewLineErrors(["scripts/a.mjs"], "Review: pass <SHA>").length, 1, "template placeholder");
  assert.equal(reviewLineErrors(["scripts/a.mjs"], "Review: pass").length, 1, "the SHA is required");
  // Security review M3: the line carries the link to the review comment, so a bare self-attested SHA does not pass.
  assert.equal(reviewLineErrors(["scripts/a.mjs"], `Review: pass ${sha}`).length, 1, "the link to the review is required");
  assert.equal(reviewLineErrors(["scripts/a.mjs"], `Review: pass ${sha} see thread`).length, 1, "the link is https");
  assert.equal(reviewLineErrors(["scripts/a.mjs"], "Review: findings 2").length, 1);
  assert.equal(reviewLineErrors(["docs/a.md"], "Review: findings 2").length, 1, "findings fail even without code");
  assert.equal(reviewLineErrors(["scripts/a.mjs"], `Review: pass ${sha} ${link}\nReview: findings 1`).length, 1, "a findings line fails next to a pass line");
  // Code review M4: a pushed commit message cannot be rewritten, so only the PR description's findings line counts.
  assert.deepEqual(reviewLineErrors(["scripts/a.mjs"], `Review: pass ${sha} ${link}\nReview: findings 1`, `Review: pass ${sha} ${link}`), [], "findings in a commit message do not count");
  assert.deepEqual(reviewedShas(`Review: pass ${sha} ${link}\nx\nReview: pass ${"a".repeat(40)} ${link}`), [sha, "a".repeat(40)]);
  assert.deepEqual(reviewedShas("Review: pass <SHA>"), []);
  assert.deepEqual(reviewedShas(`Review: pass ${sha}`), [], "no link, no reviewed SHA");
  // Code review L7: one predicate decides "code that needs review" for the line and the stale check.
  assert.equal(needsReview(["scripts/a.mjs", "docs/a.md"]), true);
  assert.equal(needsReview(["docs/a.md", "src/site/assets/content/a.webp"]), false);
});

// Plan T26 (plan_notes 4 R4-feas-1): a diff over LONG_TASK (CMS alone does not count) names its EGM card.
test("long task: EGM line with an https link", () => {
  const row = (file, added = 1) => ({ file, added, deleted: 0 });
  assert.equal(isLongTask([row("src/worker/a.mjs")]), false, "CMS raises the tier, not the long-task test");
  assert.equal(isLongTask([row("src/site/a.js", 400)]), true);
  assert.equal(isLongTask([row("src/site/a.js"), row("scripts/b.mjs")]), true, "two zones");
  assert.equal(isLongTask([row("docs/a.md", 900)]), false);
  assert.equal(egmLineErrors(false, "").length, 0);
  assert.equal(egmLineErrors(true, "").length, 1);
  assert.equal(egmLineErrors(true, "EGM: <link>").length, 1, "template placeholder");
  assert.equal(egmLineErrors(true, "EGM: ops#38").length, 1, "the card is a link");
  assert.deepEqual(egmLineErrors(true, "EGM: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/38"), []);
});

// Plan T26: every line of the section "Phát hiện còn lại" (out-of-scope findings) carries a link.
test("remaining findings: each line has a link", () => {
  assert.deepEqual(remainingFindingsErrors("## Đã làm\nx\n"), [], "no section");
  assert.deepEqual(remainingFindingsErrors("## Phát hiện còn lại\n\n- a https://github.com/x/1\n- b (https://x.y/2)\n\n## Kiểm\nok"), []);
  assert.equal(remainingFindingsErrors("## Phát hiện còn lại\n- a https://github.com/x/1\n- b chưa ghi\n## Kiểm\nok\n").length, 1);
  assert.equal(remainingFindingsErrors("### Phát hiện còn lại\r\n- b chưa ghi\r\n").length, 1, "any heading level, CRLF");
  assert.deepEqual(remainingFindingsErrors("## Phát hiện còn lại\n<!-- ghi chú -->\n- a https://x.y/1\n"), [], "an HTML comment is not a finding");
  // Code review H1: the template's own section (a hint line, then the closing multi-line comment) is not a finding.
  const template = readFileSync(new URL("../../.github/pull_request_template.md", import.meta.url), "utf8");
  assert.deepEqual(remainingFindingsErrors(template), [], "the PR template as is");
  assert.deepEqual(remainingFindingsErrors("## Phát hiện còn lại\n<!--\nghi chú\nnhiều dòng\n-->\n<finding, link card>\n"), [], "multi-line comment and hint");
  assert.equal(remainingFindingsErrors("## Phát hiện còn lại\n<!--\nx\n-->\n- b chưa ghi\n").length, 1, "a real line after the comment is still checked");
});

// Plan T26 (plan_notes 4 F1): a new debt marker says when to come back: `<marker>: <limit>, <when>`. Markers are built
// from parts so this file holds none.
test("debt markers: a new marker needs its come-back condition", () => {
  const mark = (word, text) => `${word}${":"} ${text}`;
  const files = {
    "src/a.mjs": [`// ${mark("shortcut", "x")}`, `const a = 1; // ${mark("shortcut", "one call per page, page it when a media is used by more than 37 cards")}`, `// ${mark("ponytail", "old style without condition")}`].join("\n"),
    "scripts/b.sh": `# ${mark("shortcut", "no retry")}\n`,
    "docs/c.md": `${mark("shortcut", "x")}\n`,
    "src/d.mjs": `const s = "${mark("shortcut", "x")}";\n`,
  };
  const added = new Map([["src/a.mjs", new Set([1, 2, 3])], ["scripts/b.sh", new Set([1])], ["docs/c.md", new Set([1])], ["src/d.mjs", new Set([1])]]);
  assert.deepEqual(debtMarkerErrors(Object.keys(files), reader(files), added).map((e) => e.split(": ")[1]), ["src/a.mjs:1", "src/a.mjs:3", "scripts/b.sh:1"]);
  assert.deepEqual(debtMarkerErrors(["src/a.mjs"], reader(files), new Map([["src/a.mjs", new Set([2])]])), [], "an old marker on an unchanged line is not checked");
  assert.deepEqual(debtMarkerFiles(Object.keys(files), reader(files)), ["src/a.mjs", "scripts/b.sh"], "files with a marker in a comment");
  // Code review L6: a JSDoc body line counts, and both sides of the comma need text.
  const more = {
    "src/e.mjs": ["/**", ` * ${mark("shortcut", "x")}`, ` * ${mark("shortcut", "one PUT, split it when videos pass 95 MB")}`, " */"].join("\n"),
    "src/f.mjs": [`// ${mark("shortcut", ", later")}`, `// ${mark("shortcut", "no retry,")}`, `// ${mark("shortcut", "no retry ,  ")}`].join("\n"),
  };
  const all = new Map([["src/e.mjs", new Set([1, 2, 3, 4])], ["src/f.mjs", new Set([1, 2, 3])]]);
  assert.deepEqual(debtMarkerErrors(Object.keys(more), reader(more), all).map((e) => e.split(": ")[1]), ["src/e.mjs:2", "src/f.mjs:1", "src/f.mjs:2", "src/f.mjs:3"]);
  // Linear time on a long run of spaces and commas (the old regex was quadratic).
  const long = { "src/g.mjs": `// ${mark("shortcut", `${" ,".repeat(50000)}x`)}` };
  const started = Date.now();
  debtMarkerErrors(["src/g.mjs"], reader(long), new Map([["src/g.mjs", new Set([1])]]));
  assert.ok(Date.now() - started < 500, "marker check stays linear");
});

// Plan T26 (plan_notes 7): the owner's ponytail waiver keeps one form: link to his message, then the diff id.
test("ponytail waiver line has the link and the diff id", () => {
  const id = "9".repeat(40);
  assert.deepEqual(ponytailLineErrors("Card: x"), []);
  assert.deepEqual(ponytailLineErrors(`Ponytail: owner bỏ qua - https://github.com/x/y/issues/1#issuecomment-2 - ${id}`), []);
  assert.deepEqual(ponytailLineErrors(`Ponytail: owner bỏ qua - https://claude.ai/x - ${"a".repeat(64)}`), [], "a sha256 diff id");
  assert.equal(ponytailLineErrors(`Ponytail: owner bỏ qua - owner nói ok - ${id}`).length, 1, "no link");
  assert.equal(ponytailLineErrors("Ponytail: owner bỏ qua - https://claude.ai/x - abc").length, 1, "no diff id");
  assert.equal(ponytailLineErrors("Ponytail: bỏ qua").length, 1);
});

test("one PR per card: another open PR with the same card fails", () => {
  const ops = "https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues";
  const body = `x\nCard: ${ops}/41#issuecomment-1\n`;
  assert.equal(cardId(body), "41");
  assert.equal(cardId("Card: chờ tạo"), null);
  assert.equal(cardId("Card: https://github.com/someone/else/issues/41"), null, "only issues of the ops repository are cards");
  assert.equal(cardId(`Card: ${ops}/411`), "411", "41 is not a prefix of 411");
  // The PR body may still say chờ tạo while a later commit message carries the real link.
  const backfilled = `Card: chờ tạo\nx\nCard: ${ops}/7`;
  assert.equal(cardId(backfilled), "7", "a real link wins over an earlier chờ tạo");
  assert.equal(sameCardErrors(5, backfilled, [{ number: 6, body: `Card: ${ops}/7` }]).length, 1);
  assert.equal(sameCardErrors(6, `Card: ${ops}/7`, [{ number: 5, body: backfilled }]).length, 1);
  const open = [{ number: 5, body }, { number: 7, body: `Card: ${ops}/41` }, { number: 8, body: "Card: chờ tạo" }, { number: 9, body: `Card: ${ops}/411` }];
  assert.deepEqual(sameCardErrors(5, body, open).map((e) => e.split(": ")[1].split(" ")[0]), ["#7"]);
  assert.equal(sameCardErrors(8, "Card: chờ tạo", open).length, 0);
});

test("card claim needs status:in-progress (or a closed issue), an Agent line and one type label", () => {
  const issue = (state, label, agent) => ({ state, labels: [...(label ? [{ name: label }] : []), { name: "type:task" }], body: agent ? `Mục tiêu: x\nAgent: ${agent}\n` : "Mục tiêu: x" });
  assert.equal(cardClaimErrors(issue("open", "status:in-progress", "Claude thread X")).length, 0);
  assert.equal(cardClaimErrors(issue("closed", null, "Claude thread X")).length, 0);
  assert.equal(cardClaimErrors(issue("open", "status:up-next", "Claude thread X")).length, 1);
  assert.equal(cardClaimErrors(issue("open", null, "Claude thread X")).length, 1);
  assert.equal(cardClaimErrors(issue("open", "status:in-progress", "")).length, 1);
  assert.equal(cardClaimErrors(issue("open", "status:in-progress", "<thread>")).length, 1, "a template placeholder is not a claim");
  assert.equal(cardClaimErrors({ state: "closed", state_reason: "completed", labels: ["type:bug"], body: "Agent: X" }).length, 0);
  assert.equal(cardClaimErrors({ state: "closed", state_reason: "not_planned", labels: ["type:task"], body: "Agent: X" }).length, 1, "a dropped card is not a claim");
  assert.equal(cardClaimErrors({ state: "closed", state_reason: "duplicate", labels: ["type:task"], body: "Agent: X" }).length, 1, "a merged card is not a claim");
  assert.equal(cardClaimErrors({ state: "open", labels: ["status:in-progress", "type:task"], body: "Mục tiêu: x\r\nAgent: Claude thread X\r\n" }).length, 0, "CRLF body");
  assert.equal(cardClaimErrors({ state: "open", labels: ["status:blocked", "status:in-progress", "type:task"], body: "Agent: X" }).length, 1, "two status labels are not a clean claim");
  // Plan T26, T33 (owner 2026-12-06): every card has exactly one type:* label; the message says how to add one.
  const claimed = (labels) => ({ number: 7, state: "open", labels: ["status:in-progress", ...labels], body: "Agent: X" });
  const missing = cardClaimErrors(claimed([]));
  assert.equal(missing.length, 1, "no type label");
  assert.match(missing[0], /gh issue edit 7 --add-label type:task/);
  const two = cardClaimErrors(claimed(["type:task", "type:bug"]));
  assert.equal(two.length, 1, "two type labels");
  assert.match(two[0], /remove/, "code review L8: two labels means remove one, not add");
  assert.doesNotMatch(two[0], /--add-label/);
  assert.deepEqual(cardClaimErrors(claimed(["type:plan", "tier:3"])), []);
  assert.equal(cardClaimErrors({ state: "closed", state_reason: "completed", labels: [], body: "Agent: X" }).length, 1, "a closed card also needs its type label");
});

test("owner lock: dropping or rewriting an owner-dated spec sentence or deleting an assertion needs the owner's words", () => {
  // The #1030 case: the phone-only rule from 2026-11-13 rewritten for every device.
  const spec = {
    file: "docs/specs/site-shell.md",
    removed: ["là nút vuông chỉ icon; Advertising browse ẩn nó. Nút về đầu trang `button.back-to-top` (owner 2026-11-13) chỉ có trên điện thoại. Footer giữ nguyên."],
    added: ["là nút vuông chỉ icon; Advertising browse ẩn nó. Nút về đầu trang `button.back-to-top` (owner 2026-11-13; mọi thiết bị từ 2026-11-22) ở trang có masonry. Footer giữ nguyên."],
  };
  const errors = ownerLockErrors([spec], "");
  assert.equal(errors.length, 1);
  assert.match(errors[0], /site-shell\.md.*owner 2026-11-13/);
  assert.deepEqual(ownerLockErrors([spec], "Owner đổi: https://claude.ai/code/project/x?thread=y"), []);
  assert.equal(ownerLockErrors([spec], "Owner đổi: <link>").length, 1, "a template placeholder is not the owner's words");
  // A sentence that only moved, or an untagged sentence that changed, passes.
  const moved = { file: "docs/specs/a.md", removed: ["Một câu (owner 2026-11-13) giữ nguyên.", "Câu cũ."], added: ["Câu mới.", "Một câu (owner 2026-11-13) giữ nguyên."] };
  assert.deepEqual(ownerLockErrors([moved], ""), []);
  // Tests: an assertion deleted with none added in the same file fails; rewritten assertions pass.
  const dropped = { file: "tests/site/back-to-top.e2e.mjs", removed: ['    assert(!result.shown, "PC never shows it");'], added: ["    // removed"] };
  assert.equal(ownerLockErrors([dropped], "").length, 1);
  const rewritten = { file: "tests/site/back-to-top.e2e.mjs", removed: ['    assert(!result.shown, "PC never shows it");'], added: ['      assert.equal(result.size, 0, "PC never shows it");'] };
  assert.deepEqual(ownerLockErrors([rewritten], ""), []);
  const reindented = { file: "tests/a.test.mjs", removed: ["  assert.equal(a, 1);"], added: ["      assert.equal(a, 1);"] };
  assert.deepEqual(ownerLockErrors([reindented], ""), []);
  // Files outside docs/specs and tests are not checked.
  assert.deepEqual(ownerLockErrors([{ file: "docs/operations/issue-tracking.md", removed: ["Một câu (owner 2026-11-13)."], added: [] }], ""), []);
});

test("unified diff with -U0 splits into removed and added lines", () => {
  const diff = ["diff --git a/x b/x", "--- a/x", "+++ b/x", "@@ -1 +1 @@", "-old line", "+new line", "+-- not a header"].join("\n");
  assert.deepEqual(diffLines(diff), { removed: ["old line"], added: ["new line", "-- not a header"] });
});

test("tier floor: CMS code or a long task is 3, site code is 1, docs and CI are 0", () => {
  const row = (file, added = 1) => ({ file, added, deleted: 0 });
  assert.equal(tierFloor([row("docs/a.md", 900), row("scripts/docs/x.mjs")]), 0);
  assert.equal(tierFloor([row("src/site/a.js")]), 1);
  assert.equal(tierFloor([row("src/search/a.mjs")]), 1);
  assert.equal(tierFloor([row("src/worker/a.mjs")]), 3);
  assert.equal(tierFloor([row("src/site/a.js", 400)]), 3);
  assert.equal(tierFloor([row("src/site/a.md", 900)]), 1, "Markdown is not LOC");
  assert.equal(tierFloor([row("src/site/a.js"), row("scripts/b.mjs")]), 3, "two zones");
  assert.equal(tierFloor([row("src/site/a.css", 100), row("design-system/components/bundle.css", 100),
    row("design-system/components/Viewer/preview.html")]), 1, "generated Design System files are not a zone");
  assert.equal(tierFloor([row("src/site/a.css"), row("design-system/components/Viewer/README.md")]), 3, "Design System Markdown stays a zone");
  assert.equal(tierFloor([row("src/site/a.css", 250), row("design-system/components/bundle.css", 250)]), 1, "generated files are not LOC");
  assert.equal(tierFloor([row("src/site/a.css"), row("design-system/tokens.json")]), 3, "hand-written Design System files stay a zone");
  assert.equal(tierFloor(Array.from({ length: 8 }, (_, i) => row(`tests/t${i}.mjs`))), 3);
  const images = ["webp", "avif", "jxl", "png", "jpg"].flatMap((ext) => [240, 480].map((w) => row(`src/site/assets/content/shared/a-${w}.${ext}`, NaN)));
  assert.equal(tierFloor([row("src/site/about/index.html"), ...images]), 1, "image files are not source files");
  assert.equal(renamedTo("src/site/{a.webp => b.webp}"), "src/site/b.webp");
  assert.equal(renamedTo("src/{old => site}/a.js"), "src/site/a.js");
  assert.equal(renamedTo("src/site/{x => }/a.js"), "src/site/a.js");
  assert.equal(renamedTo("a.js => src/b.js"), "src/b.js");
  assert.equal(tierFloor([row("src/site/motion.js"), row("src/site/m.mjs")], ["src/site/motion.js", "src/site/m.mjs"]), 3, "two hot files");
});

test("tier line: missing or below the floor or the card's Plan level fails", () => {
  assert.deepEqual(tierLineErrors(0, "no line"), []);
  assert.equal(tierLineErrors(1, "no line").length, 1);
  assert.equal(tierLineErrors(0, "no line", 2).length, 1);
  assert.deepEqual(tierLineErrors(1, "Kiểm độc lập: tầng 2, vai 1-5, https://x"), []);
  assert.match(tierLineErrors(3, "Kiểm độc lập: tầng 1, vai 1")[0], /at least tầng 3/);
  assert.match(tierLineErrors(0, "Kiểm độc lập: tầng 0 - chỉ docs", 2)[0], /Plan level is 2/);
  assert.equal(cardLevel({ labels: [{ name: "status:in-progress" }, { name: "tier:3" }] }), 3);
  assert.equal(cardLevel({ labels: [] }), 0);
  assert.equal(cardLevel({ labels: [{ name: "tier:1" }, { name: "tier:3" }] }), 3, "two tier labels count the higher");
  assert.equal(cardLevel(null), 0);
});

test("card plan: needs a Việc kỹ thuật heading with task-list steps and an approval line with a link", () => {
  const good = "Mục tiêu: x\n\n## Việc kỹ thuật\n\n- [ ] B1\n- [x] B2\n\nPlan đã duyệt: https://claude.ai/code/project/x?thread=y\n";
  assert.deepEqual(planErrors(good), []);
  assert.deepEqual(planErrors("### Việc kỹ thuật\r\n* [X] B1\r\nPlan đã duyệt: https://claude.ai/x"), [], "CRLF bodies from the web editor");
  assert.equal(planErrors("- [ ] B1\n## Việc kỹ thuật\nPlan đã duyệt: https://x").length, 1, "step before the heading");
  assert.equal(planErrors("## Việc kỹ thuật\n- [ ] B1\nPlan đã duyệt: chờ").length, 1, "approval without link");
  assert.equal(planErrors("## Việc kỹ thuật phụ\n- [ ] B1\nPlan đã duyệt: https://x").length, 1, "the heading is exactly Việc kỹ thuật");
  assert.equal(planErrors("## Việc kỹ thuật\n\n## Ghi chú\n- [ ] note\nPlan đã duyệt: https://x").length, 1, "a step under a later heading is not a plan step");
  assert.equal(planErrors("## Việc kỹ thuật\n```\n- [ ] example\n```\nPlan đã duyệt: https://x").length, 1, "a step inside a code fence is not a plan step");
  assert.equal(planErrors("## Plan\n- [ ] B1\nPlan đã duyệt: https://x").length, 1, "the old heading name Plan is no longer accepted");
  assert.equal(planErrors("").length, 2);
  assert.equal(planErrors(null).length, 2);
  assert.equal(openSteps(good), 1);
  assert.equal(openSteps(null), 0);
});

// AGENTS.md bans emoji everywhere; Claude Code's default PR attribution line carries one (owner 2026-11-30, ops#27).
test("emoji in the PR description fails, dingbats included", () => {
  assert.equal(bodyEmojiErrors(`CI ${String.fromCodePoint(0x2713)} green`).length, 1, "check marks are emoji under AGENTS.md");
  const robot = String.fromCodePoint(0x1F916);
  assert.equal(bodyEmojiErrors(`Card: x\n\n${robot} Generated with [Claude Code](https://claude.com/claude-code)`).length, 1);
  assert.deepEqual(bodyEmojiErrors("Card: x\nGenerated with Claude Code -> done"), []);
});

// Owner gate (static-release R10): paths a PR touches that wait for the owner. Reading C of plan Q5 (owner 2026-12-06):
// app source, build and CMS scripts, workflows, checks, hooks, rules and dependencies; not tests/.
test("OWNER_REVIEW matches paths that need the owner and leaves docs and tests alone", () => {
  const match = [
    "src/site/motion.js", "src/worker/auth.mjs", "design-system/components/Hero/README.md", ".github/workflows/ci.yml",
    ".github/dependabot.yml", "scripts/docs/agents-rules.mjs", "scripts/docs/check-docs.mjs", "scripts/ci/suites.mjs",
    "scripts/ci/owner-gate.mjs", "tests/ci-suites.json", "package.json", "pnpm-lock.yaml", ".npmrc", ".pnpmfile.cjs",
    "patches/playwright-core@1.64.1.patch", "wrangler.toml", "AGENTS.md", "docs/operations/agent-rule-plan-review.md",
    ".claude/settings.json", ".agents/hooks.json", "scripts/tooling/pre-tool-guard.mjs", "scripts/tooling/issue-pr-guard.mjs", "scripts/tooling/card-tick.mjs", "scripts/tooling/setup.mjs",
    "scripts/tooling/cloud-setup.sh", "scripts/site/lib.mjs", "scripts/cms/build-admin.mjs",
    // setup.mjs and the hook scripts (PR-1, PR-4) and the lint and type configs the lint-types job loads from the PR (PR-5).
    "scripts/tooling/setup/x.mjs", "scripts/tooling/hooks/x.mjs", "scripts/tooling/common.ps1", "eslint.config.mjs", "jsconfig.json",
    "tsconfig.json", "src/admin/tsconfig.app.json", "tests/tsconfig.json",
    // What Claude Code copies into every new worktree (a secret listed there would spread).
    ".worktreeinclude",
    // Pinned PC runner and merge-gate scripts that hold the PC tokens (docs/operations/pc-ci.md).
    "scripts/tooling/pc-ci/runner-slot.ps1", "scripts/tooling/pc-ci/provision.sh",
  ];
  const skip = [
    "docs/specs/cms.md", "docs/reference/claude-routing-benchmarks.md", "design-system/README.md", "scripts/tooling/qa-shots.mjs",
    "research/reference-site/x.md", "README.md", "src.md", "docs/.npmrc", "tests/tooling/agents-rules.test.mjs",
    "docs/eslint.config.md", "tests/tooling/setup.test.mjs",
  ];
  assert.deepEqual(match.filter((f) => !OWNER_REVIEW.test(f)), []);
  assert.deepEqual(skip.filter((f) => OWNER_REVIEW.test(f)), []);
});

// Secret rule without environments (docs/operations/pc-ci.md, private repo on Free): a workflow with a pull_request or
// pull_request_target trigger names no secret (docs.yml may read OPS_TOKEN_READ until the cards move), and only ci.yml of
// those may pass `secrets: inherit`.
test("secretWorkflowErrors: the real workflows pass", () => {
  const dir = ".github/workflows/";
  const files = readdirSync(dir).filter((f) => f.endsWith(".yml")).map((f) => dir + f);
  assert.deepEqual(secretWorkflowErrors(files, (f) => readFileSync(f, "utf8")), []);
});

test("secretWorkflowErrors: PR workflows name no secret, inherit only in ci.yml, trigger read from the on: block", () => {
  const wf = (on, body) => `name: x\non:\n${on}\njobs:\n  a:\n    runs-on: ubuntu-latest\n${body}\n`;
  const files = {
    ".github/workflows/a.yml": wf("  pull_request:\n  push:", "    env:\n      T: ${{ secrets.CLOUDFLARE_API_TOKEN }}"),
    ".github/workflows/b.yml": wf("  pull_request_target:", "    secrets: inherit"),
    ".github/workflows/ci.yml": wf("  pull_request:", "    secrets: inherit"),
    ".github/workflows/docs.yml": wf("  pull_request:", "    env:\n      OPS_TOKEN: ${{ secrets.OPS_TOKEN_READ }}"),
    ".github/workflows/c.yml": wf("  pull_request:", "    env:\n      OPS_TOKEN: ${{ secrets.OPS_TOKEN_READ }}"),
    // A comment naming pull_request and a non-PR trigger: secrets are fine.
    ".github/workflows/d.yml": `# runs after pull_request merges\n${wf("  push:\n  workflow_dispatch:", "    env:\n      T: ${{ secrets.OPS_TOKEN }}\n    secrets: inherit")}`,
    ".github/workflows/e.yml": `on: [push, pull_request]\njobs:\n  a:\n    env:\n      T: \${{ secrets.X }}\n`,
    "docs/x.md": "secrets.X",
  };
  const errors = secretWorkflowErrors(Object.keys(files), (f) => files[f]);
  assert.deepEqual(errors.map((e) => e.match(/\.github\/workflows\/\w+\.yml/)[0]).sort(),
    [".github/workflows/a.yml", ".github/workflows/b.yml", ".github/workflows/c.yml", ".github/workflows/e.yml"]);
  assert.ok(errors.some((e) => /a\.yml .*secrets\.CLOUDFLARE_API_TOKEN/.test(e)), "names the secret, not its value");
});

test("secretWorkflowErrors fails safe on other YAML forms and on whole-object reads", () => {
  const run = (text, file = ".github/workflows/x.yml") => secretWorkflowErrors([file], () => text);
  const body = "jobs:\n  a:\n    env:\n      T: ${{ secrets.X }}\n";
  for (const on of ["on: # triggers\n  pull_request:\n", "on: { pull_request: {}, push: {} }\n", "on:\n  - pull_request\n", "on:\n    pull_request_target:\n"]) {
    assert.equal(run(on + body).length, 1, on);
  }
  assert.equal(run("on: [pull_request]\njobs:\n  a:\n    env:\n      ALL: ${{ toJSON(secrets) }}\n").length, 1, "toJSON(secrets)");
  assert.equal(run("on: [pull_request]\njobs:\n  a:\n    env:\n      X: ${{ secrets['X'] }}\n").length, 1, "secrets['X']");
  assert.deepEqual(run("on: [pull_request]\njobs:\n  a:\n    # was ${{ secrets.X }} before\n    runs-on: ubuntu-latest\n"), [], "a comment is not a use");
  assert.equal(run("on: [pull_request]\njobs:\n  a:\n    secrets: inherit\n", ".github/workflows/docs.yml").length, 1, "docs.yml may not inherit");
  assert.equal(run("on: [pull_request]\njobs:\n  a:\n    env:\n      T: ${{ secrets.OTHER }}\n", ".github/workflows/docs.yml").length, 1, "docs.yml only OPS_TOKEN_READ");
});
