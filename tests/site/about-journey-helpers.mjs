// Shared by the About timeline suites: where a milestone rests on the scroll track, and waits for it.

/** @typedef {typeof window & {TruongThinhMotion: {getLogicalScroll(): number, setLogicalScroll(y: number): boolean}}} JourneyWindow */
export const logicalScroll = (page, top) => page.waitForFunction((target) => {
  const now = /** @type {JourneyWindow} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
  if (Math.abs(now - target) < 2) return true;
  if (!/** @type {JourneyWindow} */ (window).TruongThinhMotion?.setLogicalScroll?.(target)) scrollTo({ top: target, behavior: "instant" });
  return false;
}, top, { polling: 300, timeout: 10_000 });

// Logical scroll at step t of milestone n (1-based) on the pinned track: detail.js gives each milestone one screen, half a screen
// under a finger, so the step is read from the track: eight steps and 1.5 screens. A milestone rests at SETTLE, the first one
// 0.15 of a screen below the section's top.
export const SETTLE = 0.65;
export const stepAt = (page, n, t) => page.evaluate(([index, at, settle]) => {
  const now = /** @type {JourneyWindow} */ (window).TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
  const box = document.querySelector(".about-journey").getBoundingClientRect();
  const step = (box.height / innerHeight - 1.5) / 8;
  return Math.round(box.top + now + (0.15 + (index - 1 + at - settle) * step) * innerHeight);
}, [n, t, SETTLE]);

// Locomotive eases the last pixels of a glide per frame (lerp), so the landing takes as many frames as it takes: on a CPU
// slowed by TT_CPU_THROTTLE a 1.1s mark jump lands in about 4-5s at 4x. The wait scales with the throttle the harness applies.
const SETTLE_TIMEOUT = 5000 * Math.max(1, Number(process.env.TT_CPU_THROTTLE) || 1);

// Waits until milestone n (1-based) is current and the page rests on its settled point.
export const settledOn = async (page, n) => {
  const y = await stepAt(page, n, SETTLE);
  await page.waitForFunction(([index, target]) => {
    const now = /** @type {JourneyWindow} */ (window).TruongThinhMotion.getLogicalScroll();
    return Math.abs(now - target) < 3 && document.querySelectorAll(".about-journey__item")[index].classList.contains("is-current");
  }, [n - 1, y], { timeout: SETTLE_TIMEOUT });
};

// The milestone mark at index n carries aria-current (the item and its mark share an index).
export const shownIs = (page, n) => page.waitForFunction((i) => document.querySelectorAll(".about-journey__stop")[i]?.hasAttribute("aria-current"), n);
