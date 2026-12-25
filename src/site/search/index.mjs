// On-page search of the advertising pages (advertising-search R6 to R10), by text and by one image. Look and places: search-bar R1 to R5.
// detail.js mounts it after the grid.
import artifact from "/advertising-products/catalog-artifact.mjs";
import css from "./search.css";
import { COPY, createBar, icon } from "./bar.mjs";
import { createClient } from "./client.mjs";
import { mountDock } from "./dock.mjs";
import { DUR, EASE } from "../masonry/motion-tokens.mjs";
import { hashOf, prepareImage } from "./images.mjs";
import cfg from "../../search/score-config.json" with { type: "json" };
import * as session from "./session.mjs";

const TOP_CHIPS = 6;
const reduced = () => window.TruongThinhEnv?.reducedMotion.matches;
// Tips and notices change like the grid's images appear: --dur-fade, --ease-expo-out (search-bar R3, R5).
const TEXT_SLIDE = { duration: DUR.fade, easing: EASE.expoOut };
// Text that slides in from below while the old text slides up (search-bar R3): tips and notices share it.
const slideText = (node, text, { animate = !reduced() } = {}) => {
  const old = node.lastElementChild;
  if (old?.textContent === text) return;
  const next = Object.assign(document.createElement("span"), { textContent: text });
  node.append(next);
  if (!animate || !old) return old?.remove();
  next.animate([{ transform: "translateY(60%)", opacity: 0 }, { transform: "none", opacity: 1 }], TEXT_SLIDE);
  old.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-60%)", opacity: 0 }], { ...TEXT_SLIDE, fill: "forwards" }).finished
    .then(() => old.remove(), () => old.remove());
};

