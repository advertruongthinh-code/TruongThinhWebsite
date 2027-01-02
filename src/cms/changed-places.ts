// Where two versions of a record differ on its page (the map of the page, cms-editor R4). Pure module.
import type { RecordData, RecordType, StripData } from "./contract.ts";
import type { Loose } from "./media-ref.ts";
import { placeName } from "./place-names.ts";
import { placeOf, type Place } from "./place.ts";
import { CHANNEL_NAMES, CTA_NAMES } from "./site-model.ts";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** One place for each block, slot, photo or item that differs; none for what the page does not show, as a link. */
export function changedPlaces(type: RecordType, before: RecordData, after: RecordData): Place[] {
  if (type === "home-projects") return (after as StripData).ids.flatMap((id, nth) => (id === (before as StripData).ids[nth] && same((after as StripData).photos?.[id], (before as StripData).photos?.[id]) ? [] : [placeOf(type, `ids.${nth}`)]));
  const was = before as Loose;
  const fields = Object.entries(after).flatMap(([key, value]) => (same(value, was[key]) ? []
    : value !== null && typeof value === "object" ? Object.entries(value).flatMap(([name, item]) => (same(item, (was[key] as Loose | undefined)?.[name]) ? [] : [`${key}.${name}`])) : [key]));
  const places = fields.map((field) => placeOf(type, field.replace(/^slots\./, "").replace(/\.(vi|en)$|(Vi|En)$/, "")));
  return [...new Map(places.map((place) => [place.block, place])).values()].filter(({ block }) => block !== undefined);
}

const NAMES: Record<string, string> = { title: "Tên", description: "Mô tả", ids: "Công trình", groups: "Mục" };
export function nameOfPlace(type: RecordType, id: string, data: RecordData, place: Place): string {
  const [part, item] = String(place.block).split(".");
  if (type === "contact") return (part === "cta" ? CTA_NAMES : CHANNEL_NAMES)[item] ?? "";
  if (type !== "page-copy" && NAMES[part]) return item ? `${NAMES[part]} ${Number(item) + 1}` : NAMES[part];
  return placeName(type, id, data as Parameters<typeof placeName>[2], place);
}
