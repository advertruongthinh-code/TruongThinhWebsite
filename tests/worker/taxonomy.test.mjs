// The taxonomy command (advertising-taxonomy R2, R4) on D1 seeded from the repo content, and the site it gives.
import assert from "node:assert/strict";
import test from "node:test";
import { collectSnapshot } from "../../src/cms/collect-snapshot.ts";
import { snapshotToFiles } from "../../src/cms/projection.ts";
import { repoTaxonomy } from "../../src/cms/taxonomy.ts";
import snapshot from "../../src/worker/commands/snapshot.ts";
import { seededEnv } from "./worker-env.mjs";

const LETTERS = "signage/raised-letters";
const RENAME = { op: "rename", id: LETTERS, words: { labelVi: "Chữ nổi và logo", labelEn: "Raised letters and logos" } };
const ADD = { op: "add", cluster: "signage", words: { labelVi: "Biển mica", labelEn: "Acrylic signs", introVi: "Biển mica.", introEn: "Acrylic signs.", slugVi: "bien-mica", slugEn: "acrylic-signs" } };
const send = (t, version, change) => t.call("taxonomy", { version, change });
const contentOf = async ({ env }) => snapshotToFiles(await collectSnapshot(async (query) => (await snapshot.run(new Request(`https://admin.test/api/admin/snapshot?${query}`), env)).json()));
const setting = (t, key) => t.one("SELECT value FROM settings WHERE key = ?", key)?.value;
const nameOf = ({ products }) => products.find(({ id }) => id === LETTERS).labelVi;

test("until the first change the site and the editor have the taxonomy of the repo; the first change makes the record", async () => {
  const t = seededEnv({ role: "staff" });
  assert.equal((await t.call("context")).body.taxonomy, null);
  assert.equal(Object.hasOwn(await contentOf(t), "advertising-taxonomy.json"), false);
  const { status, body } = await send(t, 0, RENAME);
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.version, 1);
  assert.equal(nameOf(body.data), "Chữ nổi và logo");
  assert.deepEqual((await t.call("context")).body.taxonomy, body);
  assert.deepEqual((await contentOf(t))["advertising-taxonomy.json"], body.data);
  assert.equal((await send(t, 1, { op: "move", id: "signage", step: 1 })).body.version, 2);
  assert.deepEqual(t.all("SELECT version FROM versions WHERE type = 'ad-taxonomy' ORDER BY version"), [{ version: 1 }, { version: 2 }]);
  assert.deepEqual(t.audits(), ["taxonomy ok", "taxonomy ok"]);
  assert.deepEqual([setting(t, "content_rev"), setting(t, "build_wanted")], ["2", "2"]);
});

