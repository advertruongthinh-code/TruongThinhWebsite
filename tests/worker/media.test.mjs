// Media commands (CMS plan P2, Q6, Q9): upload-media, update-media, media-list, media-file, media-original.
import assert from "node:assert/strict";
import test from "node:test";
import { seedSql } from "../../scripts/cms/seed.mjs";
import { variantKey } from "../../src/cms/media-ref.ts";
import { dispatchVariants } from "../../src/worker/dispatch.ts";
import { purgeOldTrash } from "../../src/worker/cleanup.ts";
import { settlePublicFiles } from "../../src/worker/public-files.ts";
import worker from "../../src/worker/index.ts";
import { createD1, MIGRATIONS } from "./d1-fake.mjs";
import { createR2 } from "./r2-fake.mjs";

const SCHEMA = MIGRATIONS;
const SEED = await seedSql({ now: "2026-11-22T00:00:00.000Z" });
const ORIGIN = "http://127.0.0.1:8787";
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([40, 0, 0, 0]), Buffer.from("WEBP"), Buffer.alloc(40, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const QUERY = "slugBase=can-ho&width=3000&height=2000&altVi=Phong+khach&altEn=Living+room";

function setup() {
  const DB = createD1(SCHEMA);
  DB.sqlite.exec(SEED);
  DB.sqlite.prepare("INSERT INTO accounts VALUES ('owner@example.com', 'owner', 'active', 'x', 'x', 'x', 'x')").run();
  const env = {
    DB,
    MEDIA_ORIGINALS: createR2(),
    MEDIA_PUBLIC: createR2(),
    CMS_LOCAL_ADMIN_EMAIL: "owner@example.com",
    ADMIN_WRITE_LIMIT: { limit: async () => ({ success: true }) },
    ADMIN_UPLOAD_LIMIT: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async () => new Response("asset") },
  };
  const send = (path, init = {}) => worker.fetch(new Request(`${ORIGIN}/api/admin/${path}`, init), env, { waitUntil() {} });
  const upload = (bytes, { type = "image/webp", query = QUERY, length = bytes.length } = {}) => {
    const headers = { "Content-Type": type, Origin: ORIGIN, ...(length === null ? {} : { "Content-Length": String(length) }) };
    return send(`upload-media?${query}`, { method: "POST", headers, body: bytes, duplex: "half" });
  };
  const post = (command, body) => send(command, { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });
  const get = async (path) => {
    const response = await send(path);
    return { status: response.status, headers: response.headers, body: response.headers.get("Content-Type")?.startsWith("application/json") ? await response.json() : Buffer.from(await response.arrayBuffer()) };
  };
  const row = (type, id) => DB.sqlite.prepare("SELECT * FROM records WHERE type = ? AND id = ?").get(type, id);
  const audits = () => DB.sqlite.prepare("SELECT command, result FROM audit_log ORDER BY seq").all().map((a) => `${a.command} ${a.result}`);
  const rev = () => DB.sqlite.prepare("SELECT value FROM settings WHERE key = 'content_rev'").get()?.value;
  return { env, DB, send, upload, post, get, row, audits, rev };
}

const json = async (response) => ({ status: response.status, body: await response.json() });

test("a valid WebP upload writes the original, the media record, a pending variant with a string crop, audit and content_rev", async () => {
  const { upload, env, row, DB, audits, rev } = setup();
  const { status, body } = await json(await upload(WEBP));
  assert.equal(status, 201, JSON.stringify(body));
  assert.equal(body.id, "can-ho-01");
  assert.equal(body.status, "published");
  assert.equal(body.version, 1);
  assert.equal(body.variant.status, "pending");
  const data = JSON.parse(row("media", "can-ho-01").data);
  assert.match(data.originalKey, /^originals\/can-ho-01\/[0-9a-f-]{36}\.webp$/);
  assert.ok(env.MEDIA_ORIGINALS.objects.has(data.originalKey));
  assert.match(data.hash, /^md5:[0-9a-f]{32}$/);
  assert.deepEqual([data.source, data.originalKey, data.mime, data.bytes, data.width, data.height], ["r2", data.originalKey, "image/webp", WEBP.length, 3000, 2000]);
  assert.equal(body.variant.key, await variantKey(data.hash, [0, 0, 3000, 2000]));
  const variant = DB.sqlite.prepare("SELECT * FROM variants WHERE media_id = 'can-ho-01'").get();
  assert.deepEqual([variant.key, variant.crop, variant.status], [body.variant.key, "0,0,3000,2000", "pending"]);
  assert.equal(DB.sqlite.prepare("SELECT COUNT(*) AS n FROM versions WHERE type = 'media' AND id = 'can-ho-01'").get().n, 1);
  assert.deepEqual(audits(), ["upload-media ok"]);
  assert.equal(rev(), "1");
  const second = await json(await upload(WEBP));
  assert.equal(second.body.id, "can-ho-02");
  assert.equal(second.body.variant.status, "pending");
});

test("an upload without alts is a draft", async () => {
  const { upload } = setup();
  const { body } = await json(await upload(WEBP, { query: "slugBase=x&width=10&height=10" }));
  assert.equal(body.status, "draft");
});

test("PNG bytes sent as image/webp are 400 and the object is deleted", async () => {
  const { upload, env, row, audits } = setup();
  const { status, body } = await json(await upload(PNG));
  assert.deepEqual([status, body.error], [400, "bytes"]);
  assert.equal(env.MEDIA_ORIGINALS.objects.size, 0);
  assert.equal(row("media", "can-ho-01"), undefined);
  assert.deepEqual(audits(), ["upload-media 400 bytes"]);
});

test("a 26 MB Content-Length is 413 before the body is read", async () => {
  const { upload, env } = setup();
  const body = new ReadableStream({ pull() { throw new Error("body must not be read"); } });
  const response = await upload(body, { length: 26 * 1024 * 1024 });
  assert.equal(response.status, 413);
  assert.equal(env.MEDIA_ORIGINALS.objects.size, 0);
});

