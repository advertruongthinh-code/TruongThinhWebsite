// A photo on its way from the library (cms-editor-media R1): the fields and the places of the page that take it.
import type { DragEvent } from "react";
import { swapCardMedia } from "../../cms/card-model.ts";
import type { CardData, Media, RecordType, SlotValue } from "../../cms/contract.ts";
import { cropTo, fitCrops, listedAt, photoAt, swapPhoto, type PageMedia } from "../../cms/page-model.ts";
import { SLOTS } from "../../cms/slots.generated.ts";
import { sessionOf } from "../app/open-records.ts";
import { recordAt } from "../canvas/preview.ts";
import { workIn } from "../dock/controller.ts";
import { pages } from "../dock/popout.ts";
import { session } from "../drafts.js";
import { select } from "../state.js";
import { MOVE, still } from "../ui/motion.ts";

let dragged: Media | null = null;
let grip: { photo: HTMLElement; x: number; y: number } | null = null; // the small photo on its way, and where the pointer holds it; null once it is dropped

/** For a tile of the library: its photo can be dragged, and only the photo. page-editor.css marks the fields that take it. */
export const givesPhoto = (record: Media) => ({
  draggable: true,
  onDragStart(event: DragEvent) {
    const photo = event.currentTarget.firstElementChild as HTMLElement;
    const { left, top, right, bottom } = photo.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) return event.preventDefault();
    grip = { photo, x: x - left, y: y - top };
    event.dataTransfer.setDragImage(photo, grip.x, grip.y);
    mark(record);
  },
  onDragEnd(event: DragEvent) {
    if (grip) slide(event, grip.photo, grip.photo.getBoundingClientRect()); // nothing took it: it goes back
    mark(null);
  },
});
const mark = (record: Media | null) => {
  dragged = record;
  for (const { documentElement } of pages()) documentElement.classList.toggle("is-dragging-photo", record !== null);
};
/** The photo goes from the pointer to `to`, a box in the window that `beside` is in. */
function slide({ clientX, clientY }: { clientX: number; clientY: number }, beside: Element, to: Box) {
  const { photo, x, y } = grip!;
  grip = null;
  if (still()) return;
  const copy = beside.ownerDocument.importNode(photo) as HTMLElement;
  copy.className = "photo-slide";
  beside.ownerDocument.body.append(copy);
  const boxOf = ({ left, top, width, height }: Box) => ({ left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  const done = () => copy.remove();
  copy.animate([boxOf({ left: clientX - x, top: clientY - y, width: photo.clientWidth, height: photo.clientHeight }), boxOf(to)], MOVE).finished.then(done, done);
}
type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;

/** For a photo field: a photo dropped on it counts as picked. */
export const takesPhoto = (onPick: (record: Media) => void, used?: Set<string | undefined>) => ({
  "data-takes-photo": "",
  onDragOver(event: DragEvent) {
    if (dragged && !used?.has(dragged.id)) event.preventDefault();
  },
  onDrop(event: DragEvent) {
    if (!dragged || used?.has(dragged.id)) return;
    event.preventDefault();
    const field = event.currentTarget;
    slide(event, field, (field.querySelector(".media-row--slot > .media-row__thumb") ?? field).getBoundingClientRect());
    onPick(dragged);
  },
});

/** Another photo, or a video, at a place of the page in hand; its crop is the largest one of the frame there. Needs `listedAt` >= 0. */
export function replacePhoto(block: number, nth: number, record: Media) {
  session.addMediaRecord(record);
  session.mutate((draft) => {
    swapPhoto(draft, block, nth, record.id, record.kind === "video" ? "video" : "image");
    fitCrops(draft.record.type, draft.data, draft.mediaById);
  });
}

type Open = { record: { type: RecordType; id: string } | null; data: { blocks: never[]; slots: Record<string, SlotValue> }; media: PageMedia[] | null };
/** What a drop does at a slot, or at photo `nth` of the `count` that the page shows in a block; undefined where the photo cannot go. */
function dropAt(win: Window, at: string | number, nth: number, count: number) {
  const { record, data, media } = sessionOf(recordAt(win))!.state as unknown as Open;
  const photo = dragged;
  if (!photo || !record) return;
  if (typeof at === "number") return listedAt({ data, media }, at, nth) >= 0 && !photoAt(data, at, count) && photoAt(data, at, count - 1) ? () => replacePhoto(at, nth, photo) : undefined;
  if (at === "mediaItems") {
    const card = data as unknown as CardData;
    if (photo.kind === "video" || !card.mediaItems?.[nth] || card.mediaItems.some(({ mediaId }) => mediaId === photo.id)) return;
    return () => {
      session.addMediaRecord(photo);
      session.mutate((draft) => swapCardMedia(draft.data as unknown as CardData, nth, photo));
    };
  }
  const slot = record.type === "page-copy" ? SLOTS[record.id][at] : undefined;
  if (!slot || slot.kind === "text") return;
  return () => {
    session.addMediaRecord(photo);
    session.mutate((draft) => { (draft.data as unknown as Open["data"]).slots[at] = { mediaId: photo.id, crop: cropTo(photo, slot.ratio ?? 1) }; });
  };
}
// overlay.js asks from inside the page.
Object.assign(window, { TTDrop: {
  takes: (win: Window, at: string | number, nth: number, count: number) => Boolean(dropAt(win, at, nth, count)),
  /** `to`: the frame of the photo on the page, `event`: the drop there. */
  drop(win: Window, at: string | number, nth: number, count: number, to: Box, event: DragEvent["nativeEvent"]) {
    const { left, top, width } = win.frameElement!.getBoundingClientRect();
    const zoom = width / win.innerWidth;
    slide({ clientX: left + event.clientX * zoom, clientY: top + event.clientY * zoom }, win.frameElement!, { left: left + to.left * zoom, top: top + to.top * zoom, width: to.width * zoom, height: to.height * zoom });
    workIn(win.frameElement!); // now its record is the one in hand
    dropAt(win, at, nth, count)?.();
    select({ block: at, nth }, { by: win });
  },
} });

/** A file dropped beside the place for it would open in this window in place of the CMS. */
export function keepPage(win: Window) {
  for (const name of ["dragover", "drop"] as const) win.addEventListener(name, (event) => {
    if (event.dataTransfer?.types.includes("Files") && !(event.target as Element).closest?.("input[type=file]")) event.preventDefault();
  });
}
