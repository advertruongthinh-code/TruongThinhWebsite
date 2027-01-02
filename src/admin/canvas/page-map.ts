// The map of a page beside the canvas (cms-viewports R5): how it lies in its strip, and its picture. The numbers are pure; the picture is drawn from
// the page that is open in a viewport, so it costs no page of its own.
import { clamp } from "../ui/motion.ts";

export const WIDTH = 88; // px of the strip

/** Not for a page with a masonry, which a small picture of says nothing about, nor for the menu, which lies over its page. */
export const hasPageMap = (at: string) => !/^(advertising-card|menu):/.test(at);

/** `scale`: strip px for a page px. `room`: height of the strip, `height`: of the whole map, `box`: of what is in sight, `end`: the last scroll. */
export interface PageMap { scale: number; room: number; height: number; box: number; end: number; seen: number }
export function mapOf({ page, seen, width, room }: { page: number; seen: number; width: number; room: number }): PageMap {
  const scale = WIDTH / width;
  return { scale, room, height: page * scale, box: Math.min(seen, page) * scale, end: Math.max(0, page - seen), seen };
}
/** How far a map that is longer than its strip has gone up at this scroll. */
export const shiftOf = ({ height, room, end }: PageMap, y: number) => (end ? Math.max(0, height - room) * y / end : 0);
/** Where the box of what is in sight begins in the strip. */
export const topOf = (map: PageMap, y: number) => y * map.scale - shiftOf(map, y);
export const pageAt = (map: PageMap, y: number, at: number) => (at + shiftOf(map, y)) / map.scale;
/** The scroll after a press at `at`: that part of the page comes to the middle, unless it is in sight. */
export function pressed(map: PageMap, y: number, at: number) {
  const top = topOf(map, y);
  return at >= top && at <= top + map.box ? y : clamp(pageAt(map, y, at) - map.seen / 2, 0, map.end);
}
/** The scroll that keeps the box under a pointer that went `by` px from where the scroll was `from`. */
export const dragged = (map: PageMap, from: number, by: number) => (map.end ? clamp(from + by * map.end / topOf(map, map.end), 0, map.end) : 0);

type Page = Window & { TruongThinhMotion: { getLogicalScroll: () => number }; TTOverlay: { goneUp: () => number } };
export const scrollOf = (doc: Document) => (doc.defaultView as unknown as Page).TruongThinhMotion.getLogicalScroll();

/** Draws what a page shows: its colours, the photos that are loaded, and a bar for each line of words. What is fixed on the screen is no part of it. */
export function drawPage(doc: Document, canvas: HTMLCanvasElement, { scale, height }: PageMap) {
  const win = doc.defaultView!;
  const from = (win as unknown as Page).TTOverlay.goneUp();
  const ratio = Math.min(canvas.ownerDocument.defaultView!.devicePixelRatio, 16384 / height); // a canvas has no more px than that
  Object.assign(canvas, { width: WIDTH * ratio, height: height * ratio });
  Object.assign(canvas.style, { height: `${height}px` });
  const pen = canvas.getContext("2d")!;
  pen.scale(scale * ratio, scale * ratio);
  const line = doc.createRange();
  const paint = (node: Element) => {
    const { display, position, backgroundColor, color, overflowY } = win.getComputedStyle(node);
    if (display === "none" || position === "fixed") return;
    const { x, top, width, height } = node.getBoundingClientRect();
    const y = top + from;
    pen.fillStyle = backgroundColor;
    pen.fillRect(x, y, width, height);
    if (node.matches("img, video, svg")) return picture(node, x, y, width, height, color);
    pen.save();
    if (overflowY !== "visible" && node !== doc.body && node !== doc.documentElement) {
      pen.beginPath();
      pen.rect(x, y, width, height);
      pen.clip();
    }
    for (const child of node.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) paint(child as Element);
      else if (child.nodeType === Node.TEXT_NODE && (child as Text).data.trim()) {
        line.selectNodeContents(child);
        pen.fillStyle = color;
        for (const { x, top, width, height } of line.getClientRects()) pen.fillRect(x, top + from + height / 4, width, height / 2);
      }
    }
    pen.restore();
  };
  // A photo fills its frame and is cut at the edges, as on the site; one that is not there yet is a grey field.
  function picture(node: Element, x: number, y: number, width: number, height: number, color: string) {
    const own = node.matches("img") ? [(node as HTMLImageElement).naturalWidth, (node as HTMLImageElement).naturalHeight] : [(node as HTMLVideoElement).videoWidth, (node as HTMLVideoElement).videoHeight];
    const [w, h] = own;
    if (w && width && height) {
      const zoom = Math.max(width / w, height / h);
      return pen.drawImage(node as HTMLImageElement, (w - width / zoom) / 2, (h - height / zoom) / 2, width / zoom, height / zoom, x, y, width, height);
    }
    pen.globalAlpha = 0.15;
    pen.fillStyle = color;
    pen.fillRect(x, y, width, height);
    pen.globalAlpha = 1;
  }
  paint(doc.body);
}