const LOGO = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120.4 40"><path d="M0 0h10v10z"/></svg>`);
const logoOf = (bytes = LOGO) => [bytes, { type: "image/svg+xml", query: "slugBase=logo-acme&altVi=ACME&altEn=ACME" }];

test("a logo SVG is sized from its viewBox, public at once, and makes a client logo that needs no job", async () => {
  const { upload, post, get, env, row, DB } = setup();
  const { status, body } = await json(await upload(...logoOf()));
  assert.deepEqual([status, body.id, body.status, body.variant.status], [201, "logo-acme-01", "published", "ready"]);
  const { mime, width, height, viewBox, hash } = JSON.parse(row("media", body.id).data);
  assert.deepEqual([mime, width, height, viewBox], ["image/svg+xml", 120, 40, "0 0 120.4 40"]);
  assert.equal(body.variant.key, await variantKey(hash, [0, 0, 120, 40]));
  const file = env.MEDIA_PUBLIC.objects.get(`v/${body.variant.key}/logo-acme-01.svg`);
  assert.deepEqual([file.body, file.httpMetadata.contentType], [LOGO, "image/svg+xml"]);
  assert.deepEqual(JSON.parse(env.MEDIA_PUBLIC.objects.get(`v/${body.variant.key}/manifest.json`).body).files, [{ name: "logo-acme-01.svg", bytes: LOGO.length }]);

  const data = { id: "acme", name: "ACME", nameEn: "ACME", mediaId: body.id };
  assert.equal((await post("create", { type: "client-logo", id: "acme", data })).status, 201);
  const saved = await json(await post("save", { type: "client-logo", id: "acme", version: 1, data }));
  assert.deepEqual([saved.status, saved.body.status, saved.body.pending], [200, "published", 0], JSON.stringify(saved.body));
  assert.equal(row("client-logo", "acme").live_version, 2);
  const logo = (await get("get?type=client-logo&id=acme")).body.data;
  assert.deepEqual([logo.src, logo.viewBox], [`/v/${body.variant.key}/logo-acme-01.svg`, "0 0 120.4 40"]);
  assert.equal(DB.sqlite.prepare("SELECT COUNT(*) AS n FROM variants WHERE status = 'pending'").get().n, 0);
});

test("an SVG with a script or over 200 KB is refused and nothing is stored", async () => {
  const { upload, env } = setup();
  const bad = Buffer.from(LOGO.toString().replace("<path", "<script>alert(1)</script><path"));
  const { status, body } = await json(await upload(...logoOf(bad)));
  assert.deepEqual([status, body.error], [400, "svg"]);
  assert.equal((await upload(...logoOf(Buffer.concat([LOGO, Buffer.alloc(200 * 1024, " ")])))).status, 413);
  assert.deepEqual([env.MEDIA_ORIGINALS.objects.size, env.MEDIA_PUBLIC.objects.size], [0, 0]);
});

test("a type that is no media is 415, a missing Content-Length is 411", async () => {
  const { upload } = setup();
  assert.equal((await upload(WEBP, { type: "image/gif" })).status, 415);
  const response = await upload(WEBP, { length: null });
  assert.equal(response.status, 411);
});

test("a bad query is 400 and nothing is stored", async () => {
  const { upload, env } = setup();
  for (const query of ["slugBase=Bad_Slug&width=1&height=1", "slugBase=a&width=0&height=1", "slugBase=a&width=1&height=20001", `slugBase=a&width=1&height=1&altVi=${"x".repeat(301)}`]) {
    assert.equal((await upload(WEBP, { query })).status, 400, query);
  }
  assert.equal(env.MEDIA_ORIGINALS.objects.size, 0);
});

test("the 21st upload in a minute is 429 from the limiter", async () => {
  const { upload, env } = setup();
  let calls = 0;
  env.ADMIN_UPLOAD_LIMIT = { limit: async () => ({ success: ++calls <= 20 }) };
  for (let n = 1; n <= 20; n++) assert.equal((await upload(WEBP)).status, 201);
  assert.equal((await upload(WEBP)).status, 429);
});

// A media used by a news (cover plus a legacySrc placement) and by a project (cover).
async function withUsers() {
  const t = setup();
  const { body } = await json(await t.upload(WEBP));
  const placement = (extra = {}) => ({ mediaId: body.id, src: "/v/x.webp", width: 1, height: 1, altVi: "cu", altEn: "old", ...extra });
  const news = t.DB.sqlite.prepare("SELECT id, data FROM records WHERE type = 'news' LIMIT 1").get();
  const project = t.DB.sqlite.prepare("SELECT id, data FROM records WHERE type = 'project' LIMIT 1").get();
  const keep = placement({ legacySrc: "/v/x.webp", altVi: "giu", altEn: "keep" });
  for (const [type, record, data] of [["news", news, { cover: placement(), blocks: [{ image: keep }] }], ["project", project, { cover: placement() }]]) {
    t.DB.sqlite.prepare("UPDATE records SET data = ? WHERE type = ? AND id = ?").run(JSON.stringify({ ...JSON.parse(record.data), ...data }), type, record.id);
    t.DB.sqlite.prepare("INSERT INTO record_media VALUES (?, ?, ?, '')").run(type, record.id, body.id);
  }
  return { ...t, id: body.id, news: news.id, project: project.id, keep };
}

