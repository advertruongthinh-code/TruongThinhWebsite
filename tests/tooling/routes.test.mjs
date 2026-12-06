// scripts/tooling/routes.json: the machine-readable model routing table (skill_routing 3.2 and the K1-K3 difficulty table,
// owner 2026-12-06). setup.mjs writes persona model and effort from it; the subagent hook checks calls against it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Read in each case, so a missing table fails every case and not the file load.
const load = () => JSON.parse(readFileSync(new URL("../../scripts/tooling/routes.json", import.meta.url), "utf8"));
let routes;
const LEVELS = ["K1", "K2", "K3"];
const rank = ({ model, effort }) => [routes.models.indexOf(model), routes.efforts.indexOf(effort)];
const notLower = (high, low) => {
  const [hm, he] = rank(high);
  const [lm, le] = rank(low);
  return hm > lm || (hm === lm && he >= le);
};

test("the model scale is haiku < sonnet < opus, with fable outside it", () => {
  routes = load();
  assert.deepEqual(routes.models, ["haiku", "sonnet", "opus"]);
  assert.ok(routes.outsideScale.includes("fable"));
  assert.ok(!routes.models.includes("fable"));
  assert.deepEqual(routes.efforts, ["low", "medium", "high", "xhigh", "max"]);
});

test("every role has a model and effort on the scale for K1, K2 and K3, and K3 is never lower than K1", () => {
  routes = load();
  assert.ok(Object.keys(routes.roles).length > 20);
  for (const [name, role] of Object.entries(routes.roles)) {
    for (const level of LEVELS) {
      assert.ok(routes.models.includes(role[level]?.model), `${name} ${level} model`);
      assert.ok(routes.efforts.includes(role[level]?.effort), `${name} ${level} effort`);
    }
    assert.ok(notLower(role.K2, role.K1), `${name}: K2 lower than K1`);
    assert.ok(notLower(role.K3, role.K2), `${name}: K3 lower than K2`);
    assert.ok(Array.isArray(role.skills), `${name} skills`);
    assert.equal(typeof role.web, "boolean", `${name} web flag`);
  }
});

test("the roles of skill_routing 3.2 the plan names are present, each persona maps to one role", () => {
  routes = load();
  for (const key of ["coordinator", "explorer", "research-web", "research-links", "general-purpose", "code-reviewer", "security-auditor",
    "test-engineer", "accessibility-auditor", "seo-reviewer", "web-performance-auditor", "qa", "impeccable-finish-reviewer",
    "impeccable-motion-reviewer", "impeccable-manual-edit-applier", "egm-design", "egm-zoom-out", "egm-inventive-catalyst",
    "egm-codebase-details", "egm-comprehension", "egm-implementation-readiness", "egm-structural", "egm-style", "egm-synthesizer",
    "egm-bootstrap-orchestrator", "goldfish-explorer", "egm-lite-spec-reviewer", "egm-lite-reviewer", "ponytail-review-prepush",
    "design-reviewer", "docs-card", "implementer", "fix-finding", "verifier", "audit", "egm-drift-report"]) {
    assert.ok(routes.roles[key], key);
  }
  const personas = Object.values(routes.roles).map((r) => r.persona).filter(Boolean);
  assert.equal(new Set(personas).size, personas.length, "one role per persona");
  // Roles that must consult modern-web-guidance carry the web flag.
  for (const key of ["qa", "test-engineer", "accessibility-auditor", "web-performance-auditor", "seo-reviewer", "impeccable-finish-reviewer"]) {
    assert.equal(routes.roles[key].web, true, key);
  }
});

test("built-in skills that start their own subagents are listed for the subagent hook", () => {
  routes = load();
  for (const skill of ["deep-research", "code-review"]) assert.ok(routes.builtinSubagentSkills.includes(skill), skill);
});
