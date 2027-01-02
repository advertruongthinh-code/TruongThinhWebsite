// The Vietnamese name of a place of a record, as Thuộc tính calls it. Pure module: the Worker names the uses of a media (cms-editor-media R1).
import type { RecordType } from "./contract.ts";
import { plainText } from "./inline-marks.ts";
import type { Place } from "./place.ts";
import { slotName } from "./site-model.ts";
import { SLOTS } from "./slots.generated.ts";

export const BLOCK_NAMES: Record<string, string> = { paragraph: "Đoạn chữ", "section-title": "Tiêu đề phần", quote: "Trích dẫn", "facts-grid": "Bảng thông tin", "hero-project": "Đầu trang", "contact-quick": "Liên hệ nhanh", "cta-arrow": "Nút kêu gọi", "media-text": "Ảnh và chữ", "media-single": "Một media", "media-pair": "Hai ảnh", "media-carousel": "Dải ảnh trượt", "project-slider": "Công trình khác", "news-cards": "Tin khác" };

type Slots = Record<string, { vi?: string } | undefined>;
export const sectionOf = (slot: string) => slot.split(".")[0];
/** A section of a standard page goes by its heading, one without a heading by its first words. */
export function sectionName(page: string, slots: Slots, section: string) {
  if (section === "hero") return "Đầu trang";
  const ids = Object.keys(SLOTS[page] ?? {}).filter((id) => sectionOf(id) === section);
  const text = (id?: string) => plainText((id && slots[id]?.vi) || "");
  return (text(ids.find((id) => /\.title/.test(id))) || ids.map(text).filter(Boolean).join(" ") || "Ảnh lớn").replace(/\s+/g, " ");
}

/** The name of a photo's place; empty for a record that is one photo. */
export function placeName(type: RecordType, id: string, data: { slots?: Slots; blocks?: { type: string; images?: unknown[] }[] }, { block, nth = 0, field }: Place): string {
  if (field === "cover") return "Ảnh bìa";
  if (field === "card") return `Tab Card, ảnh ${nth + 1}`;
  if (type === "home-projects") return `Công trình ${Number(String(block).split(".")[1]) + 1}`;
  if (block === "mediaItems") return `Ảnh ${nth + 1}`;
  if (typeof block === "number") {
    const { type: kind, images = [] } = data.blocks![block];
    return `Khối ${block + 1}: ${BLOCK_NAMES[kind] ?? kind}${images.length > 1 ? `, ảnh ${nth + 1}` : ""}`;
  }
  return type === "page-copy" ? `${sectionName(id, data.slots!, sectionOf(block!))}: ${slotName(block!)}` : "";
}
