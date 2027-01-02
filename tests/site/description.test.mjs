import assert from "node:assert/strict";
import test from "node:test";
import { descriptionHtml, openingOf, plainPage } from "../../scripts/site/description.mjs";
import { renderBlockPage } from "../../scripts/site/block-pages.mjs";
import { newsTeaser } from "../../scripts/site/blocks.mjs";
import { readPageSource } from "../../scripts/site/sync-site-menu.mjs";
import { marksErrors, parseMarks } from "../../src/cms/inline-marks.ts";
import { descriptionRows, looksOf } from "../../src/site/masonry/description.mjs";

const both = (vi, en = vi) => ({ vi, en });
const words = (html) => html.replace(/<[^>]+>/g, "");

test("a description is one row for each line: text, an item of a list or an indented line (cms-content R8)", () => {
  assert.deepEqual(descriptionRows("Mở đầu.\n\n• Một\n2. Hai\n\tBa\n\t• Bốn").map(({ mark, words: text, className }) => [mark, text, className.includes("is-new-paragraph")]),
    [["", "Mở đầu.", false], ["•", "Một", true], ["2.", "Hai", false], ["", "Ba", false], ["•", "Bốn", false]]);
});

test("the browser reads the looks of a description as the CMS does", () => {
  const pieces = ["gỗ", " ", "\\*", "_", "\\_", "\\\\", "**sồi**", "*óc chó*", "__MDF__", "***cả hai***", "***__cả ba__***", "**__đậm__**", "2"];
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647);
  for (let round = 0; round < 400; round += 1) {
    const text = Array.from({ length: 1 + next() % 6 }, () => pieces[next() % pieces.length]).join(" ");
    const stored = parseMarks(text).map(({ t, s }) => ({ text: s, look: t === "text" ? "" : t }));
    assert.deepEqual(looksOf(text), stored, text);
  }
  assert.deepEqual(looksOf("khổ 3*4 m"), [{ text: "khổ 3*4 m", look: "" }], "a mark that does not close is text");
});

test("both languages of a description are in the HTML, and markup of an author stays words", () => {
  const html = descriptionHtml(both("Tủ **gỗ sồi** <b>\n• __Bền__", "An **oak** wardrobe <b>\n• __Solid__"));
  assert.match(html, /<strong[^>]*data-en="oak"[^>]*>gỗ sồi<\/strong>/);
  assert.match(html, /<u[^>]*data-en="Solid"[^>]*>Bền<\/u>/);
  assert.ok(html.includes("&lt;b&gt;") && !html.includes("<b>"));
  assert.match(words(descriptionHtml(both("khổ 3*4 m"))), /^khổ 3\*4\sm$/);
});

test("VI and EN of a description have the same lines, and it takes no link and no superscript", () => {
  assert.deepEqual(marksErrors("Mở đầu **đậm**\n• Một\n\tHai", "A **bold** start\n• One\n\tTwo", "card"), []);
  const codes = (vi, en) => marksErrors(vi, en, "card").map(({ code }) => code);
  assert.deepEqual(codes("• Một\nHai", "• One\n• Two"), ["list-mismatch"]);
  assert.deepEqual(codes("Một", "One\nTwo"), ["list-mismatch"]);
  assert.deepEqual(codes("**Một**", "One"), ["marks-mismatch"]);
  assert.ok(codes("[nhà](page:about)", "[home](page:about)").includes("mark-not-allowed"));
});

const image = { src: "/assets/content/projects/placeholder-ngang.webp", width: 3072, height: 2048, altVi: "a", altEn: "b" };
const post = { id: "bai", slugVi: "bai", slugEn: "post", group: "nha-o", published: "2027-01-02", cover: image, blocks: [{ id: "p", type: "paragraph", text: both("Chữ") }],
  title: both("Tủ **gỗ sồi**", "An **oak** wardrobe"), description: both("Mở đầu __chính__.\n\n• Một", "The __main__ start.\n\n• One") };
const context = { projects: new Map(), news: new Map(), channels: {} };

test("a News post opens with its description, and lists and search engines get plain words (news R3)", () => {
  const html = renderBlockPage("news", readPageSource("about/index.html"), post, context);
  const head = html.slice(0, html.indexOf("<body"));
  assert.match(head, /<title[^>]*data-en="An oak wardrobe \| Trường Thịnh"[^>]*>Tủ gỗ sồi \| Trường Thịnh</);
  assert.match(head, /name="description"\s+content="Mở đầu chính\."/);
  const data = [...head.matchAll(/<script type="application\/ld\+json"[^>]*>([^<]*)/g)].map(([, json]) => json).join();
  assert.ok(data.includes("An oak wardrobe") && !/\*\*|__/.test(data));
  const main = html.slice(html.indexOf('<main id="noi-dung">'));
  const [title, lead, date] = [main.search(/<strong[^>]*>gỗ\ssồi/), main.search(/<u[^>]*>chính/), main.indexOf("<time")];
  assert.ok(title > 0 && title < lead && lead < date, "name, description, date");
  assert.match(newsTeaser(plainPage(post)), /Tủ gỗ sồi/);
});

test("the description of a project stands between its big photo and its first block; without one nothing is there (projects R3)", () => {
  const project = { ...post, sector: "residential", type: "nha-pho", blocks: [{ id: "h", type: "hero-project", image, tagline: [both("Dòng")] }, { id: "t", type: "section-title", text: both("Đầu tiên") }] };
  const render = (page) => renderBlockPage("projects", readPageSource("residential/index.html"), page, context);
  const html = render(project);
  const [photo, lead, block] = [html.indexOf("hero-photo"), html.search(/<u[^>]*>chính/), html.indexOf("Đầu tiên")];
  assert.ok(photo > 0 && photo < lead && lead < block);
  assert.ok(!render({ ...project, description: both("") }).includes("blk-lead"));
});

test("a name from before its marks were read shows as typed", () => {
  assert.equal(plainPage({ ...post, title: both("[Mới] Tủ") }).title.vi, "[Mới] Tủ");
  assert.match(renderBlockPage("news", readPageSource("about/index.html"), { ...post, title: both("[Mới] Tủ") }, context), /<h1[^>]*>.*\[Mới\]/);
  assert.equal(openingOf("\tMở *đầu*\n• Một\n\nKết"), "Mở đầu\n• Một");
});
