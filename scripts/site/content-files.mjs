// File side of the content modules (cms R7): blocks.mjs, block-pages.mjs and hero-slides.mjs stay pure, the build reads
// files and checks images on disk through here.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { KINDS } from "./block-pages.mjs";
import { plainPage } from "./description.mjs";
import { readJsonSync, validateImage } from "./lib.mjs";
import { resolveVideoRungs } from "./media-src.mjs";
import { setTaxonomy } from "../../src/site/advertising-products/taxonomy.mjs";

// TT_CONTENT_DIR points the build at a projected snapshot (cms R6, Q8); empty (the workflow passes "") means the repo. `||`, not `??`.
export const contentDirOf = (siteRoot) => process.env.TT_CONTENT_DIR || path.join(siteRoot, "content");

// The clusters and products of the CMS (advertising-taxonomy R2); a snapshot from before its first change of them has no file.
// Here, as this runs before any module that builds its lists from them.
const taxonomyFile = process.env.TT_CONTENT_DIR && path.join(process.env.TT_CONTENT_DIR, "advertising-taxonomy.json");
if (taxonomyFile && existsSync(taxonomyFile)) setTaxonomy(readJsonSync(taxonomyFile));

// R2 videos get their rung files from variants.json right after loading (cms-plan part 2 K5).
export const loadBlockContent = (siteRoot) => resolveVideoRungs(Object.fromEntries(Object.keys(KINDS).map((kind) => {
  const file = path.join(contentDirOf(siteRoot), `${kind}.json`);
  return [kind, existsSync(file) ? readJsonSync(file).map(plainPage) : []];
})), loadVariants(siteRoot));

// Old slugs of renamed pages (cms Q3); the file exists only in a projected snapshot, so a repo build gets none.
export const readRedirects = (siteRoot) => {
  const file = path.join(contentDirOf(siteRoot), "redirects.json");
  return existsSync(file) ? readJsonSync(file) : [];
};

// For the build scripts: load data and the order script from the site source root.
export const readHeroSources = (siteRoot) => ({
  data: readJsonSync(path.join(contentDirOf(siteRoot), "hero-slides.json")),
  orderScript: readFileSync(path.join(siteRoot, "hero-order-inline.js"), "utf8"),
});

// The image check of the build: field rules plus the file under siteRoot and its real size.
// Manifests of the R2 images a projected snapshot uses (cms-plan part 2 K4): { "<key>": manifest }; a repo build has none.
export const loadVariants = (siteRoot) => {
  const file = path.join(contentDirOf(siteRoot), "variants.json");
  return existsSync(file) ? readJsonSync(file) : {};
};
// Media origin of the snapshot being built (CMS_MEDIA_ORIGIN, no trailing slash); "" for a repo build.
export const mediaOrigin = () => (process.env.CMS_MEDIA_ORIGIN ?? "").replace(/\/+$/, "");
// An R2 src on another origin than mediaOrigin() is an error.
export const fileImageCheck = (siteRoot) => {
  const options = { variants: loadVariants(siteRoot), mediaOrigin: mediaOrigin() };
  return (image, where) => validateImage(image, siteRoot, where, options);
};
