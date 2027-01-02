// The photo of the page that is picked, and the crop frame on it (cms-editor-media R4): which one, and what its crop writes into the draft.
import { useSyncExternalStore } from "react";
import type { Block, CardData, CardMedia, Media, PageData, RecordType, SlotValue } from "../../cms/contract.ts";
import { frameOf, setCardCrop } from "../../cms/card-model.ts";
import { cropOf, viewOf, withRatio, type CropView } from "../../cms/crop.ts";
import type { Crop, MediaRef } from "../../cms/media-ref.ts";
import { photoAt, setPhoto, type PageMedia } from "../../cms/page-model.ts";
import type { Place } from "../../cms/place.ts";
import { allowedRatios, slotRatio, wideFrame, type Ratio } from "../../cms/ratios.ts";
import { SLOTS } from "../../cms/slots.generated.ts";
import { store } from "../app/store.ts";
import { session } from "../drafts.js";
import { fit, type Rect } from "./geometry.ts";
import { boxOf, canvasNow, change, keyNow } from "./store.ts";
import { cameraOf, shownHere, type Camera } from "./views.ts";

/** `tab`: the canvas it is on (store.ts). `rect`: its frame in px of the page, in the viewport `view`; without one (a photo of a card) in px of the canvas on screen.
 * `seen`: what the page shows of it in that viewport, where the frame of the page has another shape. */
export interface Photo { at: string; tab: string; view?: string; rect: Rect; seen?: Rect; ref: MediaRef; media: Media; ratios: readonly Ratio[]; wide?: ReturnType<typeof wideFrame>; write: (view: CropView) => void }
/** The photo or the video that was pressed last, while its block, or its slot, stays the selected one (cms-viewports R7). */
export interface Picked { view: string; block: number | string; nth: number }
type Open = { record: { type: RecordType; id: string } | null; data: { blocks: Block[]; slots?: Record<string, SlotValue>; mediaItems?: CardMedia[] }; media: PageMedia[] | null; mediaById: Map<string | undefined, Media> };

const SMALL = 360; // px on screen: under it the canvas comes closer
const BAR = 72; // room for the bar under the frame

let photo: Photo | null = null;
let picked: Picked | null = null;
let before: { tab: string; camera: Camera | null } | null = null;
const listeners = new Set<() => void>();
const show = (next: Photo | null) => {
  photo = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const usePhoto = () => useSyncExternalStore(subscribe, () => photo);
export const usePicked = () => useSyncExternalStore(subscribe, () => picked);
/** The one that is picked is of the place that was selected before; an input of its own block leaves it (cms-editor R11). */
export const leavePicked = (place: Place | null, by?: unknown) => { if (by !== "props" || picked?.block !== place?.block) dropPicked(); };
export function dropPicked() {
  picked = null;
  show(photo);
}

/** The ratios that a photo of the page can be cropped to; null where it is not cropped. */
export function ratiosOf({ type, id }: { type: RecordType; id: string }, data: Pick<PageData, "blocks"> & Pick<CardData, "mediaItems">, block: number | string, nth: number) {
  if (block === "mediaItems") return [frameOf(data.mediaItems!)].filter((ratio) => ratio !== undefined);
  if (typeof block !== "string") return allowedRatios(type, data.blocks?.[block], nth);
  const slot = SLOTS[id][block];
  return slot.kind === "media" ? [slotRatio(slot.ratio ?? 1)] : null;
}
/** The frame of a photo on the page; `hold`: which point of the photo it keeps, in percent, where it cuts some off. */
export type Shown = Rect & { hold: number[] };
/** All of a photo of that ratio, of which `frame` shows a part. */
function whole(frame: Shown, [w, h]: Ratio): Rect {
  const scale = Math.max(frame.width / w, frame.height / h);
  const [width, height] = [w * scale, h * scale];
  return { x: frame.x + (frame.width - width) * frame.hold[0] / 100, y: frame.y + (frame.height - height) * frame.hold[1] / 100, width, height };
}
/** `count`: photos the page shows in that block; another number than the draft has means that they cannot be told apart. */
export const knows = (data: Parameters<typeof photoAt>[0], block: number | string, nth: number, count: number) => Boolean(photoAt(data, block, nth) && !photoAt(data, block, count) && photoAt(data, block, count - 1));
export function openPhoto(view: string, block: number | string, nth: number, count: number, frame: Shown) {
  const { record, data, mediaById } = session.state as unknown as Open;
  const ref = photoAt(data, block, nth);
  const media = mediaById.get(ref?.mediaId);
  if (!record || !ref || !knows(data, block, nth, count)) return;
  const ratios = ratiosOf(record, data, block, nth);
  picked = { view, block, nth };
  if (!media || media.kind === "video" || !ratios?.length) return show(null); // a video is not cropped
  const slot = typeof block === "string"; // a standard page has frames of other shapes than its photos
  const rect = slot ? whole(frame, ratios[0]) : frame;
  const canvas = canvasNow();
  const box = boxOf();
  const home = shownHere(canvas, view); // a panel of its own shows as much of it as it can
  before = null;
  if (home && rect.width * cameraOf(canvas, box).zoom < SMALL) {
    before = { tab: keyNow(), camera: canvas.camera };
    change((now) => ({ ...now, camera: fit([{ ...rect, x: home.x + rect.x, y: home.y + rect.y }], { width: box.width, height: box.height - BAR }) }));
  }
  show({ at: store.get().page, tab: keyNow(), view, rect, seen: slot ? frame : undefined, ref, media, ratios, wide: slot ? null : wideFrame(data.blocks[block], nth), write: (crop) => writePhoto(block, nth, crop) });
}
/** The crop frame of a photo of a card (cms-editor-media R6, R7), which has no place on the page: it is in the middle of the canvas. */
export function openCardPhoto(ref: MediaRef, media: Media, ratio: Ratio, write: (crop: Crop) => void) {
  const box = boxOf();
  const room = { width: box.width * 0.8, height: box.height * 0.8 - BAR };
  const step = Math.min(room.width / ratio[0], room.height / ratio[1]);
  const [width, height] = [ratio[0] * step, ratio[1] * step];
  before = null;
  show({ at: store.get().page, tab: keyNow(), rect: { x: (box.width - width) / 2, y: (box.height - BAR - height) / 2, width, height }, ref, media, ratios: [ratio], write: (view) => write(cropOf(view)) });
}
export function closePhoto() {
  if (!photo) return;
  show(null);
  if (before) change((now) => ({ ...now, camera: before!.camera }), before.tab);
}

export function savePhoto(view: CropView) {
  const { ref, write } = photo!;
  closePhoto();
  if (String(ref.crop) !== String(cropOf(view))) write(view);
}
/** Writes the crop; the other photo of an equal pair takes the same ratio (R4). */
function writePhoto(block: number | string, nth: number, view: CropView) {
  session.mutate((now) => {
    const draft = now as unknown as Open;
    if (block === "mediaItems") return setCardCrop(draft.data as unknown as CardData, draft.data.mediaItems![nth].id!, cropOf(view));
    setPhoto(draft, block, nth, { crop: cropOf(view) });
    if (typeof block === "string") return;
    const { type, layout, images = [] } = draft.data.blocks[block];
    if (type !== "media-pair" || layout !== "equal") return;
    const media = draft.mediaById.get(images[1 - nth].mediaId);
    if (!media) return;
    const other = viewOf(media, allowedRatios(draft.record!.type, draft.data.blocks[block], 1 - nth)!, images[1 - nth].crop as Crop | undefined);
    setPhoto(draft, block, 1 - nth, { crop: cropOf(withRatio(media, other, view.ratio)) });
  });
}
