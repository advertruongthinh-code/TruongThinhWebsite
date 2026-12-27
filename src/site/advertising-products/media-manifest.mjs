// Advertising cards from the content files (cms-plan part 2 K6): advertising-cards.json holds the card records, and
// advertising-merged.json maps a merged card id to its cover card id (old p/<id> URLs redirect there). Build-only: the
// browser loads the generated artifact, never this file.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { contentDirOf, loadVariants } from "../../../scripts/site/content-files.mjs";
import { resolveVideoRungs, variantImageErrors, variantKeyOf } from "../../../scripts/site/media-src.mjs";

const siteRoot = fileURLToPath(new URL("../", import.meta.url));
const contentDir = contentDirOf(siteRoot);
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const deepFreeze = (value) => {
  if (value && typeof value === "object") Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
};

// A content dir without the file (a test fixture of other content) keeps the repo's; a snapshot always writes the cards file.
// Merged ids are frozen history, not edited in the CMS, so a snapshot has no merged file and keeps the repo's list.
const contentFile = (name) => (existsSync(path.join(contentDir, name)) ? path.join(contentDir, name) : path.join(siteRoot, "content", name));
const variants = loadVariants(siteRoot);
// A video of the CMS carries hlsSrc only: its files come from variants.json (K5).
const cards = resolveVideoRungs(readJson(contentFile("advertising-cards.json")), variants);
// Test products for the owner to try photo and video cards on (owner 2026-12-24): only a build with TT_TEST_CARDS=1 has them, which only the
// staging deploy sets. They follow the real cards of their category.
if (process.env.TT_TEST_CARDS === "1") {
  if (process.env.TARGET === "production") throw new Error("TT_TEST_CARDS must not reach the live site");
  for (const card of readJson(fileURLToPath(new URL("../../../tests/site/fixtures/staging-cards/cards.json", import.meta.url)))) {
    cards.push({ ...card, sourceOrder: cards.filter(({ category }) => category === card.category).length });
  }
}
export const ADVERTISING_MEDIA_MANIFEST = deepFreeze(cards);
// A cover card in the CMS trash takes its old URLs along: they fall to the static 404 like its own page.
export const MERGED_CARD_REDIRECTS = deepFreeze(Object.fromEntries(Object.entries(readJson(contentFile("advertising-merged.json"))).filter(([, coverId]) => cards.some(({ id }) => id === coverId))));

// A card photo on the media origin is checked against its variants.json manifest (K4).
const mediaOrigin = (process.env.CMS_MEDIA_ORIGIN ?? "").replace(/\/+$/, "");
const r2Errors = ADVERTISING_MEDIA_MANIFEST.flatMap((card) => card.mediaItems
  .filter((item) => item.kind !== "video" && variantKeyOf(item.src))
  .flatMap((item) => variantImageErrors(item, `advertising-cards.json ${card.id} media ${item.id}`, { variants, mediaOrigin })));
if (r2Errors.length) throw new Error(r2Errors.join("\n"));
