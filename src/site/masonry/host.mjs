// Masonry yard (masonry-reuse step 7): state built from one grid's scroll window. The main masonry (Advertising, Projects)
// and the related one in detail are two instances, so the build budget, placeholder cards and LRU queue are written only once (advertising-masonry R7).
import { getVirtualWindow } from "./layout.mjs";
import { createDetachedCards, createGhostLayer, createMountBudget, detachedCapacity } from "./mount-budget.mjs";
import { DUR } from "./motion-tokens.mjs";

// Shared environment queries, defined once in head-inline.js. The fallback covers pages without it (admin overlay, tests that load
// modules alone); getters so importing in Node, where matchMedia does not exist, does not throw.
export const env = globalThis.TruongThinhEnv ?? {
  get reducedMotion() { return matchMedia("(prefers-reduced-motion: reduce)"); },
  get phone() { return matchMedia("(hover: none) and (pointer: coarse)"); },
  locale: () => (document.documentElement.lang.startsWith("en") ? "en" : "vi"),
  tick: {
    frame: () => new Promise((resolve) => requestAnimationFrame(resolve)),
    task: () => new Promise((resolve) => setTimeout(resolve)),
    idle: (run, timeout, fallback = 0) => {
      if (typeof requestIdleCallback === "function") {
        const id = requestIdleCallback(run, { timeout });
        return () => cancelIdleCallback(id);
      }
      const timer = fallback === null ? 0 : setTimeout(run, fallback);
      return () => clearTimeout(timer);
    },
  },
};

// A plain left click (no modifier key): the only click a masonry handles itself; the others keep the browser's own new tab or window.
export const plainLeftClick = (event) => event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

// Which cards are really built this frame: required cards always build; the rest are queued cards first (reattaching is cheaper than
// building new), then those nearest the screen center first, up to `quota` cards. A very fast swipe (`fast`) builds only required cards.
export function pickMounts({ missing, mustMount = () => false, distance, queued = () => false, fast = false, quota }) {
  const forced = missing.filter(mustMount);
  const rest = missing.filter((id) => !mustMount(id))
    .sort((a, b) => (queued(b) - queued(a)) || distance(a) - distance(b));
  return new Set([...forced, ...rest.slice(0, fast ? 0 : quota())]);
}

// Layout motion (masonry-live-layout R7): positions are precomputed, so a pass only slides each card from its inline left/top to its
// target. The target is written at once and a Web Animation on `transform` plays the offset back to zero (FLIP): no layout read per
// card, unlike Masonry 4.2.2 (getSize, 59-91 ms tasks on the A04s). DUR.card (0.4 s) and `ease`, as the card position
// transition has always run (design-system/motion.md).
export const SLIDE_ID = "masonry-slide";
// The card size morph (morphSize) runs on the card's child using `scale`.
export const SIZE_ID = "masonry-size";

