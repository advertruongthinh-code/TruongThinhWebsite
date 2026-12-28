// Browser test pattern bans (ci-test-suites R15, eslint.config.mjs TEST_PATTERN_BANS, CSS_READ_BANS): fixed sleeps, wheel turns
// and direct browser launches are errors in tests/site, allowed in the harness that wraps them, and not touched outside
// tests/site, but for the fixed sleeps in tests/admin/*.e2e.mjs; reading computed CSS is an error in hard tests, allowed under `if (SOFT)` and in tests/site/soft/.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const cwd = fileURLToPath(new URL("../..", import.meta.url));
const eslint = new ESLint({ cwd });
const banned = async (code, filePath) => {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((message) => message.ruleId === "no-restricted-syntax").map((message) => message.message);
};

const cases = {
  "page.waitForTimeout(500)": /Fixed sleep/,
  "await new Promise((resolve) => setTimeout(resolve, 200))": /Fixed sleep/,
  "await sleep(300)": /Fixed sleep/,
  "await page.mouse.wheel(0, 220)": /scrollByDistance/,
  "await chromium.launch({ headless: true })": /launchBrowser/,
};

test("each banned pattern is an error in a browser test", async () => {
  for (const [code, message] of Object.entries(cases)) {
    const messages = await banned(`export async function run(page, chromium, sleep) { ${code}; }\n`, "tests/site/sample.e2e.mjs");
    assert.equal(messages.length, 1, code);
    assert.match(messages[0], message, code);
  }
});

test("CMS browser code may not write HTML from a string", async () => {
  for (const code of ["row.innerHTML = name", 'h("span", { innerHTML: name })', 'row.insertAdjacentHTML("beforeend", name)', 'row["outerHTML"] = name']) {
    assert.equal((await banned(`export const run = (row, h, name) => { ${code}; };\n`, "src/admin/sample.js")).length, 1, code);
  }
  assert.deepEqual(await banned("export const run = (row, name) => { row.textContent = name; };\n", "src/admin/sample.js"), []);
});

test("a browser test of the CMS may not sleep a fixed time; its unit tests are not touched", async () => {
  const code = "export async function run(page) { await page.waitForTimeout(500); }\n";
  assert.match((await banned(code, "tests/admin/sample.e2e.mjs"))[0] ?? "", /Fixed sleep/);
  assert.deepEqual(await banned(code, "tests/admin/sample.test.mjs"), []);
});

test("CommonJS browser tests get the same bans", async () => {
  const messages = await banned("module.exports = async (page) => { await page.waitForTimeout(100); };\n", "tests/site/sample.e2e.cjs");
  assert.equal(messages.length, 1);
});

test("the harness may wrap time and the wheel, and other folders are not touched", async () => {
  for (const code of Object.keys(cases)) {
    const body = `export async function run(page, chromium, sleep) { ${code}; }\n`;
    assert.deepEqual(await banned(body, "tests/site/harness.mjs"), [], code);
    assert.deepEqual(await banned(body, "scripts/ci/sample.mjs"), [], code);
  }
});

test("waiting for state and polling with a variable delay stay allowed", async () => {
  const code = [
    "export async function run(page, ms) {",
    "  await page.waitForFunction(() => document.body.dataset.ready === 'true');",
    "  await sleep(ms);",
    "}",
    "",
  ].join("\n");
  assert.deepEqual(await banned(code, "tests/site/sample.e2e.mjs"), []);
});

test("hard tests may not read computed CSS; owner baselines under if (SOFT) and soft files may", async () => {
  const reads = [
    "getComputedStyle(el).color",
    "await page.evaluate(() => window.getComputedStyle(document.body).opacity)",
    "await expect(locator).toHaveCSS('opacity', '1')",
  ];
  for (const read of reads) {
    const plain = `export async function run(page, el, expect, locator) { ${read}; }\n`;
    const soft = `import { SOFT } from "./harness.mjs";\nexport async function run(page, el, expect, locator) { if (SOFT) { ${read}; } if (SOFT) console.log(${read.replace(/^await /, "")}); if (SOFT && el) { ${read}; } }\n`;
    const otherBranch = `import { SOFT } from "./harness.mjs";\nexport async function run(page, el, expect, locator) { if (SOFT) {} else { ${read}; } }\n`;
    assert.match((await banned(plain, "tests/site/sample.e2e.mjs"))[0] ?? "", /Reads computed CSS/, read);
    assert.equal((await banned(otherBranch, "tests/site/sample.e2e.mjs")).length, 1, `${read}: the else branch is hard`);
    const notSoft = `import { SOFT } from "./harness.mjs";\nexport async function run(page, el, expect, locator) { if (el && SOFT) { ${read}; } if (!SOFT) { ${read}; } }\n`;
    assert.equal((await banned(notSoft, "tests/site/sample.e2e.mjs")).length, 2, `${read}: SOFT on the right of && or negated is hard`);
    assert.deepEqual(await banned(soft, "tests/site/sample.e2e.mjs"), [], `${read}: under if (SOFT)`);
    assert.deepEqual(await banned(plain, "tests/site/soft/sample.e2e.mjs"), [], `${read}: soft file`);
    assert.deepEqual(await banned(plain, "tests/site/harness.mjs"), [], `${read}: harness`);
  }
});

test("an alias, a computed name or code sent as a string reads computed CSS too", async () => {
  for (const read of [
    'window["getComputedStyle"](el).color',
    "const read = getComputedStyle",
    "const { getComputedStyle: read } = window",
    "el.computedStyleMap()",
    'await page.evaluate("getComputedStyle(document.body).color")',
    "await page.evaluate(`getComputedStyle(document.querySelector('${el}')).color`)",
  ]) {
    const code = `export async function run(page, el) { ${read}; }\n`;
    assert.match((await banned(code, "tests/site/sample.e2e.mjs"))[0] ?? "", /Reads computed CSS/, read);
    assert.deepEqual(await banned(code, "tests/site/soft/sample.e2e.mjs"), [], `${read}: soft file`);
  }
});

test("hard tests may not assert classes or snapshots", async () => {
  for (const call of ["toHaveClass(/open/)", "not.toHaveClass(/open/)", "toMatchSnapshot()", "toHaveScreenshot()"]) {
    const body = (inner) => `import { SOFT } from "./harness.mjs";\nexport async function run(expect, page) { ${inner} }\nexport const soft = SOFT;\n`;
    const line = `await expect(page).${call};`;
    assert.match((await banned(body(line), "tests/site/sample.e2e.mjs"))[0] ?? "", /classes or a snapshot/, call);
    assert.deepEqual(await banned(body(`if (SOFT) { ${line} }`), "tests/site/sample.e2e.mjs"), [], `${call}: under if (SOFT)`);
  }
});

test("SOFT comes from the harness only", async () => {
  for (const code of [
    "const SOFT = true; export { SOFT };",
    "let SOFT; SOFT = true; export { SOFT };",
    "export function run(SOFT) { return SOFT; }",
    "const { ON: SOFT } = globalThis; export { SOFT };",
    'import { MOTION as SOFT } from "./harness.mjs"; export { SOFT };',
    'import { SOFT } from "./other.mjs"; export { SOFT };',
  ]) assert.match((await banned(`${code}\n`, "tests/site/sample.e2e.mjs"))[0] ?? "", /harness\.mjs only/, code);
  for (const code of ['import { SOFT } from "./harness.mjs"; export { SOFT };', 'const { SOFT } = await import("./harness.mjs"); export { SOFT };']) {
    assert.deepEqual(await banned(`${code}\n`, "tests/site/sample.e2e.mjs"), [], code);
  }
});
