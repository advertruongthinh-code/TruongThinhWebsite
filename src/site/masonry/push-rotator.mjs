import { EASE } from "./motion-tokens.mjs";
// Shared core of the timed horizontal-push rotation (design-system/motion.md, "Horizontal push"): the Advertising suggestion
// buttons and the home page News cells. This module imports only motion-tokens.mjs so the home page does not pull in the
// masonry runtime; tests/site/push-rotator.test.mjs checks that.

// A slide under the viewer or an open menu only makes backdrop blur recompute every frame (decision phone-frame-budget).
const covered = () => document.querySelector("dialog[open]") !== null;

// Horizontal push: new content enters from the direction side, old content recedes 35% and fades 0.4.
// The card and primary media strips reuse the PUSH_TIMING timing, with no recede and no fade (media-card R3, owner 2026-10-19).
export const PUSH_TIMING = { duration: 900, easing: EASE.push, fill: "forwards" };
// A turn animation with this id jumps to its end when the cluster pauses instead of holding a half state (home News: a paused turn
// must not leave a cell with one post's cover and another post's text, or none).
export const FINISH_ON_PAUSE = "finish-on-pause";
// property "translate" moves the element without replacing a transform it already has (home News covers keep their hover zoom).
export function pushSlide(incoming, outgoing, direction = 1, property = "transform") {
  const at = percent => (property === "translate" ? { translate: `${percent}% 0` } : { transform: `translateX(${percent}%)` });
  return {
    animation: incoming.animate([at(100 * direction), at(0)], PUSH_TIMING),
    pushOut: outgoing?.animate([{ ...at(0), opacity: 1 }, { ...at(-35 * direction), opacity: 0.4 }], PUSH_TIMING),
  };
}

