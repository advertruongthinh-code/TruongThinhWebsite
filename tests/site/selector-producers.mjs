// Which class and data-* names the site can produce (static-release orphan selectors, ci-test-suites R19). Shared by
// orphan-selectors.test.mjs (site selectors) and live-selectors.test.mjs (test selectors). Not a test: no `.test.` in the name.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export const repo = path.resolve(import.meta.dirname, "../..");

// Names vendor libraries create at run time: Locomotive Scroll (c-scrollbar*), Swiper (swiper-*).
export const VENDOR = /^(c-scrollbar|swiper-)/;

export const read = (dir, filter) => readdirSync(path.join(repo, dir), { recursive: true, encoding: "utf8" })
  .filter((file) => filter.test(file) && !file.startsWith("assets"))
  .map((file) => ({ file: path.join(dir, file).split(path.sep).join("/"), text: readFileSync(path.join(repo, dir, file), "utf8") }));

export const SELECTOR_CALL = /\b(?:querySelector(?:All)?|closest|matches)\(\s*(["'`])((?:(?!\1)[^\\]|\\.)*)\1/g;

export const namesIn = (selector) => [
  ...[...selector.replace(/\[[^\]]*\]|"[^"]*"|'[^']*'/g, "").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]),
  ...[...selector.matchAll(/\[\s*(data-[\w-]+)/g)].map((m) => m[1]),
];

// Producer text: everything except CSS, with selector queries and classList.contains removed, so a name only read never
// counts as produced.
export const producerText = (files) => files
  .filter(({ file }) => !file.endsWith(".css"))
  .map(({ text }) => text.replace(SELECTOR_CALL, "").replace(/classList\.contains\([^)]*\)/g, ""))
  .join("\n");

export const isProduced = (name, producers) => {
  if (new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(producers)) return true;
  if (!name.startsWith("data-")) return false;
  const key = name.slice(5).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
  // dataset.key, dataset["key"], or the key handed to a helper that sets dataset[key] (masonry runtime el()).
  return new RegExp(`dataset\\.${key}\\b|["'\`]${key}["'\`]`).test(producers);
};

let siteProducers;
// Producers of the public site: src/site (HTML, JS, JSON) and the build generators in scripts/site.
export const siteProducerText = () => (siteProducers ??= producerText([
  ...read("src/site", /\.(css|html|js|mjs|json)$/),
  ...read("scripts/site", /\.mjs$/),
]));
