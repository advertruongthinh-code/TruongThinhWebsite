// Template of every Advertising page (root, cluster, product, card): the root page source with the rail and the module preloads put in.
// Build side: it reads the catalog. The admin build writes it for the editor preview (cms-editor R3).
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildSync } from "esbuild";
import { ADVERTISING_CATEGORIES, ADVERTISING_PRODUCT_CHIPS } from "../../src/site/advertising-products/catalog.mjs";
import { escapeHtml, localized, replaceCounted, siteRoot } from "./lib.mjs";

// Two-tier rail generated from taxonomy.mjs (taxonomy R3): clusters link to cluster pages; product chip rows that meet the chip threshold (R5) come with
// the image count of each cluster pre-hidden, and the runtime shows the row of the selected cluster. data-en-href is the EN slug URL.
const productLink = (chip) =>
  `<a class="rail-chip" href="/advertising-products/${chip.vi}" data-en-href="/en/advertising-products/${chip.en}" data-masonry-product="${chip.filter}">${localized("span", { vi: chip.labelVi, en: chip.labelEn })}<sup>${chip.count}</sup></a>`;

// `source`: HTML of advertising-products/index.html; `modules`: the preloaded URLs, for the build to check.
export function renderAdvertisingTemplate(source) {
  // The runtime only learns its child modules after it loads, and the artifact only loads after detail.js: modulepreload
  // folds three network rounds into one (static-release R1). The list is read from the runtime's static imports, so adding or
  // removing a module needs no HTML change. As markup the 230 KB would share the line with the render-blocking CSS (first paint 1.6s instead
  // of 1.0s on a 1.6 Mbps phone), so a script right after the stylesheets inserts the links: it cannot run before the CSS above it has loaded.
  const runtime = readFileSync(path.join(siteRoot, "masonry/runtime.mjs"), "utf8");
  const modules = ["/masonry/runtime.mjs", "/advertising-products/catalog-artifact.mjs",
    ...new Set([...runtime.matchAll(/from "(\.{1,2}\/[\w/-]+\.mjs)"/g)].map(([, specifier]) => path.posix.join("/masonry", specifier)))];
  const preloads = modules.map((href) => `<link rel="modulepreload" href="${href}">`).join("");
  // Runs before any script file arrives, on a direct load only: a soft route copies the page container without running its scripts.
  const { outputFiles: [firstPaint] } = buildSync({
    entryPoints: [path.join(siteRoot, "masonry/first-paint.mjs")], bundle: true, minify: true, format: "iife", target: "esnext", write: false,
  });
  const template = [
    ["</main>", (anchor) => `<script>${firstPaint.text.trim()}</script>${anchor}`, "first paint"],
    ["</head>", (anchor) => `<script>document.head.insertAdjacentHTML("beforeend",'${preloads}')</script>${anchor}`, "module preloads"],
    ["<!-- advertising-cluster-filters -->", ADVERTISING_CATEGORIES.map(({ slug, slugVi, slugEn, titleVi, titleEn }) =>
      localized("a", { vi: titleVi, en: titleEn }, ` class="project-filter" href="/advertising-products/${slugVi}/" data-en-href="/en/advertising-products/${slugEn}/" data-masonry-filter="${slug}"`)).join("\n            "), "cluster filters"],
    ["<!-- advertising-product-chips -->", ADVERTISING_CATEGORIES.map(({ slug, titleVi, titleEn }) =>
      `<div class="rail-chips" role="group" aria-label="${escapeHtml(titleVi)}" data-en-aria-label="${escapeHtml(titleEn)}" data-masonry-chips="${slug}" hidden>`
      + `${ADVERTISING_PRODUCT_CHIPS.filter(({ cluster }) => cluster === slug).map(productLink).join("")}</div>`).join("\n          "), "product chips"],
  ].reduce((html, [pattern, replacement, name]) => replaceCounted(html, pattern, replacement, name), source);
  return { modules, template };
}