// Each cell holds its content `hold` ms, counted by one keyframe-less animation on that content, so pausing the clock when hidden
// stops the timing too, like the hero timeline. The first clock of cell i is delayed `stagger` * i so the cells change as a wave.
// Hooks (the caller owns the content and the deck):
// - current(cell): the element shown now, or null.
// - next(cell): { incoming, ready } for the next content, or null when there is none yet (retried at the next poll);
//   `ready` resolves when it may be shown and rejects to drop this turn.
// - place(cell, incoming, current): put the incoming element into the DOM before the push.
// - settle(cell, incoming, current): the push finished; incoming is now current.
// - discard(cell, incoming): an unplaced or cancelled incoming element is dropped.
// - animate(cell, incoming, current): the animations of one turn, by default the push of the whole content (pushSlide); the turn
//   settles when every one has finished, and they pause and cancel together (FINISH_ON_PAUSE ones finish instead of pausing).
// - cellPaused(cell): this cell alone holds still (its clock pauses, no new turn starts). With pauseCellPush false a push already
//   running finishes first (home News: hovering a post mid-push must not freeze it half way).
// - watch: extra [target, options] pairs for the MutationObserver whose changes affect cellPaused.
// - subscribe(onChange): wire other caller-side triggers (events with the caller's signal); called once with the sync function.
export function mountPushRotator(root, {
  cells, hold, stagger = 400, isReduced, reducedQuery, signal,
  current, next, place, settle, discard, cellPaused = () => false, pauseCellPush = true, watch = [], subscribe,
  animate = (cell, incoming, shown) => Object.values(pushSlide(incoming, shown)).filter(Boolean),
}) {
  const pending = new Map();
  const clocks = new Map();
  let stopped = false;
  const clock = (element, delay = 0) => element.animate([], { duration: hold, fill: "forwards", delay });
  // The whole cluster shares one shown/hidden state: pausing each cell by viewport throws off the wave for cells below the screen (phone).
  // IntersectionObserver reports after the frame's layout; measuring rects at mount and on every scroll forces layout in the middle of the open-detail task.
  // Without a first entry yet, treat it as hidden: the clock stops until the next frame.
  let offscreenState = true;
  // The whole cluster holds still: tab hidden, root hidden or off screen, the hero pause (motion-paused), a dialog or the menu open.
  const blockPaused = () => document.hidden || root.hidden || offscreenState
    || document.body.classList.contains("motion-paused") || covered();
  const clear = () => {
    pending.forEach(({ incoming, animations, previousClock }, cell) => {
      animations.forEach(animation => animation.cancel());
      previousClock?.cancel();
      discard(cell, incoming);
    });
    pending.clear();
    clocks.forEach(time => time.cancel());
    clocks.clear();
  };
  const tick = async (cell) => {
    if (stopped || isReduced() || blockPaused() || cellPaused(cell) || pending.has(cell)) return;
    const shown = current(cell);
    const step = next(cell);
    if (!step) return;
    const { incoming } = step;
    const state = { incoming, animations: [] };
    pending.set(cell, state);
    try { await step.ready; } catch {
      if (pending.get(cell) === state) { pending.delete(cell); discard(cell, incoming); }
      return;
    }
    if (pending.get(cell) !== state) return;
    // The block may have paused while the next content decoded: drop this turn, the next poll tries again.
    if (stopped || isReduced() || !cell.isConnected || cellPaused(cell) || blockPaused()) {
      pending.delete(cell); discard(cell, incoming); return;
    }
    place(cell, incoming, shown);
    const previousClock = state.previousClock = clocks.get(cell);
    const nextClock = clock(incoming);
    // Compensate for the delay from the 200ms poll and decode so the stagger between cells does not drift each loop.
    const late = (previousClock?.currentTime ?? 0) - hold - (previousClock?.effect?.getTiming().delay || 0);
    if (late > 0 && late < hold) nextClock.currentTime = late;
    clocks.set(cell, nextClock);
    const animations = state.animations = animate(cell, incoming, shown);
    // A cancelled animation rejects `finished`: the turn was cleared and discarded, nothing to settle.
    Promise.all(animations.map(animation => animation.finished)).then(() => {
      if (pending.get(cell) !== state) return;
      previousClock?.cancel();
      settle(cell, incoming, shown);
      animations.forEach(animation => animation.cancel());
      pending.delete(cell);
    }, () => {});
    onVisibility();
  };
  // Hold each content exactly `hold` ms by the cell's own clock: when the clock is paused as the cell goes hidden the timing stops too.
  const timer = setInterval(() => {
    cells().forEach(cell => {
      const time = clocks.get(cell);
      if (!(time?.currentTime < hold + (time?.effect?.getTiming().delay || 0))) void tick(cell);
    });
  }, 200);
  const onVisibility = () => {
    if (isReduced() || preference.matches) { clear(); return; }
    const sync = (animation, cell, push = false) => {
      // play() on a finished animation restarts it: a turn keeps animations of different lengths, some done while others still run.
      if (!animation || (push && animation.playState === "finished")) return;
      const held = cellPaused(cell);
      // A FINISH_ON_PAUSE turn ends at once when the block or its own cell holds still (home News: a hovered cell shows one whole post).
      if (push && animation.id === FINISH_ON_PAUSE && (blockPaused() || held)) animation.finish();
      else if (blockPaused() || ((pauseCellPush || !push) && held)) animation.pause();
      else if (animation.playState === "paused") animation.play();
    };
    pending.forEach(({ animations }, cell) => animations.forEach(animation => sync(animation, cell, true)));
    clocks.forEach((animation, cell) => sync(animation, cell));
  };
  document.addEventListener("visibilitychange", onVisibility, { signal });
  const viewport = new IntersectionObserver((entries) => {
    offscreenState = !entries[entries.length - 1].isIntersecting;
    onVisibility();
  });
  viewport.observe(root);
  const observer = new MutationObserver(onVisibility);
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  watch.forEach(([target, options]) => observer.observe(target, options));
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["open"], subtree: true });
  subscribe?.(onVisibility);
  const preference = reducedQuery;
  preference.addEventListener("change", onVisibility, { signal });
  // Use delay, do not wind currentTime negative: play() after pause would rewind an animation with negative currentTime to 0.
  if (!isReduced()) cells().forEach((cell, index) => {
    const shown = current(cell);
    if (!shown) return;
    clocks.set(cell, clock(shown, stagger * index));
  });
  onVisibility();
  return () => {
    stopped = true;
    clearInterval(timer);
    clear();
    observer.disconnect();
    viewport.disconnect();
    preference.removeEventListener("change", onVisibility);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
