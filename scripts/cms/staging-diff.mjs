// What the staging build has that the live site does not (docs/designs/cms/cms-staging-hud.md R4): writes staging-diff.json into
// .site-output and adds the baseline it used to build-info.json there. Runs after prepare:site, for the staging target only.
// A failed step gives the baseline state "unknown"; it never stops the build.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { PUBLIC_ORIGIN } from "../site/lib-pure.mjs";

const BUILD_INFO = ".site-output/build-info.json";

// The live site is public: no Access header is sent.
async function liveBaseline() {
  const response = await fetch(`${PUBLIC_ORIGIN}/build-info.json`, { headers: { "User-Agent": "tt-cms-ci" }, redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (response.status !== 200) throw new Error(`live build-info.json: HTTP ${response.status}`);
  const { commit, snapshotAt } = await response.json();
  // The commit goes into a git argument.
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("live build-info.json: bad commit");
  return snapshotAt ? { state: "ok", commit, snapshotAt } : { state: "no-cms", commit };
}

// GitHub writes the PR title as the body of its merge commit. git fails when the live commit is not in this checkout.
function codeSince(commit) {
  const log = execFileSync("git", ["log", "--first-parent", "-z", "--format=%s%n%b", `${commit}..HEAD`], { encoding: "utf8" });
  return log.split("\0").filter(Boolean).map((message) => {
    const [subject, ...body] = message.split("\n").map((line) => line.trim()).filter(Boolean);
    const pr = /^Merge pull request #(\d+) from /.exec(subject)?.[1];
    return pr ? { title: body[0] ?? subject, pr: Number(pr) } : { title: subject, pr: null };
  });
}

let baseline;
let code;
try {
  baseline = await liveBaseline();
  code = codeSince(baseline.commit);
} catch (error) {
  console.error(`staging-diff: ${error.message}`);
  baseline = { state: "unknown" };
  code = [];
}
// pages, unplaced and truncated get their data in step P1, with snapshot?part=changes (card #1510).
const diff = { baseline, builtAt: new Date().toISOString(), truncated: false, pages: [], unplaced: [], code };
writeFileSync(".site-output/staging-diff.json", `${JSON.stringify(diff)}\n`);
writeFileSync(BUILD_INFO, `${JSON.stringify({ ...JSON.parse(readFileSync(BUILD_INFO, "utf8")), diffBaseline: baseline })}\n`);
console.log(`staging-diff: baseline ${baseline.state}, ${code.length} code changes`);