test("update-media rewrites the alts in every record that uses it, keeps legacySrc and versions, raises content_rev", async () => {
  const t = await withUsers();
  const versions = ["news", "project"].map((type) => t.DB.sqlite.prepare("SELECT version FROM records WHERE type = ? LIMIT 1").get(type).version);
  const before = t.rev();
  const { status, body } = await json(await t.post("update-media", { id: t.id, version: 1, altVi: "Moi", altEn: "New", tags: ["a"] }));
  assert.deepEqual([status, body], [200, { version: 2, status: "published", updatedRecords: 2 }]);
  const news = JSON.parse(t.row("news", t.news).data);
  assert.deepEqual([news.cover.altVi, news.cover.altEn], ["Moi", "New"]);
  assert.deepEqual([news.blocks[0].image.altVi, news.blocks[0].image.altEn], ["giu", "keep"]);
  assert.deepEqual([JSON.parse(t.row("project", t.project).data).cover.altVi], ["Moi"]);
  assert.deepEqual(["news", "project"].map((type) => t.DB.sqlite.prepare("SELECT version FROM records WHERE type = ? LIMIT 1").get(type).version), versions);
  assert.deepEqual(JSON.parse(t.row("media", t.id).data).tags, ["a"]);
  assert.equal(Number(t.rev()), Number(before) + 1);
  assert.deepEqual(t.audits().at(-1), "update-media ok");
});

test("clearing an alt of a media in use is 409 in-use; a stale version is 409 version", async () => {
  const t = await withUsers();
  const cleared = await json(await t.post("update-media", { id: t.id, version: 1, altVi: "", altEn: "New", tags: [] }));
  assert.deepEqual([cleared.status, cleared.body.error], [409, "in-use"]);
  assert.equal(JSON.parse(t.row("media", t.id).data).altVi, "Phong khach");
  const stale = await json(await t.post("update-media", { id: t.id, version: 7, altVi: "a", altEn: "b", tags: [] }));
  assert.deepEqual([stale.status, stale.body.error, stale.body.current.version], [409, "version", 1]);
});

test("get of a media names the records that place it, and of another record has no such list", async () => {
  const t = await withUsers();
  const { body } = await t.get(`get?type=media&id=${t.id}`);
  assert.deepEqual(body.usedBy.map(({ type, id }) => [type, id]), [["news", t.news], ["project", t.project]]);
  assert.equal(body.usedBy[0].name, t.row("news", t.news).name);
  assert.deepEqual(body.usedBy.map(({ places }) => places), [[{ field: "cover", name: "Ảnh bìa" }, { block: 0, nth: 0, name: body.usedBy[0].places[1].name }], [{ field: "cover", name: "Ảnh bìa" }]]);
  assert.equal("usedBy" in (await t.get(`get?type=news&id=${t.news}`)).body, false);
});

test("update-media on an unused media may clear an alt and then it is a draft; an errored variant goes back to pending", async () => {
  const t = setup();
  const { body } = await json(await t.upload(WEBP));
  t.DB.sqlite.prepare("UPDATE variants SET status = 'error', error = 'size' WHERE media_id = ?").run(body.id);
  const done = await json(await t.post("update-media", { id: body.id, version: 1, altVi: "", altEn: "x", tags: [] }));
  assert.deepEqual([done.status, done.body.status], [200, "draft"]);
  const variant = t.DB.sqlite.prepare("SELECT status, error FROM variants WHERE media_id = ?").get(body.id);
  assert.deepEqual({ ...variant }, { status: "pending", error: null });
});

test("update-media is 409 retry and writes nothing when a user record is saved meanwhile", async () => {
  const t = await withUsers();
  const batch = t.DB.batch;
  t.DB.batch = (statements) => {
    t.DB.sqlite.prepare("UPDATE records SET write_id = 'other-save', data = json_set(data, '$.x', 1) WHERE type = 'news' AND id = ?").run(t.news);
    return batch(statements);
  };
  const { status, body } = await json(await t.post("update-media", { id: t.id, version: 1, altVi: "Moi", altEn: "New", tags: [] }));
  assert.deepEqual([status, body.error], [409, "retry"]);
  assert.equal(JSON.parse(t.row("news", t.news).data).x, 1);
  assert.equal(t.row("media", t.id).version, 1);
});

test("a media used by more than 37 records is 409 too-many-uses", async () => {
  const t = await withUsers();
  for (let n = 0; n < 41; n++) t.DB.sqlite.prepare("INSERT INTO record_media VALUES ('news', ?, ?, '')").run(`extra-${n}`, t.id);
  for (let n = 0; n < 41; n++) {
    t.DB.sqlite.prepare("INSERT INTO records SELECT type, ?, status, prev_status, version, live_version, pending, position, ?, NULL, NULL, data, write_id, created_at, created_by, updated_at, updated_by, trashed_at, en_missing FROM records WHERE type = 'news' AND id = ?").run(`extra-${n}`, `extra-${n}`, t.news);
  }
  const { status, body } = await json(await t.post("update-media", { id: t.id, version: 1, altVi: "a", altEn: "b", tags: [] }));
  assert.deepEqual([status, body.error], [409, "too-many-uses"]);
});

