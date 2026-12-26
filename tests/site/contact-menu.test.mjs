// Contact links and CTA buttons from contact.json (cms-plan part 2 K8, task E7): node --test tests/site/contact-menu.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { renderBlocks } from "../../scripts/site/blocks.mjs";
import { CTA_KEYS, fillContact } from "../../scripts/site/slots.mjs";
import { SHELL_PAGES } from "../../scripts/site/shell.mjs";
import { renderDesktopList, renderMenuNav } from "../../scripts/site/sync-site-menu.mjs";
import { fullErrors, shapeErrors } from "../../src/cms/contract.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const contact = JSON.parse(readFileSync(path.join(root, "src/site/content/contact.json"), "utf8"));
const menu = JSON.parse(readFileSync(path.join(root, "src/site/content/menu.json"), "utf8"));
const walk = (dir, skip = []) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  if (skip.includes(path.relative(root, file))) return [];
  return entry.isDirectory() ? walk(file, skip) : [file];
});
const copy = (changes) => ({ ...structuredClone(contact), ...changes });

test("no Zalo or phone link is written by hand in src/site or scripts/site", () => {
  const files = [...walk(path.join(root, "src/site"), ["src/site/content", "src/site/assets"]), ...walk(path.join(root, "scripts/site"))];
  const hits = files.filter((file) => /\.(html|mjs|js)$/.test(file)).filter((file) => /zalo\.me|tel:\+84/.test(readFileSync(file, "utf8")));
  assert.deepEqual(hits.map((file) => path.relative(root, file)), []);
});

test("CTA_KEYS are exactly the data-cta keys of the pages, partials, floating CTA rows and contact-quick", () => {
  const html = walk(path.join(root, "src/site"), ["src/site/content", "src/site/assets"]).filter((file) => file.endsWith(".html"));
  const keys = new Set(html.flatMap((file) => [...readFileSync(file, "utf8").matchAll(/data-cta="([a-z0-9-]+)"/g)].map((match) => match[1])));
  for (const row of Object.values(SHELL_PAGES)) keys.add(row.ctaKey);
  keys.add("contact-quick");
  assert.deepEqual([...keys].toSorted(), [...CTA_KEYS].toSorted());
  assert.deepEqual(Object.keys(contact.cta).toSorted(), [...CTA_KEYS].toSorted());
});

test("fillContact writes href, label span and aria; leaves aria of a labelled button without cta.aria", () => {
  const html = '<a href="#" data-cta="floating" aria-label="Riêng trang" data-en-aria-label="Own page"><span data-en="">x</span></a><a href="#" data-cta="menu"></a>';
  const out = fillContact(html, copy({ cta: { ...contact.cta, floating: { vi: "Gọi & hỏi", en: "Call", channel: "hotline" } } }));
  assert.equal(out, '<a href="tel:+84949131050" data-cta="floating" aria-label="Riêng trang" data-en-aria-label="Own page"><span data-en="Call">Gọi &amp; hỏi</span></a>'
    + '<a data-en-aria-label="Talk to us on Zalo" aria-label="Gọi Zalo tư vấn" href="https://zalo.me/0949131050" data-cta="menu"></a>');
  const withAria = fillContact(html, copy({ cta: { ...contact.cta, floating: { vi: "A", en: "B", aria: { vi: "C", en: "D" }, channel: "zalo" } } }));
  assert.match(withAria, /aria-label="C" data-en-aria-label="D"><span data-en="B">A<\/span>/);
  const follows = fillContact('<a href="#" data-cta="advertising-2" aria-label="" data-en-aria-label=""><span data-en="">x</span></a>',
    copy({ cta: { ...contact.cta, "advertising-2": { vi: "Nhắn ý tưởng mới", en: "New idea", channel: "zalo" } } }));
  assert.match(follows, /aria-label="Nhắn ý tưởng mới" data-en-aria-label="New idea"><span data-en="New idea">Nhắn ý tưởng mới<\/span>/, "an empty aria-label follows the text");
});

