// docs-system.md R11: AGENTS.md rules checked by qa:docs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { adminHtmlErrors, CARD_LINE, OPS_CARD_MAP, bodyEmojiErrors, cardId, debtMarkerErrors, debtMarkerFiles, openSteps, cmsImportErrors, commentLanguageErrors, diffLines, ownerLockErrors, emojiErrors, isVietnameseProse, markdownNameErrors, secretFileErrors, secretTextErrors, secretWorkflowErrors, skipRatchetErrors, ssotPathErrors } from "../../scripts/docs/agents-rules.mjs";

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

test("the staging HUD never imports CMS code", () => {
  const files = {
    "src/staging-hud/bad.ts": 'import { ICONS } from "../admin/ui/icons.ts";\n',
    "src/staging-hud/ok.ts": 'import css from "./hud.css";\n',
  };
  assert.deepEqual(cmsImportErrors(Object.keys(files), reader(files)).map((e) => e.split(" ")[2]), ["src/staging-hud/bad.ts"]);
});

test("the site build and the shared core never import CMS-only code, the core never imports node:", () => {
  const files = {
    "scripts/site/ok.mjs": 'import { resolveLink } from "../../src/cms/links.mjs";\n',
    "scripts/site/bad.mjs": 'import { h } from "../../src/admin/dom.js";\n',
    "src/site/d.tsx": 'import x from "../db/schema.ts";\n',
    "src/cms/ok.ts": 'import { ID } from "./contract.mjs";\nimport { LIST } from "../../scripts/site/blocks.mjs";\n',
    "src/cms/a.ts": 'import type { Env } from "../worker/env.ts";\n',
    "src/cms/b.mjs": 'import { readFileSync } from "node:fs";\nconst p = await import("node:path");\n',
    "src/cms/c.mjs": 'import sharp from "sharp";\n',
    "src/admin/ok.tsx": 'import { ID } from "../cms/contract.ts";\nimport { readFileSync } from "node:fs";\n',
  };
  const errors = cmsImportErrors(Object.keys(files), reader(files));
  assert.deepEqual(errors.map((e) => e.split(" ")[2]), ["scripts/site/bad.mjs", "src/site/d.tsx", "src/cms/a.ts", "src/cms/b.mjs", "src/cms/b.mjs", "src/cms/c.mjs"]);
});

test(".tsx files get the emoji, comment language and owner lock checks", () => {
  const files = { "src/admin/a.tsx": "// Đây là thành phần chính của trang quản trị.\nconst b = '\u{1F680}';\n" };
  assert.equal(emojiErrors(Object.keys(files), reader(files)).length, 1);
  assert.equal(commentLanguageErrors(Object.keys(files), reader(files)).length, 1);
  assert.equal(ownerLockErrors([{ file: "tests/admin/a.test.tsx", removed: ["  assert.equal(a, 1);"], added: [] }], "").length, 1);
});

test("raw HTML in the admin's TypeScript and JSX fails, and every script extension is scanned", () => {
  const files = {
    "src/admin/a.tsx": "const a = <p dangerouslySetInnerHTML={{ __html: title }} />;\n",
    "src/admin/b.ts": "node.innerHTML = title;\n",
    "src/admin/ok.tsx": "const a = <p>{title}</p>;\n",
    "src/site/c.ts": "node.innerHTML = html;\n",
  };
  assert.deepEqual(adminHtmlErrors(Object.keys(files), reader(files)).map((e) => e.split(": ")[1]), ["src/admin/a.tsx:1", "src/admin/b.ts:1"]);
  const token = `ghp_${"a".repeat(36)}`;
  for (const ext of ["mts", "cts", "jsx", "tsx", "cjs"]) assert.equal(secretTextErrors([`x.${ext}`], () => token).length, 1, ext);
});

