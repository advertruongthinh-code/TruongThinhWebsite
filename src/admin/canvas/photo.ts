// The photo of the page that is picked, and the crop frame on it (cms-editor-media R4): which one, and what its crop writes into the draft.
import { useSyncExternalStore } from "react";
import type { Block, Media, RecordType } from "../../cms/contract.ts";
import { cropOf, viewOf, withRatio, type CropView } from "../../cms/crop.ts";
import type { Crop, MediaRef } from "../../cms/media-ref.ts";
import { photoAt, setPhoto, type PageMedia } from "../../cms/page-model.ts";
import { allowedRatios, wideFrame, type Ratio } from "../../cms/ratios.ts";
import { store } from "../app/store.ts";
import { session } from "../drafts.js";
import { fit, type Rect } from "./geometry.ts";
import { boxOf, canvasNow, change, keyNow } from "./store.ts";
import { cameraOf, type Camera } from "./views.ts";

/** `tab`: the canvas it is on (store.ts). `rect`: its frame in px of the page, in the viewport `view`; without one (a photo of a card) in px of the canvas on screen. */
export interface Photo { at: string; tab: string; view?: string; rect: Rect; ref: MediaRef; media: Media; ratios: readonly Ratio[]; wide?: ReturnType<typeof wideFrame>; write: (view: CropView) => void }
/** The photo or the video that was pressed last, while its block stays the selected one (cms-viewports R7). */
export interface Picked { view: string; block: number; nth: number }
type Open = { record: { type: RecordType } | null; data: { blocks: Block[] }; media: PageMedia[] | null; mediaById: Map<string | undefined, Media> };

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
export function dropPicked() {
  picked = null;
  show(photo);
}

/** `count`: photos the page shows in that block; another number than the draft has means that they cannot be told apart. */
export function openPhoto(view: string, block: number, nth: number, count: number, rect: Rect) {
  const { record, data, mediaById } = session.state as unknown as Open;
  const ref = photoAt(data, block, nth);
  const media = mediaById.get(ref?.mediaId);
  const ratios = record && allowedRatios(record.type, data.blocks[block], nth);
  if (!ref || photoAt(data, block, count) || !photoAt(data, block, count - 1)) return;
  picked = { view, block, nth };
  if (!media || media.kind === "video" || !ratios) return show(null); // a video is not cropped
  const canvas = canvasNow();
  const box = boxOf();
  const home = canvas.views.find(({ id }) => id === view); // none: it is in a panel of its own, which shows as much of it as it can
  before = null;
  if (home && rect.width * cameraOf(canvas, box).zoom < SMALL) {
    before = { tab: keyNow(), camera: canvas.camera };
    change((now) => ({ ...now, camera: fit([{ ...rect, x: home.x + rect.x, y: home.y + rect.y }], { width: box.width, height: box.height - BAR }) }));
  }
  show({ at: store.get().at, tab: keyNow(), view, rect, ref, media, ratios, wide: wideFrame(data.blocks[block], nth), write: (crop) => writePhoto(block, nth, crop) });
}
/** The crop frame of a photo of a card (cms-editor-media R6, R7), which has no place on the page: it is in the middle of the canvas. */
export function openCardPhoto(ref: MediaRef, media: Media, ratio: Ratio, write: (crop: Crop) => void) {
  const box = boxOf();
  const room = { width: box.width * 0.8, height: box.height * 0.8 - BAR };
  const step = Math.min(room.width / ratio[0], room.height / ratio[1]);
  const [width, height] = [ratio[0] * step, ratio[1] * step];
  before = null;
  show({ at: store.get().at, tab: keyNow(), rect: { x: (box.width - width) / 2, y: (box.height - BAR - height) / 2, width, height }, ref, media, ratios: [ratio], write: (view) => write(cropOf(view)) });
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
function writePhoto(block: number, nth: number, view: CropView) {
  session.mutate((now) => {
    const draft = now as unknown as Open;
    setPhoto(draft, block, nth, { crop: cropOf(view) });
    const { type, layout, images = [] } = draft.data.blocks[block];
    if (type !== "media-pair" || layout !== "equal") return;
    const media = draft.mediaById.get(images[1 - nth].mediaId);
    if (!media) return;
    const other = viewOf(media, allowedRatios(draft.record!.type, draft.data.blocks[block], 1 - nth)!, images[1 - nth].crop as Crop | undefined);
    setPhoto(draft, block, 1 - nth, { crop: cropOf(withRatio(media, other, view.ratio)) });
  });
}