test("media-list pages media sharing one updated_at without gaps or repeats and gives the full-crop variant", async () => {
  const t = setup();
  t.DB.sqlite.exec("DELETE FROM records WHERE type = 'media'");
  const insert = t.DB.sqlite.prepare("INSERT INTO records VALUES ('media', ?, 'published', NULL, 1, 1, 0, 0, ?, NULL, NULL, ?, 'w', 't', 'u', '2026-11-22T00:00:00.000Z', 'u', NULL, 0)");
  const ids = Array.from({ length: 103 }, (_, n) => `m-${String(n).padStart(3, "0")}`);
  for (const id of ids) insert.run(id, id, JSON.stringify({ id, source: "r2", width: 4, height: 3 }));
  t.DB.sqlite.prepare("INSERT INTO variants (key, media_id, crop, status, error, created_at) VALUES (?, 'm-000', '0,0,4,3', 'error', 'size', 't')").run("a".repeat(32));
  t.DB.sqlite.prepare("INSERT INTO variants (key, media_id, crop, status, created_at) VALUES (?, 'm-000', '0,0,2,2', 'ready', 't')").run("b".repeat(32));
  const add = t.DB.sqlite.prepare("INSERT INTO records VALUES (?, ?, 'published', NULL, 1, 1, 0, 0, ?, NULL, NULL, ?, 'w', 't', 'u', 't', 'u', NULL, 0)");
  add.run("news", "n1", "Bài", JSON.stringify({ cover: { mediaId: "m-000" }, blocks: [{ type: "paragraph" }, { type: "media-pair", images: [{ mediaId: "m-001" }, { mediaId: "m-000" }] }] }));
  add.run("advertising-card", "c1", "Card", JSON.stringify({ media: { mediaId: "m-002" }, mediaItems: [{ mediaId: "m-002" }] }));
  t.DB.sqlite.exec("INSERT INTO record_media VALUES ('advertising-card', 'c1', 'm-002', '')");
  add.run("media", "film", "Phim", JSON.stringify({ kind: "video", posterId: "m-000" })); // a poster has no place of its own on a page
  t.DB.sqlite.exec("UPDATE records SET status = 'trashed' WHERE id = 'film'");
  t.DB.sqlite.prepare("INSERT INTO record_media VALUES ('news', 'n1', 'm-000', ''), ('news', 'n1', 'm-000', 'k'), ('media', 'film', 'm-000', '')").run();
  const first = await t.get("media-list");
  assert.equal(first.body.items.length, 100);
  assert.ok(first.body.next);
  const second = await t.get(`media-list?cursor=${encodeURIComponent(first.body.next)}`);
  assert.equal(second.body.next, null);
  assert.deepEqual([...first.body.items, ...second.body.items].map((item) => item.id), ids);
  const [head] = first.body.items;
  assert.deepEqual(head.variant, { key: "a".repeat(32), status: "error", error: "size" });
  assert.deepEqual([head.usedByCount, head.usedBy], [3, [
    { type: "media", id: "film", name: "Phim", status: "trashed", places: [{ name: "" }] },
    { type: "news", id: "n1", name: "Bài", status: "published", places: [{ field: "cover", name: "Ảnh bìa" }, { block: 1, nth: 1, name: "Khối 2: Hai ảnh, ảnh 2" }] },
  ]]);
  assert.equal(first.body.items[1].variant, null);
  // The cover of a card is written twice in it, and is one photo of the card.
  assert.deepEqual([first.body.items[2].usedByCount, first.body.items[2].usedBy[0].places], [1, [{ block: "mediaItems", nth: 0, name: "Ảnh 1" }]]);
  assert.equal((await t.get("media-list?q=m-10")).body.items.length, 3);
  assert.equal((await t.get("media-list?q=M-10")).body.items.length, 3);
  assert.equal((await t.get("media-list?q=m_10")).body.items.length, 0, "_ and % are plain letters");
});

test("a long description finds its media, and a long slug still gets its next number", async () => {
  const t = setup();
  const altVi = "Kệ bếp gỗ óc chó dưới cửa sổ căn hộ hai phòng ngủ";
  const slugBase = `${"can-ho-".repeat(8)}bep`;
  const query = `slugBase=${slugBase}&width=30&height=20&altVi=${encodeURIComponent(altVi)}&altEn=Kitchen`;
  assert.equal((await json(await t.upload(WEBP, { query }))).body.id, `${slugBase}-01`);
  assert.equal((await json(await t.upload(WEBP, { query }))).body.id, `${slugBase}-02`);
  assert.equal((await t.get(`media-list?q=${encodeURIComponent(altVi)}`)).body.items.length, 2);
});

// The owner deletes a photo for good, then uploads again: the id is not given twice, and a failed variant of the same bytes is sent again.
test("after a purge the same file name gets a new id, and the same bytes that failed before are tried again", async () => {
  const t = setup();
  const variants = () => t.DB.sqlite.prepare("SELECT media_id, crop, status, error FROM variants ORDER BY crop").all().map((row) => Object.values(row).join("|"));
  const first = await json(await t.upload(WEBP));
  const { hash } = JSON.parse(t.row("media", first.body.id).data);
  const crop = [0, 0, 1500, 1000];
  t.DB.sqlite.prepare("INSERT INTO variants (key, media_id, crop, status, created_at) VALUES (?, ?, ?, 'pending', 't')").run(await variantKey(hash, crop), first.body.id, crop.join());
  t.DB.sqlite.exec("UPDATE variants SET status = 'error', error = 'timeout'");
  live(t, { ...SEEN, mediaKeys: [] });
  assert.equal((await t.post("purge", { type: "media", id: first.body.id, confirm: t.row("media", first.body.id).name })).status, 200);

  assert.equal((await json(await t.upload(WEBP))).body.id, "can-ho-02");
  assert.deepEqual(variants(), ["can-ho-01|0,0,1500,1000|error|purge", "can-ho-02|0,0,3000,2000|pending|"]);
  const made = await json(await t.post("create", { type: "news", id: "bai", data: { id: "bai", layout: "news-2-5", title: { vi: "Bài", en: "Post" }, blocks: [], cover: { mediaId: "can-ho-02", crop } } }));
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal(variants()[0], "can-ho-02|0,0,1500,1000|pending|");
});

const SEEN = { commit: "a".repeat(40), snapshotId: "1".repeat(64) };
const live = (t, info) => { t.env.SITE_LIVE = { fetch: async () => (info ? Response.json(info) : new Response("", { status: 500 })) }; };
const publicFiles = (t) => [...t.env.MEDIA_PUBLIC.objects.keys()];
async function shown(t, options) {
  const { body } = await json(await t.upload(WEBP, options));
  for (const name of [`${body.id}-480.webp`, "manifest.json"]) await t.env.MEDIA_PUBLIC.put(`v/${body.variant.key}/${name}`, "x");
  return { id: body.id, key: body.variant.key, purge: async () => json(await t.post("purge", { type: "media", id: body.id, confirm: t.row("media", body.id).name })) };
}

