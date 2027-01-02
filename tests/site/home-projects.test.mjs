// Home page project strip (page-home R8): validates the id list and the built strip.
// Run after pnpm prepare:site: node --test tests/site/home-projects.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { renderBlocks } from "../../scripts/site/blocks.mjs";
import { stripOf, validateHomeProjects } from "../../scripts/site/home-projects.mjs";

const read = async (file) => JSON.parse(await readFile(new URL(`../../src/site/content/${file}`, import.meta.url), "utf8"));
const ids = await read("home-projects.json");
const projects = new Map((await read("projects.json")).map((project) => [project.id, project]));

test("accepts the real list and rejects unknown, duplicate ids and counts outside 3-5", () => {
  assert.deepEqual(validateHomeProjects(ids, projects), []);
  assert.match(validateHomeProjects([...ids.slice(0, 2), "khong-co"], projects).join(), /home-projects\[2\]: unknown project khong-co/);
  assert.match(validateHomeProjects([ids[0], ids[1], ids[0]], projects).join(), /home-projects\[2\]: duplicate project/);
  assert.match(validateHomeProjects(ids.slice(0, 2), projects).join(), /need 3-5 project ids, got 2/);
  assert.match(validateHomeProjects("x", projects).join(), /need 3-5 project ids, got string/);
  assert.match(validateHomeProjects([...projects.keys()].slice(0, 6), projects).join(), /need 3-5 project ids, got 6/);
});

test("a card of the strip shows the photo picked for it, the others their cover", () => {
  const photo = { src: "/assets/content/x/khac.webp", width: 5, height: 7, altVi: "Khác", altEn: "Other" };
  const html = renderBlocks({ blocks: [{ type: "project-slider", projectIds: ids, photos: { [ids[1]]: photo } }] }, { projects });
  const shown = [...html.matchAll(/project-card__media"><img src="([^"]+)"/g)].map(([, src]) => src);
  assert.deepEqual(shown, ids.map((id, index) => (index === 1 ? photo.src : projects.get(id).cover.src)));
  assert.deepEqual([stripOf(ids), stripOf({ ids, photos: { a: photo } })], [{ ids, photos: {} }, { ids, photos: { a: photo } }]);
});

test("built home page links one card per id, in order, and a see-all line", async () => {
  for (const locale of ["vi", "en"]) {
    const html = await readFile(new URL(`../../.site-output${locale === "en" ? "/en" : ""}/index.html`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /project-strip|project-reel/);
    const track = html.match(/<div class="blk-projects__track">[\s\S]*?<\/div>/)[0];
    const hrefs = [...track.matchAll(/<a class="project-card[^"]*" href="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(hrefs, ids.map((id) => `${locale === "en" ? "/en" : ""}/projects/${locale === "vi" ? projects.get(id).slugVi : projects.get(id).slugEn}/`), locale);
    assert.match(html, new RegExp(`class="blk-cta__link" href="${locale === "en" ? "/en" : ""}/projects/"`), locale);
  }
});

// Every strip shows 5 cards like Espacio (owner 2026-12-19): home, Residential, Commercial and the other projects of a project page.
test("every built project strip holds 5 cards", async () => {
  const sample = [...projects.values()].find((project) => [...projects.values()].filter((other) => other.sector === project.sector).length > 6);
  for (const page of ["index.html", "residential/index.html", "commercial/index.html", `projects/${sample.slugVi}/index.html`]) {
    const html = await readFile(new URL(`../../.site-output/${page}`, import.meta.url), "utf8");
    const track = html.match(/<div class="blk-projects__track">[\s\S]*?<\/div>/)[0];
    assert.equal([...track.matchAll(/<a class="project-card/g)].length, 5, page);
  }
});
