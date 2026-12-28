// The search of the media library by meaning (cms-editor-media R9): media-search, and what media-list gives for it.
import assert from "node:assert/strict";
import test from "node:test";
import { DIMS } from "../../src/search/embed-input.mjs";
import { encodeMedia, MEDIA_INDEX, mediaItem } from "../../src/search/media-index.mjs";
import { createR2 } from "./r2-fake.mjs";
import { seededEnv } from "./worker-env.mjs";

// A vector at an angle to the query's, which is the first axis: its cosine is `near`.
const vec = (near, axis = 1) => Array.from({ length: DIMS }, (_, i) => (i === 0 ? near : i === axis ? Math.sqrt(1 - near * near) : 0));
const hash = (n) => `sha256:${String(n).repeat(64)}`;
const key = (n) => String(n).repeat(16);
const JPEG = (() => {
  const bytes = Buffer.alloc(1000);
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 0);
  bytes.set([0xff, 0xc0, 0x00, 0x11, 0x08, 2, 0, 3, 0, 0x03], 20);
  return bytes.toString("base64");
})();

async function setup({ ai = () => vec(1) } = {}) {
  const cms = seededEnv();
  cms.DB.sqlite.exec("DELETE FROM record_media; DELETE FROM records");
  const asked = [];
  Object.assign(cms.env, {
    MEDIA_PUBLIC: createR2(),
    ADMIN_SEARCH_LIMIT: { limit: async () => ({ success: true }) },
    AI: { run: async (_model, request) => { asked.push(request); return { data: [{ embedding: ai() }] }; } },
  });
  const add = (id, data, status = "published") => cms.DB.sqlite.prepare("INSERT INTO records VALUES ('media', ?, ?, NULL, 1, 1, 0, 0, ?, NULL, NULL, ?, 'w', 't', 'u', '2026-11-22T00:00:00.000Z', 'u', NULL, 0)").run(id, status, id, JSON.stringify({ kind: "image", altVi: "", altEn: "", tags: [], width: 4, height: 3, ...data }));
  add("a", { hash: hash("a"), altVi: "Bảng hiệu Hoàng Kim", altEn: "Hoang Kim sign", tags: ["tiệm bánh"] });
  add("b", { hash: hash("b") });
  add("c", { hash: hash("c") }, "trashed");
  add("d", { hash: hash("d") });
  add("film", { kind: "video", hash: hash("e"), posterId: "b" });
  await cms.env.MEDIA_PUBLIC.put(MEDIA_INDEX, encodeMedia([mediaItem(key("a"), vec(0.55)), mediaItem(key("b"), vec(0.6)), mediaItem(key("c"), vec(0.7)), mediaItem(key("d"), vec(0.1)),
    ...Array.from({ length: 40 }, (_, n) => mediaItem(`far-${n}`, vec(0.1, n + 2)))]));
  return { ...cms, asked };
}

test("the media whose photo is near the sentence come nearest first; a video by its poster, none from the trash", async () => {
  const t = await setup();
  const { status, body } = await t.call("media-search", { text: "tiệm bánh" });
  assert.equal(status, 200, JSON.stringify(body));
  assert.deepEqual(body.ids, ["b", "film", "a"]);
  assert.equal(t.asked.length, 1);
  assert.deepEqual((await t.call("media-search", { images: [JPEG] })).body.ids, ["b", "film", "a"]);
  assert.ok(t.asked[1].messages, "a photo goes to the model as a photo");
  assert.equal((await t.call("media-search", { text: "tiệm bánh", images: [JPEG] })).status, 400, "words or a photo, not both");
  assert.equal(t.asked.length, 2);
});

test("no model, no index or a model that fails: 503, and nothing of the question is kept", async (test_) => {
  const logged = [];
  for (const name of ["log", "info", "warn", "error"]) test_.mock.method(console, name, (...args) => logged.push(args));
  const broken = await setup({ ai: () => { throw new Error("câu hỏi riêng"); } });
  const unbound = await setup();
  delete unbound.env.AI;
  const empty = await setup();
  await empty.env.MEDIA_PUBLIC.delete(MEDIA_INDEX);
  for (const t of [broken, unbound, empty]) {
    assert.deepEqual(await t.call("media-search", { text: "câu hỏi riêng" }), { status: 503, body: { error: "search" } });
    assert.deepEqual(t.audits(), []);
  }
  assert.deepEqual(logged, []);
  assert.equal((await (await setup()).call("media-search", { text: 5 })).status, 400);
});

test("a search counts against its own limit, not against the one of saving", async () => {
  const t = await setup();
  t.env.ADMIN_WRITE_LIMIT = { limit: async () => ({ success: false }) };
  assert.equal((await t.call("media-search", { text: "bếp" })).status, 200);
  t.env.ADMIN_SEARCH_LIMIT = { limit: async () => ({ success: false }) };
  assert.equal((await t.call("media-search", { text: "bếp" })).status, 429);
  assert.deepEqual(t.audits(), []);
});

test("media-list gives the words of the whole library, and the asked media under the filters", async () => {
  const t = await setup();
  const { body: words } = await t.call("media-list", undefined, "?words=1");
  assert.deepEqual(words.map(({ id }) => id), ["a", "b", "d", "film"]);
  assert.deepEqual(words[0], { id: "a", altVi: "Bảng hiệu Hoàng Kim", altEn: "Hoang Kim sign", tags: ["tiệm bánh"] });
  const find = async (query) => (await t.call("media-list", undefined, query)).body.items?.map(({ id }) => id);
  assert.deepEqual(await find("?ids=film,a,c,khong-co"), ["a", "film"]);
  assert.deepEqual(await find("?ids=film,a&filter=video"), ["film"]);
  assert.equal((await t.call("media-list", undefined, `?ids=${Array(101).fill("a").join()}`)).status, 400);
});
