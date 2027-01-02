import { sampleLine } from "../../site/masonry/ask-price.mjs";
import { renderDescription } from "../../site/masonry/description.mjs";

// What changed between two builds of one page, written into a live page without a reload (cms-viewports R2): text, and the attributes that
// the site's scripts only read when they need them. Anything else gives null: the scripts of the page have to run again.
type Change = { selector: string; from: Element; to: Element; name?: string };

const TEXT = new Set(["A", "B", "BR", "EM", "I", "SMALL", "SPAN", "STRONG", "SUB", "SUP"]);
const ATTRIBUTES = new Set(["alt", "aria-label", "height", "href", "sizes", "src", "srcset", "style", "title", "width"]);
const onlyText = (node: Element): boolean => [...node.querySelectorAll("*")].every(({ nodeName }) => TEXT.has(nodeName));
const squash = (text: string | null): string => (text ?? "").replace(/\s+/g, " ").trim();

// From the nearest ancestor with an id, a block, a slot or a hero photo: scripts add nodes to <body>, so a path from the root would miss, and the
// hero photos stand in another order on every load.
function selectorOf(node: Element): string {
  const steps: string[] = [];
  for (let at: Element | null = node; at; at = at.parentElement) {
    const { blockIndex, slot, slide } = (at as HTMLElement).dataset;
    const own = at.id ? `#${CSS.escape(at.id)}` : blockIndex ? `[data-block-index="${blockIndex}"]` : slot ? `[data-slot="${CSS.escape(slot)}"]` : slide ? `.hero-slide[data-slide="${slide}"]` : null;
    const same = own ? [] : [...(at.parentElement?.children ?? [])].filter((other) => other.localName === at!.localName);
    steps.unshift(own ?? at.localName + (same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ""));
    if (own) break;
  }
  return steps.join(" > ");
}

/** The changes from one build to the next, or null when the page has to load again. */
export function changesOf(before: Document, after: Document): Change[] | null {
  const changes: Change[] = [];
  const walk = (from: Element, to: Element): boolean => {
    if (from.isEqualNode(to)) return true;
    if (from.matches("[data-rows]") && to.matches("[data-rows]")) return changes.push({ selector: selectorOf(from), from, to }) > 0; // a description: a line that becomes an item is another element
    if (from.nodeName === "SCRIPT") return from.getAttribute("type") === "application/ld+json";
    const names = new Set([...from.getAttributeNames(), ...to.getAttributeNames()]);
    for (const name of names) {
      if (from.getAttribute(name) === to.getAttribute(name)) continue;
      if (!ATTRIBUTES.has(name) && !/^data-(vi|en)\b/.test(name)) return false; // data-vi, data-en: what the language switch of the site reads
      changes.push({ selector: selectorOf(from), from, to, name });
    }
    const [old, next] = [[...from.childNodes], [...to.childNodes]];
    const sameShape = old.length === next.length && old.every((node, index) => node.nodeName === next[index].nodeName);
    if (sameShape && old.every((node, index) => node.nodeType !== Node.TEXT_NODE || node.nodeValue === next[index].nodeValue)) {
      return [...from.children].every((child, index) => walk(child, to.children[index]));
    }
    if (!onlyText(from) || !onlyText(to)) return false;
    changes.push({ selector: selectorOf(from), from, to });
    return true;
  };
  // <head> shows nothing on the page.
  return before.body && after.body && walk(before.body, after.body) ? changes : null;
}

// The titles that the site splits into lines and words (src/site/detail.js). It puts its first copy of the text back when it splits again, as for
// another width, so it has to split the new one.
const SPLIT = "[data-motion-lines], [data-motion-words]";
type Site = Window & { TruongThinhDetail?: { revertSplitText: () => void; rebuildSplitText: () => void } };

/** Writes the changes into a live page. False: a script has made something else of one of the places, so the page has to load again. */
export function patch(page: Document, changes: readonly Change[]): boolean {
  const site = changes.some(({ from, name }) => !name && (from.closest(SPLIT) ?? from.querySelector(SPLIT))) ? (page.defaultView as Site | null)?.TruongThinhDetail : null;
  site?.revertSplitText();
  const done = write(page, changes);
  site?.rebuildSplitText();
  return done;
}
function write(page: Document, changes: readonly Change[]): boolean {
  const places = changes.map(({ selector, from, name }) => {
    const found = page.querySelectorAll(selector);
    const same = found.length === 1 && (name ? found[0].getAttribute(name) === from.getAttribute(name) : squash(found[0].textContent) === squash(from.textContent));
    return same ? found[0] : null;
  });
  if (places.includes(null)) return false;
  changes.forEach(({ to, name }, index) => {
    const place = places[index]!;
    if (!name) place.replaceChildren(...[...to.childNodes].map((node) => page.importNode(node, true)));
    else if (to.hasAttribute(name)) place.setAttribute(name, to.getAttribute(name)!);
    else place.removeAttribute(name);
  });
  return true;
}

/** An Advertising card as the scripts of its page have it. */
export type ShownCard = Record<"titleVi" | "titleEn" | "descriptionVi" | "descriptionEn", string> & { id: string; mediaItems: { id: string; titleVi?: string; titleEn?: string }[]; mediaDescriptions?: Record<string, unknown> };
/** The photo in view on the page of a card. */
export const photoInView = (page: Document) => page.querySelector<HTMLElement>("[data-detail-view]")?.dataset.masonryActiveMediaId;
/** `patch` for the page of a card, whose scripts draw it from the catalog: its new words go into the entry they have (`shown`; none yet: they take the
 * new one) and onto the page as they write them. Another photo loads the page again. */
export function patchCard(page: Document, changes: readonly Change[], locale: string, card: ShownCard, shown?: ShownCard): boolean {
  if (changes.some(({ from }) => from.localName === "img") || !patch(page, changes.filter(({ from }) => !from.matches("[data-ask-sample]")))) return false;
  if (!shown) return true;
  for (const key of ["titleVi", "titleEn", "descriptionVi", "descriptionEn"] as const) shown[key] = card[key];
  const id = photoInView(page);
  const at = shown.mediaItems.findIndex((item) => item.id === id);
  if (at < 0) return true;
  const [title, description] = locale === "en" ? ["titleEn", "descriptionEn"] as const : ["titleVi", "descriptionVi"] as const;
  if (!shown.mediaDescriptions?.[id!]) renderDescription(page.querySelector("[data-detail-description]")!, shown[description]);
  page.querySelector("[data-ask-sample]")!.textContent = sampleLine({ locale, title: shown.mediaItems[at][title] ?? shown[title], index: at + 1, total: shown.mediaItems.length });
  return true;
}