test("a purge takes the public files of a photo with it, and the daily job what a late variants job still wrote", async () => {
  const t = setup(), photo = await shown(t);
  await t.env.MEDIA_PUBLIC.put("v/other/x.webp", "x");
  live(t, { ...SEEN, mediaKeys: ["other"] });
  assert.equal((await photo.purge()).status, 200);
  assert.deepEqual(publicFiles(t), ["v/other/x.webp"]);
  await t.env.MEDIA_PUBLIC.put(`v/${photo.key}/late.webp`, "x");
  await settlePublicFiles(t.env);
  assert.equal(publicFiles(t).length, 2, "a job may still run");
  await settlePublicFiles(t.env, Date.now() + 3 * 3_600_000);
  assert.deepEqual(publicFiles(t), ["v/other/x.webp"]);
});

test("a photo that the live site shows, or may show after a release, stays; so does one when the site cannot be read", async () => {
  const t = setup(), photo = await shown(t);
  const refused = async () => { const { status, body } = await photo.purge(); return [status, body.error]; };
  live(t, { ...SEEN, mediaKeys: [photo.key] });
  assert.deepEqual(await refused(), [409, "live-on-production"]);
  live(t, null);
  assert.deepEqual(await refused(), [503, "live-unreadable"]);
  live(t, SEEN);
  assert.deepEqual(await refused(), [503, "live-unreadable"], "a CMS build without the list");
  live(t, { ...SEEN, mediaKeys: [] });
  const job = t.DB.sqlite.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('live_job', ?)");
  job.run(JSON.stringify({ kind: "release", commit: "b", snapshotId: null, at: new Date().toISOString(), runId: null }));
  assert.deepEqual(await refused(), [409, "release-running"]);
  assert.deepEqual([publicFiles(t).length, t.row("media", photo.id) !== undefined], [2, true]);
  t.DB.sqlite.exec("DELETE FROM settings WHERE key = 'live_job'");
  live(t, { commit: "a".repeat(40), snapshotId: null });
  assert.equal((await photo.purge()).status, 200, "a site built from the repo shows no uploaded photo");
});

test("two photos of the same bytes: the files stay for the one that is left, and go with it; neither id is given again", async () => {
  const t = setup(), first = await shown(t), second = await shown(t);
  live(t, { ...SEEN, mediaKeys: [first.key] });
  assert.equal((await first.purge()).status, 200, "the live site keeps its files");
  assert.equal(publicFiles(t).length, 3);
  live(t, { ...SEEN, mediaKeys: [] });
  assert.equal((await second.purge()).status, 200);
  assert.deepEqual(publicFiles(t), []);
  assert.equal((await json(await t.upload(PNG, { type: "image/png" }))).body.id, "can-ho-03");
});

test("what lands while a purge asks the live site counts: a post with the photo stops it, the same bytes sent again keep the files", async () => {
  const t = setup(), photo = await shown(t);
  const meanwhile = (work) => { t.env.SITE_LIVE = { fetch: async () => { await work(); return Response.json({ ...SEEN, mediaKeys: [] }); } }; };
  meanwhile(() => t.DB.sqlite.prepare("INSERT OR IGNORE INTO record_media (type, id, media_id) VALUES ('news', 'bai', ?)").run(photo.id));
  const { status, body } = await photo.purge();
  assert.deepEqual([status, body.error, publicFiles(t).length, t.row("media", photo.id) !== undefined], [409, "changed", 2, true]);
  t.DB.sqlite.exec("DELETE FROM record_media WHERE id = 'bai'");
  let sent = false;
  meanwhile(async () => { if (!sent) { sent = true; await t.upload(WEBP); } });
  assert.equal((await photo.purge()).status, 200);
  assert.equal(publicFiles(t).length, 2);
});

test("the daily cleanup keeps an old photo of the trash while the live site shows it", async () => {
  const t = setup(), photo = await shown(t), twin = await shown(t);
  t.DB.sqlite.exec("UPDATE records SET status = 'trashed', trashed_at = '2026-01-01T00:00:00.000Z' WHERE type = 'media' AND id LIKE 'can-ho-0_'");
  live(t, { ...SEEN, mediaKeys: [photo.key] });
  await purgeOldTrash(t.env);
  assert.ok(t.row("media", photo.id) && t.row("media", twin.id));
  live(t, { ...SEEN, mediaKeys: [] });
  await purgeOldTrash(t.env);
  assert.equal(t.row("media", photo.id) ?? t.row("media", twin.id), undefined);
  await settlePublicFiles(t.env, Date.now() + 3 * 3_600_000);
  assert.deepEqual(publicFiles(t), []);
});

test("media-list looks for the words of the alts, with or without Vietnamese marks, and not for the field names", async () => {
  const t = setup();
  t.DB.sqlite.exec("DELETE FROM records WHERE type = 'media'");
  const insert = t.DB.sqlite.prepare("INSERT INTO records VALUES ('media', ?, 'published', NULL, 1, 1, 0, 0, ?, NULL, NULL, ?, 'w', 't', 'u', '2026-11-22T00:00:00.000Z', 'u', NULL, 0)");
  for (const [id, altVi, tags] of [["anh-1", "Phòng khách gỗ sồi", []], ["anh-2", "Đèn hộp 100%", ["quán cà phê"]]]) insert.run(id, id, JSON.stringify({ id, kind: "image", altVi, altEn: "x", tags, width: 4, height: 3 }));
  const find = async (q) => (await t.get(`media-list?q=${encodeURIComponent(q)}`)).body.items.map(({ id }) => id).join();
  assert.deepEqual([await find("phong khach"), await find("PHÒNG KHÁCH"), await find("den hop"), await find("cà phê"), await find("100%")], ["anh-1", "anh-1", "anh-2", "anh-2", "anh-2"]);
  assert.deepEqual([await find("tags"), await find("image"), await find("khong co")], ["", "", ""]);
});

