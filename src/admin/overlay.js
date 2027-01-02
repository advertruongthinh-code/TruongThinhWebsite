// Overlay inside the preview iframe (cms-editor R3, CMS plan E13): select a block or a slot by click, outline hover and selection, show a
// media that has no variant yet by its original with the crop applied in CSS, and keep links from leaving the page.
// The parent loads this file into the iframe after each render; it talks to window.parent.TTPreview.
(() => {
  const parent = window.parent?.TTPreview;
  if (!parent) return;
  // On the page of the menu or the contact record only its own places count (preview-data.ts:MARKS); on another page the slots, and the photos and
  // logos that are records of their own.
  const KINDS = document.querySelector("[data-place]") ? ["data-place"] : ["data-slot", "data-part"];
  const NAMED = KINDS.map((kind) => `[${kind}]`).join();
  const LYING = ".hero-slide:not(.is-active, .tt-selected, :has(.tt-selected))"; // a hero photo that waits for its turn lies over the one that shows
  const PLACES = `[data-block-index], ${NAMED}`;
  const TEXT = "[data-slot]:not(img)";
  // The letters of a text that is still coming in are out of its box: a press in that box lands on what holds the text.
  const holds = ({ clientX: x, clientY: y }) => (node) => node.checkVisibility({ visibilityProperty: true }) && [...node.getClientRects()].some(({ left, right, top, bottom }) => left <= x && x < right && top <= y && y < bottom);
  // A slot may lie under the link of its card: then the one below the pointer counts.
  const blockOf = (event) => event.target.closest?.(PLACES)
    ?? (KINDS.includes("data-slot") ? [...event.target.querySelectorAll?.(TEXT) ?? []].find(holds(event)) : undefined)
    ?? document.elementsFromPoint(event.clientX, event.clientY).find((node) => node.matches(NAMED) && !node.matches(LYING));
  const idOf = ({ dataset }) => (dataset.blockIndex === undefined ? dataset.place ?? dataset.part ?? dataset.slot : Number(dataset.blockIndex));
  // The element of a text that can be typed on the page: blocks.mjs names those of a block, a slot of a standard page is named already.
  const textOf = (event) => event.target.closest?.("[data-text]") ?? [blockOf(event)].find((node) => node?.matches(TEXT));
  let hovered = null;

  // The menu that is open in the editor lies open over its page (cms-editor R7): at once, and not through the site, whose menu takes the focus and a
  // step of the browser's history. Who looks as a visitor can close it; back in edit mode it is there again. On any other page the site's own button
  // opens it, to look at.
  const menu = document.querySelector('#site-menu:has([data-place^="groups."])');
  let covered = []; // what lies under it is out of reach of Tab, as under the menu of the site
  const openMenu = () => {
    if (!menu || menu.open) return;
    menu.setAttribute("open", "");
    menu.classList.add("is-active", "tt-menu");
    document.body.classList.add("menu-open");
    covered = [...menu.parentElement.children].filter((node) => node !== menu && !node.inert);
    for (const node of covered) node.inert = true;
  };
  openMenu();
  menu?.addEventListener("wheel", (event) => { if (!event.ctrlKey) event.stopPropagation(); }); // the page under it has a scroll of its own

  const mark = (node, name, on) => node?.classList.toggle(name, on);
  document.addEventListener("pointerover", (event) => {
    if (!parent.editMode(window)) return;
    mark(hovered, "tt-hover", false);
    hovered = textOf(event) ?? blockOf(event);
    mark(hovered, "tt-hover", true);
  });
  // Capture phase: in edit mode a click selects and never navigates; in view mode only links that leave the page are stopped.
  // On the window: it comes before the listeners of the site on the document.
  window.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (event.target.closest?.("[data-detail-media-select], [data-detail-media-step]")) return stopTyping(); // another photo of the card
    const button = event.target.closest?.("[data-menu-open], [data-menu-close]");
    if (button && !(menu && parent.editMode(window))) {
      menu?.classList.remove("tt-menu");
      for (const node of covered.splice(0)) node.inert = false; // before the site gives the focus back
      return stopTyping();
    }
    if (parent.editMode(window)) {
      event.preventDefault();
      event.stopPropagation();
      if (typing && (!event.detail || typing.box.contains(event.target))) return; // no detail: Space in the text of a button presses it
      stopTyping();
      const block = blockOf(event);
      const text = textOf(event);
      const name = text?.dataset.text ?? text?.dataset.slot;
      // The words of a hero lie on its photo: a press on them is not about the photo.
      const words = text || [...event.target.childNodes].some(({ nodeType, data }) => nodeType === Node.TEXT_NODE && data.trim());
      const media = block && !words && mediaAt(block, event);
      parent.select(window, block ? idOf(block) : null, name, ...(media ? shownAs(block, media) : []));
      const stored = name && parent.text(window, name);
      if (stored) type(name, stored, event);
    } else if (link && !link.getAttribute("href").startsWith("#")) {
      event.preventDefault();
      event.stopImmediatePropagation(); // the site opens its own pages without a load of the browser
      parent.blocked(link.getAttribute("href"), window);
    }
  }, true);

  // ---------- Words typed on the page (cms-editor R5) ----------
  // The text is one box while it is being typed, as Thuộc tính shows it: with its marks, and all its paragraphs in the place of the first.
  // The nodes of the site come back (`settle`) when the page takes the next build over; until then what was typed stays.
  const SPLIT = "[data-motion-lines], [data-motion-words]";
  let typing = null; // { box, lines, changed }
  let left = null; // { box, back }: the box, also after the typing, and what puts the nodes of the site back
  const nodesOf = (name) => [...document.querySelectorAll(`[data-text="${name}"], [data-slot="${name}"]`)];
  function type(name, { value, lines, label }, { clientX, clientY }) {
    settle();
    // The site splits a title into its lines, and splits it again when its width changes: not while the words change.
    const split = nodesOf(name).some((node) => node.closest(SPLIT) ?? node.querySelector(SPLIT));
    if (split) window.TruongThinhDetail?.revertSplitText();
    const [first, ...others] = nodesOf(name);
    const own = [...first.childNodes];
    const box = Object.assign(document.createElement("span"), { className: "tt-typing", contentEditable: "plaintext-only", role: "textbox", ariaLabel: `Chữ trên trang: ${label}`, ariaMultiLine: String(lines), textContent: value });
    if (window.getComputedStyle(first).display !== "inline") box.style.display = "block";
    first.replaceChildren(box);
    for (const node of others) node.style.setProperty("display", "none", "important");
    left = { box, back() {
      first.replaceChildren(...own);
      for (const node of others) node.style.removeProperty("display");
      if (split) window.TruongThinhDetail?.rebuildSplitText();
    } };
    typing = { box, lines, changed: false };
    box.addEventListener("input", () => {
      typing.changed = true;
      const words = box.textContent.replace(/\n$/, ""); // the browser keeps one at the end for the caret
      parent.type(window, name, lines ? words : words.replace(/\s*\n\s*/g, " "));
    });
    box.addEventListener("blur", () => { if (parent.inUse()) stopTyping(); }); // not when the user goes to another program for a while
    for (const kind of ["pointerdown", "mousedown", "dragstart"]) box.addEventListener(kind, (event) => event.stopPropagation()); // a rail that is dragged
    box.focus({ preventScroll: true });
    const caret = document.caretPositionFromPoint(clientX, clientY);
    if (box.contains(caret?.offsetNode)) window.getSelection().collapse(caret.offsetNode, caret.offset);
    else window.getSelection().selectAllChildren(box), window.getSelection().collapseToEnd();
    parent.typing(window, box);
  }
  function stopTyping() {
    if (!typing) return;
    const { box, changed } = typing;
    typing = null;
    for (const name of ["contenteditable", "role", "aria-label", "aria-multiline"]) box.removeAttribute(name);
    if (!changed) settle();
    parent.typed(window, changed);
  }
  function settle() {
    left?.back();
    left = null;
  }
  window.addEventListener("keydown", (event) => {
    if (!typing?.box.contains(event.target)) return;
    event.stopPropagation(); // the page has keys of its own, as the arrows of a gallery
    if (event.isComposing || event.keyCode === 229) return; // the input method's
    if (parent.lookKey(event, typing.box)) event.preventDefault();
    else if (event.key === "Escape" || (event.key === "Enter" && !typing.lines)) {
      event.preventDefault();
      stopTyping();
    } else if (!((event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key))) toEditor(event); // an undo is the one of the text
  }, true);

  // The photos and the video of a block in reading order; a slot of a standard page is its photo. A carousel repeats its slides: a source
  // counts once.
  const MEDIA = "img:not([data-detail-background]), video";
  const mediaOf = (block) => (block.matches(MEDIA) ? [block] : [...block.querySelectorAll(MEDIA)]);
  // An Advertising card shows one of its photos at a time, whichever the visitor went to (preview-data.ts:renderCardPreview).
  let drawn = false; // whether it has gone to the selected one yet
  const inView = () => document.querySelector("[data-detail-view]")?.dataset.masonryActiveMediaId;
  const sourceOf = (block, node) => (block.dataset.mediaIds ? inView() : node.src);
  const sourcesOf = (block) => block.dataset.mediaIds?.split(" ") ?? [...new Set(mediaOf(block).map(({ src }) => src))];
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
      const place = node && [idOf(block), Math.max(0, sources.indexOf(sourceOf(block, node))), sources.length];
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
    const { node, place } = target;
    aim(null);
    library.drop(window, ...place, node.getBoundingClientRect(), event);
  });
  // Which photo of the block it is, of how many, and its frame on the page.
  const shownAs = (block, img) => {
    const sources = sourcesOf(block);
    const { x, y, width, height } = img.getBoundingClientRect();
    const hold = window.getComputedStyle(img).objectPosition.split(" ").map(parseFloat);
    return [sources.indexOf(sourceOf(block, img)), sources.length, { x, y, width, height, hold }];
  };
  // The menu and a contact link are on the page more than once: the first one that shows.
  const isDrawn = (node) => node.checkVisibility({ visibilityProperty: true });
  const nodeOf = (index) => {
    const nodes = [...document.querySelectorAll(typeof index === "string" ? KINDS.map((kind) => `[${kind}="${index}"]`).join() : `[data-block-index="${index}"]`)];
    return nodes.find(isDrawn) ?? nodes[0];
  };
  const inSight = (node) => {
    const { top, bottom, left, right } = node.getBoundingClientRect();
    return right > 0 && left < window.innerWidth && bottom > 0 && top < window.innerHeight;
  };
  // A carousel has a photo more than once: the one in sight, else the first.
  const photoOf = (block, nth) => {
    const same = mediaOf(block).filter((node) => sourceOf(block, node) === sourcesOf(block)[nth]);
    return same.find(inSight) ?? same[0];
  };
  const centre = (node) => {
    const { top, height } = node.getBoundingClientRect();
    const by = top + (height - window.innerHeight) / 2;
    const nav = menu && node.closest(".menu-nav");
    if (nav) nav.scrollTop += by;
    else window.TTOverlay.scrollTo(window.TruongThinhMotion.getLogicalScroll() + by);
  };

  // Focus inside the iframe must not take the editor's shortcuts away (cms-keymap R1): keys with Ctrl or Alt, F6, and a letter or a sign outside a
  // field go to its key table, and one that the table takes does nothing here.
  function toEditor(event) {
    const sign = event.key.length === 1 && !event.target.closest?.("input, select, textarea, [contenteditable]");
    if (!sign && !event.ctrlKey && !event.metaKey && !event.altKey && event.key !== "F6") return;
    if (!window.parent.document.dispatchEvent(new window.parent.KeyboardEvent("keydown", event))) event.preventDefault();
  }
  document.addEventListener("keydown", toEditor);

  // Selected block: outline it, and scroll it to the middle when the editor asks. Only this page scrolls: scrollIntoView goes on into the
  // editor around the frame, whose clipped boxes it moves too (the dock lost its tab row that way).
  window.TTOverlay = {
    // Through the site: its smooth scroll moves a wide page by transform. It starts a frame after the page, and says no until then.
    scrollTo(y) {
      if (!window.TruongThinhMotion?.setLogicalScroll(y)) window.requestAnimationFrame(() => window.TTOverlay.scrollTo(y));
    },
    // True: the page went there, or is there already.
    select(place, { scroll = false } = {}) {
      openMenu();
      for (const node of document.querySelectorAll(".tt-selected")) node.classList.remove("tt-selected");
      const block = nodeOf(place?.block);
      if (!block) return false;
      const id = block.dataset.mediaIds?.split(" ")[place.nth];
      if ((scroll || !drawn) && id && id !== inView()) document.querySelector(`[data-detail-media-select="${CSS.escape(id)}"]`)?.click(); // also when the page has loaded again: it starts at the cover
      drawn = true;
      const node = photoOf(block, place.nth) ?? document.querySelector(`[data-text="${place.field?.replace(/\.en$/, "")}"]`) ?? block;
      mark(node, "tt-selected", true);
      if (!scroll || !isDrawn(node)) return false;
      const { top, bottom } = node.getBoundingClientRect();
      if (top < 0 || bottom > window.innerHeight) centre(node);
      return true;
    },
    stopTyping,
    settle,
    // No build takes over what was typed: it stays, marked as wrong.
    refuse: () => mark(left?.box, "tt-wrong", !typing),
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

  // For the map of the page in the editor: how high a place is.
  // How far the page has gone up by now: its smooth scroll says where it is going, and gets there some frames later.
  const goneUp = () => {
    const main = document.querySelector("main");
    let top = 0;
    for (let node = main; node; node = node.offsetParent) top += node.offsetTop;
    return top - main.getBoundingClientRect().top;
  };
  Object.assign(window.TTOverlay, {
    goneUp,
    topOf(place) {
      const node = place.block === undefined ? null : nodeOf(place.block);
      return node?.checkVisibility() ? goneUp() + node.getBoundingClientRect().top : null; // also before it has come in
    },
  });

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
  // The scripts of a card page draw it once the catalog is there: only then it can go to a photo, or take a change over.
  const view = document.querySelector("[data-media-ids]")?.closest("[data-detail-view]");
  if (!view || inView()) return parent.ready(window);
  new MutationObserver((_, watch) => {
    watch.disconnect();
    parent.ready(window);
  }).observe(view, { attributeFilter: ["data-masonry-active-media-id"] });
})();
