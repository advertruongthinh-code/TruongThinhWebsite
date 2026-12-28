// `0.01+1937` (docs/designs/shared/versioning.md R1): the number in the version file, then the count of merges on main up to the commit of
// the build, so staging and the live site show one number for one commit. A build without a commit is `0.01+dev`.
import { execFileSync } from "node:child_process";

export const VERSION = /^\d+\.\d\d\+(\d+|dev)$/;

export function buildVersion(v, commit, cwd) {
  if (!commit) return `${v}+dev`;
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  if (git("rev-parse", "--is-shallow-repository") === "true") throw new Error("the build number needs the full history: check out with fetch-depth: 0");
  return `${v}+${git("rev-list", "--count", "--first-parent", commit)}`;
}
