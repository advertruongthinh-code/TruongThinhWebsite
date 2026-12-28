// Version numbers of the site and the CMS (docs/designs/shared/versioning.md R1, R2).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { buildVersion, VERSION } from "../../scripts/site/build-version.mjs";
import { CMS_RELEASES } from "../../src/cms/version.ts";
import { SITE_RELEASES } from "../../src/site/version.mjs";
import { gitRepo } from "./git-fixture.mjs";

test("the build number counts the merges on main; a local build has dev", (t) => {
  const repo = gitRepo(t);
  repo.run("checkout", "-q", "-b", "feature");
  repo.commit("a.txt", "a");
  repo.commit("b.txt", "b");
  repo.run("checkout", "-q", "main");
  const before = repo.run("rev-parse", "HEAD");
  repo.run("merge", "-q", "--no-ff", "feature", "-m", "merge");
  assert.equal(buildVersion("0.09", repo.run("rev-parse", "HEAD"), repo.dir), "0.09+2", "a merge counts once, whatever is in it");
  assert.equal(buildVersion("0.09", before, repo.dir), "0.09+1", "an older commit keeps its number");
  assert.equal(buildVersion("0.09", undefined, repo.dir), "0.09+dev");
  const shallow = join(repo.dir, "shallow");
  execFileSync("git", ["clone", "-q", "--depth", "1", pathToFileURL(repo.dir).href, shallow]);
  assert.throws(() => buildVersion("0.09", "HEAD", shallow), /fetch-depth: 0/);
});

test("both version files: two digits, a date, newest first, something to read", () => {
  for (const releases of [CMS_RELEASES, SITE_RELEASES]) {
    for (const { v, date, items } of releases) {
      assert.match(`${v}+dev`, VERSION);
      assert.match(date, /^\d{4}-\d\d-\d\d$/);
      assert.ok(items.length && items.every(Boolean), v);
    }
    const numbers = releases.map(({ v }) => v);
    assert.deepEqual(numbers, [...new Set(numbers)].sort().reverse());
  }
});

// Without the full history buildVersion throws and nothing deploys.
test("every workflow job that sets TT_BUILD_COMMIT checks out the full history", () => {
  for (const file of ["deploy-admin", "deploy-demo"]) {
    const job = readFileSync(new URL(`../../.github/workflows/${file}.yml`, import.meta.url), "utf8").split(/^ {2}deploy:$/m)[1];
    assert.match(job, /TT_BUILD_COMMIT:/, file);
    assert.match(job, /actions\/checkout@.*\n\s+with:\n\s+fetch-depth: 0/, file);
  }
});
