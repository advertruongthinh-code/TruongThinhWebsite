// retry-variant, context and the read fields of get, list, audit-log, build-status (CMS plan part 2 K11, E11).
import assert from "node:assert/strict";
import test from "node:test";
import { mediaRefs } from "../../src/cms/media-ref.ts";
import { COMMANDS } from "../../src/worker/router.ts";
import { fullErrors } from "../../src/cms/contract.ts";
import { seededEnv } from "./worker-env.mjs";

const key = (char) => char.repeat(32);

// Three placements of one project, each on its own variant.
function withVariants(t, statuses = ["ready", "pending", "error"]) {
  const project = t.one("SELECT id FROM records WHERE type = 'project' ORDER BY position LIMIT 1").id;
  const media = t.one("SELECT id FROM records WHERE type = 'media' LIMIT 1").id;
  statuses.forEach((status, index) => {
    const k = key("abc"[index]);
    t.DB.sqlite.prepare("INSERT INTO variants (key, media_id, crop, status, error, created_at) VALUES (?, ?, '0,0,1,1', ?, ?, '2026-11-22T00:00:00.000Z')").run(k, media, status, status === "error" ? "timeout" : null);
    t.DB.sqlite.prepare("INSERT INTO record_media (type, id, media_id, variant_key) VALUES ('project', ?, ?, ?)").run(project, media, k);
  });
  return { project, media };
}

test("get lists every variant the record uses", async () => {
  const t = seededEnv();
  const { project, media } = withVariants(t);
  const got = await t.call("get", undefined, `?type=project&id=${project}`);
  assert.equal(got.status, 200);
  assert.deepEqual(got.body.variants, [
    { key: key("a"), mediaId: media, status: "ready", error: null },
    { key: key("b"), mediaId: media, status: "pending", error: null },
    { key: key("c"), mediaId: media, status: "error", error: "timeout" },
  ]);
  // The media records the project places come with it, keyed by id (the editor validates and previews a draft with them).
  const placed = new Set(mediaRefs("project", got.body.data).map((ref) => ref.mediaId));
  assert.ok(placed.size > 0 && [...placed].every((id) => got.body.media[id]?.id === id), "media of every placement");
  assert.equal((await t.call("get", undefined, "?type=project&id=no-such")).status, 404);
});

test("retry-variant: error goes back to pending and is dispatched; ready is 409, unknown 404; each has an audit row", async () => {
  const t = seededEnv();
  withVariants(t);
  const ok = await t.call("retry-variant", { key: key("c") });
  assert.equal(ok.status, 202);
  assert.deepEqual(t.one("SELECT status, error FROM variants WHERE key = ?", key("c")), { status: "pending", error: null });
  await Promise.all(t.waits);
  assert.ok(t.one("SELECT value FROM settings WHERE key = 'dispatch_error:cms-variants.yml'"), "dispatch was attempted");
  assert.deepEqual((await t.call("retry-variant", { key: key("a") })).body, { error: "not-error" });
  assert.equal((await t.call("retry-variant", { key: key("d") })).status, 404);
  assert.equal((await t.call("retry-variant", { key: "short" })).status, 400);
  assert.equal((await t.call("retry-variant", null)).status, 400, "a null body is a 400 with an audit row, not a 503");
  assert.deepEqual(t.one("SELECT status FROM variants WHERE key = ?", key("a")), { status: "ready" });
  assert.deepEqual(t.audits(), ["retry-variant ok", "retry-variant 409 not-error", "retry-variant 404 not-found", "retry-variant 400 shape", "retry-variant 400 shape"]);
});

test("list gives variantError, and who trashed a trashed record", async () => {
  const t = seededEnv();
  const { project } = withVariants(t);
  const projects = (await t.call("list", undefined, "?type=project")).body.items;
  assert.deepEqual(projects.filter((item) => item.variantError).map((item) => item.id), [project]);
  const other = projects.find((item) => item.id !== project && !["menu"].includes(item.id));
  t.DB.sqlite.prepare("UPDATE records SET status = 'trashed', prev_status = 'published', trashed_at = '2026-11-23T01:00:00.000Z', updated_by = 'staff@example.com' WHERE type = 'project' AND id = ?").run(other.id);
  const trashed = (await t.call("list", undefined, "?type=project&status=trashed")).body.items;
  assert.deepEqual(trashed.map(({ id, trashedBy, trashedAt }) => ({ id, trashedBy, trashedAt })), [{ id: other.id, trashedBy: "staff@example.com", trashedAt: "2026-11-23T01:00:00.000Z" }]);
  assert.equal(projects[0].trashedBy, undefined);
});

