// scripts/cms/staging-diff.mjs (docs/designs/cms/cms-staging-hud.md R4) against a fake live site and a fake CMS, and the stop before a production
// deploy in deploy-demo.yml (R5).
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PUBLIC_ORIGIN } from "../../scripts/site/lib-pure.mjs";
import { withHudTag } from "../../scripts/site/staging-hud.mjs";
import { findBash } from "./find-bash.mjs";
import { gitRepo } from "./git-fixture.mjs";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const SCRIPT = fileURLToPath(new URL("../../scripts/cms/staging-diff.mjs", import.meta.url));
const SNAPSHOT_AT = "2026-12-20T00:00:00.000Z";
const BUILT_AT = "2026-12-24T00:00:00.000Z";
const UNKNOWN = { state: "unknown" };
const CONTENT = {
  "news.json": [{ id: "tu-bep", slugVi: "tu-bep-moi", slugEn: "new-kitchen" }],
  "projects.json": [{ id: "can-ho", slugVi: "can-ho-am", slugEn: "warm-flat" }],
  "advertising-cards.json": [{ id: "led-1" }],
};
const NO_CHANGES = { truncated: false, items: [] };

// A repository with a build in .site-output.
function site(t) {
  const repo = gitRepo(t, "tt-staging-diff-");
  mkdirSync(join(repo.dir, ".site-output"));
  writeFileSync(join(repo.dir, ".site-output/build-info.json"), '{"commit":"c","snapshotId":null,"snapshotAt":null}\n');
  for (const [name, rows] of Object.entries(CONTENT)) writeFileSync(join(repo.dir, name), JSON.stringify(rows));
  return { ...repo, live: repo.run("rev-parse", "HEAD") };
}

