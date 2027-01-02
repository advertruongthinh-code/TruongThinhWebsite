// Page model of the News and project editor (cms-editor R4, CMS plan E13): which media a page holds, which layouts that count
// opens, and how the block chain is rebuilt when the layout or the media list changes. Pure module: the editor and tests import it.
import { LAYOUTS, expandLayout } from "./layouts.ts";
import type { Block, CardData, Media, PageCopyData, PageData, RecordData, RecordType, Text } from "./contract.ts";
import type { LayoutMisfit, LayoutPlan, PageKind } from "./layouts.ts";
import type { Crop, Loose, MediaById, MediaRef } from "./media-ref.ts";
import type { Ratio } from "./ratios.ts";
import { isLegacy } from "./media-ref.ts";
import { matchesRatio, ratioPlacements } from "./ratios.ts";

export const kindOf = (type: RecordType): PageKind => (type === "project" ? "projects" : "news");

// Media of a page in block order, the cover left out: { image } or { video } (what a media block holds).
export interface PageMedia { image?: MediaRef; video?: MediaRef }
export const pageMedia = (page: Pick<PageData, "blocks">): PageMedia[] => (page.blocks ?? []).flatMap((block) => [
  ...(block.image ? [{ image: block.image }] : []),
  ...(block.video ? [{ video: block.video }] : []),
  ...(block.images ?? []).map((image) => ({ image })),
]);

// Whether two media lists hold the same media in the same order.
const mediaKey = (item: PageMedia) => item.image?.mediaId ?? item.video?.mediaId;
export const sameMedia = (a: readonly PageMedia[], b: readonly PageMedia[]) => a.length === b.length && a.every((item, index) => mediaKey(item) === mediaKey(b[index]));

// Layout tab rows of a kind for a media count (R4): open, or what is missing or too much. The lowest layout always opens.
export function layoutChoices(kind: PageKind, count: number) {
  const rows = Object.entries(LAYOUTS).filter(([, row]) => row.kind === kind);
  const lowest = Math.min(...rows.map(([, row]) => row.min));
  return rows.map(([id, { min, max }]) => ({
    id, min, max,
    open: (count >= min && count <= max) || (min === lowest && count < min),
    note: count < min && min !== lowest ? `thêm ${min - count} media để mở` : count > max ? `bớt ${count - max} media hoặc chọn layout lớn hơn` : "",
  }));
}