test("a channel's text goes in its strong or in the link; an empty channel renders the disabled form and a filled one enables it", () => {
  const html = '<a class="f" href="#" data-channel="hotline" draggable="false"><svg></svg><span>Hotline</span> <strong>0</strong></a><a href="#" data-channel="office">0</a>'
    + '<a class="s" data-channel="facebook" role="link" aria-disabled="true" tabindex="-1" aria-label="Facebook">F</a>';
  const out = fillContact(html, copy({ channels: { ...contact.channels, facebook: { href: "" } } }));
  assert.match(out, /<a class="f" href="tel:\+84949131050" data-channel="hotline" draggable="false"><svg><\/svg><span>Hotline<\/span> <strong>\+84 949 131 050<\/strong><\/a>/);
  assert.match(out, /<a href="tel:\+842753813753" data-channel="office">\+84 275 381 3753<\/a>/);
  assert.match(out, /<a class="s" data-channel="facebook" role="link" aria-disabled="true" tabindex="-1" aria-label="Facebook">F<\/a>/, "an empty channel keeps the disabled link as is");
  const live = fillContact(html, copy({ channels: { ...contact.channels, facebook: { href: "https://facebook.com/tt" }, hotline: { href: "", text: "+84 1" } } }));
  assert.match(live, /<a target="_blank" rel="noreferrer" href="https:\/\/facebook.com\/tt" class="s" data-channel="facebook" aria-label="Facebook">F<\/a>/);
  assert.match(live, /<a role="link" aria-disabled="true" tabindex="-1" class="f" data-channel="hotline" draggable="false">/);
});

test("data-text-channel shows another channel's text: the footer Zalo link shows the hotline number (owner 2026-11-29)", () => {
  const out = fillContact('<a href="#" data-channel="zalo" data-text-channel="hotline"><svg></svg> <strong>0</strong></a>', contact);
  assert.match(out, /href="https:\/\/zalo\.me\/0949131050"[^>]*><svg><\/svg> <strong>\+84 949 131 050<\/strong><\/a>/);
  const unknown = fillContact('<a href="#" data-channel="zalo" data-text-channel="nope"><strong>0</strong></a>', contact);
  assert.match(unknown, /<strong>0<\/strong>/, "an unknown text channel leaves the text");
});

test("fillContact stops on an unknown cta key and on a link left as #", () => {
  assert.throws(() => fillContact('<a href="#" data-cta="nope"></a>', contact), /no cta "nope"/);
  assert.throws(() => fillContact('<a href="#" data-cta="menu"></a>', copy({ channels: { ...contact.channels, zalo: undefined } })), /no channel "zalo"/);
  assert.throws(() => fillContact('<script>const x = \'<a href="#" data-cta="menu">\';</script>', contact), /href="#"/);
});

