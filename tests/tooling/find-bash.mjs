// On Windows, plain "bash" may be WSL's; use the Git for Windows bash next to git.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export const findBash = () => {
  if (process.platform !== "win32") return "bash";
  for (let dir = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(); dir !== dirname(dir); dir = dirname(dir)) {
    const candidate = join(dir, "bin", "bash.exe");
    if (existsSync(candidate)) return candidate;
  }
  throw new Error("Git Bash not found");
};
