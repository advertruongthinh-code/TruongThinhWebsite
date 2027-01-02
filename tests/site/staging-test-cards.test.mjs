// Staging test products (static-release R11, owner 2026-12-24): a build has them only when asked, and never for the live site.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const fixture = "tests/site/fixtures/staging-cards";
const testCards = JSON.parse(readFileSync(`${fixture}/cards.json`, "utf8"));
const code = 'const { ADVERTISING_CARDS } = await import("./src/site/advertising-products/catalog.mjs");'
  + 'console.log(JSON.stringify(ADVERTISING_CARDS.map(({ id }) => id)))';
const env = (extra) => ({ ...process.env, TARGET: "", TT_TEST_CARDS: "", ...extra });
const ids = (extra) => JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", code], { env: env(extra), encoding: "utf8" }))
  .filter((id) => id.startsWith("test-"));

test("a build without TT_TEST_CARDS has no test product; with it the pool holds every one and passes the media contract", () => {
  assert.deepEqual(ids({}), []);
  assert.deepEqual(ids({ TARGET: "production" }), []);
  assert.deepEqual(ids({ TT_TEST_CARDS: "1", TARGET: "staging" }), testCards.map(({ id }) => id));
});

test("a production build refuses the test products", () => {
  const { status, stderr } = spawnSync(process.execPath, ["--input-type=module", "-e", code],
    { env: env({ TT_TEST_CARDS: "1", TARGET: "production" }), encoding: "utf8" });
  assert.notEqual(status, 0);
  assert.match(stderr, /TT_TEST_CARDS must not reach the live site/);
});

test("a release by hand stops while the shell still has TT_TEST_CARDS", () => {
  const guard = JSON.parse(readFileSync("package.json", "utf8")).scripts["release:site"].match(/^node -e "([^"]+)" && /)?.[1];
  assert.ok(guard, "release:site starts with the guard");
  const exit = (value) => spawnSync(process.execPath, ["-e", guard], { env: env({ TT_TEST_CARDS: value, TT_CONTENT_DIR: "/snapshot" }) }).status;
  assert.deepEqual([exit("1"), exit("")], [1, 0]);
});

test("the test products cover mixed, photo-only and video-only cards, a single video and a long one, and their files exist", () => {
  const kinds = testCards.map(({ mediaItems }) => [...new Set(mediaItems.map(({ kind }) => kind))].sort().join("+"));
  for (const kind of ["image", "video", "image+video"]) assert.ok(kinds.filter((entry) => entry === kind).length >= 3, kind);
  assert.ok(testCards.some(({ mediaItems }) => mediaItems.length === 1 && mediaItems[0].kind === "video"));
  assert.ok(testCards.some(({ mediaItems }) => mediaItems.length >= 8));
  for (const { titleVi, mediaItems } of testCards) {
    assert.match(titleVi, /^TEST /);
    for (const item of mediaItems) {
      for (const url of [item.src, item.posterSrc, item.cardSrc, item.hlsSrc].filter(Boolean)) {
        assert.ok(existsSync(`${fixture}/media${url.replace("/assets/test", "").split("?")[0]}`), url);
      }
    }
  }
});

test("every playlist of the test clips names whole files: Workers static assets answer a byte range with the full file", () => {
  const folders = new Set(testCards.flatMap(({ mediaItems }) => mediaItems.flatMap(({ hlsSrc }) => (hlsSrc
    ? [`${fixture}/media${hlsSrc.replace("/assets/test", "").split("?")[0].replace("/master.m3u8", "")}`] : []))));
  assert.equal(folders.size, 6);
  for (const folder of folders) {
    const names = (file) => readFileSync(`${folder}/${file}`, "utf8").split("\n")
      .flatMap((line) => line.match(/^#EXT-X-MAP:URI="([^"]+)"/)?.[1] ?? (line && !line.startsWith("#") ? line : []));
    for (const rung of names("master.m3u8")) {
      assert.doesNotMatch(readFileSync(`${folder}/${rung}`, "utf8"), /BYTERANGE/, `${folder}/${rung}`);
      for (const file of names(rung)) assert.ok(existsSync(`${folder}/${file}`), `${folder}/${file}`);
    }
  }
});

test("the deploy's content check passes with the test products", () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/ci/content-contract.mjs"],
    { env: env({ TT_TEST_CARDS: "1", TARGET: "staging" }), encoding: "utf8" });
  assert.equal(status, 0, stdout + stderr);
});
