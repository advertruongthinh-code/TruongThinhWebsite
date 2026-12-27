// The motion that a dragged tab and a dragged row share.
export const MOVE = { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }; // also --tab-move in dockview-theme.css
const PULL = { near: 32, slow: 120, fast: 900 }; // px from an end where a list scrolls; px a second there and at the end itself
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** How fast a list from `low` to `high` scrolls while the pointer is at `at`, in px a second: under 0 back, 0 away from its ends. */
export function paceAt(at: number, low: number, high: number) {
  const past = Math.max(low + PULL.near - at, at - high + PULL.near);
  return past <= 0 ? 0 : (PULL.slow + (PULL.fast - PULL.slow) * Math.min(1, past / PULL.near)) * (at < low + PULL.near ? -1 : 1);
}