const SIGNATURE = /^([a-z-]+)(?::([a-z0-9-]+))?(?:#(\d+))?$/;

// Blocks every layout of a kind ends with: the Layout tab thumbnail leaves them out so the layouts differ at a glance.
const SHARED_END = new Set(["contact-quick", "news-cards", "cta-arrow", "project-slider"]);

// What the Layout tab thumbnail draws for `layoutId` (R4): the block chain top to bottom, the page's media count clamped into the
// layout's range so each media block shows its real number of frames; the optional quote only when the page has one.
export function layoutSketch(layoutId: string, count: number, withQuote: boolean) {
  const { min, max } = LAYOUTS[layoutId];
  // The clamped count always fits, and every signature is one the layout table wrote.
  return (expandLayout(layoutId, Math.min(max, Math.max(min, count))) as LayoutPlan).blocks
    .map(({ signature, optional }) => {
      const [, type, extra, frames] = SIGNATURE.exec(signature) as RegExpExecArray;
      return { type, extra, frames: frames === undefined ? 0 : Number(frames), optional };
    })
    .filter(({ type, optional }) => !SHARED_END.has(type) && (!optional || withQuote));
}

const empty = () => ({ vi: "", en: "" });
// A block the new layout needs that the page had none of: text empty, so the Còn thiếu tab lists it.
const DEFAULTS: Record<string, () => Partial<Block>> = {
  paragraph: () => ({ text: empty() }),
  "section-title": () => ({ text: empty() }),
  quote: () => ({ text: empty() }),
  "media-text": () => ({ text: empty() }),
  "hero-project": () => ({ tagline: [empty()] }),
  "facts-grid": () => ({ items: [{ label: empty(), text: empty() }, { label: empty(), text: empty() }] }),
  "contact-quick": () => ({ title: empty() }),
  "cta-arrow": () => ({ text: empty(), hrefVi: "/", hrefEn: "/en/" }),
};

// The block list of `layoutId` holding `media` (items of pageMedia), or { error } when the count does not fit. Blocks of the same
// type keep their text and id in order; media blocks take media in chain order; `quote` stays only if the page has one.
export function relayout(_kind: PageKind, page: Pick<PageData, "blocks">, layoutId: string, media: readonly PageMedia[]): { blocks: Block[]; error?: undefined } | LayoutMisfit | { error: "layout-unknown" | "video-slot" } {
  if (!LAYOUTS[layoutId]) return { error: "layout-unknown" }; // "legacy" pages keep their own blocks until a layout is chosen
  const plan = expandLayout(layoutId, media.length);
  if (plan.error) return plan;
  const old = Map.groupBy(page.blocks ?? [], (block) => block.type);
  const taken = new Set((page.blocks ?? []).map((block) => block.id));
  const freshId = (type: string) => {
    for (let n = 1; ; n += 1) if (!taken.has(`${type}-${n}`)) return taken.add(`${type}-${n}`) && `${type}-${n}`;
  };
  const hasQuote = old.has("quote");
  let next = 0;
  const blocks: Block[] = [];
  for (const { signature, optional } of plan.blocks) {
    const [, type, extra, count] = SIGNATURE.exec(signature) as RegExpExecArray;
    if (optional && !hasQuote) continue;
    const block: Block = { ...(old.get(type)?.shift() ?? { id: freshId(type), type, ...DEFAULTS[type]?.() }) };
    if (count !== undefined) {
      const items = media.slice(next, next + Number(count));
      next += Number(count);
      for (const field of ["image", "images", "video"] as const) delete block[field];
      if (signature !== "media-single:wide#1" && items.some((item) => item.video)) return { error: "video-slot" }; // only a wide single frame holds a video
      if (type === "media-single") Object.assign(block, items[0], { position: extra });
      else if (type === "media-pair" || type === "media-carousel") Object.assign(block, { images: items.map((item) => item.image) }, extra ? { layout: extra } : {});
      else block.image = items[0].image;
    }
    blocks.push(block);
  }
  return { blocks };
}

/** The largest centred crop of a media at a ratio (width / height), whole pixels. */
export function cropTo(media: Pick<Media, "width" | "height">, ratio: number): Crop {
  const width = Math.min(media.width, Math.round(media.height * ratio));
  const height = Math.min(media.height, Math.round(media.width / ratio));
  return media.width / media.height > ratio ? [Math.round((media.width - width) / 2), 0, width, media.height] : [0, Math.round((media.height - height) / 2), media.width, height];
}

const refsOf = (block?: Block): MediaRef[] => (block?.image ? [block.image] : block?.video ? [block.video] : block?.images ?? []);
type Placed = Pick<PageData, "blocks"> & Partial<Pick<PageCopyData, "slots"> & Pick<CardData, "mediaItems">>;
/** The photo, or the video, at a place of the page: its block and its number there, its slot on a standard page, or its number in a card. */
export const photoAt = (page: Placed, block: number | string, nth: number): MediaRef | undefined => (block === "mediaItems" ? page.mediaItems ?? [] : typeof block === "string" ? [page.slots?.[block]] : refsOf(page.blocks?.[block]))[nth];
/** Writes the crop, the kept point or the motion of a photo; the media list keeps its own copy for the next layout. Mutates both. */
export function setPhoto({ data, media }: Listed, block: number | string, nth: number, change: Pick<MediaRef, "crop" | "focal" | "phoneMove">) {
  Object.assign(photoAt(data, block, nth)!, change);
  const listed = media?.[listedAt({ data, media }, block, nth)]?.image;
  if (listed) Object.assign(listed, change);
}
type Listed = { data: Placed; media: PageMedia[] | null };
/** Where the photo, or the video, of that place is in the media list; -1 while the blocks do not follow the list. */
export function listedAt({ data, media }: Listed, block: number | string, nth: number) {
  const ref = photoAt(data, block, nth);
  const at = ref ? pageMedia(data).findIndex(({ image, video }) => (image ?? video) === ref) : -1;
  return at >= 0 && media?.[at] && mediaKey(media[at]) === ref!.mediaId ? at : -1;
}
/** Another photo at that place, in the block and in the list; one that the page has at another place changes places with the photo here.
 * A video comes and goes only at the frame of one media, so nothing changes places with it.
 * Needs `listedAt` >= 0; fitCrops gives them their crops. Mutates both. */
export function swapPhoto({ data, media }: Listed, block: number, nth: number, mediaId: string, kind: "image" | "video" = "image") {
  const at = listedAt({ data, media }, block, nth);
  const here = data.blocks![block];
  if (kind === "video" || here.video) {
    delete here.image;
    delete here.video;
    here[kind] = { mediaId };
    media![at] = { [kind]: { mediaId } };
    return;
  }
  const places = pageMedia(data);
  const twin = media!.findIndex(({ image }, index) => index !== at && image && image.mediaId === mediaId && places[index]?.image?.mediaId === mediaId);
  const old = places[at].image!.mediaId;
  for (const [index, id] of [[at, mediaId], ...(twin < 0 ? [] : [[twin, old] as const])] as [number, string][]) {
    const ref = places[index].image!;
    for (const key of Object.keys(ref) as (keyof MediaRef)[]) delete ref[key];
    ref.mediaId = id;
    media![index] = { image: { mediaId: id } };
  }
}

// Placements the page just got (no crop that fits their frame) get the largest centred crop at the allowed ratio nearest to the
// media's own (E16 lets the owner move it). A seeded placement and the whole frame of a repo media are exempt like ratioErrors.
// Mutates `data`; mediaById holds the media records. The two images of an equal pair share one ratio.
export function fitCrops(type: RecordType, data: RecordData, mediaById: MediaById) {
  const pairs = new Map<number | undefined, Ratio>();
  for (const { ref, ratios, pair } of ratioPlacements(type, data)) {
    const media = isLegacy(ref) ? undefined : mediaById.get(ref.mediaId);
    if (!media || media.kind === "video") continue;
    if (ref.crop && ratios.some((ratio) => matchesRatio(ref.crop as Crop, ratio))) continue;
    if (!ref.crop && media.source === "repo") continue;
    const own = media.width / media.height;
    const [w, h] = pairs.get(pair) ?? ratios.toSorted((a, b) => Math.abs(Math.log(own / (a[0] / a[1]))) - Math.abs(Math.log(own / (b[0] / b[1]))))[0];
    if (pair !== undefined) pairs.set(pair, [w, h]);
    ref.crop = cropTo(media, w / h);
  }
}

// Every { vi, en } text of a block with its path, for the generic text inputs of the Thông tin tab; image refs have altVi, not vi.
export interface BlockText { path: string[]; text: Text }
export function blockTexts(block: unknown, path: string[] = []): BlockText[] {
  if (block === null || typeof block !== "object") return [];
  if (typeof (block as Loose).vi === "string" && typeof (block as Loose).en === "string") return [{ path, text: block as Text }];
  return Object.entries(block).flatMap(([key, value]) => (["image", "images", "video"].includes(key) ? [] : blockTexts(value, [...path, key])));
}
