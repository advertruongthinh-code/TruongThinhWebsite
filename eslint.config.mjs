// ESLint flat config (docs/designs/shared/ci-test-suites.md R14): recommended rules only, no formatting rules.
// CI and pre-push block only errors on changed lines (scripts/tooling/hooks/lint-changed.mjs), so old errors stay until their cleanup card.
// .ts and .tsx match no block here: CMS TypeScript is checked by strict tsc only (`pnpm cms:typecheck`, R14).
import js from "@eslint/js";
import globals from "globals";

const browserOnly = ["src/site/**", "src/admin/**", "design-system/**"];
// Run in both: tests/site drives pages from Node; src/cms and src/search are shared by the browser, the Worker and Node scripts.
const browserAndNode = ["tests/site/**", "src/cms/**", "src/search/**"];

// Test patterns that make browser tests depend on machine speed or platform (ci-test-suites R15). Exported for its test.
export const TEST_PATTERN_BANS = [
  {
    selector: "CallExpression[callee.property.name='waitForTimeout']",
    message: "Fixed sleep: wait for the state instead (page.waitForFunction, settleTransitions or untilSettled from harness.mjs); to assert that nothing happens during a window, use quietFor(page, ms).",
  },
  {
    selector: "NewExpression[callee.name='Promise'] CallExpression[callee.name='setTimeout']",
    message: "Fixed sleep: wait for the state instead (page.waitForFunction, untilSettled from harness.mjs).",
  },
  {
    selector: "CallExpression[callee.name=/^(sleep|pause|delay)$/][arguments.0.type='Literal']",
    message: "Fixed sleep: wait for the state instead (page.waitForFunction, untilSettled from harness.mjs).",
  },
  {
    selector: "CallExpression[callee.property.name='wheel'][callee.object.property.name='mouse']",
    message: "Wheel turns scroll a different distance per platform (Locomotive mouseMultiplier 1 on Windows, 0.4 elsewhere): use scrollByDistance(page, dy) from harness.mjs.",
  },
  {
    selector: "CallExpression[callee.property.name='launch'][callee.object.name=/^(chromium|webkit|firefox)$/]",
    message: "Open browsers through launchBrowser({ engine }) from harness.mjs, so browser path and CPU throttle stay in one place.",
  },
];

// Hard browser tests assert behaviour, not styling (owner Testing Contract, ci-test-suites R15): reading computed CSS is an
// error outside the harness, owner baselines under `if (SOFT)` or `if (SOFT && ...)` and files in tests/site/soft/. Like every
// rule here it blocks changed lines only (lint-changed.mjs), so reads on untouched lines stay until the line is edited.
// Exported for its test.
const softBranch = "IfStatement[test.name='SOFT'] > .consequent, IfStatement[test.operator='&&'][test.left.name='SOFT'] > .consequent";
const outsideSoft = (selector) => `${selector}:not(${softBranch.split(", ").map((branch) => `${branch} ${selector}`).join(", ")})`;
// The name is banned, not the call, so an alias, window["..."] or code sent to evaluate as a string is caught too.
const CSS_READS = "getComputedStyle|computedStyleMap|toHaveCSS";
const BASELINES = "toHaveClass|toMatchSnapshot|toHaveScreenshot";
const nameOrText = (names) => [`Identifier[name=/^(${names})$/]`, `Literal[value=/\\b(${names})\\b/]`, `TemplateElement[value.raw=/\\b(${names})\\b/]`];
const softOnly = (names, message) => nameOrText(names).map((selector) => ({ selector: outsideSoft(selector), message }));
export const CSS_READ_BANS = [
  ...softOnly(CSS_READS, "Reads computed CSS: assert behaviour instead (isShown, horizontalOverflow, assertHealthy from harness.mjs); an owner-approved style baseline goes under if (SOFT) or in tests/site/soft/."),
  ...softOnly(BASELINES, "Asserts classes or a snapshot: assert behaviour instead; an owner-approved baseline goes under if (SOFT) or in tests/site/soft/."),
  // SOFT opens the soft branch, so only the harness may define it.
  ...[
    "VariableDeclarator[id.name='SOFT']",
    "AssignmentExpression[left.name='SOFT']",
    ":function > Identifier.params[name='SOFT']",
    "Property[value.name='SOFT'][key.name!='SOFT']",
    "ImportSpecifier[local.name='SOFT'][imported.name!='SOFT']",
    "ImportDeclaration:not([source.value=/harness\\.mjs$/]) > ImportSpecifier[local.name='SOFT']",
  ].map((selector) => ({ selector, message: "SOFT comes from harness.mjs only: a local one would open the soft branch in the hard gate." })),
];

export default [
  {
    ignores: [
      "**/.wrangler/**",
      ".site-output/**",
      ".tmp/**",
      ".tooling/**",
      ".claude/**",
      "graphify-out/**",
      "research/**",
    ],
  },
  { files: ["**/*.{js,mjs,cjs}"], ...js.configs.recommended },
  // .cjs keeps the commonjs default of ESLint; .js and .mjs parse as modules (src/site is ESM).
  { files: ["**/*.{js,mjs}"], languageOptions: { sourceType: "module" } },
  // require, module, exports, __dirname and __filename exist only in CommonJS, so ES modules get nodeBuiltin.
  { files: ["**/*.{js,mjs}"], ignores: browserOnly, languageOptions: { globals: globals.nodeBuiltin } },
  { files: ["**/*.cjs"], ignores: browserOnly, languageOptions: { globals: globals.node } },
  { files: [...browserOnly, ...browserAndNode], languageOptions: { globals: globals.browser } },
  // Stored XSS in the CMS: its browser test runs nightly only (suite cms-editor), so this rule blocks a PR instead (card #1718).
  {
    files: ["src/admin/**/*.{js,mjs}"],
    rules: {
      "no-restricted-syntax": ["error", ...nameOrText("innerHTML|outerHTML|srcdoc|insertAdjacentHTML").map((selector) => ({
        selector, message: "Text enters the CMS page through h() or a text node, never as HTML." }))],
    },
  },
  // The browser tests of the CMS do not load the harness; `settled(page, ms)` in editor.e2e.mjs waits until the page rests.
  {
    files: ["tests/admin/**/*.e2e.mjs"],
    rules: {
      "no-restricted-syntax": ["error", { selector: TEST_PATTERN_BANS[0].selector, message: "Fixed sleep: wait for the state instead (locator.waitFor, page.waitForFunction, settled(page, ms) in editor.e2e.mjs)." }],
    },
  },
  // Browser tests wait for state, not for time (ci-test-suites R15): fixed sleeps and wheel turns pass on one machine and
  // fail on a loaded or Windows runner. The harness owns the few primitives that must touch time or the wheel.
  {
    files: ["tests/site/**/*.{js,mjs,cjs}"],
    ignores: ["tests/site/harness.mjs"],
    rules: {
      "no-restricted-syntax": ["error", ...TEST_PATTERN_BANS],
    },
  },
  {
    files: ["tests/site/**/*.{js,mjs,cjs}"],
    ignores: ["tests/site/harness.mjs", "tests/site/soft/**"],
    rules: {
      "no-restricted-syntax": ["error", ...TEST_PATTERN_BANS, ...CSS_READ_BANS],
    },
  },
];
