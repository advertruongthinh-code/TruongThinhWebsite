// Snapshot command (CMS plan Q2): string-joined records, held records and redirects.
import assert from "node:assert/strict";
import test from "node:test";
import { route } from "../../src/worker/router.ts";
import snapshot, { PAGE_SIZE } from "../../src/worker/commands/snapshot.ts";
import { collectSnapshot } from "../../src/cms/collect-snapshot.ts";
import { HttpError } from "../../src/worker/http.ts";
import { createD1, MIGRATIONS } from "./d1-fake.mjs";

const SCHEMA = MIGRATIONS;
const NOW = "2026-11-22T00:00:00.000Z";

const getter = (env, hook = () => {}) => async (query) => {
  await hook(query);
  return JSON.parse(await (await snapshot.run(new Request(`https://x/api/admin/snapshot?${query}`), env)).text());
};

function seed() {
  const DB = createD1(SCHEMA);
  const insert = DB.sqlite.prepare(
    `INSERT INTO records (type, id, status, version, live_version, pending, position, name, data, write_id, created_at, created_by, updated_at, updated_by)
     VALUES (?, ?, 'published', 1, ?, ?, ?, ?, ?, 'w', ?, 'seed', ?, 'seed')`,
  );
  insert.run("news", "b", 1, 0, 1, "b", JSON.stringify({ id: "b", title: { vi: "B's" } }), NOW, NOW);
  insert.run("news", "a", 1, 0, 0, "a", JSON.stringify({ id: "a" }), NOW, NOW);
  insert.run("project", "nha-moi", null, 1, 0, "nha-moi", JSON.stringify({ id: "nha-moi" }), NOW, NOW);
  insert.run("menu", "main", 1, 0, 0, "main", JSON.stringify({ featuredProjects: [] }), NOW, NOW);
  insert.run("media", "m1", 1, 0, 0, "m1", JSON.stringify({ id: "m1" }), NOW, NOW);
  DB.sqlite.prepare("INSERT INTO slug_history VALUES ('news', 'vi', 'slug-cu', 'a', ?)").run(NOW);
  // Only published records belong in the snapshot: a draft and a trashed news must stay out of pages and counts.
  DB.sqlite.exec(`INSERT INTO records (type, id, status, version, live_version, pending, position, name, data, write_id, created_at, created_by, updated_at, updated_by)
    VALUES ('news', 'nhap', 'draft', 1, NULL, 0, 2, 'nhap', '{"id":"nhap"}', 'w', '${NOW}', 'seed', '${NOW}', 'seed'),
           ('news', 'rac', 'trashed', 1, 1, 0, 3, 'rac', '{"id":"rac"}', 'w', '${NOW}', 'seed', '${NOW}', 'seed');`);
  return { DB };
}

test("snapshot joins published records by type and position, holds pending records without a live version", async () => {
  const env = seed();
  const response = await snapshot.run(new Request("https://x/api/admin/snapshot"), env);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const body = await collectSnapshot(getter(env));
  assert.equal(body.schema, 1);
  assert.ok(!Number.isNaN(Date.parse(body.takenAt)));
  assert.deepEqual(body.records.news.map((news) => news.id), ["a", "b"]);
  assert.equal(body.records.news[1].title.vi, "B's");
  assert.deepEqual(body.records.menu, [{ featuredProjects: [] }]);
  assert.equal(body.records.project, undefined);
  assert.equal(body.records.media, undefined);
  assert.deepEqual(body.held, [{ type: "project", id: "nha-moi" }]);
  assert.deepEqual(body.redirects, [{ type: "news", locale: "vi", slug: "slug-cu", id: "a" }]);
  const index = JSON.parse(await response.text());
  assert.deepEqual(index.types, { menu: 1, news: 2 });
});

test("a pending record with a live version uses that version's data", async () => {
  const env = seed();
  env.DB.sqlite.prepare("UPDATE records SET version = 2, live_version = 1, pending = 1, data = ? WHERE id = 'nha-moi'").run(JSON.stringify({ id: "nha-moi", v: 2 }));
  env.DB.sqlite.prepare("INSERT INTO versions VALUES ('project', 'nha-moi', 1, 'published', ?, ?, 'seed')").run(JSON.stringify({ id: "nha-moi", v: 1 }), NOW);
  const body = await collectSnapshot(getter(env));
  assert.deepEqual(body.records.project, [{ id: "nha-moi", v: 1 }]);
  assert.deepEqual(body.held, []);
});

