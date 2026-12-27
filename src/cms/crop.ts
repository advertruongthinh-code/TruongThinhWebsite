// The crop of one placement while a person moves it (cms-editor-media R4). Pure module: the crop frame and the tests share it.
import type { Crop } from "./media-ref.ts";
import { matchesRatio, ratioOf, type Ratio } from "./ratios.ts";

type Box = { width: number; height: number };
type Point = { x: number; y: number };
/** `step`: how many times the ratio fits in the crop, so every crop has it to the pixel. The centre is in px of the original. */
export interface CropView { ratio: Ratio; step: number; x: number; y: number }

const ZOOM_MAX = 8;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
const most = ({ width, height }: Box, [w, h]: Ratio) => Math.max(1, Math.floor(Math.min(width / w, height / h)));
const least = (media: Box, ratio: Ratio) => Math.max(1, Math.ceil(most(media, ratio) / ZOOM_MAX));

/** Keeps the crop inside the photo. */
function inside(media: Box, { ratio, step, x, y }: CropView): CropView {
  const size = clamp(Math.round(step), least(media, ratio), most(media, ratio));
  const [w, h] = [ratio[0] * size, ratio[1] * size];
  return { ratio, step: size, x: clamp(x, w / 2, media.width - w / 2), y: clamp(y, h / 2, media.height - h / 2) };
}

/** The largest crop in the middle. */
export const wholeView = (media: Box, ratio: Ratio): CropView => inside(media, { ratio, step: Infinity, x: media.width / 2, y: media.height / 2 });
/** A placement as it is; one that has none of the ratios (a photo from before the CMS) starts from the nearest. */
export function viewOf(media: Box, ratios: readonly Ratio[], crop?: Crop): CropView {
  const now = crop ?? [0, 0, media.width, media.height];
  const off = ([w, h]: Ratio) => Math.abs(Math.log(ratioOf(now) / (w / h)));
  const ratio = ratios.find((one) => matchesRatio(now, one)) ?? ratios.toSorted((a, b) => off(a) - off(b))[0];
  return inside(media, { ratio, step: Math.min(now[2] / ratio[0], now[3] / ratio[1]), x: now[0] + now[2] / 2, y: now[1] + now[3] / 2 });
}
export function cropOf({ ratio, step, x, y }: CropView): Crop {
  const [w, h] = [ratio[0] * step, ratio[1] * step];
  return [Math.floor(x - w / 2), Math.floor(y - h / 2), w, h];
}
/** Moves the crop by px of the original. */
export const movedBy = (media: Box, view: CropView, dx: number, dy: number): CropView => inside(media, { ...view, x: view.x + dx, y: view.y + dy });
/** Zooms by `factor`, at least one step; `at` (a point of the original) stays where it is in the frame. */
export function zoomedAt(media: Box, view: CropView, factor: number, at: Point = view): CropView {
  const wanted = view.step / factor;
  const next = factor > 1 ? Math.min(view.step - 1, wanted) : Math.max(view.step + 1, wanted);
  const step = inside(media, { ...view, step: next }).step;
  return inside(media, { ...view, step, x: at.x + (view.x - at.x) * step / view.step, y: at.y + (view.y - at.y) * step / view.step });
}
/** Another ratio, with the same centre and the same zoom. */
export const withRatio = (media: Box, view: CropView, ratio: Ratio): CropView => inside(media, { ...view, ratio, step: most(media, ratio) * view.step / most(media, view.ratio) });
/** 1 for the largest crop. */
export const zoomOf = (media: Box, { ratio, step }: CropView): number => most(media, ratio) / step;