test("media-list filters the whole library, by what a media is and by the records that show it", async () => {
  const t = setup();
  t.DB.sqlite.exec("DELETE FROM record_media; DELETE FROM records");
  const add = (type, id, data, ...uses) => {
    t.DB.sqlite.prepare("INSERT INTO records VALUES (?, ?, 'published', NULL, 1, 1, 0, 0, ?, NULL, NULL, ?, 'w', 't', 'u', '2026-11-22T00:00:00.000Z', 'u', NULL, 0)").run(type, id, id, JSON.stringify(data));
    for (const media of uses) t.DB.sqlite.prepare("INSERT INTO record_media VALUES (?, ?, ?, '')").run(type, id, media);
  };
  const alts = { altVi: "a", altEn: "a", width: 4, height: 3 };
  add("media", "a", { kind: "image", ...alts });
  add("media", "b", { kind: "image", ...alts, altEn: " " });
  add("media", "c", { kind: "video", ...alts });
  add("media", "d", alts);
  t.DB.sqlite.prepare("INSERT INTO variants (key, media_id, crop, status, error, created_at) VALUES (?, 'd', '0,0,4,3', 'error', 'size', 't'), (?, 'a', '0,0,2,2', 'error', 'size', 't')").run("a".repeat(32), "b".repeat(32));
  add("page-copy", "home", {}, "a");
  add("hero-slide", "s1", { page: "home" }, "b");
  add("hero-slide", "s2", { page: "commercial" }, "c");
  add("project", "p1", { sector: "residential" }, "c", "a");
  add("project", "p2", {}, "b");
  add("advertising-card", "k", { productIds: ["signage/light-boxes"] }, "a");
  const find = async (query) => (await t.get(`media-list?${query}`)).body.items?.map(({ id }) => id).join("");
  const asks = { "": "abcd", "filter=image": "abd", "filter=video": "c", "filter=used": "abc", "filter=unused": "d", "filter=alt": "b", "filter=error": "d",
    "in=page-copy/home": "a", "in=page-copy/home,hero-slide@home": "ab", "in=hero-slide": "bc", "in=project@residential": "ac", "in=project@": "b", "in=advertising-card@signage/light-boxes": "a", "in=news": "",
    "in=project&filter=image": "ab", "in=project&q=c": "c" };
  for (const [query, ids] of Object.entries(asks)) assert.equal(await find(query), ids, query);
  for (const query of ["filter=toString", "in=", "in=project;x", `in=${Array(41).fill("news").join()}`]) assert.equal((await t.get(`media-list?${query}`)).status, 400, query);
});

test("media-file returns the original with nosniff and sandbox headers, honours Range, redirects repo media", async () => {
  const t = setup();
  const { body } = await json(await t.upload(WEBP));
  const full = await t.get(`media-file?id=${body.id}`);
  assert.deepEqual([full.status, full.headers.get("Content-Type"), full.body.equals(WEBP)], [200, "image/webp", true]);
  assert.equal(full.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(full.headers.get("Content-Security-Policy"), "sandbox");
  assert.equal(full.headers.get("Cache-Control"), "private, no-store");
  const part = await json2(t.send(`media-file?id=${body.id}`, { headers: { Range: "bytes=4-7" } }));
  assert.deepEqual([part.status, part.range, part.bytes.equals(WEBP.subarray(4, 8))], [206, `bytes 4-7/${WEBP.length}`, true]);
  const repoId = t.DB.sqlite.prepare("SELECT id, json_extract(data, '$.path') AS path FROM records WHERE type = 'media' AND json_extract(data, '$.source') = 'repo' LIMIT 1").get();
  const repo = await t.send(`media-file?id=${repoId.id}`);
  assert.deepEqual([repo.status, repo.headers.get("Location")], [302, repoId.path]);
  assert.equal((await t.send("media-file?id=nope")).status, 404);
});

async function json2(promise) {
  const response = await promise;
  return { status: response.status, range: response.headers.get("Content-Range"), bytes: Buffer.from(await response.arrayBuffer()) };
}

test("media-original answers a service token with bytes and X-Hash, a user session gets 403, and repo media is 404", async () => {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ keys: [jwk] }), { headers: { "content-type": "application/json" } });
  try {
    const t = setup();
    const { body } = await json(await t.upload(WEBP));
    const team = "https://team.cloudflareaccess.com";
    const b64 = (value) => Buffer.from(value).toString("base64url");
    const claims = { iss: team, aud: ["service-aud"], exp: Math.floor(Date.now() / 1000) + 300, common_name: "client-1.access" };
    const signed = `${b64(JSON.stringify({ alg: "RS256", kid: "k1" }))}.${b64(JSON.stringify(claims))}`;
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(signed));
    const service = { ...t.env, CMS_LOCAL_ADMIN_EMAIL: "", ACCESS_TEAM_DOMAIN: team, ACCESS_SERVICE_AUD: "service-aud", SERVICE_TOKEN_CLIENT_ID: "client-1.access" };
    const ask = (id) => worker.fetch(new Request(`https://admin.example.test/api/admin/media-original?id=${id}`, { headers: { "Cf-Access-Jwt-Assertion": `${signed}.${b64(new Uint8Array(signature))}` } }), service, { waitUntil() {} });
    const ok = await ask(body.id);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("X-Hash"), JSON.parse(t.row("media", body.id).data).hash);
    assert.ok(Buffer.from(await ok.arrayBuffer()).equals(WEBP));
    const repoId = t.DB.sqlite.prepare("SELECT id FROM records WHERE type = 'media' AND json_extract(data, '$.source') = 'repo' LIMIT 1").get().id;
    assert.equal((await ask(repoId)).status, 404);
    assert.equal((await t.send(`media-original?id=${body.id}`)).status, 403);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// Video upload (CMS plan P9, Q6 "Video"): MP4 with a same-ratio poster image.
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(60, 3)]);
const AVIF = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypavif"), Buffer.alloc(60, 3)]);
const POSTER_QUERY = "slugBase=poster&width=1600&height=900&altVi=Poster&altEn=Poster";
const videoQuery = (posterId) => `slugBase=clip&width=1920&height=1080&duration=12.5&altVi=Video&altEn=Video${posterId ? `&posterId=${posterId}` : ""}`;

