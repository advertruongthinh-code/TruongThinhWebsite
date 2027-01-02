// The staging HUD never reaches the live site (docs/designs/cms/cms-staging-hud.md R5): a build without TT_STAGING_HUD has neither
// its files nor its loader tag, and the flag changes nothing else.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { projectRoot } from "../../scripts/site/lib.mjs";

const SCRIPT = "scripts/site/prepare-static-assets.mjs";
const env = (extra) => ({ ...process.env, TARGET: "", TT_TEST_CARDS: "", TT_STAGING_HUD: "", TT_SITE_OUT: "", ...extra });

test("the HUD is in a build with TT_STAGING_HUD only, as one file and one tag per page", (t) => {
  // prepare:site writes only to a direct child of the repository root.
  const build = (extra) => {
    const out = mkdtempSync(path.join(projectRoot, ".site-output-hud-"));
    t.after(() => rmSync(out, { recursive: true, force: true }));
    execFileSync(process.execPath, [SCRIPT], { cwd: projectRoot, env: env({ TT_SITE_OUT: out, ...extra }), stdio: "pipe" });
    return { files: readdirSync(out, { recursive: true }).sort(), read: (file) => readFileSync(path.join(out, file)) };
  };
  const live = build({});
  const staging = build({ TT_STAGING_HUD: "1", TARGET: "staging" });

  assert.deepEqual(live.files.filter((file) => /staging-(hud|diff)/.test(file)), []);
  assert.deepEqual(staging.files.filter((file) => !live.files.includes(file)), ["staging-hud.js"]);
  assert.deepEqual(live.files.filter((file) => !staging.files.includes(file)), []);

  const pages = live.files.filter((file) => file.endsWith(".html"));
  assert.ok(pages.length > 0);
  for (const page of pages) {
    const [plain, tagged] = [live, staging].map(({ read }) => read(page).toString());
    assert.ok(!plain.includes("staging-hud"), `${page}: HUD tag without the flag`);
    assert.equal(tagged.replace('<script type="module" src="/staging-hud.js"></script></head>', "</head>"), plain, page);
    assert.notEqual(tagged, plain, page);
  }
  for (const file of live.files.filter((name) => /\.(m?js|css|json|xml|txt)$|(^|\/)_\w+$/.test(name))) assert.ok(live.read(file).equals(staging.read(file)), file);
});

test("a production build refuses TT_STAGING_HUD", () => {
  const { status, stderr } = spawnSync(process.execPath, [SCRIPT], { cwd: projectRoot, env: env({ TT_STAGING_HUD: "1", TARGET: "production" }), encoding: "utf8" });
  assert.notEqual(status, 0);
  assert.match(stderr, /TT_STAGING_HUD must not reach the live site/);
});

// With TT_SITE_OUT the fresh build goes elsewhere and wrangler uploads whatever .site-output still holds, maybe a HUD build.
test("a release by hand stops while the shell still has TT_STAGING_HUD or TT_SITE_OUT", () => {
  const guard = JSON.parse(readFileSync("package.json", "utf8")).scripts["release:site"].match(/^node -e "([^"]+)" && /)?.[1];
  assert.ok(guard, "release:site starts with the guard");
  const exit = (extra) => spawnSync(process.execPath, ["-e", guard], { env: env({ TT_CONTENT_DIR: "/snapshot", ...extra }) }).status;
  assert.deepEqual([exit({ TT_STAGING_HUD: "1" }), exit({ TT_SITE_OUT: "/x" }), exit({})], [1, 1, 0]);
  // Without a CMS snapshot the build takes the content of the repo and puts old content over the live site (static-release R11).
  assert.equal(exit({ TT_CONTENT_DIR: "" }), 1);
});
