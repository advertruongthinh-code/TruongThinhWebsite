// The rows of a description as HTML in both languages (media-seo R7, news R3, projects R3). Pure module; the browser draws the same rows
// (src/site/masonry/description.mjs).
import { markedInner, plainText, sideMarksErrors } from "../../src/cms/inline-marks.ts";
import { descriptionRows } from "../../src/site/masonry/description.mjs";
import { escapeHtml, localized } from "./lib-pure.mjs";

const LOOKS = ["b", "i", "u"];
/** `attributes`: of every leaf that holds words. */
export function descriptionHtml(text, { attributes = "", tie = true } = {}) {
  const en = descriptionRows(text.en ?? "");
  return descriptionRows(text.vi).map(({ mark, className, words }, index) => {
    const pair = { vi: words, en: en[index]?.words ?? "" };
    const inner = [pair.vi, pair.en].some((side) => sideMarksErrors(side, LOOKS).length) ? null : markedInner(pair.vi, pair.en, {}, tie);
    const body = (own) => (inner === null ? localized("span", pair, own + attributes) : `<span${own}>${inner}</span>`);
    return mark ? `<span class="${className}"><span>${escapeHtml(mark)}</span>${body("")}</span>` : body(` class="${className}"`);
  }).join("");
}
/** What search engines get of a description: the words of its opening paragraph (media-seo R7). */
export const openingOf = (text) => plainText(text.split(/\n\s*\n/)[0]).replace(/^\t+/gm, "").trim();

const sides = (text, change) => ({ vi: change(text?.vi ?? ""), en: change(text?.en ?? "") });
/** A project or a News post whose name and description are plain words, for every place that lists or links it; `marked` has both as they are
 * stored, for the head of its own page. A name from before its marks were read may hold one that does not close: its page shows it as typed. */
export function plainPage(page) {
  if (page.marked) return page;
  const { title, description } = page;
  const broken = [title?.vi, title?.en].some((side) => sideMarksErrors(side, "name").length);
  return { ...page, title: sides(title, plainText), description: sides(description, openingOf),
    marked: { title: broken ? sides(title, (side) => side.replace(/[*_^[\\]/g, "\\$&")) : title, description } };
}
