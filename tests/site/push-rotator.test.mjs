import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// The home page loads push-rotator.mjs on its own; pulling host.mjs or layout.mjs would load the masonry runtime there.
test("push-rotator imports only motion-tokens.mjs", async () => {
  const source = await readFile(new URL("../../src/site/masonry/push-rotator.mjs", import.meta.url), "utf8");
  const imports = [...source.matchAll(/^\s*import\b[^;]*?from\s+["']([^"']+)["']/gm)].map(match => match[1]);
  assert.deepEqual(imports, ["./motion-tokens.mjs"]);
});