async function withPoster() {
  const t = setup();
  const poster = await json(await t.upload(WEBP, { query: POSTER_QUERY }));
  assert.equal(poster.status, 201);
  return { ...t, posterId: poster.body.id, video: (bytes = MP4, query = videoQuery(poster.body.id)) => t.upload(bytes, { type: "video/mp4", query }) };
}

test("a valid MP4 creates a video media with duration, posterId and one record_media row to the poster", async () => {
  const t = await withPoster();
  const { status, body } = await json(await t.video());
  assert.equal(status, 201, JSON.stringify(body));
  const data = JSON.parse(t.row("media", body.id).data);
  assert.deepEqual([data.kind, data.mime, data.width, data.height, data.duration, data.posterId], ["video", "video/mp4", 1920, 1080, 12.5, t.posterId]);
  assert.match(data.originalKey, /^originals\/clip-01\/[0-9a-f-]{36}\.mp4$/);
  assert.equal(body.variant.key, await variantKey(data.hash, [0, 0, 1920, 1080]));
  assert.deepEqual(t.DB.sqlite.prepare("SELECT media_id, variant_key FROM record_media WHERE type = 'media' AND id = ?").all(body.id).map((r) => ({ ...r })), [{ media_id: t.posterId, variant_key: "" }]);
  const trash = await json(await t.post("trash", { type: "media", id: t.posterId, version: 1 }));
  assert.deepEqual([trash.status, trash.body.error], [409, "in-use"]);
});

test("a page that shows a video waits for the video and its poster, and gives both records to the editor", async () => {
  const t = await withPoster();
  const clip = (await json(await t.video())).body.id;
  const rows = t.DB.sqlite.prepare("SELECT id, version, data FROM records WHERE type = 'news'").all().map((row) => ({ ...row, data: JSON.parse(row.data) }));
  const wide = (block) => block.type === "media-single" && block.position === "wide" && block.image;
  const { id, version, data } = rows.find((row) => row.data.blocks.some(wide));
  const block = data.blocks.find(wide);
  delete block.image;
  block.video = { mediaId: clip };
  const saved = await json(await t.post("save", { type: "news", id, version, data }));
  assert.deepEqual([saved.status, saved.body.status, saved.body.pending], [200, "published", 2], JSON.stringify(saved.body));
  const got = await t.get(`get?type=news&id=${id}`);
  assert.deepEqual([clip, t.posterId].map((media) => got.body.media[media]?.id), [clip, t.posterId]);
  assert.equal((await json(await t.post("trash", { type: "media", id: clip, version: 1 }))).body.error, "in-use");
});

test("a video without or with a bad duration or posterId is 400 and nothing is stored", async () => {
  const t = await withPoster();
  const before = t.env.MEDIA_ORIGINALS.objects.size;
  const good = videoQuery(t.posterId);
  for (const query of [videoQuery(""), good.replace("duration=12.5&", ""), good.replace("duration=12.5", "duration=0"), good.replace("duration=12.5", "duration=601"), good.replace("duration=12.5", "duration=abc")]) {
    assert.equal((await t.video(MP4, query)).status, 400, query);
  }
  assert.equal(t.env.MEDIA_ORIGINALS.objects.size, before);
});

test("an unknown, trashed or non-image poster is 400 poster", async () => {
  const t = await withPoster();
  const first = await json(await t.video());
  const poster = async (id) => (await json(await t.video(MP4, videoQuery(id)))).body.error;
  assert.equal(await poster("nope-01"), "poster");
  assert.equal(await poster(first.body.id), "poster");
  t.DB.sqlite.prepare("UPDATE records SET status = 'trashed' WHERE type = 'media' AND id = ?").run(t.posterId);
  assert.equal(await poster(t.posterId), "poster");
});

test("a repo or SVG media is not a poster: 400 poster", async () => {
  const t = await withPoster();
  const repoId = t.DB.sqlite.prepare("SELECT id FROM records WHERE type = 'media' AND json_extract(data, '$.source') = 'repo' LIMIT 1").get().id;
  const svgId = "logo-svg-01";
  t.DB.sqlite.prepare("INSERT INTO records SELECT type, ?, status, prev_status, version, live_version, pending, position, ?, NULL, NULL, json_set(data, '$.id', ?, '$.mime', 'image/svg+xml'), write_id, created_at, created_by, updated_at, updated_by, trashed_at, en_missing FROM records WHERE type = 'media' AND id = ?").run(svgId, svgId, svgId, t.posterId);
  for (const id of [repoId, svgId]) {
    const { status, body } = await json(await t.video(MP4, videoQuery(id)));
    assert.deepEqual([status, body.error], [400, "poster"], id);
  }
});

