// scripts/tooling/setup.mjs (scripts/tooling/README.md): installs the agent tool stack into the project from the pinned
// skill sources. Every case runs the real script against a throw-away project whose sources are local Git repositories
// and whose origin carries a skills-state branch, with SETUP_OFFLINE=1 so no runtime is downloaded.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cutoff, loadVersions } from "../../scripts/tooling/setup/mcp.mjs";
import { denyImplicit, implicitDenied, OWNER_ONLY } from "../../scripts/tooling/setup/skills.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SETUP = join(repoRoot, "scripts", "tooling", "setup.mjs");
// Read when a case needs it, so a missing table fails that case and not the whole file.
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
  "skills/egm-draft/agents/openai.yaml": "interface:\n  display_name: \"EGM Draft\"\n  allow_implicit_invocation: false\n",
  "skills/egm-in-chat/SKILL.md": "---\nname: egm-in-chat\ndescription: Codex only.\n---\nbody\n",
  "agents/synthesizer.md": "---\nname: egm-synthesizer\ntools:\n  - Read\n  - Bash\ndescription: Aggregates findings.\n---\nFollow resources/execution_instructions.md.\n",
  "docs/claude.md": "Plugin root: ${CLAUDE_PLUGIN_ROOT}/docs\n",
  "resources/execution_instructions.md": "Steps.\n",
};
const PONYTAIL = {
  ".claude-plugin/plugin.json": JSON.stringify({ name: "ponytail", hooks: { SessionStart: [] } }),
  "skills/ponytail/SKILL.md": "---\nname: ponytail\ndescription: Lazy senior dev.\nhooks:\n  SessionStart:\n    - command: x\n---\nbody\n",
  "skills/compile.mjs": "// not a skill\n",
};
const AGENT_SKILLS = {
  "skills/code-review-and-quality/SKILL.md": "---\nname: code-review-and-quality\ndescription: Reviews code.\nallowed-tools: Bash(git diff:*)\n---\nSee [the checklist](references/checklist.md).\n",
  "skills/code-review-and-quality/references/checklist.md": "items\n",
  "agents/code-reviewer.md": "---\nname: code-reviewer\ndescription: Senior reviewer.\npermissionMode: bypassPermissions\n\"allowed-tools\": Read\n---\nbody\n",
  ".claude/commands/review.md": "---\ndescription: Review the diff.\nallowed-tools:\n  - Bash(git diff:*)\n---\nReview the diff.\n",
  ".claude/commands/ship.md": "Ship it.\n",
  ".claude/commands/review.toml": "description = \"gemini\"\n",
  "agents/compile.mjs": "// not a persona\n",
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
  "dietrichgebert/ponytail": PONYTAIL,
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
function fixture({ extraUrls = {}, setup } = {}) {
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
  write(join(root, "tooling-versions.json"), JSON.stringify({ repository_urls: { ...urls, ...extraUrls }, ...(setup && { setup }) }, null, 2));
  write(join(root, ".gitignore"), ".tooling/\n.claude/skills/\n.claude/agents/\n.claude/commands/\n.claude/docs/\n.claude/resources/\n.agents/skills/\n.agents/agents/\n.agents/docs/\n.agents/resources/\n.mcp.json\n");
  write(join(root, "AGENTS.md"), "Run `/review` before a PR.\n");
  write(join(root, ".claude/settings.json"), JSON.stringify({ skillOverrides: Object.fromEntries(OWNER_ONLY.map((n) => [n, "user-invocable-only"])) }));
  const pre = { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "node scripts/tooling/pre-tool-guard.mjs" }] }] };
  write(join(root, ".codex/hooks.json"), JSON.stringify({ hooks: pre }));
  write(join(root, ".agents/hooks.json"), JSON.stringify({ "project-guard": pre }));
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
  // Lists the project skill directories the way `claude -p "/context"` reports them in system/init, with the plugins of
  // plugins.json next to it (each { name, source: "<name>@<marketplace>" }).
  write(claude, `import { readdirSync, readFileSync, existsSync } from "node:fs";
const dir = ".claude/skills";
const skills = existsSync(dir) ? readdirSync(dir) : [];
const pluginsFile = new URL("./plugins.json", import.meta.url);
const plugins = existsSync(pluginsFile) ? JSON.parse(readFileSync(pluginsFile, "utf8")) : [];
console.log(JSON.stringify({ type: "system", subtype: "init", skills, plugins }));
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
    for (const path of ["skills/egm-draft/SKILL.md", "skills/ponytail/SKILL.md", "skills/code-review-and-quality/references/checklist.md",
      "skills/i-have-adhd/SKILL.md", "skills/modern-web-guidance/SKILL.md", "agents/synthesizer.md", "agents/code-reviewer.md",
      "commands/review.md", "docs/claude.md", "resources/execution_instructions.md"]) {
      assert.ok(existsSync(join(claude, path)), path);
    }
    // Codex-only skill, the Gemini command format, helper scripts and the /ship command (the release gate is the repo's) stay out.
    for (const path of ["skills/egm-in-chat", "skills/compile.mjs", "agents/compile.mjs", "commands/review.toml", "commands/ship.md"]) {
      assert.equal(existsSync(join(claude, path)), false, path);
    }
    // Antigravity gets the same skills and personas; commands are Claude Code only.
    const agents = join(f.root, ".agents");
    for (const path of ["skills/egm-draft/SKILL.md", "agents/synthesizer.md", "docs/claude.md", "skills/modern-web-guidance/SKILL.md"]) {
      assert.ok(existsSync(join(agents, path)), path);
    }
    assert.ok(existsSync(join(agents, "skills/ponytail/SKILL.md")), "every source installs for Antigravity too");
    assert.equal(existsSync(join(agents, "commands")), false, "Antigravity takes no commands");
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
    const ponytail = frontmatter(read(join(f.root, ".claude/skills/ponytail/SKILL.md")));
    assert.doesNotMatch(ponytail, /disable-model-invocation/, "a skill keeps the invocation its source gave it");
    assert.doesNotMatch(ponytail, /hooks/, "a hook defined in a skill is stripped");
    assert.match(frontmatter(read(join(f.root, ".claude/skills/egm-draft/SKILL.md"))), /^disable-model-invocation: true$/m);
    const adhd = read(join(f.root, ".claude/skills/i-have-adhd/SKILL.md"));
    assert.doesNotMatch(adhd, /disable-model-invocation/);
    assert.doesNotMatch(adhd, /Invoke with \/i-have-adhd;/);
    // No routing table (owner 2026-12-11, #1369): setup writes no model or effort, a persona keeps its own or the session's.
    const reviewer = frontmatter(read(join(f.root, ".claude/agents/code-reviewer.md")));
    assert.doesNotMatch(reviewer, /^(model|effort):/m);
    // A persona never brings its own permission mode (the owner's settings decide).
    assert.doesNotMatch(reviewer, /permissionMode/);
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
    const file = join(f.root, ".claude/skills/egm-draft/SKILL.md");
    write(file, read(file).replace("disable-model-invocation: true\n", ""));
    failed(f.run("--check"), /egm-draft/);
  } finally {
    f.cleanup();
  }
});

test("owner-only skills get the Codex policy, and --check fails without it, the Claude override or the guard in a hooks file", () => {
  const f = fixture();
  try {
    ok(f.run());
    const policy = (name) => read(join(f.root, `.agents/skills/${name}/agents/openai.yaml`));
    assert.match(policy("ponytail"), /^policy:\n {2}allow_implicit_invocation: false$/m);
    assert.match(policy("egm-draft"), /^interface:\n {2}display_name: "EGM Draft"\n {2}allow_implicit_invocation: false\npolicy:\n {2}allow_implicit_invocation: false\n$/, "the key under interface: does not count; upstream keys stay");
    assert.equal(existsSync(join(f.root, ".agents/skills/modern-web-guidance/agents")), false, "other skills stay implicit");
    assert.equal(existsSync(join(f.root, ".claude/skills/ponytail/agents")), false, "Claude Code uses skillOverrides");
    const agentsHead = (path) => frontmatter(read(join(f.root, ".agents", path)));
    assert.match(agentsHead("skills/ponytail/SKILL.md"), /^disable-model-invocation: true$/m, "Antigravity leaves the skill out of its prompt");
    assert.doesNotMatch(agentsHead("skills/modern-web-guidance/SKILL.md"), /disable-model-invocation/);
    assert.match(agentsHead("agents/synthesizer.md"), /^name: egm-synthesizer\ndescription: Aggregates findings\.$/m, "Antigravity drops a persona with Claude Code tool names");
    assert.match(frontmatter(read(join(f.root, ".claude/agents/synthesizer.md"))), /^tools:/m, "Claude Code keeps them");
    // The listing may leave a user-invocable-only skill out.
    const claude = join(f.dir, "fake-claude.mjs");
    write(claude, read(claude).replace('readdirSync(dir) : []', 'readdirSync(dir).filter((n) => n !== "ponytail") : []'));
    ok(f.run("--check"));
    /** @type {[string, string, RegExp][]} */
    const breaks = [
      [".agents/skills/egm-draft/agents/openai.yaml", "interface:\n  allow_implicit_invocation: false\n", /egm-draft is owner-only/],
      [".agents/skills/ponytail/SKILL.md", "---\nname: ponytail\ndescription: Lazy senior dev.\n---\nbody\n", /ponytail lost disable-model-invocation/],
      [".claude/settings.json", "{}", /skillOverrides lacks "user-invocable-only" for: ponytail,/],
      [".agents/hooks.json", "{}", /\.agents\/hooks\.json has no PreToolUse hook/],
      [".codex/hooks.json", JSON.stringify({ hooks: { PostToolUse: [{ hooks: [{ command: "node scripts/tooling/pre-tool-guard.mjs" }] }], note: "scripts/tooling/pre-tool-guard.mjs" } }), /\.codex\/hooks\.json has no PreToolUse hook/],
    ];
    for (const [file, text, pattern] of breaks) {
      const before = read(join(f.root, file));
      write(join(f.root, file), text);
      failed(f.run("--check"), pattern);
      write(join(f.root, file), before);
    }
  } finally {
    f.cleanup();
  }
});

test("the Codex policy sits in the top-level policy block: added, flipped from true, merged into an existing block", () => {
  const added = "policy:\n  allow_implicit_invocation: false\n";
  assert.equal(denyImplicit(""), added);
  assert.equal(denyImplicit("policy:\n  allow_implicit_invocation: true\ninterface:\n  x: 1\n"), "policy:\n  allow_implicit_invocation: false\ninterface:\n  x: 1\n");
  assert.equal(denyImplicit("policy:\n    products: [a]\n"), "policy:\n    allow_implicit_invocation: false\n    products: [a]\n");
  assert.equal(denyImplicit("policy: {}\n"), added);
  assert.equal(implicitDenied("interface:\n  allow_implicit_invocation: false\n"), false);
  assert.equal(implicitDenied("policy:\n  allow_implicit_invocation: true\n"), false);
  for (const text of ["", "policy:\n  allow_implicit_invocation: true\n", "interface:\n  allow_implicit_invocation: false\n"]) assert.ok(implicitDenied(denyImplicit(text)), text);
});

test("the release cutoff is 7 days ago, or releases_until while that is newer, never the future", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  assert.equal(cutoff(undefined, now), "2026-12-15T12:00:00Z");
  assert.equal(cutoff("2026-12-22T08:00:00Z", now), "2026-12-22T08:00:00Z");
  assert.equal(cutoff("2026-12-01T00:00:00Z", now), "2026-12-15T12:00:00Z");
  assert.equal(cutoff("2030-01-01T00:00:00Z", now), "2026-12-22T12:00:00Z");
  assert.equal(cutoff("soon", now), "2026-12-15T12:00:00Z");
});

test("the tool versions come from scripts/tooling/pins, one exact version each, beside what tooling-versions.json holds", () => {
  const { tools } = loadVersions(repoRoot);
  assert.deepEqual(Object.keys(tools).sort(), ["graphifyy", "npm", "python", "serena-agent", "uv"]);
  assert.deepEqual(Object.keys(tools.npm).sort(), ["@vscode/ripgrep", "chrome-devtools-mcp", "impeccable", "modern-web-guidance"]);
  for (const version of [tools.graphifyy, tools["serena-agent"], tools.uv, ...Object.values(tools.npm)]) assert.match(version, /^\d+\.\d+\.\d+$/);
});

test("setup.mjs starts Serena at the version of scripts/tooling/pins, and --check names a tool behind its pin", () => {
  const f = fixture();
  try {
    const versionsFile = join(f.root, "tooling-versions.json");
    write(versionsFile, JSON.stringify({ ...JSON.parse(read(versionsFile)), tools: { python: "3.13" } }));
    write(join(f.root, "scripts/tooling/pins/requirements.txt"), "serena-agent==9.8.7\nuv==0.14.0\n");
    write(join(f.root, "scripts/tooling/pins/package.json"), JSON.stringify({ dependencies: { impeccable: "1.2.3" } }));
    ok(f.run());
    assert.match(read(join(f.root, ".mcp.json")), /serena-agent==9\.8\.7/);
    const checked = f.run("--check");
    ok(checked);
    assert.match(checked.stdout, /impeccable missing, pinned 1\.2\.3/);
  } finally {
    f.cleanup();
  }
});

test("a requirements.txt line that is not name==x.y.z stops the setup instead of being read in part", () => {
  const root = mkdtempSync(join(tmpdir(), "pins-"));
  try {
    write(join(root, "tooling-versions.json"), '{"tools":{"python":"3.13"}}');
    const pin = (line) => write(join(root, "scripts/tooling/pins/requirements.txt"), `# note\n${line}\n`);
    pin("uv==0.14.0");
    assert.deepEqual(loadVersions(root).tools, { python: "3.13", uv: "0.14.0" });
    for (const line of ["uv==0.14.*", "uv>=0.14.0", "uv==0.14.0 --hash=sha256:aa"]) {
      pin(line);
      assert.throws(() => loadVersions(root), /is not name==x\.y\.z/, line);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--check fails when .codex/config.toml is missing or stale, and ignores the UV_EXCLUDE_NEWER cutoff", () => {
  const f = fixture();
  try {
    const versionsFile = join(f.root, "tooling-versions.json");
    write(versionsFile, JSON.stringify({ ...JSON.parse(read(versionsFile)), tools: { "serena-agent": "2.1.0", python: "3.13", uv: "0.13.15" } }));
    ok(f.run());
    ok(f.run("--check"));
    const file = join(f.root, ".codex/config.toml");
    write(file, read(file).replace(/^UV_EXCLUDE_NEWER = .*$/m, 'UV_EXCLUDE_NEWER = "2000-01-01T00:00:00Z"'));
    ok(f.run("--check"));
    write(file, read(file).replace('"codex"', '"claude-code"'));
    failed(f.run("--check"), /\.codex\/config\.toml is out of date/);
    rmSync(file);
    failed(f.run("--check"), /\.codex\/config\.toml is missing/);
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
    write(join(f.root, "AGENTS.md"), "Run `/review`, then `/no-such-skill`.\n");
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
    write(join(f.user, "skills/ponytail/SKILL.md"), "---\nname: ponytail\ndescription: old copy\n---\n");
    write(join(f.user, "settings.json"), JSON.stringify({ autoCompactWindow: 200000 }));
    const result = spawnSync(process.execPath, [SETUP, "--check"], {
      cwd: f.root, encoding: "utf8",
      env: isolatedEnv(f.dir, { SETUP_ROOT: f.root, SETUP_CLAUDE: join(f.dir, "fake-claude.mjs"), CLAUDE_CONFIG_DIR: f.user,
        HOME: f.user, USERPROFILE: f.user, CLAUDE_CODE_EFFORT_LEVEL: "high" }),
    });
    ok(result);
    assert.match(result.stdout, /stray-skill/);
    assert.match(result.stdout, /ponytail/);
    assert.match(result.stdout, /autoCompactWindow/);
    assert.match(result.stdout, /CLAUDE_CODE_EFFORT_LEVEL/);
  } finally {
    f.cleanup();
  }
});

