// What the CMS lets an author do must never stop the site build (docs/designs/cms/cms.md R3, R6): real Worker commands on D1 seeded from
// the repo, then the checks and the build of deploy-demo.yml on the snapshot they leave.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { collectSnapshot } from "../../src/cms/collect-snapshot.ts";
import { snapshotToFiles } from "../../src/cms/projection.ts";
import snapshot from "../../src/worker/commands/snapshot.ts";
import { seededEnv } from "../worker/worker-env.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const run = promisify(execFile);
const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const contentOf = async (env) => snapshotToFiles(await collectSnapshot(async (query) => (await snapshot.run(new Request(`https://admin.test/api/admin/snapshot?${query}`), env)).json()));

// The steps of deploy-demo.yml that read the content, in their order; a page of the built site by its path.
async function build(env) {
  const work = mkdtempSync(path.join(tmpdir(), "tt-actions-"));
  // prepare:site only writes to a direct child of the repo root.
  const out = mkdtempSync(path.join(ROOT, ".site-output-actions-"));
  dirs.push(work, out);
  const content = path.join(work, "content");
  cpSync(path.join(ROOT, "src/site/content"), content, { recursive: true });
  for (const [name, value] of Object.entries(await contentOf(env))) writeFileSync(path.join(content, name), JSON.stringify(value, null, 2));
  for (const step of [["scripts/ci/content-contract.mjs"], ["scripts/site/prepare-static-assets.mjs"], ["tests/site/site.e2e.cjs", "--static"]]) {
    await run(process.execPath, step, { cwd: ROOT, env: { ...process.env, TT_CONTENT_DIR: content, TT_SITE_OUT: out }, maxBuffer: 2 ** 26 })
      .catch(({ stderr }) => assert.fail(`${step[0]}: ${stderr.slice(-1500)}`));
  }
  return (url) => { const file = path.join(out, url, "index.html"); return existsSync(file) ? readFileSync(file, "utf8") : null; };
}

const LISTS = ["news", "project", "advertising-card", "hero-slide", "client-logo"];
const idsOf = (cms, type, status = "published") => cms.all("SELECT id FROM records WHERE type = ? AND status = ? ORDER BY position", type, status).map(({ id }) => id);
const read = async (cms, type, id) => (await cms.call("get", undefined, `?type=${type}&id=${id}`)).body;
async function edit(cms, type, id, change) {
  const { version, data } = await read(cms, type, id);
  const { status, body } = await cms.call("save", { type, id, version, data: change(data) ?? data });
  assert.deepEqual([status, body.status], [200, "published"], `save ${type} ${id}: ${JSON.stringify(body)}`);
}

// The builds take their time side by side.
describe("CMS actions, then the build", { concurrency: true }, () => {
  test("everything the CMS lets go is trashed: the site still builds; all of it comes back", async () => {
    const cms = seededEnv();
    const before = await contentOf(cms.env);
    const news = await read(cms, "news", idsOf(cms, "news")[0]);
    const trashed = [];
    for (const type of LISTS) for (const id of idsOf(cms, type)) {
      const { status, body } = await cms.call("trash", { type, id });
      assert.ok(status === 200 || status === 409, `trash ${type} ${id}: ${status} ${JSON.stringify(body)}`);
      if (status === 200) trashed.push([type, id]);
    }
    for (const type of LISTS) assert.ok(trashed.some(([of]) => of === type), `no ${type} was trashed`);
    const page = await build(cms.env);
    assert.equal(page(`news/${news.data.slugVi}`), null, "a trashed post has no page");
    for (const [type, id] of trashed) {
      const { status, body } = await cms.call("restore", { type, id });
      assert.deepEqual([status, body.status], [200, "published"], `restore ${type} ${id}: ${JSON.stringify(body)}`);
    }
    assert.deepEqual(await contentOf(cms.env), before);
  });

  test("the shortest menu the CMS takes, with other names and another order, builds", async () => {
    const cms = seededEnv();
    await edit(cms, "menu", "main", (data) => {
      data.groups = data.groups.toReversed().map((group, index) => ({ ...group, title: { vi: `Nhóm ${index}`, en: `Group ${index}` }, aria: { vi: `Nhóm số ${index}`, en: `Group no ${index}` }, items: [] }));
    });
    const page = await build(cms.env);
    assert.match(page(""), /Nhóm 0/);
  });

  test("new records of every list with awkward text, a renamed link and another order build", async () => {
    const cms = seededEnv();
    const text = { vi: `Tủ "gỗ" 100% & kệ <b> ${"dài ".repeat(8)}`.trim(), en: `Cabinet's "oak" & shelf <b> $& ${"long ".repeat(8)}`.trim() };
    // One photo, one page: each copy takes the photos of a record that goes to the trash.
    const copies = [
      ["news", { slugVi: "bai-moi", slugEn: "new-post", title: text }],
      ["project", { slugVi: "cong-trinh-moi", slugEn: "new-project", title: text }],
      ["advertising-card", { titleVi: text.vi, titleEn: text.en }],
      ["hero-slide", {}],
      ["client-logo", { name: text.vi, nameEn: text.en }],
    ];
    for (const [type, own] of copies) {
      // The page of a project from before the CMS keeps its own layout, which a new one cannot take.
      const source = cms.one("SELECT id FROM records WHERE type = ? AND status = 'published' AND coalesce(json_extract(data, '$.layout'), '') != 'legacy' ORDER BY position LIMIT 1", type).id;
      const { data } = await read(cms, type, source);
      assert.equal((await cms.call("trash", { type, id: source })).status, 200, `trash ${type} ${source}`);
      const id = `moi-${type}`;
      const made = await cms.call("create", { type, id, data: { ...data, ...own, id } });
      assert.equal(made.status, 201, `create ${type}: ${JSON.stringify(made.body)}`);
      await edit(cms, type, id, () => {});
    }
    const [renamed] = idsOf(cms, "project").filter((id) => id !== "moi-project");
    const { data: { slugVi: old } } = await read(cms, "project", renamed);
    await edit(cms, "project", renamed, (data) => { data.slugVi = "ten-moi"; });
    for (const type of ["project", "hero-slide", "client-logo"]) assert.equal((await cms.call("reorder", { type, ids: idsOf(cms, type).toReversed() })).status, 200, type);
    const page = await build(cms.env);
    for (const url of ["news/bai-moi", "en/news/new-post", "projects/cong-trinh-moi", "en/projects/new-project", "projects/ten-moi"]) assert.ok(page(url), url);
    assert.match(page(`projects/${old}`), /http-equiv="refresh" content="0; url=\/projects\/ten-moi\/"/);
    for (const url of ["news/bai-moi", "en/news/new-post"]) assert.doesNotMatch(page(url).replace(/<script\b[\s\S]*?<\/script>/g, ""), /(kệ|shelf) <b>/, url);
  });
});
