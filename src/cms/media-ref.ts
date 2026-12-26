// Media placements of CMS records (cms-plan Q6): variant keys, where each record type holds media, and how the Worker
// rewrites a placement from its media record. Pure module: Worker, build and browser use crypto.subtle, never node:crypto.
import type { Media, RecordData, RecordType } from "./contract.ts";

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
  focal?: { x: number; y: number };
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

// Placements of one record, in traversal order; each entry is the object inside `data` (mutating it edits the record).
// Refs of unchecked data are unchecked too. Keep Loose, not unknown, in the second overload: TypeScript would prefer unknown for typed data.
export function mediaRefs(type: RecordType, data: RecordData | null | undefined): MediaRef[];
export function mediaRefs(type: RecordType, data: Loose): Raw<MediaRef>[];
export function mediaRefs(type: RecordType, data: unknown): Raw<MediaRef>[] {
  if (!isObject(data)) return [];
  if (type === "news" || type === "project") return [
    ...(isObject(data.cover) ? [data.cover] : []),
    ...list(data.blocks).flatMap((block) => [...(isObject(block.image) ? [block.image] : []), ...list(block.images)]),
    ...(type === "project" && isObject(data.card) ? list(data.card.media) : []),
  ];
  if (type === "advertising-card") return [...(isObject(data.media) ? [data.media] : []), ...list(data.mediaItems)];
  if (type === "hero-slide" || type === "client-logo") return [data];
  // Image slots of a standard page: the slot objects that are not text (K7). An empty one places nothing: the page shows its placeholder.
  if (type === "page-copy") return Object.values(isObject(data.slots) ? data.slots : {}).filter((slot): slot is Loose => isObject(slot) && !Object.hasOwn(slot, "vi") && Object.keys(slot).length > 0);
  return [];
}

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