test("list gives the editor slugVi, the News date and the card's main product, the page of a hero slide and the sector of a project", async () => {
  const t = seededEnv();
  const news = t.one("SELECT id, slug_vi, json_extract(data, '$.published') AS published FROM records WHERE type = 'news' ORDER BY position LIMIT 1");
  const item = (await t.call("list", undefined, "?type=news")).body.items.find((entry) => entry.id === news.id);
  assert.deepEqual([item.slugVi, item.published, item.product], [news.slug_vi, news.published, undefined]);
  const card = t.one("SELECT id, json_extract(data, '$.productIds[0]') AS product FROM records WHERE type = 'advertising-card' ORDER BY position LIMIT 1");
  const listed = (await t.call("list", undefined, "?type=advertising-card")).body.items[0];
  assert.deepEqual([listed.id, listed.product, listed.slugVi, listed.published], [card.id, card.product, undefined, undefined]);
  assert.ok(card.product);
  const project = t.one("SELECT id, json_extract(data, '$.sector') AS sector FROM records WHERE type = 'project' ORDER BY position LIMIT 1");
  assert.ok(project.sector);
  assert.equal((await t.call("list", undefined, "?type=project")).body.items[0].sector, project.sector);
  const slides = (await t.call("list", undefined, "?type=hero-slide")).body.items;
  assert.deepEqual([...new Set(slides.map(({ page }) => page))].toSorted(), ["commercial", "home", "residential"]);
  assert.equal(item.page, undefined);
});

test("list reads a 100-row page with one D1 query", async () => {
  let selects = 0;
  const t = seededEnv();
  const prepare = t.DB.prepare;
  t.DB.prepare = (sql) => { if (/^\s*select/i.test(sql)) selects += 1; return prepare(sql); };
  const listed = await t.call("list", undefined, "?type=advertising-card");
  assert.equal(listed.body.items.length, 100);
  // One for the account lookup of requireActor, one for the page.
  assert.ok(selects <= 2, `${selects} selects`);
});

test("audit-log: staff only ever see their own rows; owner filters by email and command", async () => {
  const t = seededEnv();
  const row = t.DB.sqlite.prepare("INSERT INTO audit_log (at, email, command, result) VALUES ('2026-11-23T00:00:00.000Z', ?, ?, 'ok')");
  row.run("owner@example.com", "save");
  row.run("staff@example.com", "save");
  row.run("staff@example.com", "trash");
  // The local dev login is always owner, so the staff actor is passed straight to the command.
  const url = new URL("http://127.0.0.1/api/admin/audit-log?email=owner@example.com&command=save");
  const staff = await COMMANDS["audit-log"].run(new Request(url), t.env, {}, { email: "staff@example.com", role: "staff" }, url);
  assert.deepEqual((await staff.json()).items.map(({ email, command }) => `${email} ${command}`), ["staff@example.com save"]);
  const byEmail = await t.call("audit-log", undefined, "?email=Staff@example.com&command=save");
  assert.deepEqual(byEmail.body.items.map(({ email, command }) => `${email} ${command}`), ["staff@example.com save"]);
  assert.equal((await t.call("audit-log", undefined, "?command=DROP%20TABLE")).status, 400);
});

test("context returns the data of published news and projects as the build reads it", async () => {
  const t = seededEnv();
  const news = t.one("SELECT id FROM records WHERE type = 'news' ORDER BY position LIMIT 1").id;
  t.DB.sqlite.prepare("UPDATE records SET status = 'draft' WHERE type = 'news' AND id = ?").run(news);
  const reply = await t.call("context");
  assert.equal(reply.status, 200);
  const count = (type) => t.one("SELECT COUNT(*) AS n FROM records WHERE type = ? AND status = 'published'", type).n;
  assert.equal(reply.body.news.length, count("news"));
  assert.equal(reply.body.projects.length, count("project"));
  assert.ok(!reply.body.news.some((item) => item.id === news));
  assert.deepEqual(reply.body.projects[0], JSON.parse(t.one("SELECT data FROM records WHERE type = 'project' AND status = 'published' ORDER BY position, id LIMIT 1").data));
  assert.deepEqual(Object.entries(reply.body.shared).map(([type, rows]) => [type, rows.length]),
    ["page-copy", "hero-slide", "home-projects", "menu", "contact", "client-logo"].map((type) => [type, count(type)]));
});

