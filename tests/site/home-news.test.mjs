import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HOME_NEWS_MAX, homeNewsSet, validateHomeNews } from "../../scripts/site/home-news.mjs";
import { nextFreeIndex } from "../../src/site/home-news.mjs";

const post = (id, extra = {}) => ({ id, published: `2026-11-${String(10 + Number(id.slice(1))).padStart(2, "0")}`, homeNews: true, ...extra });
const posts = (count) => Array.from({ length: count }, (_, index) => post(`p${index}`));

test("home News set: 3 to 9 posts, every post with EN (news R4)", () => {
  assert.deepEqual(validateHomeNews(posts(3)), []);
  assert.deepEqual(validateHomeNews(posts(HOME_NEWS_MAX)), []);
  assert.match(validateHomeNews(posts(2)).join(), /need 3-9 posts with homeNews, got 2/);
  assert.match(validateHomeNews(posts(10)).join(), /got 10/);
  assert.match(validateHomeNews([...posts(3), post("p5", { noEn: true })]).join(), /p5 has no EN/);
  assert.deepEqual(validateHomeNews([...posts(3), { ...post("p7"), homeNews: false }]), [], "an unticked post is not in the set");
});

test("home News set is newest first", () => {
  assert.deepEqual(homeNewsSet(posts(4)).map(({ id }) => id), ["p3", "p2", "p1", "p0"]);
});

test("the repo home set is valid", () => {
  const news = JSON.parse(readFileSync(new URL("../../src/site/content/news.json", import.meta.url), "utf8"));
  assert.deepEqual(validateHomeNews(news), []);
});

test("next post: first free one from the pointer, wrapping, none when all are busy", () => {
  const deck = ["a", "b", "c", "d", "e"];
  assert.equal(nextFreeIndex(deck, 3, new Set(["a", "b", "c"])), 3);
  assert.equal(nextFreeIndex(deck, 5, new Set(["b", "c", "d"])), 0, "wraps to the deck start");
  assert.equal(nextFreeIndex(deck, 0, new Set(["a", "e", "c"])), 1, "skips a post still shown or pushing");
  assert.equal(nextFreeIndex(deck.slice(0, 3), 0, new Set(["a", "b", "c"])), -1);
});