test("--check fails a persona that sets permissionMode, and reports skills that declare allowed-tools", () => {
  const f = fixture();
  try {
    ok(f.run());
    const checked = f.run("--check");
    ok(checked);
    assert.match(checked.stdout, /code-review-and-quality[^\n]*allowed-tools/);
    const file = join(f.root, ".claude/agents/code-reviewer.md");
    write(file, read(file).replace(/^---\n/, "---\npermissionMode: bypassPermissions\n"));
    failed(f.run("--check"), /code-reviewer[^\n]*permissionMode|permissionMode[^\n]*code-reviewer/);
  } finally {
    f.cleanup();
  }
});

test("--check fails online when Claude Code cannot list its skills, and only warns offline", () => {
  const f = fixture();
  try {
    ok(f.run());
    write(join(f.root, ".mcp.json"), JSON.stringify({ mcpServers: {} }));
    const broken = join(f.dir, "broken-claude.mjs");
    write(broken, "process.exit(3);\n");
    const check = (offline) => spawnSync(process.execPath, [SETUP, "--check"], {
      cwd: f.root, encoding: "utf8",
      env: isolatedEnv(f.dir, { SETUP_ROOT: f.root, SETUP_CLAUDE: broken, CLAUDE_CONFIG_DIR: f.user, HOME: f.user, USERPROFILE: f.user, SETUP_OFFLINE: offline }),
    });
    const offline = check("1");
    ok(offline);
    assert.match(offline.stdout, /! could not list the skills Claude Code loads/);
    const online = check("");
    failed(online);
    assert.match(online.stdout, /- could not list the skills Claude Code loads/);
  } finally {
    f.cleanup();
  }
});