test("an empty database gives an empty snapshot", async () => {
  const body = await collectSnapshot(getter({ DB: createD1(SCHEMA) }));
  assert.deepEqual([body.records, body.redirects, body.held], [{}, [], []]);
});

test("paused publishing answers 423", async () => {
  const env = seed();
  env.DB.sqlite.prepare("INSERT INTO settings VALUES ('publish_paused', '1')").run();
  await assert.rejects(snapshot.run(new Request("https://x/"), env), (error) => error instanceof HttpError && error.status === 423);
  const local = { ...env, CMS_LOCAL_ADMIN_EMAIL: "admin@localhost" };
  // A local dev owner is a person, not the service, so the machine path stays closed even locally.
  assert.equal((await route(new Request("http://127.0.0.1/api/admin/snapshot"), local)).status, 403);
});

test("a type longer than one page comes back whole and in order", async () => {
  const env = seed();
  const insert = env.DB.sqlite.prepare(
    `INSERT INTO records (type, id, status, version, live_version, pending, position, name, data, write_id, created_at, created_by, updated_at, updated_by)
     VALUES ('news', ?, 'published', 1, 1, 0, ?, ?, ?, 'w', ?, 'seed', ?, 'seed')`,
  );
  for (let i = 0; i < PAGE_SIZE + 5; i += 1) insert.run(`n${i}`, 10 + i, `n${i}`, JSON.stringify({ id: `n${i}` }), NOW, NOW);
  const pages = [];
  const body = await collectSnapshot(getter(env, (query) => pages.push(query)));
  assert.equal(body.records.news.length, PAGE_SIZE + 7);
  assert.deepEqual(body.records.news.slice(0, 3).map((news) => news.id), ["a", "b", "n0"]);
  assert.ok(pages.includes("type=news&page=1") && !pages.includes("type=news&page=2"));
  const first = JSON.parse(await (await snapshot.run(new Request("https://x/api/admin/snapshot?type=news&page=0"), env)).text());
  assert.equal(first.records.length, PAGE_SIZE);
});

test("a write while the pages are read makes the reader start again", async () => {
  const env = seed();
  let writes = 0;
  let calls = 0;
  const body = await collectSnapshot(getter(env, (query) => {
    calls += 1;
    if (query === "type=news&page=0" && writes++ === 0) {
      env.DB.sqlite.prepare("UPDATE records SET data = ?, updated_at = '2026-11-23T00:00:00.000Z' WHERE id = 'a'").run(JSON.stringify({ id: "a", v: 2 }));
    }
  }));
  assert.equal(writes, 2);
  assert.deepEqual(body.records.news[0], { id: "a", v: 2 });
  assert.equal(calls, 7, "round 1 stops at the changed page: index, menu, news; round 2 reads all and the index again");
});

test("a snapshot that never stops changing fails after three tries", async () => {
  const env = seed();
  let n = 0;
  const changing = getter(env, () => env.DB.sqlite.prepare("UPDATE records SET updated_at = ? WHERE id = 'a'").run(`2026-11-23T00:00:${String(n++ % 60).padStart(2, "0")}.000Z`));
  await assert.rejects(collectSnapshot(changing), /kept changing/);
});

test("a bad page query answers 400", async () => {
  const env = seed();
  for (const query of ["type=&page=0", "type=news&page=-1", "type=news&page=x", "type=news&page=1e3", "type=news", "page=1"]) {
    await assert.rejects(snapshot.run(new Request(`https://x/api/admin/snapshot?${query}`), env), (error) => error instanceof HttpError && error.status === 400);
  }
});

test("a write that leaves updated_at alone still restarts the reader through content_rev", async () => {
  const env = seed();
  let moved = 0;
  // A reorder of a type already read: only the final index can see it.
  const body = await collectSnapshot(getter(env, (query) => {
    if (query === "type=news&page=0" && moved++ === 0) {
      env.DB.sqlite.exec("UPDATE records SET position = 5 WHERE id = 'a'; INSERT INTO settings VALUES ('content_rev', '1') ON CONFLICT(key) DO UPDATE SET value = value + 1;");
    }
  }));
  assert.equal(moved, 2);
  assert.deepEqual(body.records.news.map((news) => news.id), ["b", "a"]);
});

