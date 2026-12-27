// Overlay inside the preview iframe (cms-editor R3, CMS plan E13): select a block or a slot by click, outline hover and selection, show a
// media that has no variant yet by its original with the crop applied in CSS, and keep links from leaving the page.
// The parent loads this file into the iframe after each render; it talks to window.parent.TTPreview.
(() => {
  const parent = window.parent?.TTPreview;
  if (!parent) return;
  // The slots around the marks of a shared record (preview-data.ts:MARKS) are of another record.
  const NAMED = document.querySelector("[data-place]") ? "[data-place]" : "[data-slot]";
  const PLACES = `[data-block-index], ${NAMED}`;
  // A slot may lie under the link of its card: then the one below the pointer counts.
  const blockOf = ({ target, clientX, clientY }) => target.closest?.(PLACES) ?? document.elementsFromPoint(clientX, clientY).find((node) => node.matches(NAMED));
  const idOf = ({ dataset }) => (dataset.blockIndex === undefined ? dataset.place ?? dataset.slot : Number(dataset.blockIndex));
  let hovered = null;

  const mark = (node, name, on) => node?.classList.toggle(name, on);
  document.addEventListener("pointerover", (event) => {
    if (!parent.editMode(window)) return;
    mark(hovered, "tt-hover", false);
    hovered = blockOf(event);
    mark(hovered, "tt-hover", true);
  });
  // Capture phase: in edit mode a click selects and never navigates; in view mode only links that leave the page are stopped.
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (parent.editMode(window)) {
      event.preventDefault();
      event.stopPropagation();
      const block = blockOf(event);
      // The words of a hero lie on its photo: a press on them is not about the photo.
      const words = [...event.target.childNodes].some(({ nodeType, data }) => nodeType === Node.TEXT_NODE && data.trim());
      const media = block && !words && mediaAt(block, event);
      parent.select(window, block ? idOf(block) : null, ...(media ? shownAs(block, media) : []));
    } else if (link && !link.getAttribute("href").startsWith("#")) {
      event.preventDefault();
      parent.blocked(link.getAttribute("href"), window);
    }
  }, true);

  // The photos and the video of a block in reading order; a slot of a standard page is its photo. A carousel repeats its slides: a source
  // counts once.
  const MEDIA = "img, video";
  const mediaOf = (block) => (block.matches(MEDIA) ? [block] : [...block.querySelectorAll(MEDIA)]);
  const sourcesOf = (block) => [...new Set(mediaOf(block).map(({ src }) => src))];
  const mediaAt = (block, { clientX, clientY }) => document.elementsFromPoint(clientX, clientY).find((node) => node.matches(MEDIA) && block.contains(node));

  // A photo dragged from the library (cms-editor-media R1): the photo under it is marked when it can take its place.
  const library = window.parent.TTDrop;
  let target = null; // { node, place }: what takes the photo now
  const aim = (next) => {
    mark(target?.node, "tt-drop", false);
    target = next;
    mark(target?.node, "tt-drop", true);
  };
  const hasFiles = ({ dataTransfer }) => dataTransfer?.types.includes("Files"); // a file dropped here would open in place of the page
  const over = (event) => {
    // The words of a card lie on its photo: the first place under the pointer that takes a photo counts.
    const under = parent.editMode(window) ? [blockOf(event), ...document.elementsFromPoint(event.clientX, event.clientY).filter((node) => node.matches("[data-slot]"))] : [];
    aim(under.map((block) => {
      const node = block && (block.dataset.slot === undefined ? mediaAt(block, event) : block);
      const sources = node ? sourcesOf(block) : [];
      const place = node && [idOf(block), Math.max(0, sources.indexOf(node.src)), sources.length];
      return place && library.takes(window, ...place) ? { node, place } : null;
    }).find(Boolean) ?? null);
    if (target || hasFiles(event)) event.preventDefault();
  };
  document.addEventListener("dragenter", over); // Chrome loses a drop that comes between entering a node and the next dragover
  document.addEventListener("dragover", over);
  document.addEventListener("dragleave", ({ relatedTarget }) => { if (!relatedTarget) aim(null); });
  document.addEventListener("drop", (event) => {
    if (target || hasFiles(event)) event.preventDefault();
    if (!target) return;
    const { place } = target;
    aim(null);
    library.drop(window, ...place);
  });
  // Which photo of the block it is, of how many, and its frame on the page.
  const shownAs = (block, img) => {
    const sources = sourcesOf(block);
    const { x, y, width, height } = img.getBoundingClientRect();
    const hold = window.getComputedStyle(img).objectPosition.split(" ").map(parseFloat);
    return [sources.indexOf(img.src), sources.length, { x, y, width, height, hold }];
  };
  // The menu and a contact link are on the page more than once: the first one that shows.
  const isDrawn = (node) => node.checkVisibility({ visibilityProperty: true });
  const nodeOf = (index) => {
    const nodes = [...document.querySelectorAll(typeof index === "string" ? NAMED.replace("]", `="${index}"]`) : `[data-block-index="${index}"]`)];
    return nodes.find(isDrawn) ?? nodes[0];
  };
  const inSight = (node) => {
    const { top, bottom, left, right } = node.getBoundingClientRect();
    return right > 0 && left < window.innerWidth && bottom > 0 && top < window.innerHeight;
  };
  // A carousel has a photo more than once: the one in sight, else the first.
  const photoOf = (block, nth) => {
    const same = mediaOf(block).filter(({ src }) => src === sourcesOf(block)[nth]);
    return same.find(inSight) ?? same[0];
  };
  const centre = (node) => {
    const { top, height } = node.getBoundingClientRect();
    window.TTOverlay.scrollTo(window.TruongThinhMotion.getLogicalScroll() + top + (height - window.innerHeight) / 2);
  };

  // Focus inside the iframe must not take the editor's shortcuts away (cms-keymap R1): keys with Ctrl or Alt, and F6, go to its key table, and
  // one that the table takes does nothing here.
  document.addEventListener("keydown", (event) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key !== "F6") return;
    if (!window.parent.document.dispatchEvent(new window.parent.KeyboardEvent("keydown", event))) event.preventDefault();
  });

  // Selected block: outline it, and scroll it to the middle when the editor asks. Only this page scrolls: scrollIntoView goes on into the
  // editor around the frame, whose clipped boxes it moves too (the dock lost its tab row that way).
  window.TTOverlay = {
    // Through the site: its smooth scroll moves a wide page by transform. It starts a frame after the page, and says no until then.
    scrollTo(y) {
      if (!window.TruongThinhMotion.setLogicalScroll(y)) window.requestAnimationFrame(() => window.TTOverlay.scrollTo(y));
    },
    // True: the page went there, or is there already.
    select(place, { scroll = false } = {}) {
      for (const node of document.querySelectorAll(".tt-selected")) node.classList.remove("tt-selected");
      const block = nodeOf(place?.block);
      if (!block) return false;
      const node = photoOf(block, place.nth) ?? block;
      mark(node, "tt-selected", true);
      if (!scroll || !isDrawn(node)) return false;
      const { top, bottom } = node.getBoundingClientRect();
      if (top < 0 || bottom > window.innerHeight) centre(node);
      return true;
    },
    // Tells the editor about a photo as a click on it does. One that is out of sight comes to the middle first.
    photo(index, nth) {
      const block = nodeOf(index);
      const img = photoOf(block, nth);
      if (!img) return;
      const tell = () => parent.photo(window, index, ...shownAs(block, img));
      if (inSight(img)) return tell();
      centre(img);
      window.requestAnimationFrame(tell);
    },
  };

  // media-file shows the original; the crop rides in the URL fragment as "#crop=x,y,w,h" and is applied with object-view-box.
  const crop = (img) => {
    const [x, y, w, h] = (/#crop=([\d,]+)/.exec(img.src)?.[1] ?? "").split(",").map(Number);
    if (!(w > 0 && img.naturalWidth)) return img.style.removeProperty("object-view-box"); // the same element may show another photo later
    img.style.objectViewBox = `inset(${y}px ${img.naturalWidth - x - w}px ${img.naturalHeight - y - h}px ${x}px)`;
    img.closest("picture, figure, div")?.classList.add("tt-original");
  };
  for (const img of document.images) if (img.complete) crop(img);
  // Capture: load does not bubble. The scripts of a card page add photos, and change them, at any time.
  document.addEventListener("load", ({ target }) => { if (target instanceof HTMLImageElement) crop(target); }, true);
  parent.ready(window);
})();
