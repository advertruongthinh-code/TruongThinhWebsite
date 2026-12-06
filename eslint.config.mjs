// ESLint flat config (docs/specs/ci-test-suites.md R14): recommended rules only, no formatting rules.
// CI and pre-push block only errors on changed lines (scripts/tooling/hooks/lint-changed.mjs), so old errors stay until their cleanup card.
// .ts and .tsx match no block here, so ESLint skips them until the CMS thread adds its typescript-eslint block.
import js from "@eslint/js";
import globals from "globals";

const browserOnly = ["src/site/**", "src/admin/**", "design-system/**"];
// Run in both: tests/site drives pages from Node; src/cms and src/search are shared by the browser, the Worker and Node scripts.
const browserAndNode = ["tests/site/**", "src/cms/**", "src/search/**"];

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
];
