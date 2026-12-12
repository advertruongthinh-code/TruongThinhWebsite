import { EASE, DUR } from "./masonry/motion-tokens.mjs";
import { FINISH_ON_PAUSE, mountPushRotator, PUSH_TIMING } from "./masonry/push-rotator.mjs";
// Home page News rotation (news R4, owner 2026-11-29): the build deals every post of the home set into 3 cells; this module shuffles the
// set once per mount into a deck, shows the first 3 in the 3 cells and, when the set has more than 3 posts, turns each cell to the next
// free post of the deck every 8s in the suggestion wave. Hover, keyboard focus or a finger on a post pauses that cell only.
// A turn (motion B, owner 2026-12-01; downward push owner 2026-12-13): the cover pushes down inside its frame, against the rising text; the old text fades out and lifts, then after the push the new
// group and title rise 60px and fade in, the title 0.1s later. The cells keep their height by CSS, so nothing here measures.
const VISIBLE = 3;
const HOLD = 8000;
// The "rise" of design-system/motion.md (data-motion-up in motion.js, GSAP): 60px over DUR.hover with EASE.standard.
const RISE = 60;
const LIFT = 20;
const TITLE_DELAY = 100;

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

// Idle: hidden in its cell but keeping its place, out of reach, cover not loaded (detail.css).
const setIdle = (post, idle) => {
  post.toggleAttribute("data-idle", idle);
  post.inert = idle;
};

// The animations of one turn (motion B); fill backwards only on the new text, so a cancelled turn leaves it fully shown. A block pause
// finishes the whole turn rather than holding it, so a paused cell shows one post, its cover with its own text.
const turnAnimations = (incoming, shown) => {
  const cover = post => post?.querySelector(".home-news__media img");
  // The push timing of the shared core, on the vertical axis: the new cover enters from the top edge, the old one recedes 35% down and fades.
  // translate, not transform, keeps the hover zoom.
  const animation = cover(incoming).animate([{ translate: "0 -100%" }, { translate: "0 0" }], PUSH_TIMING);
  const pushOut = cover(shown)?.animate([{ translate: "0 0", opacity: 1 }, { translate: "0 35%", opacity: 0.4 }], PUSH_TIMING);
  const out = shown?.querySelector(".home-news__text").animate(
    [{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: `0 ${-LIFT}px` }],
    { duration: DUR.base, easing: EASE.standard, fill: "forwards" },
  );
  const rise = [...incoming.querySelectorAll(".home-news__group, .home-news__title")].map((line, index) => line.animate(
    [{ opacity: 0, translate: `0 ${RISE}px` }, { opacity: 1, translate: "0 0" }],
    { duration: DUR.hover, easing: EASE.standard, delay: PUSH_TIMING.duration + TITLE_DELAY * index, fill: "backwards" },
  ));
  const all = [animation, pushOut, out, ...rise].filter(Boolean);
  all.forEach((turn) => { turn.id = FINISH_ON_PAUSE; });
  return all;
};

export function mountHomeNews(section, signal) {
  const grid = section.querySelector(".home-news__grid");
  const cells = grid ? [...grid.querySelectorAll(":scope > .home-news__cell")] : [];
  const posts = cells.flatMap(cell => [...cell.querySelectorAll(":scope > .home-news__item")]);
  if (cells.length !== VISIBLE || posts.length < VISIBLE || signal.aborted) return;
  const deck = shuffle(posts);
  posts.forEach(post => setIdle(post, true));
  deck.slice(0, VISIBLE).forEach((post, index) => {
    cells[index].append(post);
    setIdle(post, false);
  });
  grid.dataset.rotator = "";
  if (posts.length === VISIBLE) return;

  const reducedQuery = window.TruongThinhEnv?.reducedMotion ?? matchMedia("(prefers-reduced-motion: reduce)");
  const busy = new Set(deck.slice(0, VISIBLE));
  // Each cell keeps the set of sources holding it (mouse, focus, touch): one leaving does not release another.
  const held = new Map(cells.map(cell => [cell, new Set()]));
  let pointer = VISIBLE;
  const shownIn = cell => cell.querySelector(":scope > .home-news__item:not([data-idle])");
  // The released post stays idle in this cell; moving a post between cells never changes a height because every row is 1fr.
  const release = (cell, post) => {
    post.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
    setIdle(post, true);
    busy.delete(post);
    cell.querySelectorAll(":scope > .home-news__item:not([data-idle])").forEach(item => { item.inert = false; });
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
      cell.append(post);
      setIdle(post, false);
      if (shown) shown.inert = true;
    },
    settle: (cell, post, shown) => {
      if (shown) release(cell, shown);
    },
    animate: (cell, post, shown) => turnAnimations(post, shown),
    // Not placed yet: the post is still idle in some cell. Placed mid-turn (motion turned off): make it idle, the shown post stays.
    discard: (cell, post) => { if (post.parentElement === cell) release(cell, post); else busy.delete(post); },
    cellPaused: cell => held.get(cell).size > 0,
    subscribe: (onChange) => { sync = onChange; },
  });
  signal.addEventListener("abort", stop, { once: true });
}
