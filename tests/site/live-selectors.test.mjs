// Browser tests query only names the site still produces (ci-test-suites R19). A test that looks for a class or data-*
// attribute nobody produces can never fail: "count is 0" always holds, a probe of a removed element always reads nothing.
// A feature that must stay removed is guarded once, statically, by REMOVED in removed-features.test.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import test from "node:test";
import { VENDOR, isProduced, namesIn, producerText, read, siteProducerText } from "./selector-producers.mjs";

// Selector arguments of DOM queries in page code and of Playwright locators in test code.
const QUERY = /\b(?:querySelector(?:All)?|closest|matches|locator|\$\$?|\$\$?eval|waitForSelector)(?:\?\.)?\(\s*(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g;
const QUERY_STRIP = new RegExp(QUERY.source, "g");

// Files the CI suites run (tests/ci-suites.json); tests in `manual` are checked when they move into a suite.
const manifest = JSON.parse(readFileSync(new URL("../ci-suites.json", import.meta.url), "utf8"));
const inSuites = Object.values(manifest.suites).flatMap((suite) => suite.tests)
  .flatMap((cmd) => cmd.match(/tests\/site\/[\w./*-]+/g) ?? []);
const tests = read("tests/site", /\.(mjs|cjs)$/).filter(({ file }) => inSuites.some((glob) => matchesGlob(file, glob)));

const deadNames = () => tests.flatMap(({ file, text }) => {
  // Names the test creates itself (fixture markup, setAttribute) count as produced for that test.
  const own = producerText([{ file, text: text.replace(QUERY_STRIP, "") }]);
  const names = [...text.matchAll(QUERY)]
    // Template literals with ${} build the selector at run time; their fixed parts are still checked.
    .flatMap((m) => namesIn(m[2].replace(/\$\{[^}]*\}/g, " ")));
  return [...new Set(names)]
    .filter((name) => !VENDOR.test(name) && !isProduced(name, siteProducerText()) && !isProduced(name, own))
    .map((name) => `${file}: ${name}`);
});

test("browser tests query only names the site produces", () => {
  assert.ok(tests.some(({ file }) => file.startsWith("tests/site/soft/")), "the soft baselines are scanned too");
  const dead = deadNames();
  assert.deepEqual(dead, [], `Test selectors with no producer in src/site or scripts/site; the check can never fail. Delete it, point it at the live element, or guard a removed feature in removed-features.test.mjs:\n${dead.join("\n")}`);
});