test("the reader refuses an index without paging fields or a type that came back short", async () => {
  await assert.rejects(collectSnapshot(async () => ({ records: {} })), /no stamp/);
  const short = async (query) => (query ? { stamp: "s", records: [] } : { stamp: "s", pageSize: 40, types: { news: 2 }, redirects: [], held: [] });
  await assert.rejects(collectSnapshot(short), /news: 0 records, index says 2/);
});

test("a write after the last page is caught by the second index read", async () => {
  const env = seed();
  let indexReads = 0;
  const body = await collectSnapshot(getter(env, (query) => {
    if (query === "" && ++indexReads === 2) {
      env.DB.sqlite.exec("UPDATE records SET data = '{\"id\":\"main\",\"v\":2}' WHERE id = 'main'; INSERT INTO settings VALUES ('content_rev', '1') ON CONFLICT(key) DO UPDATE SET value = value + 1;");
    }
  }));
  assert.equal(indexReads, 4);
  assert.deepEqual(body.records.menu, [{ id: "main", v: 2 }]);
});

test("part=changes lists the content changes between two snapshots, for the service only", async () => {
  const env = seed();
  const log = env.DB.sqlite.prepare("INSERT INTO audit_log (at, email, command, type, id, result) VALUES (?, 'an@example.com', ?, ?, ?, ?)");
  for (const [day, command, id, result = "ok"] of [["21", "save", "b"], ["22", "create", "a"], ["23", "save", "a"], ["23", "save", "b", "409 version"], ["23", "reorder", null], ["23", "restore", "b"], ["25", "save", "b"]]) {
    log.run(`2026-11-${day}T09:00:00.000Z`, command, "news", id, result);
  }
  const ask = (query) => snapshot.run(new Request(`https://x/api/admin/snapshot?${query}`), env);
  const [since, until] = ["2026-11-22T00:00:00.000Z", "2026-11-24T00:00:00.000Z"];
  const response = await ask(`part=changes&since=${since}&until=${until}`);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), {
    since, until, truncated: false,
    items: ["b", "a"].map((id) => ({ type: "news", id, name: id, kind: "new", pending: false, by: "an", at: "2026-11-23T09:00:00.000Z" })),
  });
  for (const query of ["part=changes", `part=changes&since=${since}`, `part=changes&since=2026-11-22&until=${until}`, `part=changes&since=${since}&until=now`, `part=other&since=${since}&until=${until}`]) {
    await assert.rejects(ask(query), (error) => error instanceof HttpError && error.status === 400, query);
  }
  const local = { ...env, CMS_LOCAL_ADMIN_EMAIL: "admin@localhost" };
  assert.equal((await route(new Request(`http://127.0.0.1/api/admin/snapshot?part=changes&since=${since}&until=${until}`), local)).status, 403);
});

test("?part=media lists the photos of the library, used or not and also while publishing is paused; no video, logo or trash", async () => {
  const env = seed();
  const insert = env.DB.sqlite.prepare(
    `INSERT INTO records (type, id, status, version, pending, position, name, data, write_id, created_at, created_by, updated_at, updated_by)
     VALUES ('media', ?, ?, 1, 0, 0, ?, ?, 'w', ?, 'seed', ?, 'seed')`,
  );
  const hash = `md5:${"0123456789abcdef".repeat(2)}`;
  const photo = { hash, source: "r2", mime: "image/jpeg", kind: "image", width: 800, height: 600 };
  env.DB.sqlite.exec("DELETE FROM records WHERE type = 'media'");
  for (const [id, status, more] of [["anh", "published", {}], ["phim", "published", { kind: "video" }], ["logo", "published", { mime: "image/svg+xml" }], ["rac", "trashed", {}]]) insert.run(id, status, id, JSON.stringify({ id, ...photo, ...more }), NOW, NOW);
  env.DB.sqlite.prepare("INSERT INTO settings VALUES ('publish_paused', '1')").run();
  const response = await snapshot.run(new Request("https://x/api/admin/snapshot?part=media"), env);
  assert.deepEqual(await response.json(), [{ id: "anh", key: "0123456789abcdef", hash, source: "r2", path: null, width: 800, height: 600 }]);
});
