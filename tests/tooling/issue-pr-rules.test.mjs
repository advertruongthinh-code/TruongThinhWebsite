// Card and commit rules (ops#67): the closing-keyword check of qa:docs. The checklist tick is in card.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { closesErrors } from "../../scripts/docs/agents-rules.mjs";

test("round 2: commits say Refs, not Closes", () => {
  assert.deepEqual(closesErrors(["feat(x): y\n\nRefs advertruongthinh-code/TruongThinhWebsite-ops#67"]), []);
  assert.equal(closesErrors(["feat(x): y\n\nCloses #67"]).length, 1);
  assert.equal(closesErrors(["fix: z\n\nfixes advertruongthinh-code/TruongThinhWebsite-ops#9"]).length, 1);
  assert.deepEqual(closesErrors(["docs: the word closes in a sentence"]), []);
});

test("round 3: Closes is refused in the PR body and in link form too", () => {
  assert.equal(closesErrors(["Closes https://github.com/o/r-ops/issues/67"]).length, 1);
  assert.equal(closesErrors(["Closes advertruongthinh-code/TruongThinhWebsite-ops#67"]).length, 1);
  assert.deepEqual(closesErrors(["Refs https://github.com/o/r-ops/issues/67"]), []);
});

test("round 4: a closing keyword is refused anywhere in the text", () => {
  assert.equal(closesErrors(["- Closes advertruongthinh-code/TruongThinhWebsite-ops#67"]).length, 1);
  assert.equal(closesErrors(["This PR closes #67 when merged"]).length, 1);
  assert.deepEqual(closesErrors(["Refs advertruongthinh-code/TruongThinhWebsite-ops#67; the word disclosed #3 is no keyword"]), []);
});
