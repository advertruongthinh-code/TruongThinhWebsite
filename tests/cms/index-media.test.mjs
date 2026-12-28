// The vectors of the media library (cms-editor-media R9): what is embedded, what is kept, and that the file names no media.
import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../scripts/cms/index-media.mjs";
import { variantKey } from "../../src/cms/media-ref.ts";
import { DIMS } from "../../src/search/embed-input.mjs";
import { decodeMedia, encodeMedia, mediaItem, nearMedia } from "../../src/search/media-index.mjs";

const vec = (seed) => Array.from({ length: DIMS }, (_, i) => Math.sin(seed * 31 + i));
const hash = (n) => `sha256:${String(n).padStart(16, "a")}${"0".repeat(48)}`;
const key = (n) => hash(n).slice(7, 23);
const r2 = (n) => ({ id: `anh-${n}`, key: key(n), hash: hash(n), source: "r2", path: null, width: 1000, height: 800 });
const env = { CMS_ADMIN_ORIGIN: "https://cms.test", CMS_MEDIA_ORIGIN: "https://media.test", CMS_ACCESS_CLIENT_ID: "id", CMS_ACCESS_CLIENT_SECRET: "secret", CLOUDFLARE_API_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "a", R2_ENDPOINT: "https://r2.test", R2_PUBLIC_BUCKET: "b" };

const usual = Array(DIMS).fill(0);

// The admin, the media origin, the model and the bucket in one: `calls` are the addresses, `written` the files put.
function world({ media, index = null, gone = [], model = () => true, words = true }) {
  const calls = [], written = [], embedded = [];
  let asked = 0;
  // The files of the same bytes are made once, with the id of the first media.
  const ownerOf = async (folder) => {
    for (const { id, hash: bytes, width, height } of media) if (await variantKey(bytes, [0, 0, width, height]) === folder) return id;
  };
  return {
    calls, written, embedded,
    options: {
      env, sleep: async () => {}, readImage: async (file) => String(file), put: async (object) => written.push(object),
      fetch: async (url, init = {}) => {
        calls.push([String(url), init]);
        const { hostname, pathname } = new URL(url);
        if (hostname === "cms.test") return Response.json(media);
        if (pathname === "/search/media-index.bin") return index ? new Response(index) : new Response("", { status: 404 });
        if (hostname === "media.test") {
          const id = await ownerOf(pathname.split("/")[2]);
          if (!id || gone.includes(id)) return new Response("", { status: 404 });
          if (pathname.endsWith("/manifest.json")) return Response.json({ mediaId: id });
          return pathname.includes(`/${id}`) ? new Response(pathname) : new Response("", { status: 404 });
        }
        const { messages, input } = JSON.parse(init.body);
        if (input) return words ? Response.json({ result: { data: input.map((_, i) => ({ index: i, embedding: vec(i + 1) })) } }) : new Response("", { status: 500 });
        if (!model(asked += 1)) return new Response("", { status: 500 });
        embedded.push(messages.length);
        return Response.json({ result: { data: messages.map((_, i) => ({ index: i, embedding: vec(i + 1) })) } });
      },
    },
  };
}
const keysOf = ({ written }) => decodeMedia(new Uint8Array(written.at(-1).body).buffer).items.map((item) => item.key);

test("the index file gives back its items, and none of another model", () => {
  const items = [mediaItem("k1", vec(1)), mediaItem("k2", vec(2))];
  const file = encodeMedia(items, usual);
  assert.deepEqual(decodeMedia(file.buffer).usual, usual);
  assert.deepEqual(decodeMedia(file.buffer).items.map(({ key: name, s, q }) => [name, s, [...q]]), items.map(({ key: name, s, q }) => [name, s, [...q]]));
  assert.deepEqual(decodeMedia(encodeMedia([]).buffer), { items: [], usual: null });
  const other = new TextEncoder().encode(JSON.stringify({ model: "x", dims: DIMS, items: [{ key: "k", s: 1 }] }));
  const old = new Uint8Array(4 + other.length + DIMS);
  new DataView(old.buffer).setUint32(0, other.length);
  old.set(other, 4);
  assert.deepEqual(decodeMedia(old.buffer), { items: [], usual: null });
});

// Axis 0 is what sentences share, 1 the subject of the question, the others a subject of each photo.
const photo = (parts) => { const v = Array(DIMS).fill(0); for (const [axis, x] of Object.entries(parts)) v[axis] = x; return v; };
const library = [
  ...Array.from({ length: 30 }, (_, n) => mediaItem(`far-${n}`, photo({ 0: 0.6, [n + 10]: 0.8 }))),
  mediaItem("everywhere", photo({ 0: 0.98, 5: 0.2 })), mediaItem("asked", photo({ 0: 0.6, 1: 0.6, 6: 0.53 })), mediaItem("asked-less", photo({ 0: 0.6, 1: 0.5, 7: 0.62 })),
];
test("a photo that is near every sentence does not come before the ones that show what is asked for", () => {
  const sentence = photo({ 0: 0.9, 1: 0.44 });
  assert.deepEqual([...nearMedia({ items: library, usual: photo({ 0: 0.9 }) }, "text", sentence).keys()], ["asked", "asked-less"]);
  // A photo as the question has no such part taken off; and a library whose photos are all as near as each other has nothing near.
  assert.deepEqual([...nearMedia({ items: library, usual: photo({ 0: 0.9 }) }, "image", photo({ 0: 1 })).keys()], ["everywhere"]);
  assert.equal(nearMedia({ items: library.slice(0, 30), usual: null }, "text", sentence).size, 0);
  assert.equal(nearMedia({ items: [], usual: null }, "text", sentence).size, 0);
});