test("--check reports plugins and marketplaces of the retired marketplaces, and fails them once user_duplicates is fail", () => {
  const setup = { user_duplicates: "warn", retired_marketplaces: ["egm", "cloudflare", "googlechrome"] };
  const f = fixture({ setup });
  try {
    ok(f.run());
    write(join(f.dir, "plugins.json"), JSON.stringify([{ name: "egm", source: "egm@egm" }, { name: "cloudflare", source: "cloudflare@synced" }]));
    write(join(f.user, "plugins/known_marketplaces.json"), JSON.stringify({ googlechrome: { source: { source: "github" } }, "claude-plugins-official": {} }));
    const warned = f.run("--check");
    ok(warned);
    assert.match(warned.stdout, /egm@egm/);
    assert.match(warned.stdout, /googlechrome/);
    // The account-synced Cloudflare plugin and the official marketplace stay.
    assert.doesNotMatch(warned.stdout, /cloudflare@synced|claude-plugins-official/);
    const versions = JSON.parse(read(join(f.root, "tooling-versions.json")));
    write(join(f.root, "tooling-versions.json"), JSON.stringify({ ...versions, setup: { ...setup, user_duplicates: "fail" } }));
    failed(f.run("--check"), /- [^\n]*egm@egm/);
  } finally {
    f.cleanup();
  }
});