test("a poster trashed while the video uploads is 409 poster: no video row, no record_media row, object deleted", async () => {
  const t = await withPoster();
  const before = t.env.MEDIA_ORIGINALS.objects.size;
  const put = t.env.MEDIA_ORIGINALS.put.bind(t.env.MEDIA_ORIGINALS);
  t.env.MEDIA_ORIGINALS.put = async (...args) => {
    t.DB.sqlite.prepare("UPDATE records SET status = 'trashed' WHERE type = 'media' AND id = ?").run(t.posterId);
    return put(...args);
  };
  const rev = t.rev();
  const { status, body } = await json(await t.video());
  assert.deepEqual([status, body.error], [409, "poster"]);
  assert.equal(t.env.MEDIA_ORIGINALS.objects.size, before);
  assert.equal(t.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM records WHERE type = 'media' AND id LIKE 'clip-%'").get().n, 0);
  assert.equal(t.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM record_media WHERE media_id = ?").get(t.posterId).n, 0);
  assert.equal(t.rev(), rev);
});

test("a 4:3 poster for a 16:9 video is 400 poster-ratio and R2 gets no new object", async () => {
  const t = setup();
  const poster = await json(await t.upload(WEBP, { query: "slugBase=poster&width=1200&height=900&altVi=P&altEn=P" }));
  const before = t.env.MEDIA_ORIGINALS.objects.size;
  const { status, body } = await json(await t.upload(MP4, { type: "video/mp4", query: videoQuery(poster.body.id) }));
  assert.deepEqual([status, body.error], [400, "poster-ratio"]);
  assert.equal(t.env.MEDIA_ORIGINALS.objects.size, before);
});

test("AVIF bytes sent as video/mp4 are 400 bytes and the object is deleted", async () => {
  const t = await withPoster();
  const before = t.env.MEDIA_ORIGINALS.objects.size;
  const { status, body } = await json(await t.video(AVIF));
  assert.deepEqual([status, body.error], [400, "bytes"]);
  assert.equal(t.env.MEDIA_ORIGINALS.objects.size, before);
});

test("a video Content-Length of 96 MB is 413 before the body is read", async () => {
  const t = await withPoster();
  const body = new ReadableStream({ pull() { throw new Error("body must not be read"); } });
  assert.equal((await t.upload(body, { type: "video/mp4", query: videoQuery(t.posterId), length: 96_000_000 })).status, 413);
});

test("dispatchVariants sends one video and two images as two runs; the video run is one item with k video and the full-frame crop", async () => {
  const t = await withPoster();
  const video = await json(await t.video());
  const image = await json(await t.upload(WEBP));
  const keys = [t.DB.sqlite.prepare("SELECT key FROM variants").all().map((row) => row.key)].flat();
  assert.equal(keys.length, 3);
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (_url, init) => { calls.push(JSON.parse(JSON.parse(init.body).inputs.items)); return new Response(null, { status: 204 }); };
  try {
    await dispatchVariants({ ...t.env, GITHUB_ACTIONS_TOKEN: "token" }, keys);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(calls.map((items) => items.length).sort(), [1, 2]);
  assert.deepEqual(calls.find((items) => items.length === 1), [{ m: video.body.id, c: [0, 0, 1920, 1080], k: "video" }]);
  assert.ok(calls.find((items) => items.length === 2).every((item) => item.k === undefined && [image.body.id, t.posterId].includes(item.m)));
});

test("update-media of a poster does not rewrite the video record that points at it", async () => {
  const t = await withPoster();
  const video = await json(await t.video());
  const done = await json(await t.post("update-media", { id: t.posterId, version: 1, altVi: "Moi", altEn: "New", tags: [] }));
  assert.deepEqual([done.status, done.body.updatedRecords], [200, 0]);
  assert.equal(t.row("media", video.body.id).version, 1);
});

test("media-file with small answers the 480px copy of a photo, and the original while there is none", async () => {
  const t = setup();
  const { body } = await json(await t.upload(WEBP));
  const small = () => t.get(`media-file?id=${body.id}&small`);
  assert.equal((await small()).body.equals(WEBP), true, "its copies are not made yet");
  await t.env.MEDIA_PUBLIC.put(`v/${body.variant.key}/${body.id}-480.webp`, PNG);
  const copy = await small();
  assert.match((await t.send(`media-file?id=${body.id}&small`)).headers.get("Cache-Control"), /immutable/, "the browser asks for it once");
  assert.deepEqual([copy.status, copy.headers.get("Content-Type"), copy.body.equals(PNG)], [200, "image/webp", true]);
  assert.equal((await t.get(`media-file?id=${body.id}`)).body.equals(WEBP), true, "the preview keeps the original");
  const repo = (wide) => t.DB.sqlite.prepare(`SELECT id, json_extract(data, '$.path') AS path FROM records WHERE type = 'media' AND json_extract(data, '$.source') = 'repo' AND ${wide} LIMIT 1`).get();
  const photo = repo("json_extract(data, '$.width') > 480 AND json_extract(data, '$.mime') = 'image/webp'");
  assert.equal((await t.send(`media-file?id=${photo.id}&small`)).headers.get("Location"), photo.path.replace(".webp", "-480.webp"));
  const drawing = repo("json_extract(data, '$.mime') = 'image/svg+xml'");
  assert.equal((await t.send(`media-file?id=${drawing.id}&small`)).headers.get("Location"), drawing.path);
});

test("media-file honours Range on a video: 206 with 10 bytes and Content-Range, 200 without Range, Accept-Ranges on both", async () => {
  const t = await withPoster();
  const { body } = await json(await t.video());
  const part = await t.send(`media-file?id=${body.id}`, { headers: { Range: "bytes=0-9" } });
  assert.deepEqual([part.status, part.headers.get("Content-Range"), part.headers.get("Content-Length"), part.headers.get("Accept-Ranges")], [206, `bytes 0-9/${MP4.length}`, "10", "bytes"]);
  assert.ok(Buffer.from(await part.arrayBuffer()).equals(MP4.subarray(0, 10)));
  const full = await t.send(`media-file?id=${body.id}`);
  assert.deepEqual([full.status, full.headers.get("Accept-Ranges"), full.headers.get("Content-Type")], [200, "bytes", "video/mp4"]);
});
