import { mountPushRotator } from "./masonry/push-rotator.mjs";
// Home page News rotation (news R4, owner 2026-11-29): the build writes every post of the home set; this module shuffles the set
// once per mount into a deck, shows the first 3 in 3 cells and, when the set has more than 3 posts, pushes each cell to the next
// free post of the deck every 8s in the suggestion wave. Hover, keyboard focus or a finger on a post pauses that cell only.
const VISIBLE = 3;
const HOLD = 8000;

// Index of the first deck post from `start` (wrapping) that is not busy, or -1.
export function nextFreeIndex(deck, start, busy) {
  for (let step = 0; step < deck.length; step += 1) {
    const index = (start + step) % deck.length;
    if (!busy.has(deck[index])) return index;
  }
  return -1;
}

const shuffle = (items) => {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
};

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

// The incoming cover loads at the shown cover's width (eager drops "auto" from sizes) and must be decoded and settled by the media gate
// (head-inline.js) before the push, so the frame shows no loading sweep while it slides in.
async function readyPost(post, width) {
  const image = post.querySelector(".home-news__media img");
  const frame = post.querySelector(".home-news__media");
  if (!image) return;
  if (width) post.querySelectorAll(".home-news__media :is(img, source)").forEach(node => { node.sizes = `${Math.ceil(width)}px`; });
  image.loading = "eager";
  await image.decode();
  for (let frames = 0; frame && frame.classList.contains("media-frame") && !frame.classList.contains("is-media-settled"); frames += 1) {
    if (frames > 30) throw new Error("cover did not settle");
    await nextFrame();
  }
}

export function mountHomeNews(section, signal) {
  const grid = section.querySelector(".home-news__grid");
  const posts = grid ? [...grid.querySelectorAll(":scope > .home-news__item")] : [];
  if (posts.length < VISIBLE || signal.aborted) return;
  const deck = shuffle(posts);
  const cells = deck.slice(0, VISIBLE).map((post) => {
    const cell = document.createElement("div");
    cell.className = "home-news__cell";
    cell.append(post);
    return cell;
  });
  deck.slice(VISIBLE).forEach(post => { post.hidden = true; });
  grid.prepend(...cells);
  grid.dataset.rotator = "";

  // Every cell keeps the height of the tallest post at the current width, so changing posts never moves the page.
  const measure = () => {
    const width = cells[0].getBoundingClientRect().width;
    if (!width) return;
    let tallest = 0;
    for (const post of posts) {
      const probe = post.cloneNode(true);
      probe.querySelector("picture")?.remove();
      probe.hidden = false;
      probe.removeAttribute("inert");
      probe.style.cssText = `position: absolute; visibility: hidden; width: ${width}px; transform: none;`;
      grid.append(probe);
      tallest = Math.max(tallest, probe.getBoundingClientRect().height);
      probe.remove();
    }
    cells.forEach(cell => { cell.style.minHeight = `${Math.ceil(tallest)}px`; });
  };
  let measuredWidth = 0;
  const resize = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width === measuredWidth) return;
    measuredWidth = entry.contentRect.width;
    measure();
  });
  resize.observe(grid);
  document.fonts?.ready.then(() => { if (!signal.aborted) measure(); });
  window.addEventListener("languagechange", measure, { signal });
  signal.addEventListener("abort", () => resize.disconnect(), { once: true });
  if (posts.length === VISIBLE) return;

  const reducedQuery = window.TruongThinhEnv?.reducedMotion ?? matchMedia("(prefers-reduced-motion: reduce)");
  const busy = new Set(deck.slice(0, VISIBLE));
  // Each cell keeps the set of sources holding it (mouse, focus, touch): one leaving does not release another.
  const held = new Map(cells.map(cell => [cell, new Set()]));
  let pointer = VISIBLE;
  const shownIn = cell => cell.querySelector(":scope > .home-news__item:not([hidden])");
  const release = (cell, post) => {
    post.getAnimations().forEach(animation => animation.cancel());
    post.hidden = true;
    post.inert = false;
    grid.append(post);
    busy.delete(post);
    cell.classList.remove("is-pushing");
    cell.querySelectorAll(":scope > .home-news__item").forEach(item => { item.inert = false; });
  };
  let sync = () => {};
  const hold = (cell, source, on) => {
    if (on) held.get(cell).add(source); else held.get(cell).delete(source);
    sync();
  };
  for (const cell of cells) {
    cell.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") hold(cell, "mouse", true); }, { signal });
    cell.addEventListener("pointerleave", event => { if (event.pointerType === "mouse") hold(cell, "mouse", false); }, { signal });
    cell.addEventListener("touchstart", () => hold(cell, "touch", true), { passive: true, signal });
    cell.addEventListener("touchend", () => hold(cell, "touch", false), { passive: true, signal });
    cell.addEventListener("touchcancel", () => hold(cell, "touch", false), { passive: true, signal });
    cell.addEventListener("focusin", event => { if (event.target.matches(":focus-visible")) hold(cell, "focus", true); }, { signal });
    cell.addEventListener("focusout", () => hold(cell, "focus", false), { signal });
  }
  const stop = mountPushRotator(section, {
    cells: () => cells, hold: HOLD, isReduced: () => reducedQuery.matches, reducedQuery, signal,
    pauseCellPush: false,
    current: shownIn,
    next: (cell) => {
      const index = nextFreeIndex(deck, pointer, busy);
      if (index < 0) return null;
      pointer = index + 1;
      const post = deck[index];
      busy.add(post);
      return { incoming: post, ready: readyPost(post, shownIn(cell)?.querySelector(".home-news__media")?.getBoundingClientRect().width) };
    },
    place: (cell, post, shown) => {
      post.dataset.rotated = "";
      post.hidden = false;
      cell.classList.add("is-pushing");
      cell.append(post);
      if (shown) shown.inert = true;
    },
    settle: (cell, post, shown) => {
      if (shown) release(cell, shown);
      cell.classList.remove("is-pushing");
    },
    // Not placed yet: the post is still hidden in the grid. Placed mid-push (motion turned off): hide it, the shown post stays.
    discard: (cell, post) => { if (post.parentElement === cell) release(cell, post); else busy.delete(post); },
    cellPaused: cell => held.get(cell).size > 0,
    subscribe: (onChange) => { sync = onChange; },
  });
  signal.addEventListener("abort", stop, { once: true });
}