export function mount(container, { signal, softNavigation = false } = {}) {
  const grid = window.TruongThinhMasonry;
  const slot = container.querySelector("[data-search-dock]");
  const topSlot = container.querySelector("[data-search-dock-top]");
  if (!grid || !slot || signal?.aborted) return;
  if (!document.querySelector("style[data-search-style]")) {
    document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
    document.head.lastChild.dataset.searchStyle = "";
  }
  const locale = globalThis.TruongThinhEnv.locale();
  const copy = COPY[locale];
  const { bar, form, input, clearText, liveNode, imageButton, thumb, replaceButton, removeButton, chips, hint, note: noteNode } = createBar(copy);
  // Outside the bar, so the bar has one input.
  const fileInput = Object.assign(document.createElement("input"), { type: "file", accept: "image/*", hidden: true });
  fileInput.dataset.searchFile = "";
  const host = Object.assign(document.createElement("div"), { className: "search-host" });
  host.append(bar, fileInput);
  document.body.append(host);

  const announce = (text) => { liveNode.textContent = text; };
  // Notices take the input's place for 4 seconds (search-bar R3); slow and error notes stay, with "Try again", until the visitor acts.
  let noteTimer;
  let noteTurn = 0; // a note shown during the fade-out of the last one stays: the late fade end must not hide it
  const notice = (text, action) => {
    clearTimeout(noteTimer);
    const turn = ++noteTurn;
    if (!text) {
      if (noteNode.hidden) return;
      const done = () => { if (turn !== noteTurn) return; noteNode.hidden = true; noteNode.replaceChildren(); bar.classList.remove("has-note", "has-wide-note"); syncHint(); };
      if (reduced()) return done();
      noteNode.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-60%)", opacity: 0 }], TEXT_SLIDE)
        .finished.then(done, done);
      return;
    }
    announce(text);
    noteNode.replaceChildren(Object.assign(document.createElement("span"), { textContent: text }));
    if (action) {
      // Retry is an icon, so the notice keeps room beside it in the phone field (search-bar R3, owner 2026-11-23); a text action
      // ("Search all", R8) takes the whole row instead.
      const button = action.text
        ? Object.assign(document.createElement("button"), { type: "button", className: "search-bar__action", textContent: action.label })
        : Object.assign(document.createElement("button"), { type: "button", className: "search-bar__tool", title: action.label, innerHTML: icon("retry") });
      if (!action.text) button.setAttribute("aria-label", action.label);
      button.addEventListener("click", () => { notice(""); action.onClick(); });
      noteNode.append(button);
    }
    noteNode.hidden = false;
    bar.classList.add("has-note");
    bar.classList.toggle("has-wide-note", Boolean(action?.text));
    if (!reduced()) noteNode.animate([{ transform: "translateY(60%)", opacity: 0 }, { transform: "none", opacity: 1 }], TEXT_SLIDE);
    if (!action) noteTimer = setTimeout(() => notice(""), 4000);
  };
  const client = createClient({ grid, artifact, locale, copy, announce, notice, session, signal });
  let image = null; // { base64, hash, url }
  const query = () => ({ text: input.value, images: image ? [image.base64] : [] });

  // Tips rotate while the input is empty, unfocused and not hovered; an image shows its own fixed hint (search-bar R3).
  let tip = 0;
  let hovered = false;
  const syncHint = () => slideText(hint, image ? copy.imageHint : copy.tips[tip], { animate: false });
  bar.addEventListener("pointerenter", () => { hovered = true; }, { signal });
  bar.addEventListener("pointerleave", () => { hovered = false; }, { signal });
  const tipTimer = setInterval(() => {
    if (reduced() || image || hovered || input.value || document.activeElement === input || !noteNode.hidden || document.hidden) return;
    tip = (tip + 1) % copy.tips.length;
    slideText(hint, copy.tips[tip]);
  }, 3000);

  // Suggestions to tap while the field is in use and empty (owner 2026-12-25): a visitor who does not know what to type starts here.
  const suggest = Object.assign(document.createElement("div"), { className: "search-bar__suggest", hidden: true });
  suggest.setAttribute("role", "group");
  suggest.setAttribute("aria-label", copy.suggest);
  suggest.append(Object.assign(document.createElement("p"), { textContent: copy.suggest }), ...copy.suggestions.map((text) => {
    const button = Object.assign(document.createElement("button"), { type: "button", innerHTML: icon("search") });
    button.append(text);
    button.addEventListener("click", () => {
      input.value = text;
      suggest.hidden = true;
      form.requestSubmit();
    });
    return button;
  }));
  bar.querySelector(".search-bar__shell").append(suggest);
  const syncSuggest = () => { suggest.hidden = document.activeElement !== input || Boolean(input.value || image); };
  input.addEventListener("focus", syncSuggest, { signal });
  input.addEventListener("input", syncSuggest, { signal });
  // Pressing a suggestion keeps the field focused, else the panel would close under the finger; Tab into the panel keeps it open.
  suggest.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
  for (const node of [input, suggest]) node.addEventListener("focusout", ({ relatedTarget }) => {
    if (relatedTarget !== input && !suggest.contains(relatedTarget)) suggest.hidden = true;
  }, { signal });
  suggest.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    input.focus();
    suggest.hidden = true;
  }, { signal });

  const renderImage = () => {
    thumb.hidden = !image;
    imageButton.hidden = Boolean(image);
    if (image) thumb.querySelector("img").src = image.url;
    syncHint();
    suggest.hidden ||= Boolean(image);
  };
  const dropImage = () => {
    if (image) URL.revokeObjectURL(image.url);
    image = null;
  };
  let reSearch;
  const leave = (tellGrid) => {
    clearTimeout(reSearch);
    if (tellGrid) grid.clearResults();
    client.reset();
    input.value = "";
    dropImage();
    renderImage();
    syncChips();
  };
  const removeImage = () => {
    dropImage();
    renderImage();
    imageButton.focus();
    if (!client.active) return;
    clearTimeout(reSearch);
    reSearch = setTimeout(() => (input.value.trim() ? client.submit(query()) : leave(true)), cfg.timing.reSearchMs);
  };
  // One image per search: the first usable file replaces the one in the bar (advertising-search R8).
  async function addFiles(list) {
    const files = [...list];
    if (!files.length) return;
    client.cancel(); // adding an image while a search runs drops that request (R6)
    let problem = null;
    for (const file of files) {
      const prepared = await prepareImage(file);
      if (signal?.aborted) return;
      if (prepared.error) {
        problem ??= prepared.error;
        continue;
      }
      dropImage();
      image = { ...prepared, url: URL.createObjectURL(prepared.blob) };
      problem = null;
      break;
    }
    renderImage();
    if (problem) notice(copy[problem]);
  }
  imageButton.addEventListener("click", () => fileInput.click(), { signal });
  replaceButton.addEventListener("click", () => fileInput.click(), { signal });
  removeButton.addEventListener("click", removeImage, { signal });
  fileInput.addEventListener("change", () => {
    addFiles(fileInput.files);
    fileInput.value = "";
  }, { signal });
  document.addEventListener("paste", (event) => {
    // Office copies carry text and a picture of it: text wins, so a paste into the input stays text.
    if (event.clipboardData?.files.length && !event.clipboardData.types.includes("text/plain")) {
      event.preventDefault();
      addFiles(event.clipboardData.files);
    }
  }, { signal });

  // Floating chip row (search-bar R2): the products with results, mirrored from the page's chips, which own the filter and its counts.
  // Most cards first (owner 2026-11-23). When the row overflows, a chevron stays pinned at its right end and opens every product in a
  // panel joined to the top of the bar, one frame that grows up and shrinks back with the bar's morph (owner 2026-11-23).
  const shell = bar.querySelector(".search-bar__shell");
  const railRoot = container.querySelector("[data-masonry-filter]")?.closest(".detail-index-hero, section") ?? container;
  const allFilter = () => container.querySelector('[data-masonry-filter="all"]');
  const countOf = (product) => Number.parseInt(product.querySelector("sup")?.textContent ?? "", 10) || 0;
  // Closed, the panel stays in the layout at no height so it can morph; inert keeps it out of Tab and screen readers.
  const panel = Object.assign(document.createElement("div"), { className: "search-bar__all", id: "search-bar-all", inert: true });
  panel.setAttribute("role", "group");
  panel.setAttribute("aria-label", copy.chips);
  // The fold is the panel's one grid row (0fr closed, 1fr open); the list inside it scrolls and keeps its padding.
  const fold = Object.assign(document.createElement("div"), { className: "search-bar__fold" });
  const list = Object.assign(document.createElement("div"), { className: "search-bar__list" });
  // The panel opens on the products with most cards; one button brings in the rest (owner 2026-12-25: 16 names filled half a phone).
  const rest = Object.assign(document.createElement("button"), { type: "button", className: "search-bar__rest" });
  rest.addEventListener("click", () => {
    const next = list.querySelector(".search-bar__chip[hidden]");
    showRest(true);
    next?.focus({ preventScroll: true });
  });
  const showRest = (all) => {
    const over = [...list.querySelectorAll(".search-bar__chip")].slice(TOP_CHIPS);
    // One name left over takes the button's own place.
    const folded = !all && over.length > 1;
    over.forEach((chip) => { chip.hidden = folded; });
    rest.hidden = !folded;
    rest.replaceChildren(Object.assign(document.createElement("b"), { textContent: copy.rest[0] }), Object.assign(document.createElement("sup"), { textContent: copy.rest[1](over.length) }));
    panelFade();
  };
  fold.append(list);
  panel.append(fold);
  shell.append(panel);
  const more = Object.assign(document.createElement("button"), { type: "button", className: "search-bar__chip search-bar__more", hidden: true, innerHTML: icon("chevron") });
  more.setAttribute("aria-controls", panel.id);
  let total = 0;
  const isOpen = () => panel.hasAttribute("data-open");
  // Every chip glides between its place in the one-line row and its place in the panel, in the frame's 0.4s ease, and back the
  // same way on close (owner 2026-11-29: "mỗi chip trượt từ chỗ của nó ở hàng 1 dòng tới chỗ mới trong bảng"), so the switch from
  // one line to many never shows as a jump. Chips cut off at the row's faded edge or hidden past it come in from that edge and
  // fade with it. The frame's height is not linear in time (its first line is a minimum), so each frame places the chips from
  // the list's actual position. Reduced motion: no glide.
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  // CSS `ease` (--search-ease), solved for x.
  const ease = (x) => {
    const bez = (t, a, b) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (bez(mid, 0.25, 0.25) < x) lo = mid;
      else hi = mid;
    }
    return bez((lo + hi) / 2, 0.1, 1);
  };
  let glide = 0;
  // Where a chip of the row is: its box (past the row's ends too, so hidden chips slide in from the edge in order), and how much
  // of it the row's edge fade lets through.
  const rowPlaces = () => {
    const row = chips.querySelector(".search-bar__chiprow");
    if (!row) return [];
    const box = row.getBoundingClientRect();
    const fadeFrom = box.left + box.width * 0.85;
    return [...row.children].map((chip) => {
      const at = chip.getBoundingClientRect();
      const x = at.left;
      const centre = x + at.width / 2;
      const alpha = !row.hasAttribute("data-more") || centre <= fadeFrom ? (at.right < box.left ? 0 : 1)
        : Math.max(0, (box.right - centre) / (box.right - fadeFrom));
      return { x, y: at.top, alpha };
    });
  };
  const glideChips = (open) => {
    cancelAnimationFrame(glide);
    const items = [...list.querySelectorAll(".search-bar__chip")];
    const running = items.some((chip) => chip.style.transform);
    if (reduceMotion.matches || !items.length) {
      for (const chip of items) chip.style.transform = chip.style.opacity = "";
      return;
    }
    const seen = items.map((chip) => chip.getBoundingClientRect());
    const fromOpacity = items.map((chip) => (chip.style.opacity === "" ? 1 : Number(chip.style.opacity)));
    for (const chip of items) chip.style.transform = chip.style.opacity = "";
    const listBox = list.getBoundingClientRect();
    // Each chip's place inside the list, which keeps its layout whether the panel is open or not.
    const inList = items.map((chip) => {
      const at = chip.getBoundingClientRect();
      return { x: at.left - listBox.left, y: at.top - listBox.top };
    });
    // The open panel: the list's bottom sits on the panel's, which stays joined to the input row.
    const panelBox = panel.getBoundingClientRect();
    const foldMin = parseFloat(getComputedStyle(fold).minHeight) || 0;
    const openTop = panelBox.bottom - (parseFloat(getComputedStyle(panel).borderBottomWidth) || 0) - Math.max(list.offsetHeight, foldMin);
    const inPanel = inList.map((place) => ({ x: listBox.left + place.x, y: openTop + place.y, alpha: 1 }));
    // Where the list's top ends: open, as above; closed, the fold's one line over the row.
    const endTop = open ? openTop : openTop + Math.max(list.offsetHeight, foldMin) - foldMin;
    const inRow = rowPlaces();
    const from = items.map((chip, i) => (running || !open
      ? { x: seen[i].left, y: seen[i].top, alpha: running ? fromOpacity[i] : 1 }
      : inRow[i] ?? inPanel[i]));
    // Closing, the row may still scroll (a pick far right is brought into view) or be rebuilt: its places are read every frame.
    const targets = () => (open ? inPanel : rowPlaces());
    let to = items.map((chip, i) => (open ? inPanel[i] : inRow[i] ?? { ...from[i], alpha: 0 }));
    // The chips follow the frame's own transition clock, so they stay in step with it (and with a slowed timeline in QA).
    const morph = panel.getAnimations().find((animation) => animation.transitionProperty === "grid-template-rows");
    const step = () => {
      const time = morph?.currentTime;
      const p = morph && morph.playState !== "finished" && time != null ? Math.min(1, Math.max(0, time / morph.effect.getTiming().duration)) : 1;
      const e = ease(p);
      if (!open) {
        const now = targets();
        to = to.map((place, i) => now[i] ?? place);
      }
      const box = list.getBoundingClientRect();
      // Up and down the chips follow how far the frame has really moved (its first line is a minimum height, so it lags the
      // curve at first): the first line rides with the frame's top and no chip runs ahead of it.
      const g = Math.abs(endTop - listBox.top) < 1 ? e : Math.min(1, Math.max(0, (box.top - listBox.top) / (endTop - listBox.top)));
      items.forEach((chip, i) => {
        if (p === 1) return void (chip.style.transform = chip.style.opacity = "");
        const x = from[i].x + (to[i].x - from[i].x) * e - box.left - inList[i].x;
        const y = from[i].y + (to[i].y - from[i].y) * g - box.top - inList[i].y;
        chip.style.transform = `translate(${x}px, ${y}px)`;
        chip.style.opacity = String(from[i].alpha + (to[i].alpha - from[i].alpha) * e);
      });
      if (p < 1) glide = requestAnimationFrame(step);
    };
    step();
    glide = requestAnimationFrame(step);
  };
  let pending = null;
  const fillList = () => {
    if (pending) list.replaceChildren(...pending.map(chipFor), rest);
    pending = null;
  };
  const setPanel = (open) => {
    const turning = open !== isOpen();
    if (turning && open) {
      fillList();
      showRest(false);
    }
    panel.toggleAttribute("data-open", open);
    if (turning) glideChips(open);
    panel.inert = !open;
    // The panel covers the row: its chips leave Tab and screen readers while it is open.
    const row = chips.querySelector(".search-bar__chiprow");
    if (row) row.inert = open;
    more.setAttribute("aria-expanded", String(open));
    more.title = open ? copy.showLess : copy.showAll(total);
    more.setAttribute("aria-label", more.title);
    if (open) panelFade();
  };
  setPanel(false);
  more.addEventListener("click", () => setPanel(!isOpen()), { signal });
  // Esc closes the panel from the panel or from its button.
  for (const node of [panel, more]) node.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !isOpen()) return;
    event.stopPropagation();
    setPanel(false);
    more.focus();
  }, { signal });
  const panelFade = () => list.toggleAttribute("data-more", list.scrollTop + list.clientHeight < list.scrollHeight - 1);
  list.addEventListener("scroll", panelFade, { passive: true, signal });
  document.addEventListener("pointerdown", (event) => isOpen() && !shell.contains(event.target) && setPanel(false), { signal });
  const chipFor = (product) => {
    const button = Object.assign(document.createElement("button"), { type: "button", className: "search-bar__chip" });
    const pressed = product.getAttribute("aria-current") === "true";
    button.setAttribute("aria-pressed", String(pressed));
    button.append(Object.assign(document.createElement("b"), { textContent: product.querySelector("span")?.textContent ?? product.textContent }),
      Object.assign(document.createElement("sup"), { textContent: product.querySelector("sup")?.textContent ?? "" }));
    // Again on the chip in use: back to all results, the query stays.
    button.addEventListener("click", () => {
      // A pick from the panel by keyboard keeps focus on the bar: the panel turns inert and its chips are rebuilt.
      if (panel.contains(document.activeElement)) more.focus();
      setPanel(false);
      (pressed ? allFilter() : product)?.click();
    });
    return button;
  };
  // A mouse cannot swipe: dragging the row or turning the wheel over it scrolls the chips sideways (owner 2026-11-23). Touch keeps the
  // native swipe. A drag does not count as a click on the chip under the pointer.
  const chipRow = () => chips.querySelector(".search-bar__chiprow");
  let drag = null;
  let swallowClick = false;
  chips.addEventListener("pointerdown", (event) => {
    const row = chipRow();
    if (event.pointerType !== "mouse" || event.button !== 0 || !row?.contains(event.target)) return;
    drag = { x: event.clientX, left: row.scrollLeft, moved: false };
  }, { signal });
  window.addEventListener("pointermove", (event) => {
    if (!drag) return;
    const row = chipRow();
    if (!row || !(event.buttons & 1)) { drag = null; return; }
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 4) drag.moved = true;
    if (drag.moved) row.scrollLeft = drag.left - dx;
  }, { signal });
  window.addEventListener("pointerup", () => {
    // The click after a drag lands on the chip under the pointer (or nowhere when released outside): skip it, then forget it.
    if (drag?.moved) { swallowClick = true; setTimeout(() => { swallowClick = false; }); }
    drag = null;
  }, { signal });
  window.addEventListener("pointercancel", () => { drag = null; }, { signal });
  chips.addEventListener("click", (event) => {
    if (!swallowClick) return;
    swallowClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true, signal });
  chips.addEventListener("wheel", (event) => {
    const row = chipRow();
    if (event.ctrlKey || !event.cancelable || !row || row.scrollWidth <= row.clientWidth + 1) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    const end = row.scrollWidth - row.clientWidth - 1;
    // At either end the wheel goes back to the page.
    if ((delta < 0 && row.scrollLeft <= 0) || (delta > 0 && row.scrollLeft >= end)) return;
    event.preventDefault();
    event.stopPropagation();
    row.scrollLeft += delta;
  }, { passive: false, signal });
  const rowObserver = new ResizeObserver(([entry]) => {
    const row = entry.target;
    more.hidden = true;
    more.hidden = row.scrollWidth <= row.clientWidth + 1;
    // No button, no way to close: a panel left open when the row stops overflowing closes with it.
    if (more.hidden && isOpen()) setPanel(false);
    // The chip in use stays in sight, clear of the pinned button (a pick from the panel may sit far right).
    const pressed = row.querySelector("[aria-pressed=true]");
    if (pressed) {
      const box = row.getBoundingClientRect();
      const chip = pressed.getBoundingClientRect();
      if (chip.left < box.left || chip.right > box.right) row.scrollLeft += chip.left - box.left - 8;
    }
    row.toggleAttribute("data-more", row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
  });
  signal?.addEventListener("abort", () => rowObserver.disconnect(), { once: true });
  let chipsQueued = false;
  // The group picked on the hero sets which products the row offers; picking one of them keeps the whole row (owner 2026-11-23), so
  // while searching the scope is read only while no product is picked. A search started on a product keeps its group's row (R8).
  let scope = container;
  function syncChips() {
    chipsQueued = false;
    if (!client.active || !container.querySelector("[data-masonry-product][aria-current=\"true\"]")) {
      const cluster = [...container.querySelectorAll("[data-masonry-filter][aria-current=\"true\"]")].find((node) => node.dataset.masonryFilter !== "all");
      scope = (cluster && container.querySelector(`[data-masonry-chips="${cluster.dataset.masonryFilter}"]`)) || container;
    }
    // Only while the grid shows results: a query that found nothing left the row with the whole catalogue's counts.
    const products = client.inResults ? [...scope.querySelectorAll("[data-masonry-product]")].filter((node) => !node.hasAttribute("data-search-empty")) : [];
    products.sort((a, b) => countOf(b) - countOf(a)); // stable: equal counts keep the rail order
    const row = Object.assign(document.createElement("div"), { className: "search-bar__chiprow" });
    row.append(...products.map(chipFor));
    // Closed or closing, the panel keeps its chips so they fade out with the frame; it gets the new ones as it opens.
    pending = products;
    if (isOpen()) {
      fillList();
      showRest(false);
    }
    total = products.length;
    const scrollLeft = chips.querySelector(".search-bar__chiprow")?.scrollLeft ?? 0;
    // Re-inserting the button drops its focus: a keyboard pick from the panel keeps focus on it.
    const focused = document.activeElement === more;
    chips.replaceChildren(row, more);
    if (focused) more.focus({ preventScroll: true });
    setPanel(isOpen() && total > 0);
    row.scrollLeft = scrollLeft;
    const fade = () => row.toggleAttribute("data-more", row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    row.addEventListener("scroll", fade, { passive: true });
    // The row's width follows the bar (the results morph, resize): the button shows while any chip is cut off.
    rowObserver.disconnect();
    rowObserver.observe(row);
    bar.toggleAttribute("data-results", products.length > 0);
    syncOffset();
  }
  const queueChips = () => {
    if (chipsQueued) return;
    chipsQueued = true;
    requestAnimationFrame(syncChips);
  };
  // The bar docks inside this same hero: its own chips and tips must not count, or every rebuild asks for the next one, each frame.
  const railObserver = new MutationObserver((records) => records.some(({ target }) => !bar.contains(target)) && queueChips());
  railObserver.observe(railRoot, { subtree: true, attributes: true, attributeFilter: ["aria-current", "data-search-empty", "hidden"], characterData: true, childList: true });

  // Dropping files anywhere on the page: a full-screen layer says where they go.
  const overlay = Object.assign(document.createElement("div"), { className: "search-drop", hidden: true });
  overlay.append(copy.drop, Object.assign(document.createElement("small"), { textContent: copy.dropNote }));
  document.body.append(overlay);
  let depth = 0;
  const hasFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes("Files");
  document.addEventListener("dragenter", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth++;
    overlay.hidden = false;
  }, { signal });
  document.addEventListener("dragover", (event) => hasFiles(event) && event.preventDefault(), { signal });
  document.addEventListener("dragleave", (event) => {
    if (!hasFiles(event)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) overlay.hidden = true;
  }, { signal });
  document.addEventListener("drop", (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    depth = 0;
    overlay.hidden = true;
    addFiles(event.dataTransfer.files);
  }, { signal });

  // The floating buttons stand above the floating bar (search-bar R5).
  const syncOffset = () => {
    const floating = !dock?.docked && !dock?.off;
    // Out of the floating place the chip rows hide: the panel closes too, so the bar comes back without it.
    if (!floating && isOpen()) setPanel(false);
    document.body.dataset.searchPlace = dock?.off ? "off" : dock?.place ?? "float";
    document.body.style.setProperty("--search-bar-offset", `${floating ? bar.offsetHeight + 12 : 0}px`);
    if (!floating) return;
    const rect = shell.getBoundingClientRect();
    document.body.style.setProperty("--search-block-h", `${rect.height}px`);
  };
  // The width and chip row morph: measure again where they end.
  shell.addEventListener("transitionend", (event) => event.target === shell && syncOffset(), { signal });
  let dock;
  dock = mountDock({ host, bar, top: topSlot, cta: slot, input, signal, onChange: syncOffset });
  syncOffset();
  // The grid marks pages without search (search-bar R8): filter pages while not searching and cards.
  const syncOff = () => {
    dock.setOff(container.hasAttribute("data-search-off"));
    syncOffset();
  };
  const offObserver = new MutationObserver(syncOff);
  offObserver.observe(container, { attributes: true, attributeFilter: ["data-search-off"] });
  syncOff();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!input.value.trim() && !image) return input.focus();
    // Phones: close the keyboard so the results show (and the bar may dock).
    if (window.TruongThinhEnv?.phone.matches) input.blur();
    clearTimeout(reSearch);
    client.submit(query());
  }, { signal });
  input.addEventListener("input", () => {
    client.cancel();
    notice("");
  }, { signal });
  input.addEventListener("pointerdown", () => notice(""), { signal });
  form.addEventListener("focusin", client.warm, { once: true, signal });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    leave(true);
    suggest.hidden = true;
  }, { signal });
  // The x clears the text and, with a search on the grid, leaves the search too.
  clearText.addEventListener("click", () => {
    if (client.active) leave(true);
    input.value = "";
    input.focus();
  }, { signal });
  // Leaving search from the grid (chip, navbar, Back/Forward) clears the bar; "clear" is our own clearResults.
  window.addEventListener("masonry:search-left", (event) => {
    if (event.detail?.reason !== "clear") leave(false);
  }, { signal });
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("[data-language-option]") && client.active) session.markRestore();
  }, { capture: true, signal });

  signal?.addEventListener("abort", () => {
    client.stop(); // the session stays for Back and reload
    bar.remove();
    overlay.remove();
    clearTimeout(noteTimer);
    clearTimeout(reSearch);
    clearInterval(tipTimer);
    railObserver.disconnect();
    offObserver.disconnect();
    dropImage();
    host.remove();
    ["--search-bar-offset", "--search-block-h"].forEach((name) => document.body.style.removeProperty(name));
    delete document.body.dataset.searchPlace;
  }, { once: true });

  const restored = session.restored(softNavigation);
  if (restored) {
    input.value = restored.text;
    Promise.all(restored.images.slice(0, 1).map(async (base64) => {
      const blob = await (await fetch(`data:image/jpeg;base64,${base64}`)).blob();
      return { base64, blob, hash: await hashOf(blob), url: URL.createObjectURL(blob) };
    })).then(([restoredImage]) => {
      if (signal?.aborted) return restoredImage && URL.revokeObjectURL(restoredImage.url);
      image = restoredImage ?? null;
      renderImage();
      client.submit(query());
    });
  }
}
