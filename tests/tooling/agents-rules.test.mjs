// docs-system.md R11: AGENTS.md rules checked by qa:docs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { CARD_LINE, OPS_CARD_MAP, OWNER_REVIEW, bodyEmojiErrors, cardId, debtMarkerErrors, debtMarkerFiles, openSteps, cmsImportErrors, commentLanguageErrors, diffLines, ownerLockErrors, emojiErrors, isImageMaster, isVietnameseProse, markdownNameErrors, pngOriginErrors, secretFileErrors, secretTextErrors, secretWorkflowErrors, specSourceErrors, ssotPathErrors } from "../../scripts/docs/agents-rules.mjs";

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

test("the site build and the shared core never import CMS-only code, the core never imports node:", () => {
  const files = {
    "scripts/site/ok.mjs": 'import { resolveLink } from "../../src/cms/links.mjs";\n',
    "scripts/site/bad.mjs": 'import { h } from "../../src/admin/dom.js";\n',
    "src/site/d.tsx": 'import x from "../db/schema.ts";\n',
    "src/cms/ok.ts": 'import { ID } from "./contract.mjs";\nimport { LIST } from "../../scripts/site/blocks.mjs";\n',
    "src/cms/a.ts": 'import type { Env } from "../worker/env.ts";\n',
    "src/cms/b.mjs": 'import { readFileSync } from "node:fs";\nconst p = await import("node:path");\n',
    "src/admin/ok.tsx": 'import { ID } from "../cms/contract.ts";\nimport { readFileSync } from "node:fs";\n',
  };
  const errors = cmsImportErrors(Object.keys(files), reader(files));
  assert.deepEqual(errors.map((e) => e.split(" ")[2]), ["scripts/site/bad.mjs", "src/site/d.tsx", "src/cms/a.ts", "src/cms/b.mjs", "src/cms/b.mjs"]);
});

test(".tsx files get the emoji, comment language and owner lock checks", () => {
  const files = { "src/admin/a.tsx": "// Đây là thành phần chính của trang quản trị.\nconst b = '\u{1F680}';\n" };
  assert.equal(emojiErrors(Object.keys(files), reader(files)).length, 1);
  assert.equal(commentLanguageErrors(Object.keys(files), reader(files)).length, 1);
  assert.equal(ownerLockErrors([{ file: "tests/admin/a.test.tsx", removed: ["  assert.equal(a, 1);"], added: [] }], "").length, 1);
});

