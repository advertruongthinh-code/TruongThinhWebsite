// Browser test pattern bans (ci-test-suites R15, eslint.config.mjs TEST_PATTERN_BANS): fixed sleeps, wheel turns and direct
// browser launches are errors in tests/site, allowed in the harness that wraps them, and not touched outside tests/site.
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
