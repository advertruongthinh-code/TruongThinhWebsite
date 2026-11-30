// Keeps local-setup.ps1 and cloud-setup.sh on one plugin strip script and one skill source list
// (tooling-versions.json repository_urls), and checks what the strip script removes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const local = read("scripts/tooling/local-setup.ps1");
const cloud = read("scripts/tooling/cloud-setup.sh");
const strip = (text) => text.slice(text.indexOf("// strip-plugin:start"), text.indexOf("// strip-plugin:end"));
const versions = JSON.parse(read("tooling-versions.json"));
const urls = versions.repository_urls;

test("local-setup.ps1 and cloud-setup.sh share the plugin strip script", () => {
  assert.ok(strip(local).length > 200);
  assert.equal(strip(cloud), strip(local));
});

test("skill sources: cloud-setup.sh fetches exactly repository_urls, local-setup.ps1 a subset", () => {
  const cloudRepos = [...cloud.matchAll(/^fetch ([\w.-]+\/[\w.-]+) &$/gm)].map((m) => m[1]).sort();
  assert.deepEqual(cloudRepos, Object.keys(urls).sort());
  for (const [repo, url] of Object.entries(urls)) assert.equal(url, `https://github.com/${repo}.git`);
  const localRepos = [...local.matchAll(/^\s+"[\w-]+"\s+= "([\w.-]+\/[\w.-]+)"$/gm)].map((m) => m[1]);
  assert.equal(localRepos.length, 6);
  for (const repo of localRepos) assert.ok(repo in urls, `${repo} missing from repository_urls`);
});

test("cloud-setup.sh reads the skill state from skills_state_url, the skills-state branch", () => {
  assert.match(versions.skills_state_url, /\/skills-state\/tooling-skills\.json$/);
  const cloudUrl = cloud.match(/curl -fsSL --max-time \d+ (\S+tooling-skills\.json)\)/)?.[1];
  assert.equal(cloudUrl, versions.skills_state_url);
});

const run = (root) => execFileSync(process.execPath, ["-e", strip(local), root], { stdio: "pipe" });

test("the strip script removes hooks and MCP servers and keeps the rest", () => {
  const root = mkdtempSync(join(tmpdir(), "plugin-strip-"));
  try {
    for (const dir of [".claude-plugin", "hooks", "skills/a", "agents"]) mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, ".claude-plugin/plugin.json"), JSON.stringify({ name: "p", hooks: "./h.json", mcpServers: {} }));
    writeFileSync(join(root, "hooks/hooks.json"), "{}");
    writeFileSync(join(root, "hooks/helper.sh"), "echo");
    writeFileSync(join(root, ".mcp.json"), "{}");
    writeFileSync(join(root, "skills/a/SKILL.md"), "---\r\nname: a\r\nhooks:\r\n  PreToolUse:\r\n    - command: x\r\ndescription: d\r\n---\r\nhooks: body text stays\r\n");
    writeFileSync(join(root, "agents/b.md"), "---\nname: b\nhooks: {}\n---\nbody\n");
    run(root);
    assert.deepEqual(JSON.parse(readFileSync(join(root, ".claude-plugin/plugin.json"), "utf8")), { name: "p" });
    assert.equal(existsSync(join(root, "hooks/hooks.json")), false);
    assert.equal(existsSync(join(root, ".mcp.json")), false);
    assert.equal(existsSync(join(root, "hooks/helper.sh")), true);
    assert.equal(readFileSync(join(root, "skills/a/SKILL.md"), "utf8"), "---\r\nname: a\r\ndescription: d\r\n---\r\nhooks: body text stays\r\n");
    assert.equal(readFileSync(join(root, "agents/b.md"), "utf8"), "---\nname: b\n---\nbody\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the strip script removes quoted, flow-style, BOM-prefixed and LSP definitions", () => {
  const root = mkdtempSync(join(tmpdir(), "plugin-strip-"));
  try {
    for (const dir of [".claude-plugin", "skills/q", "agents"]) mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, ".claude-plugin/plugin.json"), "\uFEFF" + JSON.stringify({ name: "p", lspServers: {} }));
    writeFileSync(join(root, ".lsp.json"), "{}");
    writeFileSync(join(root, "skills/q/SKILL.md"), "\uFEFF---\n\"hooks\": {\n  PreToolUse: [x]\n}\nname: q\n'mcpServers': [a]\n---\nbody\n");
    writeFileSync(join(root, "agents/l.md"), "---\nname: l\nlspServers:\n  ts: {}\n---\n");
    run(root);
    assert.deepEqual(JSON.parse(readFileSync(join(root, ".claude-plugin/plugin.json"), "utf8")), { name: "p" });
    assert.equal(existsSync(join(root, ".lsp.json")), false);
    assert.equal(readFileSync(join(root, "skills/q/SKILL.md"), "utf8"), "\uFEFF---\nname: q\n---\nbody\n");
    assert.equal(readFileSync(join(root, "agents/l.md"), "utf8"), "---\nname: l\n---\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the strip script fails when a definition it cannot strip remains (one-line flow frontmatter)", () => {
  const root = mkdtempSync(join(tmpdir(), "plugin-strip-"));
  try {
    mkdirSync(join(root, ".claude-plugin"), { recursive: true });
    mkdirSync(join(root, "agents"));
    writeFileSync(join(root, ".claude-plugin/plugin.json"), JSON.stringify({ name: "p" }));
    writeFileSync(join(root, "agents/f.md"), "---\n{name: f, hooks: {Stop: [x]}}\n---\n");
    assert.throws(() => run(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the strip script fails when a plugin has no manifest", () => {
  const root = mkdtempSync(join(tmpdir(), "plugin-strip-"));
  try {
    assert.throws(() => run(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("marketplace plugins: cloud-setup.sh installs exactly the claude entries of marketplace_plugins", () => {
  const cloudPlugins = [...cloud.matchAll(/^mkt (\S+) (\S+)$/gm)].map((m) => `${m[1]} ${m[2]}`).sort();
  const listed = versions.marketplace_plugins.filter((e) => e.agents.includes("claude")).map((e) => `${e.marketplace} ${e.plugin}`).sort();
  assert.deepEqual(cloudPlugins, listed);
  assert.ok(local.includes("$versions.marketplace_plugins"), "local-setup.ps1 reads the same list");
});
