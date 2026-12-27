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

let dragged: Media | null = null;
/** page-editor.css marks the fields that take the photo. */
export const drag = (record: Media | null) => {
  dragged = record;
  for (const { documentElement } of pages()) documentElement.classList.toggle("is-dragging-photo", record !== null);
};

/** For a photo field: a photo dropped on it counts as picked. */
export const takesPhoto = (onPick: (record: Media) => void, used?: Set<string | undefined>) => ({
  "data-takes-photo": "",
  onDragOver(event: DragEvent) {
    if (dragged && !used?.has(dragged.id)) event.preventDefault();
  },
  onDrop(event: DragEvent) {
    if (!dragged || used?.has(dragged.id)) return;
    event.preventDefault();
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
  drop(win: Window, at: string | number, nth: number, count: number) {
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
