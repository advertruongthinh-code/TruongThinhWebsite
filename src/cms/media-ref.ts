// Media placements of CMS records (cms-plan Q6): variant keys, where each record type holds media, and how the Worker
// rewrites a placement from its media record. Pure module: Worker, build and browser use crypto.subtle, never node:crypto.
import type { Media, RecordData, RecordType } from "./contract.ts";
import { placeOf, type Place } from "./place.ts";

type Point = { x: number; y: number };
export type Crop = [x: number, y: number, w: number, h: number];
// A placement: what the client sends (mediaId, crop) plus what materialize or the seed writes on it.
export interface MediaRef {
  mediaId?: string;
  crop?: Crop;
  src?: string;
  legacySrc?: string;
  width?: number;
  height?: number;
  viewBox?: string | null;
  altVi?: string;
  altEn?: string;
  focal?: Point;
  /** How a hero photo moves on a phone: a slide, or the photo of a project page; without it that one zooms out. */
  phoneMove?: { kind: string; from?: Point; to?: Point };
  // A video: its playlist and the poster; the build picks the files (resolveVideoRungs).
  hlsSrc?: string;
  poster?: string;
  posterSrc?: string; // the same in a card (media-contract.mjs)
}
// The same fields before anything checked their values.
export type Raw<T> = { [K in keyof T]?: unknown };
export type Loose = Record<string, unknown>;
// Media records by id. Any value may be looked up: an id that is missing or not a string reads as unknown media.
export type MediaById = ReadonlyMap<unknown, Media>;
export interface MediaUse { mediaId: string; key: string; crop: string }

export const VARIANT_RECIPE = 1; // bump when sizes, formats or quality change: every key changes
export async function variantKey(hash: string, crop: readonly number[]) {
  const bytes = new TextEncoder().encode(`${hash}|${crop.join(",")}|${VARIANT_RECIPE}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Seed placement still kept byte for byte: legacySrc and no crop sent with it.
export const isLegacy = (ref: Raw<MediaRef>) => ref.legacySrc !== undefined && ref.crop === undefined;
export const isFullCrop = (media: Pick<Media, "width" | "height">, crop?: readonly number[]) => !crop || (crop[0] === 0 && crop[1] === 0 && crop[2] === media.width && crop[3] === media.height);

const isObject = <T>(value: T): value is T & Loose => value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isObject) : []);

// Placements of one record, in traversal order, each with its place (place.ts); `ref` is the object inside `data` (mutating it edits the record).
export interface MediaPlace { ref: Loose; place: Place }
export function mediaPlaces(type: RecordType, data: unknown): MediaPlace[] {
  if (!isObject(data)) return [];
  const one = (ref: unknown, place: Place) => (isObject(ref) ? [{ ref, place }] : []);
  const all = (refs: unknown, place: Place) => list(refs).map((ref, nth) => ({ ref, place: { ...place, nth } }));
  if (type === "news" || type === "project") return [
    ...one(data.cover, { field: "cover" }),
    ...list(data.blocks).flatMap(({ image, video, images }, block) => [...one(image, { block, nth: 0 }), ...one(video, { block, nth: 0 }), ...all(images, { block })]),
    ...(type === "project" && isObject(data.card) ? all(data.card.media, { field: "card" }) : []),
  ];
  if (type === "advertising-card") return [...all(data.mediaItems, { block: "mediaItems" }), ...one(data.media, { block: "mediaItems" })];
  if (type === "hero-slide" || type === "client-logo") return [{ ref: data, place: { block: placeOf(type, "").block } }];
  // The strip of the homepage: the photo of a card, by the project it is of, where it is not the cover.
  if (type === "home-projects") return (Array.isArray(data.ids) ? data.ids : []).flatMap((id, nth) => one(isObject(data.photos) ? data.photos[id as string] : null, { block: `ids.${nth}` }));
  // Image slots of a standard page: the slot objects that are not text (K7). An empty one places nothing: the page shows its placeholder.
  if (type === "page-copy") return Object.entries(isObject(data.slots) ? data.slots : {})
    .flatMap(([block, slot]) => (isObject(slot) && !Object.hasOwn(slot, "vi") && Object.keys(slot).length > 0 ? [{ ref: slot, place: { block, nth: 0 } }] : []));
  return [];
}

// Refs of unchecked data are unchecked too. Keep Loose, not unknown, in the second overload: TypeScript would prefer unknown for typed data.
export function mediaRefs(type: RecordType, data: RecordData | null | undefined): MediaRef[];
export function mediaRefs(type: RecordType, data: Loose): Raw<MediaRef>[];
export function mediaRefs(type: RecordType, data: unknown): Raw<MediaRef>[] {
  return mediaPlaces(type, data).map(({ ref }) => ref);
}

// Every media id a record needs the media record of: the ones it places and the posters of its videos.
export const mediaIds = (type: RecordType, data: RecordData, mediaById: MediaById) => mediaRefs(type, data)
  .flatMap(({ mediaId }) => [mediaId, mediaById.get(mediaId)?.posterId]).filter((id) => id !== undefined);

// Rewrites src, width, height and alts of every placement from its media record; client-sent values are not trusted.
// A placement with legacySrc (seed data) or an unknown mediaId is left as is (shapeErrors reports the unknown id).
// A seeded placement sent back with a crop is being reset: it loses legacySrc and is computed like any other (cms-content R4).
export async function materialize<T extends RecordData>(type: RecordType, data: T, mediaById: MediaById): Promise<{ data: T; uses: MediaUse[] }> {
  const copy = structuredClone(data);
  const uses = new Map<string, MediaUse>();
  for (const ref of mediaRefs(type, copy)) {
    const media = isLegacy(ref) ? undefined : mediaById.get(ref.mediaId);
    if (!media) continue;
    delete ref.legacySrc;
    // A video is never cropped. Its poster is the whole photo that was uploaded with it.
    if (media.kind === "video") {
      const poster = mediaById.get(media.posterId);
      const files = await Promise.all([media, ...(poster ? [poster] : [])].map(async ({ id, hash, width, height }) => ({ mediaId: id, key: await variantKey(hash, [0, 0, width, height]), crop: `0,0,${width},${height}` })));
      for (const use of files) uses.set(`${use.mediaId}|${use.key}`, use);
      for (const field of ["src", "poster", "posterSrc", "crop"] as const) delete ref[field];
      const still = poster && `/v/${files[1].key}/${poster.id}.webp`;
      Object.assign(ref, { hlsSrc: `/v/${files[0].key}/master.m3u8`,
        ...(poster && (type === "advertising-card" ? { posterSrc: still, posterWidth: poster.width, posterHeight: poster.height, durationSeconds: media.duration } : { poster: still })), width: media.width, height: media.height, altVi: media.altVi, altEn: media.altEn });
      continue;
    }
    // A logo is never cropped: its one variant is the whole SVG, and the record keeps only src and viewBox (K9).
    const logo = type === "client-logo";
    const crop: Crop = !logo && ref.crop || [0, 0, media.width, media.height];
    const key = media.source === "repo" && isFullCrop(media, crop) ? "" : await variantKey(media.hash, crop);
    const src = key ? `/v/${key}/${media.id}.${logo ? "svg" : "webp"}` : media.path;
    if (logo) Object.assign(ref, { src, viewBox: media.viewBox });
    else Object.assign(ref, { crop, src, width: crop[2], height: crop[3], altVi: media.altVi, altEn: media.altEn });
    uses.set(`${media.id}|${key}`, { mediaId: media.id, key, crop: key ? crop.join(",") : "" });
  }
  return { data: copy, uses: [...uses.values()] };
}
