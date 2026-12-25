// Scroll box of the Primary description (owner 2026-10-24), shared with the About timeline text (owner 2026-12-14): the edge
// that still hides content fades to white, and a 4px bar shows the position on hover or keyboard focus and can be dragged.
// Styles: detail.css (`.detail-view__description-*`, `.about-journey__copy*`).

// The fading edges: data-fade-start once scrolled, data-fade-end while content remains.
export const syncScrollFade = (node, before, after) => {
  node.toggleAttribute("data-fade-start", before > 1);
  node.toggleAttribute("data-fade-end", after > 1);
};

// Fades and bar for a vertical scroller; returns the thumb height the drag needs. `box`: the sizes when already read.
export function syncScrollBox(scroller, bar, box = scroller) {
  const { scrollTop, scrollHeight, clientHeight } = box;
  const room = scrollHeight - clientHeight;
  syncScrollFade(scroller, scrollTop, room - scrollTop);
  if (!bar) return 0;
  bar.hidden = room <= 1;
  const thumb = Math.max(24, clientHeight * clientHeight / Math.max(1, scrollHeight));
  bar.style.setProperty("--thumb-height", `${thumb}px`);
  bar.style.setProperty("--thumb-top", `${room > 1 ? scrollTop / room * (clientHeight - thumb) : 0}px`);
  return thumb;
}

// Dragging the thumb moves the text in proportion to what is hidden over the distance the thumb can travel.
export function dragScrollBar(scroller, bar, thumbHeight, signal) {
  bar.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const { scrollTop, scrollHeight, clientHeight } = scroller;
    const ratio = (scrollHeight - clientHeight) / Math.max(1, clientHeight - thumbHeight());
    const move = ({ clientY }) => { scroller.scrollTop = scrollTop + (clientY - event.clientY) * ratio; };
    const end = () => {
      delete bar.dataset.dragging;
      bar.removeEventListener("pointermove", move);
    };
    bar.setPointerCapture(event.pointerId);
    bar.dataset.dragging = "";
    bar.addEventListener("pointermove", move);
    bar.addEventListener("lostpointercapture", end, { once: true });
  }, { signal });
}