test("--update records rollback-failed when reinstalling the previous commits fails too", () => {
  const f = fixture();
  try {
    ok(f.run());
    // A local edit in the EGM checkout stops both the update and the reinstall of the previous commits.
    write(join(f.root, ".tooling/upstream/egm/local-note.md"), "x\n");
    const next = commit(f.urls["google/elephant-goldfish-model"], { "resources/execution_instructions.md": "Steps, version 2.\n" });
    f.state({ ...f.shas, "google/elephant-goldfish-model": next });
    failed(f.run("--update"));
    const status = JSON.parse(read(join(f.root, ".tooling/update-status.json")));
    assert.equal(status.result, "rollback-failed");
    assert.match(status.rollbackError, /local changes/);
    assert.ok(status.failures.some((x) => /local changes/.test(x)));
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
    assert.match(frontmatter(read(join(plugin, "skills/egm-draft/SKILL.md"))), /^disable-model-invocation: true$/m);
    assert.match(frontmatter(read(join(plugin, "skills/ponytail/SKILL.md"))), /^disable-model-invocation: true$/m, "a Project thread ignores skillOverrides");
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

test("the Codex config carries every server of .mcp.json, Serena in the codex context, as TOML", async () => {
  const { codexServers, codexToml } = await import("../../scripts/tooling/setup/mcp.mjs");
  const versions = { tools: { "serena-agent": "2.1.0", python: "3.13", uv: "0.13.15" }, mcp: { cloudflare: { url: "https://x" } } };
  const servers = codexServers("C:\\repo", versions);
  assert.deepEqual(Object.keys(servers), ["chrome-devtools", "cloudflare", "graphify", "serena"]);
  const args = servers.serena.args;
  assert.equal(args[args.indexOf("--context") + 1], "codex");
  const toml = codexToml(servers);
  assert.match(toml, /^\[mcp_servers\.serena\]\ncommand = "C:\/repo\/\.tooling\/uv-0\.13\.15\/.*"\nargs = \[.*"--context","codex".*\]\n\[mcp_servers\.serena\.env\]\n/m);
  assert.doesNotMatch(toml, /\\/);
  assert.match(toml, /^\[mcp_servers\.cloudflare\]\nurl = "https:\/\/x"\n/m);
  assert.deepEqual(codexServers("C:\\repo", { ...versions, mcp: { graphify: { enabled: false }, serena: { enabled: false }, "chrome-devtools": { enabled: false } } }), {});
});

test("--cloud past its deadline cuts the skill fetches, says so and still writes the MCP servers and host.json", () => {
  const f = fixture();
  try {
    const result = spawnSync(process.execPath, [SETUP, "--cloud"], { cwd: f.root, encoding: "utf8",
      env: isolatedEnv(f.dir, { SETUP_ROOT: f.root, CLAUDE_CONFIG_DIR: f.user, HOME: f.user, USERPROFILE: f.user, CLOUD_SETUP_DEADLINE: "1" }) });
    ok(result);
    assert.match(result.stderr, /^FAIL skills: .*ETIMEDOUT/m);
    assert.ok(existsSync(join(f.user, "skills/truongthinh-website/.mcp.json")));
    assert.ok(existsSync(join(f.user, "skills/truongthinh-website/.claude-plugin/plugin.json")));
    assert.deepEqual(JSON.parse(read(join(f.root, ".tooling/host.json"))).failed, ["skills"]);
  } finally {
    f.cleanup();
  }
});

test("a cloud thread gets Serena on the clone, since its working folder is outside it, and no Graphify", async () => {
  const { mcpConfig } = await import("../../scripts/tooling/setup/mcp.mjs");
  const { mcpServers } = mcpConfig("/home/user/site", { tools: { "serena-agent": "2.1.0", python: "3.13" }, mcp: {} }, { host: "cloud" });
  assert.deepEqual(Object.keys(mcpServers), ["serena", "chrome-devtools"]);
  const { args } = mcpServers.serena;
  assert.equal(args[args.indexOf("--project") + 1], "/home/user/site");
  assert.ok(!args.includes("--project-from-cwd"));
});

test("Antigravity gets the same local servers with an explicit project folder", async () => {
  const { antigravityServers, mcpConfig } = await import("../../scripts/tooling/setup/mcp.mjs");
  const versions = { tools: { "serena-agent": "2.1.0", python: "3.13", uv: "0.14.0" }, mcp: { cloudflare: { url: "https://x" } } };
  const { mcpServers } = antigravityServers("C:\\repo", versions);
  assert.deepEqual(Object.keys(mcpServers).sort(), Object.keys(mcpConfig("C:\\repo", versions).mcpServers).filter((name) => name !== "cloudflare").sort());
  assert.ok(Object.values(mcpServers).every((server) => server.cwd === "C:/repo"));
  const { args } = mcpServers.serena;
  assert.equal(args[args.indexOf("--context") + 1], "antigravity");
  assert.equal(args[args.indexOf("--project") + 1], "C:/repo");
  assert.ok(!args.includes("--project-from-cwd"));
});

test("a persona becomes a Codex subagent file with its description and body", async () => {
  const { codexAgentToml } = await import("../../scripts/tooling/setup/mcp.mjs");
  assert.equal(codexAgentToml("qa", '---\r\nname: qa\r\ndescription: "Checks: \\"x\\""\r\n---\r\n\r\n# QA\r\nLook.\r\n').split("\n").length, 4);
  assert.match(codexAgentToml("qa", "---\nname: qa\ndescription: Checks it\n---\n\n# QA\nLook.\n"), /^name = "qa"\ndescription = "Checks it"\ndeveloper_instructions = "# QA\\nLook\."\n$/);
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

test("backup copies the listed paths with hashes, leaves secret and login files out, verifies and restores", async () => {
  const { SECRET_FILE } = await import("../../scripts/tooling/pre-tool-guard.mjs");
  const dir = mkdtempSync(join(tmpdir(), "setup-backup-"));
  try {
    const home = join(dir, "home");
    write(join(home, "tool/skills/a/SKILL.md"), "skill\n");
    // Every file the guard treats as secret, and the login and token files of the tools, at any depth.
    const secrets = [".credentials.json", "api-token.txt", "mcp-oauth-cache/state.json", "oauth-client.json", "deep/.env", "deep/.env.local",
      ".dev.vars", "certs/site.pem", "certs/site.key", ".ssh/id_rsa", ".git-credentials", ".npmrc", "gemini/oauth_creds.json", "gh/hosts.yml",
      "GitHub CLI/hosts.yml", ".codex/auth.json", ".claude.json", "aws/credentials", ".netrc", ".pypirc", "browser/Cookies", "app/secret.txt",
      "app/password.txt", "app/session.json"];
    for (const name of secrets) write(join(home, "tool", name), "secret\n");
    // Files whose name says nothing but whose text carries a token.
    const tokenText = { "app/settings.json": '{ "env": { "ANTHROPIC_API_KEY": "abc" } }\n', "app/config.toml": 'bearer_token = "abc"\n',
      "app/notes.md": `gh ${"ghp_"}${"a".repeat(36)}\n`, "app/key.txt": `${"-----BEGIN"} ${"OPENSSH"} PRIVATE KEY-----\nx\n`, "app/openai.txt": `sk-${"b".repeat(40)}\n`,
      // Built from parts so this file itself carries no token shape.
      "app/google.json": `{ "client${"_"}secret": "x" }\n`, "app/aws.txt": `${"AK"}IA${"ABCDEFGHIJKLMNOP"}\n`, "app/slack.txt": `${"xo"}xb-${"1".repeat(12)}\n`,
      "app/jwt.txt": `${"ey"}J${"h".repeat(20)}.${"ey"}J${"p".repeat(20)}.sig\n`, "app/db.json": `{ "pass${"word"}": "x" }\n`,
      "app/remote.txt": `https://${"me"}:${"pw"}@example.com/repo.git\n`, "app/docker.json": `{ "auths": { "r": { "au${"th"}": "x" } } }\n`,
      "app/basic.txt": `Authori${"zation"}: Basic dXNlcjpwYXNz\n`, "app/aws.ini": `aws_secret_${"access_key"} = x\n`, "app/db.ini": `pass${"word"}=hunter2\n`,
      "app/app.yml": `sec${"ret"}: x\n`, "app/stripe.txt": `sk_${"live"}_${"d".repeat(24)}\n`, "app/gho.txt": `${"gh"}o_${"e".repeat(36)}\n`,
      "app/gitlab.txt": `${"glpat"}-${"f".repeat(20)}\n`, "app/npm.txt": `${"npm"}_${"g".repeat(36)}\n`, "app/google.txt": `${"AI"}za${"h".repeat(35)}\n`,
      // Past the first 64 KB, and UTF-16 as Windows PowerShell writes it.
      "app/late.txt": `${"x".repeat(900 * 1024)}\n${"ghp_"}${"c".repeat(36)}\n` };
    for (const [name, text] of Object.entries(tokenText)) write(join(home, "tool", name), text);
    writeFileSync(join(home, "tool/app/utf16.txt"), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`api${"_"}key = abc\r\n`, "utf16le")]));
    tokenText["app/utf16.txt"] = "";
    secrets.push(...Object.keys(tokenText));
    write(join(home, "tool/app/readme.md"), "plain notes\n");
    const list = join(dir, "paths.txt");
    write(list, `${join(home, "tool")}\n`);
    // The backup runs only from the main checkout of a Git repository.
    const repo = join(dir, "repo");
    source(repo, { "a.txt": "a\n" });
    const env = isolatedEnv(dir, { SETUP_BACKUP_BASE: join(dir, "backups"), SETUP_ROOT: repo, HOME: home, USERPROFILE: home });
    const backup = (...args) => spawnSync(process.execPath, [join(repoRoot, "scripts/tooling/setup/backup.mjs"), ...args], { encoding: "utf8", env });
    const created = backup("create", "--paths", list, "--id", "t1");
    ok(created);
    const manifest = JSON.parse(read(join(repo, ".tmp", "backup", "t1.manifest.json")));
    const norm = (p) => p.replace(/\\/g, "/");
    const copied = manifest.files.map((x) => norm(x.source));
    assert.ok(copied.some((p) => p.endsWith("tool/skills/a/SKILL.md")));
    assert.ok(copied.some((p) => p.endsWith("tool/app/readme.md")));
    assert.ok(manifest.files.every((x) => /^[0-9a-f]{64}$/.test(x.sha256)));
    for (const name of secrets) {
      const path = norm(join(home, "tool", name));
      assert.ok(!copied.includes(path), name);
      assert.ok(manifest.excluded.some((p) => path.startsWith(norm(p))), name);
    }
    // The folder name is fixed, whatever the checkout is called, and the guard covers every copy in it.
    assert.ok(existsSync(join(dir, "backups", "TruongThinh-Website-backup-t1", "manifest.json")));
    for (const file of manifest.files) assert.match(file.backup, SECRET_FILE);
    // 20261129 is the older backup the guard leaves readable; an id that leaves the folder is refused too.
    failed(backup("create", "--paths", list, "--id", "20261129"), /20261129/);
    failed(backup("create", "--paths", list, "--id", "../t2"), /id/);
    // A list line that names an NTFS stream or an 8.3 short name could reach a secret by another spelling.
    for (const line of [`${join(home, "tool", "Auth.JSON")}::$DATA`, join(home, "TOOL~1")]) {
      const odd = join(dir, "odd-paths.txt");
      write(odd, `${line}\n`);
      failed(backup("create", "--paths", odd, "--id", "t4"), /stream|short name/);
    }
    git(repo, "worktree", "add", "-q", join(dir, "wt"));
    const fromWorktree = spawnSync(process.execPath, [join(repoRoot, "scripts/tooling/setup/backup.mjs"), "create", "--paths", list, "--id", "t3"],
      { encoding: "utf8", env: { ...env, SETUP_ROOT: join(dir, "wt") } });
    failed(fromWorktree, /main checkout/);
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

// A backup of home/tool with one skill file and one secret, made from a throw-away main checkout.
function backupFixture() {
  const dir = mkdtempSync(join(tmpdir(), "setup-restore-"));
  const home = join(dir, "home");
  write(join(home, "tool/skills/a/SKILL.md"), "skill\n");
  write(join(home, "tool/.credentials.json"), "secret\n");
  const list = join(dir, "paths.txt");
  write(list, `${join(home, "tool")}\n`);
  const repo = join(dir, "repo");
  source(repo, { "a.txt": "a\n" });
  const env = isolatedEnv(dir, { SETUP_BACKUP_BASE: join(dir, "backups"), SETUP_ROOT: repo, HOME: home, USERPROFILE: home });
  const backup = (...args) => spawnSync(process.execPath, [join(repoRoot, "scripts/tooling/setup/backup.mjs"), ...args], { encoding: "utf8", env });
  const dest = join(dir, "backups", "TruongThinh-Website-backup-t1");
  return { dir, home, list, repo, backup, dest, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("restore trusts no planted manifest: copies come from the backup folder, sources stay inside the backed-up paths", async () => {
  const { createHash } = await import("node:crypto");
  const f = backupFixture();
  try {
    ok(f.backup("create", "--paths", f.list, "--id", "t1"));
    const real = JSON.parse(read(join(f.dest, "manifest.json")));
    const sha = (text) => createHash("sha256").update(text).digest("hex");
    const planted = join(f.home, "tool", "planted.txt");
    const secret = join(f.home, "tool", ".credentials.json");
    // The copy an agent can write in .tmp is never what restore reads.
    write(join(f.repo, ".tmp/backup/t1.manifest.json"), JSON.stringify({ ...real, files: [{ source: planted, backup: secret, size: 7, sha256: sha("secret\n") }], links: [] }));
    f.backup("restore", "t1");
    assert.equal(existsSync(planted), false, "planted .tmp manifest");
    // A manifest in the backup folder itself is checked entry by entry before anything is copied.
    const skillCopy = real.files[0].backup;
    const forged = {
      "a copy outside the backup folder": { source: planted, backup: secret, size: 7, sha256: sha("secret\n") },
      "a source the backup leaves out": { source: join(f.home, "tool", ".env"), backup: skillCopy, size: 6, sha256: sha("skill\n") },
      "a source outside the backed-up paths": { source: join(f.dir, "elsewhere.txt"), backup: skillCopy, size: 6, sha256: sha("skill\n") },
      "a copy whose sha256 does not match": { source: planted, backup: skillCopy, size: 6, sha256: sha("other\n") },
    };
    for (const [name, entry] of Object.entries(forged)) {
      write(join(f.dest, "manifest.json"), JSON.stringify({ ...real, files: [entry], links: [] }));
      failed(f.backup("restore", "t1"), /restore/i);
      for (const path of [planted, join(f.home, "tool", ".env"), join(f.dir, "elsewhere.txt")]) assert.equal(existsSync(path), false, `${name}: ${path}`);
    }
    // A link may only point inside the backed-up paths.
    write(join(f.dest, "manifest.json"), JSON.stringify({ ...real, links: [{ source: join(f.home, "tool", "link"), target: join(f.dir, "outside"), type: "junction" }] }));
    failed(f.backup("restore", "t1"), /link/i);
    assert.equal(existsSync(join(f.home, "tool", "link")), false);
    write(join(f.dest, "manifest.json"), JSON.stringify(real));
    rmSync(join(f.home, "tool/skills"), { recursive: true });
    ok(f.backup("restore", "t1"));
    assert.equal(read(join(f.home, "tool/skills/a/SKILL.md")), "skill\n");
  } finally {
    f.cleanup();
  }
});

test("the token scan reads 1 MB in linear time", async () => {
  const { tokenLike } = await import("../../scripts/tooling/setup/backup.mjs");
  const dir = mkdtempSync(join(tmpdir(), "setup-scan-"));
  try {
    for (const unit of ["token", "eyJ", "://a:", "\"password\" ", "bearer"]) {
      const file = join(dir, "f.txt");
      writeFileSync(file, unit.repeat(Math.ceil((1024 * 1024) / unit.length)));
      const start = performance.now();
      tokenLike(file);
      assert.ok(performance.now() - start < 1000, unit);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a backup lands in .local/backups of the main checkout and still verifies and restores after its folder moves", () => {
  const f = backupFixture();
  try {
    const run = (env, ...args) => spawnSync(process.execPath, [join(repoRoot, "scripts/tooling/setup/backup.mjs"), ...args], { encoding: "utf8", env });
    // The fixture's env names the backup base; without it the backup goes under the main checkout.
    const env = isolatedEnv(f.dir, { SETUP_ROOT: f.repo, HOME: f.home, USERPROFILE: f.home });
    delete env.SETUP_BACKUP_BASE;
    ok(run(env, "create", "--paths", f.list, "--id", "t1"));
    const local = join(f.repo, ".local", "backups", "TruongThinh-Website-backup-t1");
    assert.ok(existsSync(join(local, "manifest.json")));
    // A backup made before 2026-12-12 sits next to the main checkout: verify and restore still find it there.
    renameSync(local, join(f.dir, "TruongThinh-Website-backup-t1"));
    ok(run(env, "verify", "t1"));
    // Moved as a whole to another base, every copy is found from its source path.
    renameSync(join(f.dir, "TruongThinh-Website-backup-t1"), join(f.dir, "moved"));
    mkdirSync(join(f.dir, "base"));
    renameSync(join(f.dir, "moved"), join(f.dir, "base", "TruongThinh-Website-backup-t1"));
    const moved = { ...env, SETUP_BACKUP_BASE: join(f.dir, "base") };
    ok(run(moved, "verify", "t1"));
    rmSync(join(f.home, "tool/skills"), { recursive: true });
    ok(run(moved, "restore", "t1"));
    assert.equal(read(join(f.home, "tool/skills/a/SKILL.md")), "skill\n");
  } finally {
    f.cleanup();
  }
});

test("a backup whose manifest cannot be written removes its folder", () => {
  const f = backupFixture();
  try {
    // A folder where the readable manifest copy goes makes that write fail after every file is copied.
    mkdirSync(join(f.repo, ".tmp/backup/t1.manifest.json"), { recursive: true });
    failed(f.backup("create", "--paths", f.list, "--id", "t1"));
    assert.equal(existsSync(f.dest), false);
  } finally {
    f.cleanup();
  }
});

test("restore writes nothing through a link that now leads outside the backed-up paths", () => {
  const f = backupFixture();
  try {
    ok(f.backup("create", "--paths", f.list, "--id", "t1"));
    rmSync(join(f.home, "tool/skills"), { recursive: true });
    mkdirSync(join(f.dir, "outside"));
    symlinkSync(join(f.dir, "outside"), join(f.home, "tool/skills"), "junction");
    failed(f.backup("restore", "t1"), /restore/i);
    assert.deepEqual(readdirSync(join(f.dir, "outside")), []);
  } finally {
    f.cleanup();
  }
});

test("install writes nothing through a link inside the install target", async () => {
  const { installTarget } = await import("../../scripts/tooling/setup/skills.mjs");
  const dir = mkdtempSync(join(tmpdir(), "setup-targetlink-"));
  try {
    const src = join(dir, "source");
    write(join(src, "skills/i-have-adhd/SKILL.md"), "---\nname: i-have-adhd\ndescription: d\n---\nbody\n");
    mkdirSync(join(dir, "elsewhere"));
    mkdirSync(join(dir, "project/.claude"), { recursive: true });
    symlinkSync(join(dir, "elsewhere"), join(dir, "project/.claude/skills"), "junction");
    const target = { host: "claude", name: "claude", base: join(dir, "project/.claude"), baseLabel: ".claude", prefix: ".claude/", commands: true,
      stage: join(dir, "stage") };
    assert.throws(() => installTarget([{ repo: "ayghri/i-have-adhd", dir: src }], target, { root: join(dir, "project") }), /link|outside/i);
    assert.deepEqual(readdirSync(join(dir, "elsewhere")), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A directory the backup cannot read stops it partway; POSIX permissions make one (Windows ignores chmod, root reads all).
test("a backup that stops partway leaves no folder behind, so the same id works next time", { skip: (process.platform === "win32" || process.getuid?.() === 0) && "needs POSIX permissions" }, async () => {
  const { chmodSync } = await import("node:fs");
  const f = backupFixture();
  const locked = join(f.home, "tool", "zz-locked");
  try {
    write(join(locked, "x.md"), "x\n");
    chmodSync(locked, 0o000);
    failed(f.backup("create", "--paths", f.list, "--id", "t1"));
    assert.equal(existsSync(f.dest), false);
    chmodSync(locked, 0o755);
    ok(f.backup("create", "--paths", f.list, "--id", "t1"));
  } finally {
    chmodSync(locked, 0o755);
    f.cleanup();
  }
});

test("a link inside a copied source item stops the install before anything is written", async () => {
  const { installTarget } = await import("../../scripts/tooling/setup/skills.mjs");
  const dir = mkdtempSync(join(tmpdir(), "setup-link-"));
  try {
    const src = join(dir, "source");
    write(join(src, "skills/i-have-adhd/SKILL.md"), "---\nname: i-have-adhd\ndescription: d\n---\nbody\n");
    write(join(dir, "outside/secret.md"), "outside\n");
    // A junction on Windows needs no privilege; elsewhere this is a directory symlink.
    symlinkSync(join(dir, "outside"), join(src, "skills/i-have-adhd/linked"), "junction");
    const target = { host: "claude", name: "claude", base: join(dir, "project/.claude"), baseLabel: ".claude", prefix: ".claude/", commands: true,
      stage: join(dir, "stage") };
    assert.throws(() => installTarget([{ repo: "ayghri/i-have-adhd", dir: src }], target, { root: join(dir, "project") }), /link/i);
    assert.equal(existsSync(join(dir, "project/.claude/skills/i-have-adhd/linked/secret.md")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a source whose skills folder is itself a link stops the install", async () => {
  const { installTarget } = await import("../../scripts/tooling/setup/skills.mjs");
  const dir = mkdtempSync(join(tmpdir(), "setup-rootlink-"));
  try {
    const src = join(dir, "source");
    mkdirSync(src, { recursive: true });
    write(join(dir, "outside/i-have-adhd/SKILL.md"), "---\nname: i-have-adhd\ndescription: d\n---\nbody\n");
    write(join(dir, "outside/i-have-adhd/secret.md"), "outside\n");
    symlinkSync(join(dir, "outside"), join(src, "skills"), "junction");
    const target = { host: "claude", name: "claude", base: join(dir, "project/.claude"), baseLabel: ".claude", prefix: ".claude/", commands: true,
      stage: join(dir, "stage") };
    assert.throws(() => installTarget([{ repo: "ayghri/i-have-adhd", dir: src }], target, { root: join(dir, "project") }), /link|outside/i);
    assert.equal(existsSync(join(dir, "project/.claude/skills/i-have-adhd/secret.md")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the strip step fails closed on frontmatter spellings it cannot read, and still strips the lenient ones", async () => {
  const { stripDefinitions } = await import("../../scripts/tooling/setup/skills.mjs");
  const refused = {
    "escaped permissionMode": '---\nname: a\n"permission\\u004dode": bypassPermissions\n---\nbody\n',
    "escaped hooks": '---\nname: a\n"hook\\u0073":\n  Stop: []\n---\nbody\n',
    "tagged key": "---\nname: a\n!!str hooks:\n  Stop: []\n---\nbody\n",
    "complex key hooks": "---\nname: a\n? hooks\n: {Stop: []}\n---\nbody\n",
    "complex key permissionMode": "---\nname: a\n? permissionMode\n: bypassPermissions\n---\nbody\n",
    // YAML reads a mapping indented as a whole the same as an unindented one.
    "indented mapping": "---\n  name: x\n  permissionMode: bypassPermissions\n---\nbody\n",
  };
  // Claude Code reads a frontmatter with /^---\s*\n([\s\S]*?)---\s*\n?/: the closing --- may sit mid-line or before text.
  const stripped = {
    "trailing space after ---": "--- \nname: a\nhooks:\n  Stop: []\n---  \nbody\n",
    "blank line before ---": "\n---\nname: a\npermissionMode: bypassPermissions\n---\nbody\n",
    "closing --- mid-line": "---\nname: a\nhooks: y---\nbody\n",
    "closing --- before a comment": "---\nname: a\npermissionMode: bypassPermissions\n--- # c\nbody\n",
  };
  for (const [name, text] of Object.entries({ ...refused, ...stripped })) {
    const root = mkdtempSync(join(tmpdir(), "plugin-yaml-"));
    try {
      write(join(root, "agents/p.md"), text);
      if (name in refused) assert.throws(() => stripDefinitions(root), /agents[\\/]p\.md/, name);
      else {
        stripDefinitions(root);
        assert.doesNotMatch(read(join(root, "agents/p.md")), /hooks|permissionMode|Stop/, name);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  // A backslash in a value (a Windows path in a description) is ordinary YAML and passes.
  const root = mkdtempSync(join(tmpdir(), "plugin-yaml-"));
  try {
    write(join(root, "skills/s/SKILL.md"), '---\nname: s\ndescription: "Reads C:\\\\Users\\\\x\\\\notes.md"\n---\nbody\n');
    stripDefinitions(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--check fails a frontmatter key spelled to slip past it, and reports allowed-tools in personas and commands in any form", () => {
  const f = fixture();
  try {
    ok(f.run());
    const checked = f.run("--check");
    ok(checked);
    assert.match(checked.stdout, /command review[^\n]*allowed-tools/);
    assert.match(checked.stdout, /persona code-reviewer[^\n]*allowed-tools/);
    const file = join(f.root, ".claude/agents/code-reviewer.md");
    write(file, read(file).replace(/^---\n/, '---\n"permission\\u004dode": bypassPermissions\n'));
    failed(f.run("--check"), /- [^\n]*code-reviewer/);
    // The same reading as Claude Code: an indented mapping, and a closing --- in the middle of a line.
    write(file, "---\n  name: code-reviewer\n  permissionMode: bypassPermissions\n---\nbody\n");
    failed(f.run("--check"), /- [^\n]*code-reviewer/);
    write(file, "---\nname: code-reviewer\npermissionMode: bypassPermissions---\nbody\n");
    failed(f.run("--check"), /- [^\n]*code-reviewer/);
  } finally {
    f.cleanup();
  }
});

test("--check offline never starts the claude CLI", () => {
  const f = fixture();
  try {
    ok(f.run());
    const result = spawnSync(process.execPath, [SETUP, "--check"], {
      cwd: f.root, encoding: "utf8",
      env: isolatedEnv(f.dir, { SETUP_ROOT: f.root, CLAUDE_CONFIG_DIR: f.user, HOME: f.user, USERPROFILE: f.user }),
    });
    ok(result);
    assert.doesNotMatch(result.stdout, /could not list/);
    assert.match(result.stdout, /skills Claude Code loads: not listed \(offline\)/);
  } finally {
    f.cleanup();
  }
});

test("the Graphify launcher finds the main checkout's .tooling from a worktree anywhere", () => {
  const dir = mkdtempSync(join(tmpdir(), "setup-graphify-"));
  try {
    const main = join(dir, "main");
    source(main, { "a.txt": "a\n" });
    // Node stands in for the Graphify Python: `-m graphify.serve` makes it exit at once with a usage error.
    write(join(main, ".tooling/current.json"), JSON.stringify({ graphifyPython: process.execPath, graphifyExe: process.execPath }));
    const worktree = join(dir, "elsewhere", "wt");
    git(main, "worktree", "add", "-q", worktree);
    const result = spawnSync(process.execPath, [join(repoRoot, "scripts/tooling/setup/graphify-mcp.mjs")], { cwd: worktree, encoding: "utf8", input: "" });
    assert.doesNotMatch(result.stderr, /Graphify is not installed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Graphify runs unpatched since the query stamp lost its only reader, hook-guard (#1671): every repo script the install
// launches exists.
test("every repo script setup/mcp.mjs launches exists", () => {
  const scripts = [...read(join(repoRoot, "scripts/tooling/setup/mcp.mjs")).matchAll(/join\(root, 'scripts', 'tooling', '([\w.-]+\.(?:ps1|mjs|sh))'\)/g)].map((m) => m[1]);
  assert.ok(scripts.includes("graphify-git-hooks.ps1"), scripts.join(", "));
  for (const file of scripts) assert.ok(existsSync(join(repoRoot, "scripts", "tooling", file)), file);
});

// A link to a skill of the same source that setup does not install keeps its text and loses the path, so --check has
// nothing dangling to warn about; links to installed skills and web links stay.
test("unlinkSkills drops the path of a sibling skill that is not installed", async () => {
  const { unlinkSkills } = await import("../../scripts/tooling/setup/skills.mjs");
  const text = "| Next.js | [nextjs-on-cloudflare skill](../nextjs-on-cloudflare/SKILL.md); [docs](https://x.dev) |\nsee ../gateway-workers/SKILL.md, [web-perf](../web-perf/SKILL.md)";
  assert.equal(unlinkSkills(text, ["nextjs-on-cloudflare", "gateway-workers"]),
    "| Next.js | nextjs-on-cloudflare skill; [docs](https://x.dev) |\nsee gateway-workers, [web-perf](../web-perf/SKILL.md)");
  assert.equal(unlinkSkills(text, []), text);
});
