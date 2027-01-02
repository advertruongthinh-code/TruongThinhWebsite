// Edits of the shared records menu, contact and hero slide (cms-editor R7), and the names of their parts and of the slots of a standard page
// (R6). Pure module.
import type { HeroSlideData, MenuItem, Text } from "./contract.ts";

/** Sets one side of a text the site can do without: with both sides empty the text goes, else its half of a pair is told as missing. */
export function setPair<K extends string>(owner: { [key in K]?: Text }, key: K, side: "vi" | "en", value: string) {
  const { vi = "", en = "" } = owner[key] ?? {};
  const next = { vi, en, [side]: value };
  if (next.vi.trim() || next.en.trim()) owner[key] = next;
  else delete owner[key];
}

/** The number as it reads on the site; the link follows it, with the country code for a caller from abroad. */
export function setPhone(channel: { href: string; text?: string }, typed: string) {
  const text = typed.trim();
  channel.href = text && `tel:${text.replace(/[\s.()-]/g, "").replace(/^0/, "+84")}`;
  if (text) channel.text = typed;
  else delete channel.text;
}

/** A menu item on a project or News post may go without a label: the site shows the record's name. */
export const namesItself = ({ link }: MenuItem) => /^page:(project|news)\//.test(link);

export const CHANNEL_NAMES: Record<string, string> = { zalo: "Zalo", hotline: "Hotline", office: "Văn phòng", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube" };
export const CTA_NAMES: Record<string, string> = {
  floating: "Nút nổi", "floating-project": "Nút nổi, trang công trình", "floating-advertising": "Nút nổi, trang Sản phẩm quảng cáo", menu: "Nút trong menu", "contact-quick": "Liên hệ nhanh cuối trang",
  "home-1": "Trang chủ, thẻ địa điểm", "home-2": "Trang chủ, lời mời cuối trang", "residential-1": "Trang Nhà ở", "commercial-1": "Trang Kinh doanh", "about-1": "Trang Giới thiệu", "advertising-1": "Trang Sản phẩm quảng cáo, lời mời cuối trang", "advertising-2": "Trang Sản phẩm quảng cáo, hỏi giá mẫu",
};

const SLOT_NAMES: Record<string, string> = { title: "Tiêu đề", body: "Đoạn chữ", caption: "Chú thích", label: "Nhãn", link: "Nút", text: "Chữ", image: "Ảnh" };
/** A slot by its kind and number: "Chữ 3" for dich-vu.text-3. */
export const slotName = (id: string) => {
  const [, kind, number] = /\.([a-z]+)(?:-(\d+))?$/.exec(id) ?? [];
  return [SLOT_NAMES[kind] ?? id, number].filter(Boolean).join(" ");
};

// The photo of a hero slide keeps one point in view, and on a phone it zooms out or pans to one side from that point.
export const WAYS = { right: ["x", 1], left: ["x", -1], down: ["y", 1], up: ["y", -1] } as const;
export type Way = keyof typeof WAYS | "zoom-out";
export const PAN_MIN = 5;
export type Motion = { point: { x: number; y: number }; way: Way; length: number };
export function motionOf({ focal, phoneMove }: Partial<HeroSlideData>): Motion {
  const { from, to } = phoneMove ?? {};
  if (!from || !to) return { point: focal ?? { x: 50, y: 50 }, way: "zoom-out", length: 20 };
  const axis = from.x === to.x ? "y" : "x";
  const length = to[axis] - from[axis];
  return { point: from, way: axis === "x" ? (length > 0 ? "right" : "left") : (length > 0 ? "down" : "up"), length: Math.abs(length) };
}
/** A pan ends inside the photo and is never empty: near an edge the point gives way, then the length. */
export function setMotion(slide: Partial<HeroSlideData>, change: Partial<Motion>) {
  const { point, way, length } = { ...motionOf(slide), ...change };
  if (way === "zoom-out") return void Object.assign(slide, { focal: point, phoneMove: { kind: "zoom-out" } });
  const [axis, side] = WAYS[way];
  const start = side > 0 ? Math.min(point[axis], 100 - PAN_MIN) : Math.max(point[axis], PAN_MIN);
  const from = { ...point, [axis]: start };
  const end = Math.min(100, Math.max(0, start + side * Math.max(length, PAN_MIN)));
  Object.assign(slide, { focal: from, phoneMove: { kind: "pan", from, to: { ...from, [axis]: end } } });
}