test("a change of a taxonomy that is not the newest is refused, and so is the second of two at once", async () => {
  const t = seededEnv();
  const twice = await Promise.all([send(t, 0, RENAME), send(t, 0, ADD)]);
  assert.deepEqual(twice.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(twice.find(({ status }) => status === 409).body.error, "version");
  assert.equal((await send(t, 0, ADD)).status, 409);
  const again = await Promise.all([send(t, 1, RENAME), send(t, 1, RENAME)]);
  assert.deepEqual(again.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(t.one("SELECT version FROM records WHERE type = 'ad-taxonomy'").version, 2);
  assert.equal(t.one("SELECT COUNT(*) AS n FROM versions WHERE type = 'ad-taxonomy'").n, 2);
});

test("a change that is not one writes nothing and says why", async () => {
  const t = seededEnv();
  for (const [change, status, error] of [
    [null, 400, "shape"], [{ op: "remove", id: LETTERS }, 400, "shape"], [{ op: "rename", id: "none", words: {} }, 404, "not-found"],
    [{ ...RENAME, words: { ...RENAME.words, slugVi: "logo" } }, 400, "shape"], [{ ...RENAME, more: "x".repeat(5000) }, 400, "shape"],
    [{ ...ADD, words: { ...ADD.words, slugVi: "chu-noi" } }, 409, "slug"], [{ op: "transfer", id: "mobile-retail/carts", cluster: "signage" }, 409, "pool-min"],
  ]) {
    const reply = await send(t, 0, change);
    assert.deepEqual([reply.status, reply.body.error], [status, error], JSON.stringify(change));
  }
  assert.equal(t.one("SELECT 1 FROM records WHERE type = 'ad-taxonomy'"), undefined);
  for (const [command, body] of [["save", { type: "ad-taxonomy", id: "main", version: 1, data: repoTaxonomy }], ["create", { type: "ad-taxonomy", id: "main", data: {} }], ["trash", { type: "ad-taxonomy", id: "main" }], ["purge", { type: "ad-taxonomy", id: "main" }]]) {
    assert.equal((await t.call(command, body)).status, 400, command);
  }
});

test("a card of a product made in the CMS saves, and its cards can be put in order", async () => {
  const t = seededEnv();
  await send(t, 0, ADD);
  const card = { id: "the-dau", productIds: ["signage/acrylic-signs"], titleVi: "Thẻ đầu" };
  const made = await t.call("create", { type: "advertising-card", id: card.id, data: card });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  assert.equal((await t.call("reorder", { type: "advertising-card", ids: [card.id], scope: "signage/acrylic-signs" })).status, 200);
  assert.equal((await t.call("create", { type: "advertising-card", id: "the-hai", data: { ...card, id: "the-hai", productIds: ["signage/none"] } })).status, 400);
});

// Every product of a cluster but one leaves it, so the cards of that one are all it has of a frame.
for (const [command, refusal] of [["trash", "stale"], ["purge", "changed"]]) test(`${command}: the clusters of the database decide whether a card may go, also when they change meanwhile`, async () => {
  const t = seededEnv();
  const pool = (await t.call("context")).body.pool.map((row) => ({ ...row, products: JSON.parse(row.products) }));
  const portrait = pool.filter(({ products, width, height }) => width / height < 0.9 && products.includes("mobile-retail/carts"));
  const [last, ...others] = portrait;
  const go = () => t.call(command, { type: "advertising-card", id: last.id, confirm: t.one("SELECT name FROM records WHERE type = 'advertising-card' AND id = ?", last.id).name });
  for (const { id } of others) t.DB.sqlite.prepare("UPDATE records SET status = 'trashed' WHERE type = 'advertising-card' AND id = ?").run(id);
  assert.equal((await go()).body.error, "pool-min");
  // With the letters there too, whose cards are of every frame, the card may go.
  const there = await send(t, 0, { op: "transfer", id: LETTERS, cluster: "mobile-retail" });
  assert.equal(there.status, 200, JSON.stringify(there.body));
  const batch = t.DB.batch;
  t.DB.batch = async (statements) => {
    if (statements.length > 2) {
      t.DB.batch = batch;
      assert.equal((await send(t, 1, { op: "transfer", id: LETTERS, cluster: "signage" })).status, 200);
    }
    return batch(statements);
  };
  const refused = await go();
  assert.deepEqual([refused.status, refused.body.error], [409, refusal]);
  assert.equal(t.one("SELECT status FROM records WHERE type = 'advertising-card' AND id = ?", last.id).status, "published");
  assert.equal((await send(t, 2, { op: "transfer", id: LETTERS, cluster: "mobile-retail" })).status, 200);
  assert.equal((await go()).status, 200);
});

test("a product does not change cluster on cards that have changed meanwhile", async () => {
  const t = seededEnv();
  const batch = t.DB.batch;
  let calls = 0;
  t.DB.batch = async (statements) => {
    calls += 1;
    if (calls === 2) t.DB.sqlite.prepare("INSERT INTO settings VALUES ('content_rev', '9')").run();
    return batch(statements);
  };
  assert.deepEqual((await send(t, 0, { op: "transfer", id: LETTERS, cluster: "office-signs" })).body, { error: "version" });
  assert.equal(t.one("SELECT 1 FROM records WHERE type = 'ad-taxonomy'"), undefined);
});
