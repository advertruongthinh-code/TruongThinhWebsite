// Which page holds a record (cms-editor R2, R8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { holdSlide, idOf, isPart, pageOf, typeOf } from "../../src/admin/app/page-parts.ts";

test("the strip and the logos belong to Trang chủ, every other record with a page is its own", () => {
  assert.deepEqual(["home-projects:main", "client-logo:abc", "page-copy:about", "news:abc", "menu:main"].map(pageOf), ["page-copy:home", "page-copy:home", "page-copy:about", "news:abc", "menu:main"]);
  assert.deepEqual(["home-projects:main", "news:abc"].map(isPart), [true, false]);
});
test("a hero photo belongs to the page its data names, once it is loaded", () => {
  assert.equal(pageOf("hero-slide:one"), "hero-slide:one");
  holdSlide("one", "commercial");
  assert.equal(pageOf("hero-slide:one"), "page-copy:commercial");
});
test("the name of a record splits at its first colon", () => {
  assert.deepEqual([typeOf("news:a:b"), idOf("news:a:b")], ["news", "a:b"]);
});
