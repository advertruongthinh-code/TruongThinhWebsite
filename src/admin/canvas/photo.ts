// The photo of the page that is picked, and the crop frame on it (cms-editor-media R4): which one, and what its crop writes into the draft.
import { useSyncExternalStore } from "react";
import type { Block, Media, RecordType } from "../../cms/contract.ts";
import { cropOf, viewOf, withRatio, type CropView } from "../../cms/crop.ts";
import type { Crop, MediaRef } from "../../cms/media-ref.ts";
import { photoAt, setCrop, type PageMedia } from "../../cms/page-model.ts";
import { allowedRatios, wideFrame, type Ratio } from "../../cms/ratios.ts";
import { session } from "../drafts.js";
import { fit, type Rect } from "./geometry.ts";
import { box, canvasNow, change } from "./store.ts";
import { cameraOf, type Camera } from "./views.ts";

/** `rect`: its frame in px of the page, in the viewport `view`. */
export interface Photo { view: string; block: number; nth: number; rect: Rect; ref: MediaRef; media: Media; ratios: Ratio[]; wide: ReturnType<typeof wideFrame> }
/** The photo that was pressed last, while its block stays the selected one (cms-viewports R7). */
export type Picked = Pick<Photo, "view" | "block" | "nth">;
type Open = { record: { type: RecordType } | null; data: { blocks: Block[] }; media: PageMedia[] | null; mediaById: Map<string | undefined, Media> };

const SMALL = 360; // px on screen: under it the canvas comes closer
const BAR = 72; // room for the bar under the frame

let photo: Photo | null = null;
let picked: Picked | null = null;
let before: { camera: Camera | null } | null = null;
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
  if (!media || !ratios) return show(null);
  const canvas = canvasNow();
  const home = canvas.views.find(({ id }) => id === view)!;
  before = null;
  if (rect.width * cameraOf(canvas, box).zoom < SMALL) {
    before = { camera: canvas.camera };
    change((now) => ({ ...now, camera: fit([{ ...rect, x: home.x + rect.x, y: home.y + rect.y }], { width: box.width, height: box.height - BAR }) }));
  }
  show({ view, block, nth, rect, ref, media, ratios, wide: wideFrame(data.blocks[block], nth) });
}
export function closePhoto() {
  if (!photo) return;
  show(null);
  if (before) change((now) => ({ ...now, camera: before!.camera }));
}

/** Writes the crop; the other photo of an equal pair takes the same ratio (R4). */
export function savePhoto(view: CropView) {
  const { block, nth, ref } = photo!;
  const crop = cropOf(view);
  closePhoto();
  if (String(ref.crop) === String(crop)) return;
  session.mutate((now) => {
    const draft = now as unknown as Open;
    setCrop(draft, block, nth, crop);
    const { type, layout, images = [] } = draft.data.blocks[block];
    if (type !== "media-pair" || layout !== "equal") return;
    const media = draft.mediaById.get(images[1 - nth].mediaId);
    if (!media) return;
    const other = viewOf(media, allowedRatios(draft.record!.type, draft.data.blocks[block], 1 - nth)!, images[1 - nth].crop as Crop | undefined);
    setCrop(draft, block, 1 - nth, cropOf(withRatio(media, other, view.ratio)));
  });
}