test("the contact-quick block reads its button from ctx.contact, disabled when the channel is empty", () => {
  const block = { id: "c", type: "contact-quick", title: { vi: "Tư vấn", en: "Talk" } };
  const page = { blocks: [block, { id: "p", type: "paragraph", text: { vi: "Đoạn", en: "Text" } }] };
  assert.match(renderBlocks(page, { contact }), /<a class="blk-contact__zalo" href="https:\/\/zalo.me\/0949131050" target="_blank" rel="noopener" data-en="Chat on Zalo">Nhắn Zalo<\/a>/);
  const off = copy({ channels: { ...contact.channels, zalo: { href: "" } }, cta: { ...contact.cta, "contact-quick": { vi: "Gọi", en: "Call", channel: "zalo" } } });
  assert.match(renderBlocks(page, { contact: off }), /<a class="blk-contact__zalo" role="link" aria-disabled="true" tabindex="-1" data-en="Call">Gọi<\/a>/);
  // As the last block it is the floor-plan page end (site-shell R14, owner 2026-12-26): same sentence, channel and label.
  const end = renderBlocks({ blocks: [block] }, { contact });
  assert.match(end, /<section class="blk blk-contact plan-cta[^>]*data-page-end/);
  assert.match(end, /<h2 class="plan-cta__title"[^>]*>Tư vấn<\/h2>/);
  assert.match(end, /<a class="plan-cta__room" href="https:\/\/zalo.me\/0949131050"[\s\S]*Nhắn Zalo[\s\S]*<\/a>/);
  assert.match(renderBlocks({ blocks: [block] }, { contact: off }), /<a class="plan-cta__room" role="link" aria-disabled="true" tabindex="-1"/);
});

test("contact contract: six channels, fixed cta keys, safe href; a button on an empty channel is missing", async () => {
  assert.deepEqual(await shapeErrors("contact", contact), []);
  assert.deepEqual(await fullErrors("contact", contact), []);
  const codes = async (data) => (await shapeErrors("contact", data)).map(({ code }) => code);
  assert.deepEqual(await codes(copy({ channels: { ...contact.channels, email: { href: "" } } })), ["contact-channels"]);
  assert.deepEqual(await codes(copy({ channels: { ...contact.channels, zalo: { href: "javascript:alert(1)" } } })), ["contact-href"]);
  assert.deepEqual(await codes(copy({ cta: { ...contact.cta, extra: { vi: "a", en: "b", channel: "zalo" } } })), ["contact-cta"]);
  assert.deepEqual(await codes(copy({ cta: { ...contact.cta, menu: { vi: "a", en: "b", channel: "fax" } } })), ["contact-channel"]);
  for (const aria of [{ vi: "a" }, { en: "b" }, "a"]) assert.equal((await shapeErrors("contact", copy({ cta: { ...contact.cta, menu: { vi: "a", en: "b", channel: "zalo", aria } } }))).length, 1, JSON.stringify(aria));
  const empty = copy({ channels: { ...contact.channels, zalo: { href: "" } } });
  assert.deepEqual(await codes(empty), []);
  assert.ok((await fullErrors("contact", empty)).every(({ level }) => level === "missing"));
  assert.equal((await fullErrors("contact", empty)).length, Object.values(contact.cta).filter(({ channel }) => channel === "zalo").length);
});

test("menu: 5 or 7 groups is a shape error (400); a link to a trashed project is missing; the seed menu is clean", async () => {
  for (const groups of [menu.groups.slice(0, 5), [...menu.groups, menu.groups[5]]]) {
    assert.deepEqual((await shapeErrors("menu", { groups })).map(({ code }) => code), ["menu-shape"]);
  }
  const badAria = menu.groups.map((group, i) => (i ? group : { ...group, aria: { vi: "a" } }));
  assert.deepEqual((await shapeErrors("menu", { groups: badAria })).map(({ code }) => code), ["menu-shape"]);
  assert.deepEqual(await shapeErrors("menu", menu), []);
  const projects = new Map(menu.groups[2].items.filter(({ link }) => link.startsWith("page:project/")).map(({ link }) => [link.slice(13), {}]));
  assert.deepEqual(await fullErrors("menu", menu, { projects }), []);
  projects.delete("tiem-banh-ngot");
  assert.deepEqual((await fullErrors("menu", menu, { projects })).map(({ level, message }) => [level, message]), [["missing", "menu: nhóm 3: page:project/tiem-banh-ngot trỏ trang không còn"]]);
});

test("menu render: navbar is the first four groups; items resolve links, take the project title, drop a gone project, keep disabled channels", () => {
  const project = { id: "p", slugVi: "nha-p", slugEn: "house-p", title: { vi: "Nhà P", en: "House P" } };
  const ctx = { projects: new Map([["p", project]]), news: new Map(), clusters: [], projectTypes: [], contact: copy({ channels: { ...contact.channels, facebook: { href: "" }, tiktok: { href: "https://tiktok.com/@tt" } } }) };
  const test = { groups: [
    { title: { vi: "Một", en: "One" }, aria: { vi: "Nhóm một", en: "Group one" }, link: "page:residential", items: [{ link: "page:project/p" }, { link: "page:project/gone" }] },
    { title: { vi: "Hai", en: "Two" }, link: "page:commercial", items: [] },
    { title: { vi: "Ba", en: "Three" }, link: "page:projects", items: [] },
    { title: { vi: "Bốn", en: "Four" }, link: "page:advertising", items: [] },
    { title: { vi: "Năm", en: "Five" }, link: "page:about", items: [] },
    { title: { vi: "Sáu", en: "Six" }, link: "page:about/contact", items: [{ label: { vi: "Facebook", en: "Facebook" }, link: "contact:facebook" }, { label: { vi: "TikTok", en: "TikTok" }, link: "contact:tiktok" }] },
  ] };
  const desktop = renderDesktopList(test, ctx, "");
  assert.deepEqual([...desktop.matchAll(/<a href="([^"]+)" data-vi="([^"]+)"/g)].map((match) => [match[1], match[2]]), [["/residential/", "Nhóm một"], ["/commercial/", "Hai"], ["/projects/", "Ba"], ["/advertising-products/", "Bốn"]]);
  const nav = renderMenuNav(test, ctx);
  assert.equal((nav.match(/class="menu-group"/g) ?? []).length, 6);
  assert.match(nav, /<a class="menu-option" href="\/projects\/nha-p\/" data-en-href="\/en\/projects\/house-p\/" data-en="House P">Nhà P<\/a>/);
  assert.ok(!nav.includes("gone"));
  assert.match(nav, /<a class="menu-option" role="link" aria-disabled="true" tabindex="-1">Facebook<\/a>/);
  assert.match(nav, /<a class="menu-option" href="https:\/\/tiktok.com\/@tt" target="_blank" rel="noreferrer">TikTok<\/a>/);
});

test("the build reads contact.json and menu.json of the content dir: every data-cta button gets the new Zalo link, the menu its edits", { timeout: 300_000 }, (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "contact-"));
  const out = mkdtempSync(path.join(root, ".site-output-r2-"));
  t.after(() => { rmSync(dir, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true }); });
  cpSync(path.join(root, "src/site/content"), dir, { recursive: true });
  const zalo = "https://zalo.me/0900000000";
  writeFileSync(path.join(dir, "contact.json"), JSON.stringify(copy({ channels: { ...contact.channels, zalo: { href: zalo }, hotline: { href: "tel:+84900000001", text: "+84 900 000 001" } } })));
  const edited = structuredClone(menu);
  edited.groups[0].title = { vi: "Nhà ở mới", en: "New homes" };
  edited.groups[4].items = edited.groups[4].items.filter(({ link }) => link !== "page:news");
  writeFileSync(path.join(dir, "menu.json"), JSON.stringify(edited));
  const result = spawnSync(process.execPath, ["scripts/site/prepare-static-assets.mjs"], { cwd: root, env: { ...process.env, TT_CONTENT_DIR: dir, TT_SITE_OUT: out }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const home = readFileSync(path.join(out, "index.html"), "utf8");
  assert.match(home, /<span data-vi="Nhà ở mới" data-en="New homes">Nhà ở mới<\/span>/, "the menu reads menu.json of the content dir");
  assert.ok(!home.includes('<a class="menu-option" href="/news/"'), "a removed item leaves the menu");
  for (const page of ["index.html", "en/index.html", "residential/index.html", "about/index.html", "advertising-products/index.html", "404.html"]) {
    const html = readFileSync(path.join(out, page), "utf8");
    const buttons = [...html.matchAll(/<a\b[^>]*data-cta="[^"]+"[^>]*>/g)].map(([tag]) => tag);
    assert.ok(buttons.length >= 2, page);
    assert.deepEqual(buttons.filter((tag) => !tag.includes(`href="${zalo}"`)), [], page);
    assert.ok(!html.includes("zalo.me/0949131050") && !html.includes("tel:+84949131050"), page);
    assert.match(html, /<strong>\+84 900 000 001<\/strong>/, page);
  }
});

test("homepage carries one LocalBusiness for the head office, social sameAs from contact.json, no opening hours", async () => {
  const { officeLd } = await import("../../scripts/site/sync-site-menu.mjs");
  const { OFFICE } = await import("../../scripts/site/shell.mjs");
  const ld = JSON.parse(officeLd().replace(/^<script type="application\/ld\+json">|<\/script>$/g, ""))["@graph"];
  assert.equal(ld.length, 1);
  assert.equal(ld[0]["@type"], "LocalBusiness");
  assert.equal(ld[0].hasMap, OFFICE.mapsHref);
  assert.deepEqual(ld[0].sameAs, ["facebook", "tiktok", "youtube"].map((key) => contact.channels[key].href).filter(Boolean));
  assert.equal(ld[0].openingHoursSpecification, undefined);
});