test("context says which published record uses a photo and what the Advertising pool holds", async () => {
  const t = seededEnv();
  const { body } = await t.call("context");
  const [{ media_id: media, id }] = t.all("SELECT media_id, id FROM record_media WHERE type = 'news' ORDER BY id LIMIT 1");
  assert.ok(body.uses.some((use) => use.join() === [media, "news", id].join()));
  assert.equal(new Set(body.uses.map((use) => use.join())).size, body.uses.length);
  const [first] = body.pool;
  assert.equal(body.pool.length, t.one("SELECT COUNT(*) AS n FROM records WHERE type = 'advertising-card' AND status = 'published'").n);
  assert.ok(JSON.parse(first.products).length && first.width > 0 && first.height > 0 && JSON.parse(first.keys).length);
  t.DB.sqlite.prepare("UPDATE records SET status = 'draft' WHERE type = 'news' AND id = ?").run(id);
  assert.ok(!(await t.call("context")).body.uses.some(([, type, user]) => type === "news" && user === id), "a draft holds no photo");
});

test("the panel in the browser finds the reused photo and the lost frame that the save refuses", async (test_) => {
  const t = seededEnv();
  const { validationContext } = await import("../../src/admin/site-context.js");
  test_.mock.method(globalThis, "fetch", async () => Response.json((await t.call("context")).body, { headers: { "Content-Type": "application/json" } }));
  const both = async (type, id, data) => {
    const media = new Map(t.all("SELECT id, data FROM records WHERE type = 'media'").map((row) => [row.id, JSON.parse(row.data)]));
    const codes = (errors) => errors.map(({ code, message }) => code ?? message).sort();
    const saved = await t.call("save", { type, id, version: t.one("SELECT version FROM records WHERE type = ? AND id = ?", type, id).version, data });
    return [codes(await fullErrors(type, data, await validationContext({ type, id }, media))), codes(saved.body.missing ?? [])];
  };
  const [first, second] = t.all("SELECT id, data FROM records WHERE type = 'news' ORDER BY position LIMIT 2").map(({ data }) => JSON.parse(data));
  const [here, server] = await both("news", first.id, { ...first, cover: second.cover });
  assert.deepEqual([here, here.includes("media-reuse")], [server, true]);
  const [one, two] = t.all("SELECT data FROM records WHERE type = 'advertising-card' AND json_array_length(data, '$.mediaItems') = 1 ORDER BY position LIMIT 2").map(({ data }) => JSON.parse(data));
  const [cardHere, cardServer] = await both("advertising-card", one.id, { ...one, media: two.media, mediaItems: two.mediaItems, coverMediaId: two.coverMediaId });
  assert.deepEqual([cardHere, cardHere.includes("pool-dup")], [cardServer, true]);
});

test("build-status lists held records and the time of the last save or reorder", async () => {
  const t = seededEnv();
  const project = t.one("SELECT id, name FROM records WHERE type = 'project' ORDER BY position LIMIT 1");
  t.DB.sqlite.prepare("UPDATE records SET pending = 2 WHERE type = 'project' AND id = ?").run(project.id);
  t.env.MEDIA_PUBLIC = { list: async () => ({ objects: [] }), get: async () => null };
  const first = (await t.call("build-status")).body;
  assert.deepEqual(first.held, [{ type: "project", id: project.id, name: project.name, pending: 2 }]);
  assert.equal(first.stagingBehind, false, "no build is wanted, failed or late (release.test.mjs has those cases)");
  const ids = t.all("SELECT id FROM records WHERE type = 'client-logo' ORDER BY position").map((row) => row.id).reverse();
  assert.equal((await t.call("reorder", { type: "client-logo", ids })).status, 200);
  const after = (await t.call("build-status")).body;
  assert.equal(after.lastSaveAt, t.one("SELECT value FROM settings WHERE key = 'last_save_at'").value);
});

test("audit-log names the record as it is now; a purged one has no name", async () => {
  const t = seededEnv();
  const slide = t.one("SELECT id, name FROM records WHERE type = 'hero-slide' AND json_extract(data, '$.page') = 'home' LIMIT 1");
  const news = t.one("SELECT id, name FROM records WHERE type = 'news' LIMIT 1");
  await t.call("trash", { type: "hero-slide", id: slide.id });
  await t.call("trash", { type: "news", id: news.id });
  const read = async () => (await t.call("audit-log")).body.items.map(({ command, id, name, status, page }) => ({ command, id, name, status, page }));
  assert.deepEqual(await read(), [
    { command: "trash", id: news.id, name: news.name, status: "trashed", page: null },
    { command: "trash", id: slide.id, name: slide.name, status: "trashed", page: "home" },
  ]);
  await t.call("purge", { type: "news", id: news.id, confirm: news.name });
  assert.deepEqual((await read())[0], { command: "purge", id: news.id, name: null, status: null, page: null });
});
