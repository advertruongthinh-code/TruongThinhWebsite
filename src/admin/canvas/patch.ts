// What changed between two builds of one page, written into a live page without a reload (cms-viewports R2): text, and the attributes that
// the site's scripts only read when they need them. Anything else gives null: the scripts of the page have to run again.
type Change = { selector: string; from: Element; to: Element; name?: string };

const TEXT = new Set(["A", "B", "BR", "EM", "I", "SMALL", "SPAN", "STRONG", "SUB", "SUP"]);
const ATTRIBUTES = new Set(["alt", "aria-label", "height", "href", "sizes", "src", "srcset", "style", "title", "width"]);
const onlyText = (node: Element): boolean => [...node.querySelectorAll("*")].every(({ nodeName }) => TEXT.has(nodeName));
const squash = (text: string | null): string => (text ?? "").replace(/\s+/g, " ").trim();

// From the nearest ancestor with an id, a block or a slot: scripts add nodes to <body>, so a path from the root would miss.
function selectorOf(node: Element): string {
  const steps: string[] = [];
  for (let at: Element | null = node; at; at = at.parentElement) {
    const { blockIndex, slot } = (at as HTMLElement).dataset;
    const own = at.id ? `#${CSS.escape(at.id)}` : blockIndex ? `[data-block-index="${blockIndex}"]` : slot ? `[data-slot="${CSS.escape(slot)}"]` : null;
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
