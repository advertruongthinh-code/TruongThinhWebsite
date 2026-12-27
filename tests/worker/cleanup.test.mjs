// Daily cleanup of the CMS (cms.md R3, cms-content.md R3), run through the Cron minutes it is on.
import assert from "node:assert/strict";
import test from "node:test";
import { pruneAudit, purgeOldTrash, removeOrphans } from "../../src/worker/cleanup.ts";
import { runCron } from "../../src/worker/cron.ts";
import { createD1, MIGRATIONS } from "./d1-fake.mjs";
import { createR2 } from "./r2-fake.mjs";

const NOW = Date.parse("2026-12-27T18:10:00.000Z"), DAY = 86_400_000;
const at = (days, ms = 0) => new Date(NOW - days * DAY - ms).toISOString();

function setup() {
  const DB = createD1(MIGRATIONS), env = { DB, MEDIA_ORIGINALS: createR2() };
  const put = (type, id, trashedAt, data = { id }) => {
    DB.sqlite.prepare("INSERT INTO records (type, id, status, prev_status, version, position, name, data, write_id, created_at, created_by, updated_at, updated_by, trashed_at) VALUES (?, ?, ?, 'published', 1, 0, ?, ?, 'w', 'x', 'x', 'x', 'x', ?)").run(type, id, trashedAt ? "trashed" : "published", id, JSON.stringify(data), trashedAt);
    DB.sqlite.prepare("INSERT INTO versions VALUES (?, ?, 1, 'published', '{}', 'x', 'x')").run(type, id);
    DB.sqlite.prepare("INSERT INTO slug_history VALUES (?, 'vi', ?, ?, 'x')").run(type, `cu-${id}`, id);
    DB.sqlite.prepare("INSERT INTO drafts VALUES ('staff@example.com', ?, ?, 1, 1, 1, '{}', 1)").run(type, id);
  };
  const use = (type, id, media) => DB.sqlite.prepare("INSERT INTO record_media VALUES (?, ?, ?, '')").run(type, id, media);
  const ids = (table) => DB.sqlite.prepare(`SELECT DISTINCT id FROM ${table} ORDER BY id`).all().map((row) => row.id);
  return { DB, env, put, use, ids };
}

test("trash older than 30 days is gone with its versions, old links and drafts; 30 days to the minute is not", async () => {
  const { DB, env, put, use, ids } = setup();
  put("news", "exactly", at(30));
  put("news", "over", at(30, 1), { id: "over", title: "Bài cũ" });
  put("news", "live", null);
  use("news", "over", "photo");
  use("news", "exactly", "photo");
  await purgeOldTrash(env, NOW);
  for (const table of ["records", "versions", "slug_history", "drafts"]) assert.deepEqual(ids(table), ["exactly", "live"], table);
  assert.deepEqual(ids("record_media"), ["exactly"]);
  const [line, ...rest] = DB.sqlite.prepare("SELECT email, command, type, id, result, detail FROM audit_log").all();
  assert.deepEqual([line.email, line.command, line.type, line.id, line.result, JSON.parse(line.detail).title, rest.length], ["cron", "purge", "news", "over", "ok", "Bài cũ", 0]);
  const rev = () => DB.sqlite.prepare("SELECT value FROM settings WHERE key = 'content_rev'").get()?.value;
  assert.equal(rev(), "1");
  await purgeOldTrash(env, NOW);
  assert.equal(rev(), "1", "a day with nothing to purge writes nothing");
});

test("a trashed media that a page still uses stays", async () => {
  const { env, put, use, ids } = setup();
  put("news", "live", null);
  put("media", "used", at(40));
  put("media", "free", at(40));
  use("news", "live", "used");
  await purgeOldTrash(env, NOW);
  assert.deepEqual(ids("records"), ["live", "used"]);
});

test("the original of a purged media goes 30 days after the purge; dumps and shared files stay", async () => {
  const { DB, env, put } = setup();
  const keys = ["originals/old/a.jpg", "originals/new/b.jpg", "originals/kept/c.jpg", "backups/d1/2026-12-26.sql"];
  for (const key of keys) await env.MEDIA_ORIGINALS.put(key, "x");
  const purged = (id, when, originalKey) => DB.sqlite.prepare("INSERT INTO audit_log (at, email, command, type, id, result, detail) VALUES (?, 'cron', 'purge', 'media', ?, 'ok', ?)").run(when, id, JSON.stringify({ originalKey }));
  purged("old", at(30, 1), keys[0]);
  purged("new", at(29), keys[1]);
  purged("kept", at(60), keys[2]);
  purged("odd", at(60), keys[3]);
  put("media", "kept-2", null, { originalKey: keys[2] });
  await removeOrphans(env, NOW);
  assert.deepEqual([...env.MEDIA_ORIGINALS.objects.keys()], keys.slice(1));
});

test("the log keeps one year", async () => {
  const { DB, env } = setup();
  for (const when of [at(366), at(364)]) DB.sqlite.prepare("INSERT INTO audit_log (at, email, command, result) VALUES (?, 'x', 'save', 'ok')").run(when);
  await pruneAudit(env, NOW);
  assert.deepEqual(DB.sqlite.prepare("SELECT at FROM audit_log").all().map((row) => row.at), [at(364)]);
});

test("the trash is cleaned at 18:10 UTC and at no other minute", async () => {
  const { env, put, ids } = setup();
  put("news", "over", "2020-01-01T00:00:00.000Z");
  await runCron({ scheduledTime: Date.parse("2026-12-27T18:15:00Z") }, env);
  assert.deepEqual(ids("records"), ["over"]);
  await runCron({ scheduledTime: NOW }, env);
  assert.deepEqual(ids("records"), []);
});
