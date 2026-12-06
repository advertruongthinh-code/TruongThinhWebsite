// scripts/tooling/setup.mjs (docs/operations/TOOLING.md): installs the agent tool stack into the project from the pinned
// skill sources. Every case runs the real script against a throw-away project whose sources are local Git repositories
// and whose origin carries a skills-state branch, with SETUP_OFFLINE=1 so no runtime is downloaded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SETUP = join(repoRoot, "scripts", "tooling", "setup.mjs");
// Read when a case needs it, so a missing table fails that case and not the whole file.
const routes = () => JSON.parse(readFileSync(join(repoRoot, "scripts", "tooling", "routes.json"), "utf8"));
const SKILL_VERSION = "2026_11_16-268fb9ea";

const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8" }).trim();
const write = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const read = (file) => readFileSync(file, "utf8");

// One source repository per catalogue entry the tests use; files maps a path to its content.
function source(dir, files) {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  for (const [path, text] of Object.entries(files)) write(join(dir, path), text);
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "v1");
  return git(dir, "rev-parse", "HEAD");
}
function commit(dir, files) {
  for (const [path, text] of Object.entries(files)) write(join(dir, path), text);
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "next");
  return git(dir, "rev-parse", "HEAD");
}

const EGM = {
  ".claude-plugin/plugin.json": JSON.stringify({ name: "egm", hooks: { Stop: [] } }),
  "skills/egm-draft/SKILL.md": "---\nname: egm-draft\ndisable-model-invocation: true\ndescription: Drafts a design.\n---\nRead ${CLAUDE_PLUGIN_ROOT}/docs/claude.md, then resources/execution_instructions.md and agents/synthesizer.md.\n",
  "skills/egm-in-chat/SKILL.md": "---\nname: egm-in-chat\ndescription: Codex only.\n---\nbody\n",
  "agents/synthesizer.md": "---\nname: egm-synthesizer\ndescription: Aggregates findings.\n---\nFollow resources/execution_instructions.md.\n",
  "docs/claude.md": "Plugin root: ${CLAUDE_PLUGIN_ROOT}/docs\n",
  "resources/execution_instructions.md": "Steps.\n",
};
const CAVEMAN = {
  ".claude-plugin/plugin.json": JSON.stringify({ name: "caveman", hooks: { SessionStart: [] } }),
  "skills/caveman/SKILL.md": "---\nname: caveman\ndescription: Terse voice.\nhooks:\n  SessionStart:\n    - command: x\n---\nbody\n",
  "skills/compile.mjs": "// not a skill\n",
  "agents/cavecrew-builder.md": "---\nname: cavecrew-builder\ndescription: Builds.\n---\nbody\n",
  "agents/compile.mjs": "// not a persona\n",
  "commands/caveman-init.md": "Initialise caveman.\n",
  "commands/caveman.toml": "description = \"gemini\"\n",
};
const AGENT_SKILLS = {
  "skills/code-review-and-quality/SKILL.md": "---\nname: code-review-and-quality\ndescription: Reviews code.\n---\nSee [the checklist](references/checklist.md).\n",
  "skills/code-review-and-quality/references/checklist.md": "items\n",
  "agents/code-reviewer.md": "---\nname: code-reviewer\ndescription: Senior reviewer.\n---\nbody\n",
  ".claude/commands/review.md": "Review the diff.\n",
  ".claude/commands/ship.md": "Ship it.\n",
};
const ADHD = {
  "skills/i-have-adhd/SKILL.md": "---\nname: i-have-adhd\ndescription: 'Shape output. Invoke with /i-have-adhd; stays on.'\ndisable-model-invocation: true\n---\nbody\n",
};
const MWG = {
  "package.json": JSON.stringify({ name: "modern-web-guidance", version: "1.0.2" }),
  "skills/modern-web-guidance/SKILL.md": `---\nname: modern-web-guidance\ndescription: Web guidance.\n---\nnpx -y modern-web-guidance@latest search "<query>" --skill-version ${SKILL_VERSION}\nnpx -y modern-web-guidance@latest retrieve "<id>"\n`,
};
const REPOS = {
  "google/elephant-goldfish-model": EGM,
  "juliusbrussee/caveman": CAVEMAN,
  "addyosmani/agent-skills": AGENT_SKILLS,
  "ayghri/i-have-adhd": ADHD,
  "GoogleChrome/modern-web-guidance": MWG,
};