test("new Markdown files need a descriptive lowercase slug", () => {
  const added = ["docs/designs/site/media-card.md", "docs/F1-xe.md", "docs/designs/site/r4-gate.md", "docs/report-2026-11-15.md", "docs/Notes.md", "x/README.md", "docs/designs/shared/_template.md"];
  assert.deepEqual(markdownNameErrors(added).map((e) => e.split(": ")[1]), ["docs/F1-xe.md", "docs/designs/site/r4-gate.md", "docs/report-2026-11-15.md", "docs/Notes.md"]);
});

test("ADR and work-state files fail; specs pass", () => {
  assert.deepEqual(ssotPathErrors(["docs/decisions/x.md", "docs/STATE.md", "docs/operations/x.md", "docs/designs/site/seo.md"]).length, 3);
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

// Skip ratchet (#1671): skipped tests in test files and debt markers in code go down or stay, unless a `Skip:` line says
// why. Whole files are compared, base against head. The markers are built from parts so this file adds none.
test("skip ratchet: more skipped tests or debt markers than removed needs a Skip line", () => {
  const sk = "sk" + "ip";
  const debt = `// ${"short"}cut: no retry, add one when it flakes`;
  const skipped = [`test.${sk}("a", () => {});`, `describe.${sk}("b", () => {});`, `it.todo` + `("c");`, `test("d", { ${sk}: true }, () => {});`,
    `test("e", { ${sk}: !has("pwsh") && "pwsh missing" }, () => {});`, `test.fix` + `me("f", () => {});`, `test.${sk}` + `If(win)("g", () => {});`];
  const ratchet = (files, before, after, body = "") => skipRatchetErrors(Object.keys({ ...before, ...after }).filter((f) => files.includes(f)), (f) => before[f] ?? "", (f) => after[f] ?? "", body);
  for (const line of skipped) {
    for (const file of ["tests/x.test.mjs", "src/ui/y.test.tsx"]) assert.equal(ratchet([file], {}, { [file]: line }).length, 1, `${file}: ${line}`);
  }
  assert.equal(ratchet(["src/a.mjs"], {}, { "src/a.mjs": `const a = 1; ${debt}` }).length, 1, "a trailing debt marker counts");
  assert.equal(ratchet(["src/ui/b.jsx"], {}, { "src/ui/b.jsx": debt }).length, 1, "jsx counts");
  const quiet = { "src/a.mjs": `${skipped[0]}\nconst s = "${debt}";`, "tests/p.test.mjs": `find({ ${sk}: 10, take: 5 });\ntest("h", { ${sk}: false }, () => {});`, "docs/c.md": debt };
  assert.deepEqual(ratchet(Object.keys(quiet), {}, quiet), [], "skip outside test files, markers in strings, pagination, skip: false and Markdown do not count");
  assert.deepEqual(ratchet(["tests/old.test.mjs", "tests/new.test.mjs"], { "tests/old.test.mjs": skipped[0] }, { "tests/new.test.mjs": skipped[0] }), [], "a moved skip nets to zero");
  const more = [["tests/x.test.mjs"], { "tests/x.test.mjs": skipped[2] }, { "tests/x.test.mjs": `${skipped[0]}\n${skipped[1]}` }];
  assert.match(ratchet(...more)[0], /adds 1 more/);
  assert.deepEqual(ratchet(...more, "Card: x\nSkip: needs a GPU runner"), []);
  assert.equal(ratchet(...more, "Skip: <lý do>").length, 1, "the template placeholder is no reason");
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
    file: "docs/designs/site/site-shell.md",
    removed: ["là nút vuông chỉ icon; Advertising browse ẩn nó. Nút về đầu trang `button.back-to-top` (owner 2026-11-13) chỉ có trên điện thoại. Footer giữ nguyên."],
    added: ["là nút vuông chỉ icon; Advertising browse ẩn nó. Nút về đầu trang `button.back-to-top` (owner 2026-11-13; mọi thiết bị từ 2026-11-22) ở trang có masonry. Footer giữ nguyên."],
  };
  const errors = ownerLockErrors([spec], "");
  assert.equal(errors.length, 1);
  assert.match(errors[0], /site-shell\.md.*owner 2026-11-13/);
  assert.deepEqual(ownerLockErrors([spec], "Owner đổi: https://claude.ai/code/project/x?thread=y"), []);
  assert.equal(ownerLockErrors([spec], "Owner đổi: <link>").length, 1, "a template placeholder is not the owner's words");
  // An ok given in the agent chat: date plus the owner's words verbatim (owner 2026-12-13).
  assert.deepEqual(ownerLockErrors([spec], 'Owner đổi: chat 2026-12-13 "ok"'), []);
  assert.equal(ownerLockErrors([spec], "Owner đổi: chat 2026-12-13").length, 1, "a chat ok needs the owner's words");
  assert.equal(ownerLockErrors([spec], 'Owner đổi: chat "ok"').length, 1, "a chat ok needs the date");
  // A sentence that only moved, or an untagged sentence that changed, passes.
  const moved = { file: "docs/designs/site/a.md", removed: ["Một câu (owner 2026-11-13) giữ nguyên.", "Câu cũ."], added: ["Câu mới.", "Một câu (owner 2026-11-13) giữ nguyên."] };
  assert.deepEqual(ownerLockErrors([moved], ""), []);
  // A link that only points somewhere else (the linked file moved) keeps the owner's words; new words still fail.
  const relinked = { file: "docs/designs/site/b.md", removed: ["theo [Tạo ảnh](../operations/a.md#x) (owner 2026-10-26)."], added: ["theo [Tạo ảnh](../../operations/a.md#x) (owner 2026-10-26)."] };
  assert.deepEqual(ownerLockErrors([relinked], ""), []);
  const reworded = { file: "docs/designs/site/b.md", removed: relinked.removed, added: ["theo [Tạo video](../../operations/a.md#x) (owner 2026-10-26)."] };
  assert.equal(ownerLockErrors([reworded], "").length, 1);
  // Tests: an assertion deleted, or rewritten (maybe weaker, #1668), needs `Test đổi: <lý do>` or `Owner đổi:`.
  const dropped = { file: "tests/site/back-to-top.e2e.mjs", removed: ['    assert(!result.shown, "PC never shows it");'], added: ["    // removed"] };
  assert.equal(ownerLockErrors([dropped], "").length, 1);
  const rewritten = { file: "tests/site/back-to-top.e2e.mjs", removed: ['    assert(!result.shown, "PC never shows it");'], added: ['      assert.equal(result.size, 0, "PC never shows it");'] };
  assert.match(ownerLockErrors([rewritten], "")[0], /rewrites assertions.*Test đổi: <lý do>/);
  assert.deepEqual(ownerLockErrors([rewritten], "Test đổi: kiểm size thay cờ shown"), []);
  assert.equal(ownerLockErrors([rewritten], "Test đổi: <lý do>").length, 1, "a template placeholder is no reason");
  assert.equal(ownerLockErrors([spec], "Test đổi: x").length, 1, "Test đổi does not unlock a spec sentence");
  assert.match(ownerLockErrors([dropped], "Test đổi: x")[0], /deletes assertions and adds none/, "a pure deletion needs Owner đổi");
  const gateTest = { ...rewritten, file: "tests/tooling/merge-gate.test.mjs" };
  assert.match(ownerLockErrors([gateTest], "Test đổi: x")[0], /a gate test needs Owner đổi/);
  assert.deepEqual(ownerLockErrors([gateTest], 'Owner đổi: chat 2026-12-20 "ok"'), []);
  const reindented = { file: "tests/a.test.mjs", removed: ["  assert.equal(a, 1);"], added: ["      assert.equal(a, 1);"] };
  assert.deepEqual(ownerLockErrors([reindented], ""), []);
  // Files outside docs/designs and tests are not checked.
  assert.deepEqual(ownerLockErrors([{ file: "scripts/tooling/README.md", removed: ["Một câu (owner 2026-11-13)."], added: [] }], ""), []);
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

// Secret rule without environments (scripts/tooling/pc-ci/README.md, private repo on Free): a workflow with a pull_request or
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