test("only a media without a vector goes to the model; one that left the library leaves the index", async () => {
  const old = encodeMedia([mediaItem(key(1), vec(1)), mediaItem(key(9), vec(9))]);
  const now = world({ media: [r2(1), r2(2), { ...r2(3), source: "repo", path: "/assets/content/x.webp" }], index: old });
  assert.equal(await run(now.options), true);
  assert.deepEqual(now.embedded, [2]);
  assert.deepEqual(keysOf(now), [key(1), key(2), key(3)]);
  const [{ key: name, cacheControl, body }] = now.written;
  assert.deepEqual([name, cacheControl], ["search/media-index.bin", "no-store"]);
  const words = new TextDecoder().decode(body);
  assert.ok(!words.includes("anh-") && !words.includes(hash(1).slice(7)), "no id and no whole hash");

  // The small copy of the site, made from the whole photo; the Access secret goes to the admin only.
  const file = `https://media.test/v/${await variantKey(hash(2), [0, 0, 1000, 800])}/anh-2-480.webp`;
  assert.ok(now.calls.some(([url]) => url === file));
  assert.ok(now.calls.every(([url, { headers }]) => url.startsWith("https://cms.test/") === Boolean(headers?.["CF-Access-Client-Secret"])));
});

test("nothing new: no call to the model and no write", async () => {
  const now = world({ media: [r2(1)], index: encodeMedia([mediaItem(key(1), vec(1))], usual) });
  assert.equal(await run(now.options), true);
  assert.deepEqual([now.embedded, now.written], [[], []]);
});

test("an index without what all sentences share gets it, with no photo sent again; without the model it waits", async () => {
  const index = encodeMedia([mediaItem(key(1), vec(1))]);
  const now = world({ media: [r2(1)], index });
  assert.equal(await run(now.options), true);
  assert.deepEqual([now.embedded, keysOf(now)], [[], [key(1)]]);
  assert.equal(decodeMedia(new Uint8Array(now.written.at(-1).body).buffer).usual.length, DIMS);
  const without = world({ media: [r2(1), r2(2)], index, words: false });
  assert.equal(await run(without.options), true);
  assert.deepEqual(keysOf(without), [key(1), key(2)]);
  assert.equal(decodeMedia(new Uint8Array(without.written.at(-1).body).buffer).usual, null);
});

test("a photo that is still being processed waits for the next run", async () => {
  const now = world({ media: [r2(1), r2(2)], gone: ["anh-1"] });
  assert.equal(await run(now.options), true);
  assert.deepEqual(keysOf(now), [key(2)]);
});

test("the same photo uploaded twice gets its vector from the files of the first", async () => {
  const now = world({ media: [r2(1), { ...r2(1), id: "anh-1-lai" }] });
  assert.equal(await run(now.options), true);
  assert.deepEqual(keysOf(now), [key(1)]);
});

test("a photo that cannot be read stops no other, and the log gives no address", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const now = world({ media: [{ ...r2(1), source: "repo", path: "/assets/gone.webp" }, r2(2), r2(3)] });
  const readImage = async (file) => {
    if (typeof file === "string" || String(file).includes("anh-2")) throw new Error("unreadable");
    return String(file);
  };
  assert.equal(await run({ ...now.options, readImage }), true);
  assert.deepEqual(keysOf(now), [key(3)]);
  const log = warn.mock.calls.map(({ arguments: [line] }) => line).join("\n");
  assert.ok(log.includes(key(1)) && log.includes("anh-2"), log);
  assert.ok(!log.includes(await variantKey(hash(2), [0, 0, 1000, 800])), log);
});

test("a run that is cut short keeps the batches before it", async () => {
  const now = world({ media: Array.from({ length: 17 }, (_, n) => r2(n + 1)) });
  assert.equal(await run(now.options), true);
  assert.deepEqual(now.written.map(({ body }) => decodeMedia(new Uint8Array(body).buffer).items.length), [8, 16, 17]);
});

test("a photo that the model does not take keeps no other out", async () => {
  const now = world({ media: [r2(1), r2(2), r2(3)], model: (nth) => nth === 5 || nth === 6 });
  assert.equal(await run(now.options), true);
  assert.equal(keysOf(now).length, 2);
});

test("the model fails: what it gave before is kept, and the run says so", async () => {
  const now = world({ media: Array.from({ length: 10 }, (_, n) => r2(n + 1)), model: (nth) => nth === 1 });
  assert.equal(await run(now.options), false);
  assert.equal(keysOf(now).length, 8);
});

test("an index that cannot be read stops the run: it is not made again from nothing", async () => {
  const now = world({ media: [r2(1)] });
  const { fetch } = now.options;
  await assert.rejects(run({ ...now.options, fetch: (url, init) => (String(url).includes("media-index") ? Promise.resolve(new Response("", { status: 500 })) : fetch(url, init)) }), /500/);
  assert.deepEqual([now.embedded, now.written], [[], []]);
});