// Runs the script with the live origin answered by `answer`, the CMS by `changes` and a request limit of 300 ms.
async function execute(t, repo, answer, changes) {
  const [requests, asked] = [[], []];
  const server = createServer((request, response) => {
    const cms = request.url.startsWith("/api/");
    (cms ? asked : requests).push(request);
    (cms ? changes : answer)(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const env = { ...process.env, TT_CONTENT_DIR: repo.dir, CMS_SNAPSHOT_URL: `http://127.0.0.1:${server.address().port}/api/admin/snapshot`, CMS_ACCESS_CLIENT_ID: "test-id", CMS_ACCESS_CLIENT_SECRET: "test-secret" };
  const preload = `const real = globalThis.fetch, limit = AbortSignal.timeout;
    AbortSignal.timeout = () => limit(300);
    globalThis.fetch = (url, options) => real(url.replace(${JSON.stringify(PUBLIC_ORIGIN)}, "http://127.0.0.1:${server.address().port}"), options);`;
  const result = await new Promise((resolve) => {
    execFile(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(preload)}`, SCRIPT], { cwd: repo.dir, env }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stderr }));
  });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(requests.map(({ url }) => url), ["/build-info.json"]);
  assert.equal(requests[0].headers["cf-access-client-secret"], undefined, "the live site never sees the service token");
  const output = (name) => JSON.parse(readFileSync(join(repo.dir, ".site-output", name), "utf8"));
  return { output, asked, stderr: result.stderr };
}

async function run(t, repo, answer, changes) {
  const { output, asked, stderr } = await execute(t, repo, answer, changes);
  const { builtAt, ...diff } = output("staging-diff.json");
  assert.ok(Date.parse(builtAt) <= Date.now());
  assert.deepEqual(output("build-info.json"), { commit: "c", snapshotId: null, snapshotAt: null, diffBaseline: diff.baseline });
  assert.equal(asked.length, changes ? 1 : 0, "the CMS is asked only when there is a baseline");
  return { diff, stderr };
}
const json = (body) => (response) => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(body));

test("ok: a merge gives its PR title and number, a direct commit its subject; commits inside a PR are left out", async (t) => {
  const repo = site(t);
  repo.run("checkout", "-q", "-b", "feature");
  repo.commit("a.txt", "a", "commit inside the PR");
  repo.run("checkout", "-q", "main");
  repo.run("merge", "-q", "--no-ff", "feature", "-m", "Merge pull request #12 from owner/feature", "-m", "feat: tìm \"kiếm\" $(x)\n\nmore text");
  repo.commit("b.txt", "b", "fix: direct commit\n\nbody");
  const { diff } = await run(t, repo, json({ commit: repo.live, snapshotId: "s", snapshotAt: SNAPSHOT_AT }), json(NO_CHANGES));
  assert.deepEqual(diff, {
    baseline: { state: "ok", commit: repo.live, snapshotAt: SNAPSHOT_AT }, truncated: false, pages: [], unplaced: [],
    code: [{ title: "fix: direct commit", pr: null }, { title: "feat: tìm \"kiếm\" $(x)", pr: 12 }],
  });
});

test("ok: every content change with the page that shows it; a deleted record and a shared one have none", async (t) => {
  const repo = site(t);
  const item = (type, id, kind = "edit", name = id) => ({ type, id, name, kind, pending: false, by: "an", at: BUILT_AT });
  const [news, project, card, page, logo, media, trashed, purged] = [
    item("news", "tu-bep", "new", "Tủ bếp"), item("project", "can-ho"), item("advertising-card", "led-1"), item("page-copy", "home"), item("client-logo", "bcj"),
    item("media", "m1"), item("advertising-card", "led-2", "delete"), item("news", "cu", "delete", null),
  ];
  // Published after the snapshot of this build was taken: the build does not have it.
  const late = item("news", "chua-dung", "new");
  writeFileSync(join(repo.dir, ".site-output/build-info.json"), JSON.stringify({ commit: "c", snapshotId: "i", snapshotAt: BUILT_AT }));
  const { output, asked, stderr } = await execute(t, repo, json({ commit: repo.live, snapshotAt: SNAPSHOT_AT }), json({ truncated: true, items: [news, late, project, card, page, logo, media, trashed, purged] }));
  assert.equal(stderr, "");
  assert.deepEqual(asked.map(({ url, headers }) => [url, headers["cf-access-client-secret"]]), [
    [`/api/admin/snapshot?${new URLSearchParams({ part: "changes", since: SNAPSHOT_AT, until: BUILT_AT })}`, "test-secret"],
  ]);
  const diff = output("staging-diff.json");
  delete diff.builtAt;
  assert.deepEqual(diff, {
    baseline: { state: "ok", commit: repo.live, snapshotAt: SNAPSHOT_AT }, truncated: true, code: [],
    pages: [
      { url: "/news/tu-bep-moi/", urlEn: "/en/news/new-kitchen/", name: "Tủ bếp", items: [news] },
      { url: "/projects/can-ho-am/", urlEn: "/en/projects/warm-flat/", name: "can-ho", items: [project] },
      { url: "/advertising-products/p/led-1/", urlEn: "/en/advertising-products/p/led-1/", name: "led-1", items: [card] },
      { url: "/", urlEn: "/en/", name: "home", items: [page] },
    ],
    unplaced: [logo, media, trashed, purged],
  });
});

for (const [name, changes, message] of [
  ["HTTP 500", (response) => response.writeHead(500).end(), /snapshot changes: HTTP 500/],
  ["no answer in time", () => {}, /timeout/],
  ["publishing is paused", (response) => response.writeHead(423).end(), /HTTP 423/],
]) {
  test(`unknown, exit 0: the CMS, ${name}`, async (t) => {
    const repo = site(t);
    repo.commit("a.txt", "a", "feat: a");
    const { diff, stderr } = await run(t, repo, json({ commit: repo.live, snapshotAt: SNAPSHOT_AT }), changes);
    assert.deepEqual(diff, { baseline: UNKNOWN, truncated: false, pages: [], unplaced: [], code: [] });
    assert.match(stderr, message);
  });
}

for (const [name, extra] of [["null", { snapshotAt: null }], ["missing", {}]]) {
  test(`no-cms: snapshotAt ${name}, the code part is still there`, async (t) => {
    const repo = site(t);
    repo.commit("a.txt", "a", "feat: a");
    const { diff } = await run(t, repo, json({ commit: repo.live, ...extra }));
    assert.deepEqual(diff.baseline, { state: "no-cms", commit: repo.live });
    assert.deepEqual(diff.code, [{ title: "feat: a", pr: null }]);
  });
}

test("the versions of both sites go into the files; text of another shape does not", async (t) => {
  for (const [version, kept] of [["0.01+1930", { version: "0.01+1930" }], ["<b>1</b>", {}]]) {
    const repo = site(t);
    writeFileSync(join(repo.dir, ".site-output/build-info.json"), JSON.stringify({ commit: "c", snapshotAt: null, version: "0.02+1937" }));
    const { output } = await execute(t, repo, json({ commit: repo.live, version }));
    const { version: own, baseline } = output("staging-diff.json");
    assert.deepEqual([own, baseline], ["0.02+1937", { state: "no-cms", commit: repo.live, ...kept }]);
    assert.deepEqual(output("build-info.json").diffBaseline, baseline);
  }
});

for (const [name, answer, message] of [
  ["HTTP 500", (response) => response.writeHead(500).end(), /HTTP 500/],
  ["no answer in time", () => {}, /timeout/],
  ["a body that is not JSON", (response) => response.writeHead(200).end("<html>"), /JSON/],
  ["no commit in build-info.json", json({ commit: null, snapshotAt: SNAPSHOT_AT }), /bad commit/],
  ["a live commit that is not in this checkout", json({ commit: "d".repeat(40), snapshotAt: SNAPSHOT_AT }), /merge-base/],
  ["a snapshotAt that is not a time", (response) => json({ commit: "d".repeat(40), snapshotAt: "x".repeat(99) })(response), /bad snapshotAt/],
]) {
  test(`unknown, exit 0: ${name}`, async (t) => {
    const { diff, stderr } = await run(t, site(t), answer);
    assert.deepEqual(diff, { baseline: UNKNOWN, truncated: false, pages: [], unplaced: [], code: [] });
    assert.match(stderr, message);
  });
}

// commit-tree adds a commit to the repository and leaves the branch and the build folder alone.
for (const [name, parent] of [["with another history", []], ["newer than this build", ["-p", "HEAD"]]]) {
  test(`unknown: a live commit ${name}`, async (t) => {
    const repo = site(t);
    const commit = repo.run("commit-tree", "HEAD^{tree}", ...parent, "-m", "live");
    const { diff } = await run(t, repo, json({ commit, snapshotAt: SNAPSHOT_AT }));
    assert.deepEqual([diff.baseline, diff.code], [UNKNOWN, []]);
  });
}

const steps = read(".github/workflows/deploy-demo.yml").split(/\n {6}- /);

test("the diff is written after the build, before the deploy, for staging only, and never stops the run", () => {
  const at = (text) => steps.findIndex((step) => step.includes(text));
  const diff = at("run: node scripts/cms/staging-diff.mjs");
  assert.ok(at("pnpm prepare:site") < diff && diff < at("demo:wrangler deploy"));
  assert.match(steps[diff], /^if: \(inputs\.target \|\| 'staging'\) == 'staging' && steps\.snapshot\.outputs\.skip != 'true'\n\s+continue-on-error: true\n/);
});

test("the deploy step stops a production build that contains a staging HUD file", (t) => {
  // The folder the step checks is the one wrangler uploads.
  assert.match(read("wrangler.static.toml"), /^directory = "\.site-output"$/m);
  const script = steps.find((step) => step.includes("demo:wrangler deploy")).split("run: |\n")[1];
  const { dir, put } = gitRepo(t, "tt-staging-stop-");
  mkdirSync(join(dir, ".tmp"));
  const deploy = (TARGET) => {
    const { status, stdout } = spawnSync(findBash(), ["-c", `pnpm() { echo "deployed $*"; }\n${script}`], { cwd: dir, env: { ...process.env, TARGET }, encoding: "utf8" });
    return { status, deployed: stdout.includes("deployed demo:wrangler deploy") };
  };
  put(".site-output/index.html", "x");
  assert.deepEqual(deploy("production"), { status: 0, deployed: true });
  for (const file of ["staging-diff.json", "staging-hud.js", "assets/staging-hud.js"]) {
    put(`.site-output/${file}`, "x");
    assert.deepEqual(deploy("production"), { status: 1, deployed: false }, file);
    assert.deepEqual(deploy("staging"), { status: 0, deployed: true }, file);
    rmSync(join(dir, ".site-output", file));
  }
  // The loader tag alone, without the files.
  put(".site-output/en/index.html", withHudTag("<head></head>"));
  assert.deepEqual(deploy("production"), { status: 1, deployed: false }, "loader tag");
  assert.deepEqual(deploy("staging"), { status: 0, deployed: true }, "loader tag");
});
