// docs-system.md R11: AGENTS.md rules checked by qa:docs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { OWNER_REVIEW, bodyEmojiErrors, cardClaimErrors, cardId, cardLevel, openSteps, planErrors, renamedTo, tierFloor, tierLineErrors, cmsImportErrors, commentLanguageErrors, designLineErrors, diffLines, ownerLockErrors, emojiErrors, isImageMaster, isVietnameseProse, markdownNameErrors, pngOriginErrors, qaLineErrors, routeLineErrors, secretFileErrors, sameCardErrors, secretTextErrors, ssotPathErrors } from "../../scripts/docs/agents-rules.mjs";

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

test("application source needs a Design or Mức 0 line", () => {
  assert.equal(designLineErrors(["docs/specs/seo.md"], "").length, 0);
  assert.equal(designLineErrors(["src/search/index.mjs"], "").length, 1);
  assert.equal(designLineErrors(["src/site/a.js"], "Mức 0: <lý do>").length, 1);
  assert.equal(designLineErrors(["src/site/a.js"], "Mức 0: sửa lỗi chính tả").length, 0);
  assert.equal(designLineErrors(["src/worker/a.mjs"], "Design: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/3").length, 0);
});

test("every PR names its route; Fable needs the owner's request; the advisor is not part of the route", () => {
  const owner = "Owner yêu cầu route: https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues/13#issuecomment-1";
  assert.equal(routeLineErrors("").length, 1, "no Route line");
  assert.equal(routeLineErrors("Route: <model> <effort>").length, 1, "template placeholder");
  assert.equal(routeLineErrors("Route: sonnet").length, 1, "effort is required");
  assert.equal(routeLineErrors("Route: opus ultra").length, 1, "unknown effort");
  assert.equal(routeLineErrors("Route: claude-opus-4 high").length, 1, "older model families are not routed");
  for (const ok of ["Route: opus medium", "Route: haiku max", "Route: gpt-6.1-sol high", "Route: gpt-6-astra max"]) {
    assert.deepEqual(routeLineErrors(ok), [], ok);
  }
  assert.equal(routeLineErrors("Route: fable high").length, 1, "Fable without the owner's request");
  // Owner 2026-11-30 (ops#26): threads follow the host's system prompt for the advisor, so the route names no advisor.
  assert.equal(routeLineErrors("Route: sonnet high, advisor opus").length, 1, "the advisor is not part of the route");
  assert.deepEqual(routeLineErrors("Route: Sonnet high\r\n"), [], "casing and CRLF pass");
  assert.equal(routeLineErrors("- Route: sonnet high").length, 1, "a bulleted line is not the line");
  assert.equal(routeLineErrors("Route: fable high\nOwner yêu cầu route: ok").length, 1, "the owner's request is a link");
  assert.equal(routeLineErrors("Route: fable high\nOwner yêu cầu route: <link>").length, 1, "placeholder is not a request");
  assert.deepEqual(routeLineErrors(`Route: fable high\n${owner}`), []);
  // The body joins the PR description and every commit message: each Route line must hold, not just the first.
  assert.equal(routeLineErrors("Route: sonnet high\nRoute: fable max").length, 1, "a later Fable line is still checked");
  // Sources: PR description, then commits newest first. The first source with a Route line wins, so a pushed typo can be replaced.
  assert.deepEqual(routeLineErrors(["Route: sonnet high", "Route: sonnet hgih"]), [], "the description replaces an old commit line");
  assert.deepEqual(routeLineErrors(["", "Route: opus medium", "Route: <model> <effort>"]), [], "the newest commit line replaces an older one");
  assert.equal(routeLineErrors(["Route: <model> <effort>", "Route: opus medium"]).length, 1, "a template line left in the description fails");
  assert.deepEqual(routeLineErrors(["Route: fable high", owner]), [], "the owner's request may sit in any source");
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

test("card claim needs status:in-progress (or a closed issue) and an Agent line", () => {
  const issue = (state, label, agent) => ({ state, labels: label ? [{ name: label }] : [], body: agent ? `Mục tiêu: x\nAgent: ${agent}\n` : "Mục tiêu: x" });
  assert.equal(cardClaimErrors(issue("open", "status:in-progress", "Claude thread X")).length, 0);
  assert.equal(cardClaimErrors(issue("closed", null, "Claude thread X")).length, 0);
  assert.equal(cardClaimErrors(issue("open", "status:up-next", "Claude thread X")).length, 1);
  assert.equal(cardClaimErrors(issue("open", null, "Claude thread X")).length, 1);
  assert.equal(cardClaimErrors(issue("open", "status:in-progress", "")).length, 1);
  assert.equal(cardClaimErrors(issue("open", "status:in-progress", "<thread>")).length, 1, "a template placeholder is not a claim");
  assert.equal(cardClaimErrors({ state: "closed", state_reason: "completed", labels: [], body: "Agent: X" }).length, 0);
  assert.equal(cardClaimErrors({ state: "closed", state_reason: "not_planned", labels: [], body: "Agent: X" }).length, 1, "a dropped card is not a claim");
  assert.equal(cardClaimErrors({ state: "closed", state_reason: "duplicate", labels: [], body: "Agent: X" }).length, 1, "a merged card is not a claim");
  assert.equal(cardClaimErrors({ state: "open", labels: ["status:in-progress"], body: "Mục tiêu: x\r\nAgent: Claude thread X\r\n" }).length, 0, "CRLF body");
  assert.equal(cardClaimErrors({ state: "open", labels: ["status:blocked", "status:in-progress"], body: "Agent: X" }).length, 1, "two status labels are not a clean claim");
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
  ];
  const skip = [
    "docs/specs/cms.md", "docs/reference/claude-routing-benchmarks.md", "design-system/README.md", "scripts/tooling/qa-shots.mjs",
    "research/reference-site/x.md", "README.md", "src.md", "docs/.npmrc", "tests/tooling/agents-rules.test.mjs",
    "docs/eslint.config.md", "tests/tooling/setup.test.mjs",
  ];
  assert.deepEqual(match.filter((f) => !OWNER_REVIEW.test(f)), []);
  assert.deepEqual(skip.filter((f) => OWNER_REVIEW.test(f)), []);
});
