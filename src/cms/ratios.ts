// Allowed crop ratios per placement (layout-library R7, cms-plan part 2 E10). Pure module: Worker, build and editor share it.
import { isFullCrop, isLegacy } from "./media-ref.ts";
import type { Block, RecordData, RecordError, RecordType } from "./contract.ts";
import type { Loose, MediaById, MediaRef, Raw } from "./media-ref.ts";

export type Ratio = readonly [w: number, h: number];

export const RATIO_TOLERANCE = 0.01;
const R = (w: number, h: number): Ratio => [w, h];
const WIDE = [R(3, 2), R(4, 3), R(16, 9), R(1, 1)];
const TWO_THIRDS = [R(3, 2), R(4, 3), R(1, 1)];
// Card frames of the masonry (Advertising and project cards, media-card R1).
export const CARD_RATIOS = [R(3, 2), R(2, 3), R(1, 1), R(4, 3), R(3, 4), R(4, 5), R(16, 9), R(2, 1)];
export const RATIOS = {
  "media-single": { wide: WIDE, "left-2-3": TWO_THIRDS, "right-2-3": TWO_THIRDS, video: [R(16, 9)] },
  "media-text": [R(2, 3), R(3, 4)],
  "media-pair": { equal: [R(2, 3), R(3, 4), R(3, 2)], large: [R(3, 2), R(2, 3), R(4, 5)], small: [R(2, 3), R(3, 4), R(1, 1)] },
  "media-carousel": [R(2, 3), R(3, 2), R(3, 4), R(1, 1)],
  card: CARD_RATIOS,
};
// Frame width at the 1920 breakpoint, for the blur warning of the crop editor (E16).
export const FRAME_WIDTH_1920 = { "media-single": { wide: 1500, "left-2-3": 1128, "right-2-3": 1128 }, "media-text": 488, "media-pair": { equal: 733, large: 733, small: 440 }, "media-carousel": 960 };

/** What the wide frame of a placement asks of its crop: px along the side the layout holds, the height for a carousel. */
export function wideFrame(block: Raw<Block>, index: number): { side: 2 | 3; px: number } | null {
  const row = FRAME_WIDTH_1920;
  const px = block.type === "media-single" ? row["media-single"][block.position as keyof (typeof row)["media-single"]]
    : block.type === "media-pair" ? row["media-pair"][block.layout === "equal" ? "equal" : index === (block.layout === "left-large" ? 0 : 1) ? "large" : "small"]
      : block.type === "media-text" || block.type === "media-carousel" ? row[block.type] : undefined;
  return px ? { side: block.type === "media-carousel" ? 3 : 2, px } : null;
}

export const ratioOf = (crop: readonly number[]) => crop[2] / crop[3];
export const matchesRatio = (crop: readonly number[], [w, h]: Ratio) => Math.abs(ratioOf(crop) / (w / h) - 1) <= RATIO_TOLERANCE;
/** A video is not cropped, and the build compares sizes exactly: it goes only where its own frame fits. */
export const isFrameOf = ({ width, height }: { width: number; height: number }, ratios: readonly Ratio[]) => ratios.some(([w, h]) => width * h === height * w);
export const ratioLabel = ([w, h]: Ratio) => `${w}:${h}`;

// Ratios allowed for one placement, or null when the placement has a free frame (cover, hero, slider card, logo, page slot)
// or a position R7 has no row for (media-single 1-2 is not in any locked layout).
export function allowedRatios(type: RecordType, block: "card" | Raw<Block> | null | undefined, index = 0): Ratio[] | null {
  if (block === "card") return CARD_RATIOS;
  if (type !== "news" && type !== "project") return null;
  // An unknown position finds no row.
  if (block?.type === "media-single") return RATIOS["media-single"][block.position as keyof (typeof RATIOS)["media-single"]] ?? null;
  if (block?.type === "media-text" || block?.type === "media-carousel") return RATIOS[block.type];
  if (block?.type !== "media-pair") return null;
  if (block.layout === "equal") return RATIOS["media-pair"].equal;
  const large = block.layout === "left-large" ? 0 : block.layout === "right-large" ? 1 : -1;
  return large < 0 ? null : RATIOS["media-pair"][index === large ? "large" : "small"];
}

const isObject = <T>(value: T): value is T & Loose => value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isObject) : []);

// Placements whose ratio is checked: [{ ref, ratios, where, pair }]; pair groups the two images of an equal pair.
export interface RatioPlacement<R = MediaRef> { ref: R; ratios: Ratio[]; where: string; pair?: number }
export function ratioPlacements(type: RecordType, data: RecordData): RatioPlacement[];
export function ratioPlacements(type: RecordType, data: Loose): RatioPlacement<Raw<MediaRef>>[];
export function ratioPlacements(type: RecordType, data: unknown): RatioPlacement<Raw<MediaRef>>[] {
  if (!isObject(data)) return [];
  if (type === "advertising-card") return [...(isObject(data.media) ? [data.media] : []), ...list(data.mediaItems)].map((ref) => ({ ref, ratios: CARD_RATIOS, where: "card" }));
  if (type !== "news" && type !== "project") return [];
  const places: (Omit<RatioPlacement<Raw<MediaRef>>, "ratios"> & { ratios: Ratio[] | null })[] = list(data.blocks).flatMap((block, at) => [...(isObject(block.image) ? [block.image] : []), ...list(block.images)].map((ref, index) => ({
    ref, ratios: allowedRatios(type, block, index), where: `blocks[${at}]`, ...(block.type === "media-pair" && block.layout === "equal" ? { pair: at } : {}),
  })));
  if (type === "project" && isObject(data.card)) places.push(...list(data.card.media).map((ref) => ({ ref, ratios: CARD_RATIOS, where: "card" })));
  return places.filter(({ ratios }) => ratios) as RatioPlacement<Raw<MediaRef>>[]; // the filter leaves no null
}

// crop-ratio errors (K10): skipped for a seeded placement (legacySrc) and for the whole frame of a media that predates the CMS.
// mediaById: the placed media (unknown ids are reported by shapeErrors already).
export function ratioErrors(type: RecordType, data: Loose, mediaById: MediaById, at: unknown): RecordError[] {
  const errors: RecordError[] = [];
  const pairs = new Map<number, Ratio>();
  for (const { ref, ratios, where, pair } of ratioPlacements(type, data)) {
    const media = isLegacy(ref) ? undefined : mediaById.get(ref.mediaId);
    if (!media || media.kind === "video") continue;
    const crop = Array.isArray(ref.crop) && ref.crop.length === 4 ? ref.crop : [0, 0, media.width, media.height];
    if (media.source === "repo" && isFullCrop(media, crop)) continue;
    const match = ratios.find((ratio) => matchesRatio(crop, ratio));
    if (!match) errors.push({ message: `${at}: ${where}: media ${ref.mediaId} crop must be ${ratios.map(ratioLabel).join(", ")}`, level: "shape", code: "crop-ratio" });
    else if (pair !== undefined) {
      if (pairs.has(pair) && pairs.get(pair) !== match) errors.push({ message: `${at}: ${where}: both images of an equal pair need the same ratio`, level: "shape", code: "crop-ratio" });
      pairs.set(pair, match);
    }
  }
  return errors;
}
