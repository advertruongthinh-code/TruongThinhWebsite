// CI evidence for tier 3 (agent-rule-verification-roles.md, ops#9 PR3g, owner 2026-11-30): a ready PR that changes
// src/site/ gets screenshots of the main routes at every SWEEP_WIDTHS width, taken by CI from the PR's own build, so the
// "Ảnh QA" evidence exists for the exact commit instead of being declared. Sideways overflow fails, as in qa:shots.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { withPreview } from "./suites.mjs";

export const ROUTES = ["/", "/en/", "/residential/", "/commercial/", "/about/", "/advertising-products/", "/news/", "/privacy/"];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2] || ".tmp/evidence-shots";
  await withPreview(async (baseUrl) => {
    execFileSync(process.execPath, ["scripts/tooling/qa-shots.mjs", ...ROUTES, "--out", out, "--label", "pr"], {
      stdio: "inherit", env: { ...process.env, BASE_URL: baseUrl },
    });
  });
}
