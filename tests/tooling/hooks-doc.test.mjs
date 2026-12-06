// docs/operations/hooks.md is the one place that explains every block and reminder a hook writes (owner 2026-12-06):
// each fixed message start exported by a hook script has a row there, each hook code a section, and every rule file an
// agent loads stays under the size Antigravity reads whole.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";

const tables = {
  "pre-tool-guard.mjs": (await import("../../scripts/tooling/pre-tool-guard.mjs")).MESSAGES,
  "stop-gate.mjs": (await import("../../scripts/tooling/stop-gate.mjs")).MESSAGES,
  "hooks/subagent.mjs": (await import("../../scripts/tooling/hooks/subagent.mjs")).MESSAGES,
  "hooks/ultracode.mjs": (await import("../../scripts/tooling/hooks/ultracode.mjs")).MESSAGES,
  "hooks/memory.mjs": (await import("../../scripts/tooling/hooks/memory.mjs")).MESSAGES,
  "hooks/evidence.mjs": (await import("../../scripts/tooling/hooks/evidence.mjs")).MESSAGES,
  "hooks/skill-line.mjs": (await import("../../scripts/tooling/hooks/skill-line.mjs")).MESSAGES,
  "hooks/session-start.mjs": (await import("../../scripts/tooling/hooks/session-start.mjs")).MESSAGES,
  "hooks/overview.mjs": (await import("../../scripts/tooling/hooks/overview.mjs")).MESSAGES,
  "hooks/pre-push.mjs": (await import("../../scripts/tooling/hooks/pre-push.mjs")).MESSAGES,
};
const doc = readFileSync("docs/operations/hooks.md", "utf8");

test("every fixed block or reminder start of a hook script has its row in hooks.md", () => {
  for (const [file, messages] of Object.entries(tables)) {
    assert.ok(Object.keys(messages ?? {}).length, `${file} exports MESSAGES`);
    for (const [key, text] of Object.entries(messages)) {
      assert.ok(doc.includes(`\`${text}\``), `${file} ${key}: no row in docs/operations/hooks.md for "${text}"`);
    }
  }
});

test("every hook code a message names has a section in hooks.md", () => {
  const codes = new Set(Object.values(tables).flatMap((m) => Object.values(m)).flatMap((text) => text.match(/HK\d+/g) ?? []));
  assert.ok(codes.size >= 12, [...codes].join(","));
  for (const code of codes) assert.match(doc, new RegExp(`^## ${code}:`, "m"), code);
});

// PrintWork trap 5: Antigravity cuts a rule file past 24,000 bytes. AGENTS.md has its own lower ceiling in qa:docs.
test("AGENTS.md and every agent-rule module stay under 24,000 bytes", () => {
  const files = ["AGENTS.md", ...readdirSync("docs/operations").filter((f) => /^agent-rule-.*\.md$/.test(f)).map((f) => `docs/operations/${f}`)];
  for (const file of files) assert.ok(statSync(file).size < 24000, `${file}: ${statSync(file).size} bytes`);
});
