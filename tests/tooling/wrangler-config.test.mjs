// Wrangler configs (docs/designs/cms/cms-data.md R4): no preview URLs; the admin Worker runs only for /api/* and has one Cron.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

test("preview URLs are off for every Worker", () => {
  assert.match(read("wrangler.toml"), /^preview_urls = false$/m);
  assert.equal(read("wrangler.static.toml").match(/^preview_urls = false$/gm)?.length, 2);
});

// --env="" picks the top-level (staging) config of wrangler.static.toml (docs/designs/shared/static-release.md R11).
test("deploy scripts keep their environment flags", () => {
  const { scripts } = JSON.parse(read("package.json"));
  assert.ok(scripts["deploy:demo"].endsWith('--env=""'), scripts["deploy:demo"]);
  assert.ok(scripts["release:site"].endsWith("--env production"), scripts["release:site"]);
});

// The live site reads the snapshot only in a CMS release; without inputs it builds from the repo (docs/designs/cms/cms-data.md R6).
test("the snapshot is read for staging and for a CMS release, and every deploy leaves its marker", () => {
  const workflow = read(".github/workflows/deploy-demo.yml");
  // A push or schedule run has no inputs: the target falls back to staging (scripts/tooling/pc-ci/README.md).
  assert.match(workflow, /CMS_SNAPSHOT_URL: \$\{\{ \(\(inputs\.target \|\| 'staging'\) == 'staging' \|\| inputs\.snapshot_id != ''\) && vars\.CMS_SNAPSHOT_URL \|\| '' \}\}/);
  assert.match(workflow, /- id: snapshot\n\s+if: env\.CMS_SNAPSHOT_URL != ''/);
  assert.match(workflow, /- if: steps\.snapshot\.outputs\.skip != 'true'\n(?:\s+.*\n)+?\s+run: node scripts\/cms\/write-deploy-marker\.mjs \$\{\{ inputs\.target == 'production' && 'releases' \|\| '' \}\} \.tmp\/deploy\.log/);
  // Else a release would be skipped because staging already runs the same build.
  assert.match(workflow, /STAGING_ORIGIN: \$\{\{ \(inputs\.target \|\| 'staging'\) == 'staging' && vars\.STAGING_ORIGIN \|\| '' \}\}/);
  assert.match(workflow, /group: deploy-\$\{\{ inputs\.target \|\| 'staging' \}\}/);
});

// The Cloudflare token reaches only the search index (Workers AI embeddings) and the deploy itself; build and site
// checks run without it (#1357 PR-0, docs/designs/shared/static-release.md R11).
test("only the search index and wrangler deploy steps get the Cloudflare token", () => {
  const workflow = read(".github/workflows/deploy-demo.yml");
  const deployJob = workflow.split(/\n {2}deploy:\n/)[1] ?? "";
  assert.ok(deployJob, "deploy-demo.yml has a deploy job");
  assert.doesNotMatch(deployJob.split(/\n {4}steps:\n/)[0], /CLOUDFLARE_/, "no job-level Cloudflare env on the deploy job");
  // The workflow runs the parts of build:demo one by one: change build:demo, change deploy-demo.yml with it.
  assert.equal(JSON.parse(read("package.json")).scripts["build:demo"], "pnpm prepare:site && pnpm search:index");
  const steps = workflow.split(/\n {6}- /).slice(1);
  const withToken = steps.filter((s) => /CLOUDFLARE_API_TOKEN/.test(s));
  assert.equal(withToken.length, 2, "two steps get the token");
  assert.ok(withToken.some((s) => /run: pnpm search:index\s*$/.test(s)), "one runs only pnpm search:index");
  const deploy = withToken.find((s) => s.includes("pnpm demo:wrangler deploy"));
  assert.ok(deploy, "the other runs wrangler deploy");
  assert.doesNotMatch(deploy, /qa:content|prepare:site|build:demo|search:index|qa:static/, "the deploy step builds and checks nothing");
  for (const cmd of ["pnpm qa:content", "pnpm prepare:site", "pnpm qa:static"]) {
    const step = steps.find((s) => s.includes(cmd));
    assert.ok(step, `${cmd} runs in the deploy job`);
    assert.doesNotMatch(step, /CLOUDFLARE_(API_TOKEN|ACCOUNT_ID)/, `${cmd} runs without the Cloudflare token`);
  }
});

test("the admin Worker runs first only for the API and has one Cron", () => {
  const admin = read("wrangler.toml");
  assert.match(admin, /^run_worker_first = \["\/api\/\*"\]$/m);
  assert.match(admin, /^crons = \["\* \* \* \* \*"\]$/m);
});

test("the admin Worker serves only its custom domain, not workers.dev", () => {
  const admin = read("wrangler.toml");
  assert.match(admin, /^workers_dev = false$/m);
  assert.match(admin, /^pattern = "cms\.truongthinhads\.vn"\ncustom_domain = true$/m);
});

// ADMIN_ORIGIN must name the routed host, or every admin write is refused "403 origin" (stale admin. host, 2026-11-28).
test("ADMIN_ORIGIN matches the admin Worker's custom domain", () => {
  const admin = read("wrangler.toml");
  const host = admin.match(/^pattern = "([^"]+)"$/m)?.[1];
  assert.equal(admin.match(/^ADMIN_ORIGIN = "([^"]+)"$/m)?.[1], `https://${host}`);
});

// force-trailing-slash serves /admin/status.html at /admin/status/, so a "./x.js" there resolves to /admin/status/x.js (503).
test("admin sub-pages load scripts and links by absolute /admin/ paths", () => {
  assert.match(read("wrangler.toml"), /^html_handling = "force-trailing-slash"$/m);
  for (const page of ["status", "records"]) {
    const html = read(`src/admin/${page}.html`);
    assert.doesNotMatch(html, /(?:src|href)="(?!\/|https?:|#|data:)/, `${page}.html`);
    assert.match(html, new RegExp(`<script type="module" src="/admin/${page}\\.js"></script>`), `${page}.html`);
  }
});
