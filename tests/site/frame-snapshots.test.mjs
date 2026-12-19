import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";

// Build snapshot of the frame of 4 page kinds (duplicate audit pattern E): the parts the build patches into a page template
// (head, namespace, language links, current menu items, h1). A helper refactor must leave them byte for byte; an intended change
// rewrites the snapshot with TT_UPDATE_SNAPSHOTS=1 node --test tests/site/frame-snapshots.test.mjs and shows in the PR diff.
const site = new URL("../../.site-output/", import.meta.url);
const snapshots = new URL("fixtures/frame-snapshots/", import.meta.url);
const PAGES = {
  standard: "about/index.html",
  block: "projects/can-ho-go-soi-am/index.html",
  list: "projects/index.html",
  "advertising-card": "advertising-products/p/kiosk-posm-01/index.html",
};

// The inline head script is masked: it is one shared source (head-inline.js) with its own tests.
const frameOf = (html) => [
  /<html\b[^>]*>/.exec(html)[0],
  /<head>[\s\S]*?<\/head>/.exec(html)[0].replace(/<script>[\s\S]*?<\/script>/g, "<script>…</script>"),
  /<body\b[^>]*>/.exec(html)[0],
  ...[...html.matchAll(/<[^>]*(?:data-barba-namespace|data-language-option|aria-current="(?:page|true)")[^>]*>/g)].map(([tag]) => tag),
  ...[...html.matchAll(/<h1\b[\s\S]*?<\/h1>/g)].map(([h1]) => h1),
].join("\n") + "\n";

for (const [kind, page] of Object.entries(PAGES)) {
  test(`build frame of a ${kind} page (${page}) matches its snapshot`, () => {
    const frame = frameOf(readFileSync(new URL(page, site), "utf8"));
    const file = new URL(`${kind}.html`, snapshots);
    if (process.env.TT_UPDATE_SNAPSHOTS === "1") {
      mkdirSync(snapshots, { recursive: true });
      writeFileSync(file, frame);
    }
    assert.equal(frame, readFileSync(file, "utf8"));
  });
}