// Every installer an accidental online path could start resolves first to a stub that fails (exit 97), so a test never
// installs into the real user scope; the stubs are checked to be the ones PATH resolves.
const INSTALLERS = ["claude", "npm", "npx", "pnpm", "uv", "uvx", "pip", "python", "python3", "pwsh", "corepack"];
function isolatedEnv(dir, extra) {
  const bin = join(dir, "bin");
  mkdirSync(bin, { recursive: true });
  for (const name of INSTALLERS) {
    if (process.platform === "win32") writeFileSync(join(bin, `${name}.cmd`), "@exit /b 97\r\n");
    else writeFileSync(join(bin, name), "#!/bin/sh\nexit 97\n", { mode: 0o755 });
  }
  writeFileSync(join(dir, "gitconfig"), "");
  const sep = process.platform === "win32" ? ";" : ":";
  const env = { ...process.env, PATH: `${bin}${sep}${process.env.PATH ?? process.env.Path}`, SETUP_OFFLINE: "1",
    GIT_CONFIG_GLOBAL: join(dir, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1", npm_config_prefix: join(dir, "npm-prefix"),
    npm_config_cache: join(dir, "npm-cache"), UV_CACHE_DIR: join(dir, "uv-cache"), CLAUDE_CODE_EFFORT_LEVEL: "", CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "", ...extra };
  delete env.Path;
  for (const name of ["npm", "uv", "claude", "pwsh"]) {
    const found = spawnSync(process.platform === "win32" ? "where" : "which", [name], { env, encoding: "utf8" }).stdout.split(/\r?\n/)[0];
    assert.ok(found.startsWith(bin), `${name} resolves to ${found}, not the stub`);
  }
  return env;
}

// A project root (a Git clone whose origin has skills-state), its sources, and a user scope directory.
function fixture({ extraUrls = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "setup-"));
  const shas = {};
  const urls = {};
  for (const [repo, files] of Object.entries(REPOS)) {
    const path = join(dir, "sources", repo.replace("/", "__"));
    shas[repo] = source(path, files);
    urls[repo] = path;
  }
  const origin = join(dir, "origin.git");
  git(dir, "init", "-q", "--bare", "-b", "main", origin);
  const root = join(dir, "project");
  mkdirSync(root);
  git(root, "init", "-q", "-b", "main");
  write(join(root, "tooling-versions.json"), JSON.stringify({ repository_urls: { ...urls, ...extraUrls } }, null, 2));
  write(join(root, ".gitignore"), ".tooling/\n.claude/skills/\n.claude/agents/\n.claude/commands/\n.claude/docs/\n.claude/resources/\n.agents/skills/\n.agents/agents/\n.agents/docs/\n.agents/resources/\n.mcp.json\n");
  write(join(root, "AGENTS.md"), "Caveman runs on `/caveman-init` only.\n");
  git(root, "add", "-A");
  git(root, "commit", "-qm", "project");
  git(root, "remote", "add", "origin", origin);
  git(root, "push", "-q", "origin", "main");
  const state = (adopted) => {
    const tmp = join(dir, "state");
    rmSync(tmp, { recursive: true, force: true });
    git(dir, "clone", "-q", origin, tmp);
    const exists = git(tmp, "ls-remote", "origin", "skills-state");
    if (exists) git(tmp, "checkout", "-q", "skills-state");
    else git(tmp, "checkout", "-q", "--orphan", "skills-state");
    const json = Object.fromEntries(Object.entries(adopted).map(([repo, sha]) => [repo, { adopted: sha, candidate: sha, candidate_seen: "2026-11-01" }]));
    write(join(tmp, "tooling-skills.json"), JSON.stringify(json, null, 2));
    git(tmp, "add", "tooling-skills.json");
    git(tmp, "commit", "-qm", "state");
    git(tmp, "push", "-q", "origin", "skills-state");
  };
  state(shas);
  const user = join(dir, "user");
  mkdirSync(user);
  const claude = join(dir, "fake-claude.mjs");
  // Lists the project skill directories the way `claude -p "/context"` reports them in system/init.
  write(claude, `import { readdirSync, existsSync } from "node:fs";
const dir = ".claude/skills";
const skills = existsSync(dir) ? readdirSync(dir) : [];
console.log(JSON.stringify({ type: "system", subtype: "init", skills }));
console.log(JSON.stringify({ type: "result", subtype: "success", num_turns: 0 }));
`);
  const env = isolatedEnv(dir, { SETUP_ROOT: root, SETUP_CLAUDE: claude, CLAUDE_CONFIG_DIR: user, HOME: user, USERPROFILE: user });
  const run = (...args) => spawnSync(process.execPath, [SETUP, ...args], { cwd: root, encoding: "utf8", env });
  return { dir, root, user, shas, urls, run, state, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
const ok = (result) => assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
const failed = (result, pattern) => {
  assert.notEqual(result.status, 0, `${result.stdout}\n${result.stderr}`);
  if (pattern) assert.match(`${result.stdout}\n${result.stderr}`, pattern);
};
const frontmatter = (text) => text.match(/^---\n([\s\S]*?)\n---/)[1];

test("install puts skills, personas, commands and EGM references in place for Claude Code and Antigravity", () => {
  const f = fixture();
  try {
    ok(f.run());
    const claude = join(f.root, ".claude");
    for (const path of ["skills/egm-draft/SKILL.md", "skills/caveman/SKILL.md", "skills/code-review-and-quality/references/checklist.md",
      "skills/i-have-adhd/SKILL.md", "skills/modern-web-guidance/SKILL.md", "agents/synthesizer.md", "agents/code-reviewer.md",
      "agents/cavecrew-builder.md", "commands/review.md", "commands/caveman-init.md", "docs/claude.md", "resources/execution_instructions.md"]) {
      assert.ok(existsSync(join(claude, path)), path);
    }
    // Codex-only skill, the Gemini command format, helper scripts and the /ship command (the release gate is the repo's) stay out.
    for (const path of ["skills/egm-in-chat", "skills/compile.mjs", "agents/compile.mjs", "commands/caveman.toml", "commands/ship.md"]) {
      assert.equal(existsSync(join(claude, path)), false, path);
    }
    // Antigravity gets the same skills and personas except caveman, which is user-invoked on Claude Code only.
    const agents = join(f.root, ".agents");
    for (const path of ["skills/egm-draft/SKILL.md", "agents/synthesizer.md", "docs/claude.md", "skills/modern-web-guidance/SKILL.md"]) {
      assert.ok(existsSync(join(agents, path)), path);
    }
    assert.equal(existsSync(join(agents, "skills/caveman")), false);
    assert.equal(existsSync(join(agents, "agents/cavecrew-builder.md")), false);
    // Every install source sits at its pinned commit under .tooling/upstream.
    const state = JSON.parse(read(join(f.root, ".tooling", "installed.json")));
    for (const [repo, sha] of Object.entries(f.shas)) assert.equal(state.sources[repo], sha, repo);
  } finally {
    f.cleanup();
  }
});

test("EGM paths are rewritten for the project layout, and a second run changes nothing", () => {
  const f = fixture();
  try {
    ok(f.run());
    const skill = read(join(f.root, ".claude/skills/egm-draft/SKILL.md"));
    assert.match(skill, /Read \.\.\/\.\.\/docs\/claude\.md, then \.\.\/\.\.\/resources\/execution_instructions\.md and \.\.\/\.\.\/agents\/synthesizer\.md\./);
    assert.match(read(join(f.root, ".claude/agents/synthesizer.md")), /Follow \.claude\/resources\/execution_instructions\.md\./);
    assert.match(read(join(f.root, ".agents/agents/synthesizer.md")), /Follow \.agents\/resources\/execution_instructions\.md\./);
    assert.doesNotMatch(read(join(f.root, ".claude/docs/claude.md")), /CLAUDE_PLUGIN_ROOT/);
    const snapshot = (dir) => readdirSync(dir, { recursive: true }).filter((p) => p.endsWith(".md")).sort().map((p) => [p, read(join(dir, p))]);
    const before = snapshot(join(f.root, ".claude"));
    ok(f.run());
    assert.deepEqual(snapshot(join(f.root, ".claude")), before);
  } finally {
    f.cleanup();
  }
});

test("invocation flags, persona routes, the pinned modern-web-guidance CLI and plugin hooks", () => {
  const f = fixture();
  try {
    ok(f.run());
    const caveman = frontmatter(read(join(f.root, ".claude/skills/caveman/SKILL.md")));
    assert.match(caveman, /^disable-model-invocation: true$/m);
    assert.doesNotMatch(caveman, /hooks/, "a hook defined in a skill is stripped");
    assert.match(frontmatter(read(join(f.root, ".claude/skills/egm-draft/SKILL.md"))), /^disable-model-invocation: true$/m);
    const adhd = read(join(f.root, ".claude/skills/i-have-adhd/SKILL.md"));
    assert.doesNotMatch(adhd, /disable-model-invocation/);
    assert.doesNotMatch(adhd, /Invoke with \/i-have-adhd;/);
    // Persona model and effort come from routes.json (the role's K1 row).
    const reviewer = frontmatter(read(join(f.root, ".claude/agents/code-reviewer.md")));
    const route = Object.values(routes().roles).find((r) => r.persona === "code-reviewer").K1;
    assert.match(reviewer, new RegExp(`^model: ${route.model}$`, "m"));
    assert.match(reviewer, new RegExp(`^effort: ${route.effort}$`, "m"));
    // The skill calls the CLI pinned in .tooling, never npx @latest, and keeps its --skill-version.
    const mwg = read(join(f.root, ".claude/skills/modern-web-guidance/SKILL.md"));
    assert.doesNotMatch(mwg, /@latest/);
    assert.match(mwg, /\.tooling\/node\/node_modules\/modern-web-guidance\/skills\/modern-web-guidance\/modern-web\.mjs" search "<query>" --skill-version 2026_11_16-268fb9ea/);
  } finally {
    f.cleanup();
  }
});

test("a persona whose hook definition cannot be stripped fails the install", () => {
  const f = fixture();
  try {
    const egm = f.urls["google/elephant-goldfish-model"];
    const sha = commit(egm, { "agents/flow.md": "---\n{name: egm-flow, hooks: {Stop: [x]}}\n---\nbody\n" });
    f.state({ ...f.shas, "google/elephant-goldfish-model": sha });
    failed(f.run(), /hook, MCP or LSP definition remains/i);
  } finally {
    f.cleanup();
  }
});

test("--check passes on a fresh install, and fails when a flag is removed", () => {
  const f = fixture();
  try {
    ok(f.run());
    ok(f.run("--check"));
    const file = join(f.root, ".claude/skills/caveman/SKILL.md");
    write(file, read(file).replace("disable-model-invocation: true\n", ""));
    failed(f.run("--check"), /caveman/);
  } finally {
    f.cleanup();
  }
});

test("--check fails when a relative path in an installed skill is broken", () => {
  const f = fixture();
  try {
    ok(f.run());
    rmSync(join(f.root, ".claude/skills/code-review-and-quality/references/checklist.md"));
    failed(f.run("--check"), /references\/checklist\.md/);
  } finally {
    f.cleanup();
  }
});

test("a source with no pinned commit in skills-state or SEED fails install and --check", () => {
  const f = fixture({ extraUrls: { "nobody/unpinned-skills": "https://example.invalid/unpinned.git" } });
  try {
    failed(f.run(), /nobody\/unpinned-skills/);
    failed(f.run("--check"), /nobody\/unpinned-skills/);
  } finally {
    f.cleanup();
  }
});

test("--check fails when the installed source checkout is not the pinned commit", () => {
  const f = fixture();
  try {
    ok(f.run());
    const checkout = readdirSync(join(f.root, ".tooling", "upstream")).map((d) => join(f.root, ".tooling", "upstream", d))
      .find((d) => existsSync(join(d, "skills", "i-have-adhd")));
    write(join(checkout, "skills/i-have-adhd/extra.md"), "x\n");
    git(checkout, "add", "-A");
    git(checkout, "commit", "-qm", "local edit");
    failed(f.run("--check"), /i-have-adhd/);
  } finally {
    f.cleanup();
  }
});

test("--check fails when the pinned modern-web-guidance CLI does not match the skill's --skill-version", () => {
  const f = fixture();
  try {
    ok(f.run());
    const cli = join(f.root, ".tooling/node/node_modules/modern-web-guidance");
    write(join(cli, "package.json"), JSON.stringify({ name: "modern-web-guidance", version: "1.0.2" }));
    write(join(cli, "skills/modern-web-guidance/modern-web.mjs"), "");
    write(join(cli, "skills/modern-web-guidance/skill-version.txt"), SKILL_VERSION);
    ok(f.run("--check"));
    write(join(cli, "skills/modern-web-guidance/skill-version.txt"), "2026_10_01-00000000");
    failed(f.run("--check"), /skill-version/);
  } finally {
    f.cleanup();
  }
});

test("--check fails when a rule names a slash command that has no installed skill or command", () => {
  const f = fixture();
  try {
    ok(f.run());
    write(join(f.root, "AGENTS.md"), "Run `/caveman-init`, then `/no-such-skill`.\n");
    failed(f.run("--check"), /\/no-such-skill/);
  } finally {
    f.cleanup();
  }
});

test("--check reports, without failing, untracked files in the managed folders and user-scope duplicates", () => {
  const f = fixture();
  try {
    ok(f.run());
    write(join(f.root, ".claude/skills/stray-skill/SKILL.md"), "---\nname: stray-skill\ndescription: x\n---\n");
    write(join(f.user, "skills/caveman/SKILL.md"), "---\nname: caveman\ndescription: old copy\n---\n");
    write(join(f.user, "settings.json"), JSON.stringify({ autoCompactWindow: 200000 }));
    const result = spawnSync(process.execPath, [SETUP, "--check"], {
      cwd: f.root, encoding: "utf8",
      env: isolatedEnv(f.dir, { SETUP_ROOT: f.root, SETUP_CLAUDE: join(f.dir, "fake-claude.mjs"), CLAUDE_CONFIG_DIR: f.user,
        HOME: f.user, USERPROFILE: f.user, CLAUDE_CODE_EFFORT_LEVEL: "high" }),
    });
    ok(result);
    assert.match(result.stdout, /stray-skill/);
    assert.match(result.stdout, /caveman/);
    assert.match(result.stdout, /autoCompactWindow/);
    assert.match(result.stdout, /CLAUDE_CODE_EFFORT_LEVEL/);
  } finally {
    f.cleanup();
  }
});

test("--update installs a newly adopted commit, and rolls back when --check fails on it", () => {
  const f = fixture();
  try {
    ok(f.run());
    const egm = f.urls["google/elephant-goldfish-model"];
    const good = commit(egm, { "resources/execution_instructions.md": "Steps, version 2.\n" });
    f.state({ ...f.shas, "google/elephant-goldfish-model": good });
    ok(f.run("--update"));
    assert.equal(read(join(f.root, ".claude/resources/execution_instructions.md")), "Steps, version 2.\n");
    let status = JSON.parse(read(join(f.root, ".tooling/update-status.json")));
    assert.equal(status.result, "updated");
    const bad = commit(egm, { "skills/egm-draft/SKILL.md": "---\nname: egm-draft\ndisable-model-invocation: true\ndescription: d\n---\nRead resources/missing.md.\n" });
    f.state({ ...f.shas, "google/elephant-goldfish-model": bad });
    failed(f.run("--update"));
    status = JSON.parse(read(join(f.root, ".tooling/update-status.json")));
    assert.equal(status.result, "rolled-back");
    assert.equal(JSON.parse(read(join(f.root, ".tooling/installed.json"))).sources["google/elephant-goldfish-model"], good);
    assert.doesNotMatch(read(join(f.root, ".claude/skills/egm-draft/SKILL.md")), /missing\.md/);
  } finally {
    f.cleanup();
  }
});

test("--cloud installs the skills as a user-scope plugin and writes .tooling/host.json", () => {
  const f = fixture();
  try {
    ok(f.run("--cloud"));
    const plugin = join(f.user, "skills", "truongthinh-website");
    const manifest = JSON.parse(read(join(plugin, ".claude-plugin/plugin.json")));
    assert.equal(manifest.hooks, undefined);
    assert.match(frontmatter(read(join(plugin, "skills/caveman/SKILL.md"))), /^disable-model-invocation: true$/m);
    // Inside a plugin the EGM references resolve through the plugin root, so they stay as the source wrote them.
    assert.match(read(join(plugin, "skills/egm-draft/SKILL.md")), /\$\{CLAUDE_PLUGIN_ROOT\}\/docs\/claude\.md/);
    assert.ok(existsSync(join(plugin, "agents/synthesizer.md")));
    const host = JSON.parse(read(join(f.root, ".tooling/host.json")));
    assert.equal(host.host, "cloud");
    assert.ok(Array.isArray(host.mcp));
    assert.equal(existsSync(join(f.root, ".claude/skills")), false, "the cloud install does not write project skills");
  } finally {
    f.cleanup();
  }
});

test("the MCP probe passes a server that answers initialize and fails one that exits", async () => {
  const { probeMcp } = await import("../../scripts/tooling/setup/mcp.mjs");
  const dir = mkdtempSync(join(tmpdir(), "mcp-probe-"));
  try {
    const good = join(dir, "good.mjs");
    write(good, `process.stdin.on("data", (d) => { for (const line of String(d).split("\\n").filter(Boolean)) {
  const m = JSON.parse(line); if (m.method === "initialize") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { serverInfo: { name: "good" } } }) + "\\n"); } });\n`);
    const bad = join(dir, "bad.mjs");
    write(bad, "process.exit(3);\n");
    assert.equal((await probeMcp({ command: process.execPath, args: [good] }, { timeoutMs: 10000 })).ok, true);
    assert.equal((await probeMcp({ command: process.execPath, args: [bad] }, { timeoutMs: 10000 })).ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the Antigravity budget drops skills in the planned order and never the protected ones", async () => {
  const { trimToBudget } = await import("../../scripts/tooling/setup/budget.mjs");
  const entry = (name, tokens) => ({ name, tokens });
  const entries = [entry("egm-draft", 400), entry("seo", 300), entry("modern-web-guidance", 300), entry("ponytail-gain", 200),
    entry("ponytail-help", 200), entry("idea-refine", 200), entry("planning-and-task-breakdown", 200)];
  assert.deepEqual(trimToBudget(entries, 5000).dropped, []);
  assert.deepEqual(trimToBudget(entries, 1500).dropped, ["ponytail-gain", "ponytail-help"]);
  const tight = trimToBudget(entries, 100);
  for (const name of ["egm-draft", "seo", "modern-web-guidance"]) assert.ok(!tight.dropped.includes(name), name);
  assert.equal(tight.over, true);
});

test("the strip step removes hook, MCP and LSP definitions in every frontmatter style and fails when one remains", async () => {
  const { stripDefinitions } = await import("../../scripts/tooling/setup/skills.mjs");
  const root = mkdtempSync(join(tmpdir(), "plugin-strip-"));
  try {
    write(join(root, "skills/a/SKILL.md"), "---\r\nname: a\r\nhooks:\r\n  PreToolUse:\r\n    - command: x\r\ndescription: d\r\n---\r\nhooks: body text stays\r\n");
    write(join(root, "skills/q/SKILL.md"), "﻿---\n\"hooks\": {\n  PreToolUse: [x]\n}\nname: q\n'mcpServers': [a]\n---\nbody\n");
    write(join(root, "agents/l.md"), "---\nname: l\nlspServers:\n  ts: {}\n---\n");
    write(join(root, "hooks/hooks.json"), "{}");
    write(join(root, ".mcp.json"), "{}");
    stripDefinitions(root);
    assert.equal(read(join(root, "skills/a/SKILL.md")), "---\r\nname: a\r\ndescription: d\r\n---\r\nhooks: body text stays\r\n");
    assert.equal(read(join(root, "skills/q/SKILL.md")), "﻿---\nname: q\n---\nbody\n");
    assert.equal(read(join(root, "agents/l.md")), "---\nname: l\n---\n");
    assert.equal(existsSync(join(root, "hooks/hooks.json")), false);
    assert.equal(existsSync(join(root, ".mcp.json")), false);
    write(join(root, "agents/f.md"), "---\n{name: f, hooks: {Stop: [x]}}\n---\n");
    assert.throws(() => stripDefinitions(root), /agents[\\/]f\.md/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("backup copies the listed paths with hashes, leaves credential files out, verifies and restores", async () => {
  const dir = mkdtempSync(join(tmpdir(), "setup-backup-"));
  try {
    const home = join(dir, "home");
    write(join(home, "tool/skills/a/SKILL.md"), "skill\n");
    write(join(home, "tool/.credentials.json"), "{}");
    write(join(home, "tool/api-token.txt"), "x");
    write(join(home, "tool/mcp-oauth-cache/state.json"), "{}");
    write(join(home, "tool/oauth-client.json"), "{}");
    const list = join(dir, "paths.txt");
    write(list, `${join(home, "tool")}\n`);
    const env = isolatedEnv(dir, { SETUP_BACKUP_BASE: join(dir, "backups"), SETUP_ROOT: dir, HOME: home, USERPROFILE: home });
    const backup = (...args) => spawnSync(process.execPath, [join(repoRoot, "scripts/tooling/setup/backup.mjs"), ...args], { encoding: "utf8", env });
    const created = backup("create", "--paths", list, "--id", "t1");
    ok(created);
    const manifest = JSON.parse(read(join(dir, ".tmp", "backup", "t1.manifest.json")));
    const copied = manifest.files.map((x) => x.source.replace(/\\/g, "/"));
    assert.ok(copied.some((p) => p.endsWith("tool/skills/a/SKILL.md")));
    assert.ok(manifest.files.every((x) => /^[0-9a-f]{64}$/.test(x.sha256)));
    for (const name of [".credentials.json", "api-token.txt", "mcp-oauth-cache", "oauth-client.json"]) {
      assert.ok(!copied.some((p) => p.includes(name)), name);
      assert.ok(manifest.excluded.some((p) => p.replace(/\\/g, "/").includes(name)), name);
    }
    ok(backup("verify", "t1"));
    rmSync(join(home, "tool/skills"), { recursive: true });
    ok(backup("restore", "t1"));
    assert.equal(read(join(home, "tool/skills/a/SKILL.md")), "skill\n");
    write(manifest.files[0].backup, "tampered\n");
    failed(backup("verify", "t1"), /sha256/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
