// scripts/cms/staging-diff.mjs (docs/designs/cms/cms-staging-hud.md R4) against a fake live site, and the stop before a production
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
const UNKNOWN = { state: "unknown" };

// A repository with a build in .site-output.
function site(t) {
  const repo = gitRepo(t, "tt-staging-diff-");
  mkdirSync(join(repo.dir, ".site-output"));
  writeFileSync(join(repo.dir, ".site-output/build-info.json"), '{"commit":"c","snapshotId":null,"snapshotAt":null}\n');
  return { ...repo, live: repo.run("rev-parse", "HEAD") };
}

// Runs the script with the live origin answered by `answer` and a request limit of 300 ms.
async function run(t, repo, answer) {
  const requests = [];
  const server = createServer((request, response) => { requests.push(request); answer(response); });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const preload = `const real = globalThis.fetch, limit = AbortSignal.timeout;
    AbortSignal.timeout = () => limit(300);
    globalThis.fetch = (url, options) => real(url.replace(${JSON.stringify(PUBLIC_ORIGIN)}, "http://127.0.0.1:${server.address().port}"), options);`;
  const result = await new Promise((resolve) => {
    execFile(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(preload)}`, SCRIPT], { cwd: repo.dir }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stderr }));
  });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(requests.map(({ url }) => url), ["/build-info.json"]);
  const output = (name) => JSON.parse(readFileSync(join(repo.dir, ".site-output", name), "utf8"));
  const { builtAt, ...diff } = output("staging-diff.json");
  assert.ok(Date.parse(builtAt) <= Date.now());
  assert.deepEqual(output("build-info.json"), { commit: "c", snapshotId: null, snapshotAt: null, diffBaseline: diff.baseline });
  return { diff, stderr: result.stderr };
}
const json = (body) => (response) => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(body));

test("ok: a merge gives its PR title and number, a direct commit its subject; commits inside a PR are left out", async (t) => {
  const repo = site(t);
  repo.run("checkout", "-q", "-b", "feature");
  repo.commit("a.txt", "a", "commit inside the PR");
  repo.run("checkout", "-q", "main");
  repo.run("merge", "-q", "--no-ff", "feature", "-m", "Merge pull request #12 from owner/feature", "-m", "feat: tìm \"kiếm\" $(x)\n\nmore text");
  repo.commit("b.txt", "b", "fix: direct commit\n\nbody");
  const { diff } = await run(t, repo, json({ commit: repo.live, snapshotId: "s", snapshotAt: SNAPSHOT_AT }));
  assert.deepEqual(diff, {
    baseline: { state: "ok", commit: repo.live, snapshotAt: SNAPSHOT_AT }, truncated: false, pages: [], unplaced: [],
    code: [{ title: "fix: direct commit", pr: null }, { title: "feat: tìm \"kiếm\" $(x)", pr: 12 }],
  });
});

for (const [name, extra] of [["null", { snapshotAt: null }], ["missing", {}]]) {
  test(`no-cms: snapshotAt ${name}, the code part is still there`, async (t) => {
    const repo = site(t);
    repo.commit("a.txt", "a", "feat: a");
    const { diff } = await run(t, repo, json({ commit: repo.live, ...extra }));
    assert.deepEqual(diff.baseline, { state: "no-cms", commit: repo.live });
    assert.deepEqual(diff.code, [{ title: "feat: a", pr: null }]);
  });
}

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
  put(".site-output/en/index.html", withHudTag("<body></body>"));
  assert.deepEqual(deploy("production"), { status: 1, deployed: false }, "loader tag");
  assert.deepEqual(deploy("staging"), { status: 0, deployed: true }, "loader tag");
});
