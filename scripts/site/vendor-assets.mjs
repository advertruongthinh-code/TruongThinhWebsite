// Third-party files served under /assets/vendor/. They are cached for a year (src/site/_headers), so the version in the name must be the one
// installed: a Dependabot bump changes the package, not the names written in the source, and the build puts the installed version into both.
import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRoot } from "./lib.mjs";

export const vendorAssets = [
  ["node_modules/lazysizes/lazysizes.min.js", "assets/vendor/lazysizes-5.3.2.min.js"],
  ["node_modules/gsap/dist/gsap.min.js", "assets/vendor/gsap-3.15.1.min.js"],
  ["node_modules/gsap/dist/SplitText.min.js", "assets/vendor/SplitText-3.15.1.min.js"],
  ["node_modules/locomotive-scroll/dist/locomotive-scroll.min.js", "assets/vendor/locomotive-scroll-4.1.4.min.js"],
  ["node_modules/locomotive-scroll/dist/locomotive-scroll.min.css", "assets/vendor/locomotive-scroll-4.1.4.min.css"],
  ["node_modules/@barba/core/dist/barba.umd.js", "assets/vendor/barba-2.10.3.umd.js"],
  ["node_modules/hls.js/dist/hls.light.min.js", "assets/vendor/hls.light-1.7.5.min.js"],
  ["node_modules/@fontsource-variable/plus-jakarta-sans/LICENSE", "assets/vendor/plus-jakarta-sans-5.3.1/LICENSE"],
  ...["latin", "latin-ext", "vietnamese"].flatMap((subset) => ["normal", "italic"].map((style) => {
    const file = `plus-jakarta-sans-${subset}-wght-${style}.woff2`;
    return [`node_modules/@fontsource-variable/plus-jakarta-sans/files/${file}`, `assets/vendor/plus-jakarta-sans-5.3.1/${file}`];
  })),
  ...["swiper.mjs", "shared/swiper-core.mjs", "shared/utils.mjs", "shared/classes-to-selector.mjs", "shared/create-element-if-not-defined.mjs",
    "modules/mousewheel.mjs", "modules/pagination.mjs", "modules/a11y.mjs"].map((file) => [`node_modules/swiper/${file}`, `assets/vendor/swiper-14.5.0/${file}`]),
];

const VERSIONED = /(assets\/vendor\/([\w.-]+?)-)\d+\.\d+\.\d+/g;
// "swiper" -> "14.5.0", by the name used under /assets/vendor/.
export const installedVersions = Object.fromEntries(vendorAssets.map(([source, destination]) => {
  const [, name] = /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(source);
  const { version } = JSON.parse(readFileSync(path.join(projectRoot, "node_modules", name, "package.json"), "utf8"));
  return [[...destination.matchAll(VERSIONED)][0][2], version];
}));
export const withInstalledVersions = (text, versions = installedVersions) => text.replace(VERSIONED, (found, head, name) => (versions[name] ? head + versions[name] : found));
