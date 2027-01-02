// What the Nội dung panel lists (cms-editor R2): its filters, a record's kind, name and its page on staging, and the data of a new
// record. No DOM and no React: app/store.ts reads names from here in Node too.
import { LAYOUTS } from "../../cms/layouts.ts";
import { PROJECT_TYPES, SECTOR_LABEL, pageHref } from "../../../scripts/site/block-pages.mjs";
import { cardHref } from "../../../scripts/site/lib-pure.mjs";

/** A row of the `list` command. */
export type Item = {
  id: string; status: string; name?: string | null; slugVi?: string | null; published?: string | null; product?: string | null; page?: string | null; sector?: string | null; mediaId?: string; src?: string; legacySrc?: string;
  pending: number; variantError: boolean; updatedBy?: string | null; updatedAt?: string | null;
};
export type Creatable = "news" | "project" | "advertising-card" | "hero-slide" | "client-logo";
/** The kinds that the dialog with a name and a link makes; the others start from a file of the library. */
export type Named = Exclude<Creatable, "hero-slide" | "client-logo">;

const FIXED: Record<string, Record<string, [name: string, path: string]>> = {
  "page-copy": { home: ["Trang chủ", "/"], residential: ["Nhà ở", "/residential/"], commercial: ["Kinh doanh", "/commercial/"], about: ["Giới thiệu", "/about/"] },
  "home-projects": { main: ["Dải công trình trang chủ", "/"] },
  menu: { main: ["Menu toàn màn hình", "/"] },
  contact: { main: ["Thông tin liên hệ", "/"] },
};
const KINDS: Record<string, string> = {
  "page-copy": "Trang chuẩn", "home-projects": "Trang chuẩn", "hero-slide": "Ảnh hero", project: "Công trình", news: "News", "advertising-card": "Card",
  "client-logo": "Logo khách hàng", menu: "Menu và liên hệ", contact: "Menu và liên hệ", media: "Media", "ad-taxonomy": "Phân loại",
};
export const FILTERS = [
  { id: "all", label: "Tất cả", takes: () => true },
  { id: "draft", label: "Chưa đăng", takes: (item: Item) => item.status === "draft" },
  { id: "error", label: "Có lỗi", takes: (item: Item) => item.variantError },
];
export const CREATE_TITLE: Record<Creatable, string> = { news: "Tạo bài News", project: "Tạo công trình", "advertising-card": "Tạo card", "hero-slide": "Thêm ảnh hero", "client-logo": "Thêm logo khách hàng" };

/** These records are always there: no trash (cms.md R4). */
export const isFixed = (type: string) => type in FIXED;
export const pageName = (id: string) => FIXED["page-copy"][id]?.[0] ?? id;
export const kindOf = (type: string) => KINDS[type] ?? type;
/** A hero slide has no name of its own: what its id says after its page. */
export const heroName = ({ id, page }: { id: string; page?: string | null }) => id.replace(new RegExp(`^${page}-(hero-)?`), "");
export const nameOf = (type: string, { id, name, page }: { id: string; name?: string | null; page?: string | null }) => (page
  ? `${pageName(page)} · ${heroName({ id, page })}` : FIXED[type]?.[id]?.[0] ?? name ?? id);
/** Lower case without Vietnamese marks, for the search. */
export { fold } from "../../cms/fold.ts";

// The fixed pages keep the order of the site; News has the newest date first, and a post without a date yet leads.
export function inOrder(type: string, items: Item[]) {
  if (type === "news") return items.toSorted((a, b) => (b.published ?? "9").localeCompare(a.published ?? "9"));
  if (type !== "page-copy" && type !== "hero-slide") return items;
  const pages = Object.keys(FIXED["page-copy"]);
  const place = ({ page, id }: Item) => pages.indexOf(page ?? id);
  return items.toSorted((a, b) => place(a) - place(b));
}

/** The record's page on staging, or null while staging has none. */
export function stagingUrl(type: string, item: Item, origin: string | null | undefined) {
  if (!origin || item.status !== "published") return null;
  if (FIXED[type]) return origin + (FIXED[type][item.id]?.[1] ?? "/");
  if (type === "hero-slide" || type === "client-logo") return origin + (FIXED["page-copy"][item.page ?? "home"]?.[1] ?? "/");
  if (type === "advertising-card") return origin + cardHref("vi", item);
  if (!item.slugVi) return null;
  return origin + pageHref(type === "news" ? "news" : "projects", "vi", item);
}

export const SECTORS = Object.entries(SECTOR_LABEL).map(([id, label]) => ({ id, label: label.vi }));
export const projectTypes = (sector: string) => Object.entries(PROJECT_TYPES).filter(([, type]) => type.sector === sector).map(([id, { label }]) => ({ id, label: label.vi }));

// A new News or project page starts on the first layout of its kind; the author picks another while editing (R4).
const firstLayout = (kind: string) => Object.keys(LAYOUTS).find((id) => LAYOUTS[id].kind === kind);
/** `chosen`: the selects of the Create dialog by name. */
export function newRecord(type: Named, { id, name, slug, chosen }: { id: string; name: string; slug: string; chosen: Record<string, string> }) {
  if (type === "advertising-card") return { id, productIds: [chosen.product], titleVi: name };
  const { group, sector, type: kind } = chosen;
  return { id, layout: firstLayout(type === "news" ? "news" : "projects"), ...(type === "news" ? { group } : { sector, type: kind }), slugVi: slug, title: { vi: name, en: "" } };
}