test("new Markdown files need a descriptive lowercase slug", () => {
  const added = ["docs/specs/media-card.md", "docs/F1-xe.md", "docs/specs/r4-gate.md", "docs/report-2026-11-15.md", "docs/Notes.md", "x/README.md", "docs/specs/_template.md"];
  assert.deepEqual(markdownNameErrors(added).map((e) => e.split(": ")[1]), ["docs/F1-xe.md", "docs/specs/r4-gate.md", "docs/report-2026-11-15.md", "docs/Notes.md"]);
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

test("cardId reads the card of the Card line; old ops links resolve through the move map; openSteps counts unticked boxes", () => {
  const cards = "https://github.com/advertruongthinh-code/TruongThinhWebsite/issues";
  const ops = "https://github.com/advertruongthinh-code/TruongThinhWebsite-ops/issues";
  assert.equal(cardId(`x\nCard: ${cards}/41#issuecomment-1\n`), "41");
  assert.equal(cardId("Card: chờ tạo"), null);
  assert.equal(cardId("Card: https://github.com/someone/else/issues/41"), null, "only issues of this repository are cards");
  assert.equal(cardId(`Card: ${cards}/411`), "411", "41 is not a prefix of 411");
  assert.equal(cardId(`Card: chờ tạo\nx\nCard: ${cards}/7`), "7", "a real link wins over an earlier chờ tạo");
  // A branch opened before the move (owner 2026-12-12) still names its ops card: the old number never reaches this
  // repository's issue of the same number.
  const [[old, moved]] = Object.entries(OPS_CARD_MAP);
  assert.equal(cardId(`Card: ${ops}/${old}`), String(moved), "an old ops link names the moved card");
  assert.equal(cardId(`Card: ${ops}/99999`), null, "an ops number missing from the map is no card");
  assert.ok(CARD_LINE.test(`Card: ${ops}/${old}`) && CARD_LINE.test(`Card: ${cards}/5`), "both link forms pass qa-docs");
  assert.equal(openSteps("## Việc\n\n- [ ] B1\n- [x] B2\n"), 1);
  assert.equal(openSteps(null), 0);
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

// AGENTS.md bans emoji everywhere; Claude Code's default PR attribution line carries one (owner 2026-11-30, ops#27).
test("emoji in the PR description fails, dingbats included", () => {
  assert.equal(bodyEmojiErrors(`CI ${String.fromCodePoint(0x2713)} green`).length, 1, "check marks are emoji under AGENTS.md");
  const robot = String.fromCodePoint(0x1F916);
  assert.equal(bodyEmojiErrors(`Card: x\n\n${robot} Generated with [Claude Code](https://claude.com/claude-code)`).length, 1);
  assert.deepEqual(bodyEmojiErrors("Card: x\nGenerated with Claude Code -> done"), []);
});

// Owner gate (static-release R10, owner 2026-12-10 ops#77): hold only for CMS, workflows and the files that guard secrets or the gate.
test("OWNER_REVIEW matches CMS, workflows and secret guards and leaves site, docs and tests alone", () => {
  const match = [
    "src/worker/auth.mjs", "src/admin/app.tsx", "src/db/schema.sql", "src/cms/x.mjs", "scripts/cms/build-admin.mjs",
    ".github/workflows/ci.yml", "wrangler.toml", "wrangler.static.toml", ".claude/settings.json", ".agents/hooks.json",
    "scripts/docs/check-docs.mjs", "scripts/ci/merge-gate.mjs", "scripts/tooling/pc-ci/pc-ci.psm1",
    "scripts/tooling/pc-ci/install-tasks.ps1", "scripts/tooling/pc-ci/runner-slot.ps1", "scripts/tooling/pc-ci/new-ci-user.ps1", ".worktreeinclude",
    ".codex/config.toml", "scripts/ci/owner-gate.mjs", "scripts/docs/agents-rules.mjs", "scripts/tooling/pre-tool-guard.mjs",
  ];
  const skip = [
    "src/site/motion.js", "design-system/components/Hero/README.md", ".github/dependabot.yml", ".github/pull_request_template.md",
    "scripts/ci/suites.mjs", "package.json", "pnpm-lock.yaml", "AGENTS.md",
    "scripts/tooling/setup.mjs", "scripts/tooling/hooks/x.mjs", "docs/specs/cms.md", "README.md", "src.md",
    "tests/tooling/agents-rules.test.mjs", "docs/wrangler.toml", "scripts/tooling/pre-tool-guard.mjs.bak",
  ];
  assert.deepEqual(match.filter((f) => !OWNER_REVIEW.test(f)), []);
  assert.deepEqual(skip.filter((f) => OWNER_REVIEW.test(f)), []);
});

// Secret rule without environments (docs/operations/pc-ci.md, private repo on Free): a workflow with a pull_request or
// pull_request_target trigger names no secret (docs.yml no longer reads OPS_TOKEN_READ, ops#77), and only ci.yml of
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
    [".github/workflows/a.yml", ".github/workflows/b.yml", ".github/workflows/c.yml", ".github/workflows/docs.yml", ".github/workflows/e.yml"]);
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
  assert.equal(run("on: [pull_request]\njobs:\n  a:\n    env:\n      T: ${{ secrets.OTHER }}\n", ".github/workflows/docs.yml").length, 1, "docs.yml names no secret");
});

test("every source glob of a spec matches a tracked file, except the planned list", () => {
  const tracked = ["src/admin/editor.js", "src/cms/contract.mjs"];
  const specs = [
    { file: "docs/specs/cms-editor.md", globs: ["src/admin/**", "src/cms/contract.mjs"] },
    { file: "docs/specs/cms-dock.md", globs: ["src/admin/dock-tools.js"] },
    { file: "docs/specs/cms-editor-media.md", globs: ["src/admin/media/**"] },
  ];
  assert.deepEqual(specSourceErrors(specs, tracked).map((e) => e.split(" ").slice(2, 3).join()), ["docs/specs/cms-dock.md"]);
});
