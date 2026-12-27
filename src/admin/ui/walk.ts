import type { KeyboardEvent } from "react";

/** Arrows, Home and End among the tabs of one list; says whether the key was one of them. */
export function walk(tabs: HTMLElement[], event: KeyboardEvent, back: string, on: string) {
  const now = tabs.indexOf(event.target as HTMLElement);
  const to = { [back]: now - 1, [on]: now + 1, Home: 0, End: tabs.length - 1 }[event.key];
  if (to === undefined) return false;
  event.preventDefault();
  tabs[Math.min(tabs.length - 1, Math.max(0, to))].focus();
  return true;
}