// `create(placement)` builds a new card; `attach(node, placement)` attaches the observer and shared style when a card enters the yard (new or from the
// queue); `detach(id, node, queue)` removes a card from the DOM, keeping it in `queue` if it can be reused; `waitColors(card)` the 4 colors of the
// placeholder card's wait layer; `masonry` is the yard's item option (`itemSelector`, `getId`).
export function createMasonryHost(root, { create, attach = () => {}, detach, waitColors, masonry = {},
  deviceMemory = globalThis.navigator?.deviceMemory } = {}) {
  const { itemSelector = ".masonry-card", getId = (node) => node.dataset.masonryCard } = masonry;
  // The yard's items as Outlayer found them: a root child matching the selector, or matching descendants of a child. A page
  // without this yard (no related grid on a list page) has no root and no items.
  const items = () => [...(root?.children ?? [])].flatMap((child) => (child.matches(itemSelector) ? [child] : [...child.querySelectorAll(itemSelector)]));
  // Running slides and size morphs, kept in a set: scanning getAnimations() between left/top writes forces a style update per card.
  const motions = new Set();
  let lastWindowY;
  const cancelMotions = (keep = () => false) => motions.forEach((animation) => {
    if (keep(animation)) return;
    motions.delete(animation);
    animation.cancel();
  });
  const host = {
    root,
    // Cards currently in the DOM and their coordinates by id.
    rendered: new Map(),
    positions: new Map(),
    // The media currently shown on a multi-media card: a rebuilt card opens that same media.
    mediaById: new Map(),
    ghosts: createGhostLayer(root),
    budget: createMountBudget(),
    // Cards just detached whose image is still decoding, capacity by machine RAM (R7, V4).
    detached: createDetachedCards(detachedCapacity(deviceMemory)),
    ghostFrame: 0,
    // Yard height from layout, written as the root height by a motion pass.
    pixelHeight: 0,
    // rAF before the motion pass, a scheduled end of the pass, and the time the pass ends at the earliest.
    motionFrame: 0,
    motionTimer: /** @type {ReturnType<typeof setTimeout> | 0} */ (0),
    motionUntil: 0,
    items,
    // Register a slide or size morph so it can be cancelled and timed without scanning the DOM.
    track(animation) {
      motions.add(animation);
      const drop = () => motions.delete(animation);
      animation.finished.then(drop, drop);
      return animation;
    },
    // Time left of the running slides and size morphs.
    remainingMotion() {
      let remaining = 0;
      for (const animation of motions) {
        if (animation.playState !== "running") continue;
        remaining = Math.max(remaining, animation.effect.getComputedTiming().endTime - (Number(animation.currentTime) || 0));
      }
      return remaining;
    },
    // One layout motion pass: cards slide from where they stand (inline left/top) to `positions` over 0.4 s; `instant(element)`
    // places directly. Positions are written for every item first, then the slides start, so no write sits between two reads.
    layoutMotion(instant) {
      root.style.height = `${host.pixelHeight}px`;
      cancelMotions((animation) => animation.id !== SLIDE_ID);
      const moves = [];
      for (const element of items()) {
        const to = host.positions.get(getId(element)) || { x: 0, y: 0 };
        const { left, top } = element.style;
        const from = left.endsWith("px") && top.endsWith("px") ? { x: parseFloat(left), y: parseFloat(top) } : null;
        const x = `${to.x}px`;
        const y = `${to.y}px`;
        if (left !== x) element.style.left = x;
        if (top !== y) element.style.top = y;
        // Under half a pixel is not a move: the browser hands inline left/top back rounded to 3 decimals, so a card seeded at its
        // exact target reads back a few thousandths off.
        if (!from || instant(element) || Math.hypot(from.x - to.x, from.y - to.y) < 0.5) continue;
        moves.push([element, from.x - to.x, from.y - to.y]);
      }
      for (const [element, dx, dy] of moves) {
        host.track(element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { id: SLIDE_ID, duration: DUR.card, easing: "ease" }));
      }
    },
    // Stop running slides and size morphs: each card stands at its target at once (left/top already hold it).
    cancelTransitions: () => cancelMotions(),
    // Cancel the scheduled motion pass (rAF and scheduled end) then place cards right at the target.
    stopMotion() {
      if (host.motionFrame) cancelAnimationFrame(host.motionFrame);
      if (host.motionTimer) clearTimeout(host.motionTimer);
      host.motionFrame = 0;
      host.motionTimer = 0;
      host.motionUntil = 0;
      host.cancelTransitions();
    },
    // Start the end of a motion pass `duration` from now; `onDone` runs once the pass is over (settle).
    scheduleSettle(onDone, duration = DUR.card) {
      host.motionUntil = performance.now() + duration;
      if (host.motionTimer) clearTimeout(host.motionTimer);
      host.motionTimer = setTimeout(() => host.settle(onDone), duration);
    },
    // End of a motion pass: wait until `motionUntil`, then for the slides still running. Rasterizing a new region after a long scroll
    // holds the frame, so a slide starts late against the schedule; cutting it then makes the card stand still and jump to its place
    // (masonry R6). A hidden tab runs no frames: place at once. Then stop the motions and run `onDone` with no timer pending.
    settle(onDone) {
      host.motionTimer = 0;
      if (performance.now() < host.motionUntil) {
        host.motionTimer = setTimeout(() => host.settle(onDone), Math.max(0, host.motionUntil - performance.now()));
        return;
      }
      const remaining = document.hidden ? 0 : host.remainingMotion();
      if (remaining > 0) {
        host.motionUntil = performance.now() + remaining;
        host.motionTimer = setTimeout(() => host.settle(onDone), remaining);
        return;
      }
      host.motionUntil = 0;
      host.cancelTransitions();
      onDone();
    },
    // Write a card's left/top only when they change: a scroll pass rewrites every mounted card.
    place(node, { x, y }) {
      const left = `${x}px`;
      const top = `${y}px`;
      if (node.style.left !== left) node.style.left = left;
      if (node.style.top !== top) node.style.top = top;
    },
    // Instant layout: every built card at its target (the scroll frame and the Back task skip the motion pass, decision phone-frame-budget).
    placeRendered() {
      for (const [id, node] of host.rendered) {
        const position = host.positions.get(id);
        if (position) host.place(node, position);
      }
    },
    // Where the shown cards stand now relative to the yard, mid-slide included; `extra` adds `[id, node]` pairs outside `rendered`.
    // The size is the one on screen, a running size morph (scale on the card's child) included.
    visualCoordinates(extra = []) {
      const rootRect = root.getBoundingClientRect();
      const coordinates = /** @type {Map<string, { x: number, y: number, w: number, h: number }> & { gridTop?: number }} */ (new Map());
      for (const [id, node] of [...host.rendered, ...extra]) {
        if (node.hidden) continue;
        const rect = node.getBoundingClientRect();
        const link = node.firstElementChild;
        const scaleY = link?.offsetHeight ? link.getBoundingClientRect().height / link.offsetHeight : 1;
        coordinates.set(id, { x: rect.left - rootRect.left, y: rect.top - rootRect.top,
          w: link?.getBoundingClientRect().width || rect.width, h: node.offsetHeight * scaleY });
      }
      coordinates.gridTop = rootRect.top;
      return coordinates;
    },
    // Put `ordered` nodes in that DOM order after the placeholder layer, which stays first, below every card. moveBefore keeps a moved
    // card's running animations (reveal fade); insertBefore detaches it, so its opacity jumps to the end. Focus stays where it was; a
    // focused card gives it up for the move, because moveBefore makes Chromium scroll the page to the focus it carries.
    restoreOrder(ordered) {
      const active = root.contains(document.activeElement) ? /** @type {HTMLElement} */ (document.activeElement) : null;
      let cursor = root.firstElementChild;
      if (cursor === host.ghosts.layer) cursor = cursor.nextElementSibling;
      for (const node of ordered) {
        if (node === cursor) {
          cursor = cursor.nextElementSibling;
          continue;
        }
        if (active && node.contains(active)) active.blur();
        // moveBefore needs both ends connected; a node not yet in the document goes in with insertBefore.
        (root.isConnected && node.isConnected && root.moveBefore ? root.moveBefore : root.insertBefore).call(root, node, cursor);
      }
      if (active?.isConnected && document.activeElement !== active) active.focus({ preventScroll: true });
    },
    // The scroll window over `layout` (R7): cards build within one viewport of the screen and, with `hysteresis`, go only beyond two.
    // Smooth scroll (Locomotive, from 981px) moves the page after this frame's pass, so the window paints one scroll step behind; a
    // long frame makes that step longer than the overscan and opens a gap. With `hysteresis` the window stretches ahead by the last
    // step, up to two viewports. `scrollY` is the page scroll the yard is read at, `visible` the visible viewport. Reading the rect is
    // one forced layout per frame, kept: a cache by scroll drifts while the scrollbar is dragged.
    scrollWindow(layout, { scrollY, visible, hysteresis = false }) {
      const gridTop = root.getBoundingClientRect().top + scrollY;
      const scrollTop = Math.max(0, scrollY + visible.top - gridTop);
      const step = hysteresis && lastWindowY !== undefined ? scrollY - lastWindowY : 0;
      lastWindowY = scrollY;
      const lead = Math.max(-2 * visible.height, Math.min(2 * visible.height, step));
      const windowed = getVirtualWindow(layout, {
        scrollTop: scrollTop + Math.min(0, lead),
        viewportHeight: visible.height + Math.abs(lead),
        overscan: visible.height,
        releaseOverscan: hysteresis ? visible.height * 2 : visible.height,
      });
      // Yard-relative bottom of the visible region (scrollTop clamps at the yard top).
      return { ...windowed, scrollTop, visibleBottom: scrollY + visible.top + visible.height - gridTop };
    },
    // Tab walks the yard in layout order (`placements()`), cards outside the window included. The DOM is put in layout order first
    // (`restoreOrder`), so the browser's own Tab reaches a next card already shown; a next card not built yet, or hidden in the motion
    // cohort, is shown and focused by `focus(placement)`.
    bindTab({ placements, restoreOrder, focus, signal }) {
      root?.addEventListener("keydown", (event) => {
        if (event.key !== "Tab" || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        const list = placements();
        const item = list && event.target instanceof Element ? event.target.closest(itemSelector) : null;
        if (!item || !root.contains(item)) return;
        const currentIndex = list.findIndex((placement) => placement.card.id === getId(item));
        const nextIndex = currentIndex + (event.shiftKey ? -1 : 1);
        if (currentIndex < 0) return;
        // Also at either end: the browser then leaves the yard by DOM order, which must be the layout's.
        restoreOrder();
        if (nextIndex < 0 || nextIndex >= list.length) return;
        const nextPlacement = list[nextIndex];
        const nextNode = host.rendered.get(nextPlacement.card.id);
        if (nextNode && !nextNode.hidden) return;
        event.preventDefault();
        focus(nextPlacement);
      }, { signal });
    },
    // Drop every card, placeholder and queued card, and stop the motion: the yard is empty and ready for a new layout.
    clear() {
      host.stopMotion();
      // The next window starts fresh: a step measured against the previous visit would stretch it.
      lastWindowY = undefined;
      host.rendered.forEach((node, id) => detach(id, node, null));
      host.rendered.clear();
      host.detached.clear();
      host.ghosts.clear();
      host.positions.clear();
    },
    // Unmount: stop the motion and the build pass, drop the queue and the placeholder layer. The cards go with the page.
    destroy() {
      host.stopMotion();
      host.cancelGhosts();
      host.detached.clear();
      host.ghosts.destroy();
    },
    // Placeholder cards still waiting to build: schedule a build pass on the next frame, do not build all in one frame.
    scheduleGhosts(render) {
      host.ghostFrame ||= requestAnimationFrame(() => {
        host.ghostFrame = 0;
        render();
      });
    },
    cancelGhosts() {
      if (host.ghostFrame) cancelAnimationFrame(host.ghostFrame);
      host.ghostFrame = 0;
    },
    pickMounts: ({ missing, mustMount, distance, fast }) => pickMounts({
      missing, mustMount, distance, fast, queued: (id) => host.detached.has(id), quota: host.budget.quota,
    }),
    // The placement's card: if built return the node; otherwise reattach from the queue or build new, then attach to `parent`.
    // `ghost`: the placeholder this card replaces, set before `attach` so the card's wait layer starts from the placeholder's colors.
    ensure(placement, parent = root, ghost = null) {
      const id = placement.card.id;
      let node = host.rendered.get(id);
      if (node) return node;
      node = host.detached.take(id) || create(placement);
      host.rendered.set(id, node);
      node.masonryGhost = ghost;
      attach(node, placement);
      parent.append(node);
      return node;
    },
    // One build pass of the scroll window: existing cards drop their placeholder; cards not yet their turn (`allowed`) show a placeholder; cards whose
    // turn has come reattach or build new, crossfading over their placeholder. Build time counts against the budget; if placeholders remain, schedule
    // `render` on the next frame. Returns the `[node, placement]` pairs that just entered the yard.
    mount(placements, { allowed = null, render } = {}) {
      const created = [];
      const fragment = document.createDocumentFragment();
      let mountMs = 0;
      for (const placement of placements) {
        const id = placement.card.id;
        if (host.rendered.has(id)) {
          host.ghosts.drop(id);
          continue;
        }
        if (allowed && !allowed.has(id)) {
          host.ghosts.show(id, placement, () => waitColors(placement.card));
          continue;
        }
        const start = performance.now();
        // A reattached card already has its image so it needs no placeholder to crossfade.
        let ghost = null;
        if (host.detached.has(id)) host.ghosts.drop(id);
        else ghost = host.ghosts.take(id);
        const node = host.ensure(placement, fragment, ghost);
        mountMs += performance.now() - start;
        created.push([node, placement]);
      }
      if (created.length) {
        const start = performance.now();
        root.append(fragment);
        host.budget.record(created.length, mountMs + performance.now() - start);
      }
      if (render && placements.some((placement) => host.ghosts.has(placement.card.id))) host.scheduleGhosts(render);
      return created;
    },
    // Remove cards outside `keep`, except the card holding focus; `queue` false means do not keep them in the queue (geometry or range changed).
    release(keep, { queue = true } = {}) {
      for (const [id, node] of host.rendered) {
        if (keep.has(id) || node.contains(document.activeElement)) continue;
        detach(id, node, queue ? host.detached : null);
        host.rendered.delete(id);
      }
    },
  };
  return host;
}
