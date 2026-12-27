type Box = { left: number; top: number; right: number; bottom: number };

/** The window an element is in: a panel may have one of its own (cms-layout R12). */
export const windowOf = (node: Element) => node.ownerDocument.defaultView as Window & typeof globalThis;

const EDGE = 8; // closest a floating layer gets to the window's edge

/** The zero-size box of a pointer position. */
export const pointBox = (x: number, y: number): Box => ({ left: x, top: y, right: x, bottom: y });

// Puts an open popover at its anchor, on the other side when the window ends there, and always inside the window. Script instead of CSS
// anchor positioning, which is not Baseline (spec R8).
export function place(node: HTMLElement, at: Box, side: "below" | "centre" | "beside", gap = 4) {
  const { width, height } = node.getBoundingClientRect();
  const { innerWidth, innerHeight } = windowOf(node);
  let left = side === "centre" ? (at.left + at.right - width) / 2 : at.left;
  let top = at.bottom + gap;
  if (side === "beside") {
    left = at.right + gap + width > innerWidth - EDGE ? at.left - gap - width : at.right + gap;
    top = at.top - 6; // the menu's padding: the first item lines up with its parent item
  } else if (top + height > innerHeight - EDGE && at.top - gap - height >= EDGE) top = at.top - gap - height;
  node.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - width - EDGE))}px`;
  node.style.top = `${Math.max(EDGE, Math.min(top, innerHeight - height - EDGE))}px`;
}
