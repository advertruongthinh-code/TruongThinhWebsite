import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Build frame of 4 page kinds (duplicate audit pattern E): the parts the build patches into a page template keep their contract
// after a helper refactor: Vietnamese lang, one canonical on the page's own URL, vi/en/x-default alternates, language links to
// both versions, the current menu section, and one non-empty h1.
const site = new URL("../../.site-output/", import.meta.url);
const ORIGIN = "https://truongthinhads.vn";
const PAGES = {
  standard: { path: "/about/", section: "/about/" },
  block: { path: "/projects/can-ho-go-soi-am/", section: "/projects/" },
  list: { path: "/projects/", section: "/projects/" },
  "advertising-card": { path: "/advertising-products/p/kiosk-posm-01/", section: "/advertising-products/" },
};

const tags = (html, pattern) => [...html.matchAll(pattern)].map(([tag]) => tag);
const attr = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

for (const [kind, { path, section }] of Object.entries(PAGES)) {
  const html = readFileSync(new URL(`.${path}index.html`, site), "utf8");
  const head = /<head>[\s\S]*?<\/head>/.exec(html)[0];
  const alternates = Object.fromEntries(tags(head, /<link\b[^>]*hreflang="[^"]*"[^>]*>/g).map((tag) => [attr(tag, "hreflang"), attr(tag, "href")]));

  test(`${kind} page ${path}: lang vi, canonical and hreflang point at its own URLs`, () => {
    assert.equal(attr(/<html\b[^>]*>/.exec(html)[0], "lang"), "vi");
    const canonical = tags(head, /<link\b[^>]*rel="canonical"[^>]*>/g);
    assert.equal(canonical.length, 1, "one canonical");
    assert.equal(attr(canonical[0], "href"), `${ORIGIN}${path}`);
    assert.deepEqual(Object.keys(alternates).sort(), ["en", "vi", "x-default"]);
    assert.equal(alternates.vi, `${ORIGIN}${path}`);
    assert.equal(alternates["x-default"], alternates.vi);
    assert.match(alternates.en, new RegExp(`^${ORIGIN}/en/`));
  });

  test(`${kind} page ${path}: language links reach both versions, menu marks the current section, one h1`, () => {
    const options = Object.fromEntries(tags(html, /<a\b[^>]*data-language-option="[^"]*"[^>]*>/g)
      .map((tag) => [attr(tag, "data-language-option"), attr(tag, "href")]));
    assert.deepEqual(options, { vi: path, en: alternates.en.slice(ORIGIN.length) });
    const current = tags(html, /<a\b[^>]*aria-current="page"[^>]*>/g).map((tag) => attr(tag, "href"));
    assert.ok(current.length > 0 && current.every((href) => href === section), `current menu items ${JSON.stringify(current)}`);
    const h1 = [...html.matchAll(/<h1\b[\s\S]*?<\/h1>/g)].map(([tag]) => tag.replace(/<[^>]+>/g, "").trim());
    assert.equal(h1.length, 1, "one h1");
    assert.ok(h1[0], "h1 has text");
  });
}
