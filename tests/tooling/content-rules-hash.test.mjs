// The `contract` hash of build-info.json (docs/designs/cms/cms-data.md R6): a change old code would get wrong changes it, a comment in
// a rule file read only through the bundle does not.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { importClosure } from "../../scripts/ci/import-closure.mjs";
import { contentRulesHash } from "../../scripts/site/content-rules-hash.mjs";

test("a new rule, a field declared only as a type and another snapshot read change the hash; a comment does not", async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "rules-hash-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { files } = importClosure(["src/cms/contract.ts", "src/cms/projection.ts"]);
  for (const file of [...files, "scripts/site/home-news.mjs", "src/cms/collect-snapshot.ts", "scripts/cms/fetch-snapshot.mjs"]) cpSync(file, path.join(root, file));
  const before = await contentRulesHash(root);
  assert.match(before, /^[0-9a-f]{64}$/);
  // The checkout path is not part of it: staging and the live site can be built on different machines.
  assert.equal(before, await contentRulesHash());
  const withText = async (file, text) => {
    const original = readFileSync(path.join(root, file), "utf8");
    writeFileSync(path.join(root, file), original + text);
    const hash = await contentRulesHash(root);
    writeFileSync(path.join(root, file), original);
    return hash;
  };
  assert.equal(await withText("src/cms/rules.ts", "\n// a comment\n"), before);
  assert.notEqual(await withText("src/cms/projection.ts", "\nexport const added = 1;\n"), before);
  assert.notEqual(await withText("src/cms/contract.ts", "\nexport interface Added { field?: string }\n"), before);
  assert.notEqual(await withText("src/cms/media-ref.ts", "\nexport interface Added { field?: string }\n"), before);
  assert.notEqual(await withText("src/cms/collect-snapshot.ts", "\n// changed\n"), before);
});
