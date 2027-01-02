// What the CMS calls a record in a sentence (cms-editor R2).
import assert from "node:assert/strict";
import test from "node:test";
import { TYPES } from "../../src/cms/contract.ts";
import { isNamed, NounOf, nounOf } from "../../src/cms/nouns.ts";

test("only a News post is a bài; every kind but media has a name of its own", () => {
  assert.deepEqual(["news:bai-a", "project", "advertising-card:x"].map(nounOf), ["bài", "công trình", "card"]);
  assert.equal(NounOf("hero-slide:x"), "Ảnh hero");
  const named = TYPES.filter(isNamed);
  assert.equal(new Set(named.map(nounOf)).size, named.length);
  assert.deepEqual(TYPES.filter((type) => !isNamed(type)), ["media"]);
  assert.equal(nounOf("media:x"), "mục");
});
