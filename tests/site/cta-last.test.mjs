// The CTA block is the last section of main, right above the footer (owner 2026-11-22): home, Residential, Commercial, the
// projects index and every project page. node --test tests/site/cta-last.test.mjs (after pnpm prepare:site).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";

const CTA = /^<section\b[^>]*\bclass="[^"]*\b(legacy-closer|detail-cta|blk-contact)\b/;
const site = (file) => readFile(new URL(`../../.site-output/${file}`, import.meta.url), "utf8");
const lastSection = (html) => {
  const main = html.match(/<main\b[\s\S]*?<\/main>/)?.[0] ?? "";
  return [...main.matchAll(/<section\b[^>]*>/g)].at(-1)?.[0] ?? "";
};

test("the CTA block closes main on every page that has one", async () => {
  const { projects } = loadBlockContent(fileURLToPath(new URL("../../src/site/", import.meta.url)));
  const files = ["index.html", "residential/index.html", "commercial/index.html", "projects/index.html", ...projects.map((project) => `projects/${project.id}/index.html`)];
  for (const file of files) {
    const html = await site(file);
    assert.match(lastSection(html), CTA, `${file}: the last section of main must be the CTA`);
  }
});

// Owner 2026-12-25 (news R6, site-shell R14): News pages close with the home page's own invitation, right above the footer.
test("the News list and articles end with the home page's invitation", async () => {
  const { news } = loadBlockContent(fileURLToPath(new URL("../../src/site/", import.meta.url)));
  const ending = (html) => html.replace(/\s+/g, " ").match(/<\/main> (<div class="site-invitation.*?<\/div>) <footer/)?.[1];
  for (const [home, files] of [["index.html", ["news/index.html", ...news.map((post) => `news/${post.id}/index.html`)]], ["en/index.html", ["en/news/index.html"]]]) {
    const invitation = ending(await site(home));
    assert.match(invitation, /data-page-end/);
    for (const file of files) assert.equal(ending(await site(file)), invitation, file);
  }
});
