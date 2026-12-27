// What the Nội dung panel lists (cms-editor R2): its groups and filters, a record's name and its page on staging, and the data of a new
// record. No DOM and no React: app/store.ts reads names from here in Node too.
import { LAYOUTS } from "../../cms/layouts.ts";
import { PROJECT_TYPES, SECTOR_LABEL, pageHref } from "../../../scripts/site/block-pages.mjs";
import { cardHref } from "../../../scripts/site/lib-pure.mjs";

/** A row of the `list` command. */
export type Item = {
  id: string; status: string; name?: string | null; slugVi?: string | null; published?: string | null; product?: string | null; page?: string | null;
  pending: number; variantError: boolean; updatedBy?: string | null; updatedAt?: string | null;
};
export type Creatable = "news" | "project" | "advertising-card" | "hero-slide" | "client-logo";
/** The kinds that the dialog with a name and a link makes; the others start from a file of the library. */
export type Named = Exclude<Creatable, "hero-slide" | "client-logo">;
/** `whole`: every page of the list loads at once, because its rows can be put in order. */
export type Group = { key: string; title: string; types: string[]; create?: Creatable; whole?: true; closed?: true };

const FIXED: Record<string, Record<string, [name: string, path: string]>> = {
  "page-copy": { home: ["Trang chủ", "/"], residential: ["Nhà ở", "/residential/"], commercial: ["Kinh doanh", "/commercial/"], about: ["Giới thiệu", "/about/"] },
  "home-projects": { main: ["Dải công trình trang chủ", "/"] },
  menu: { main: ["Menu", "/"] },
  contact: { main: ["Liên hệ", "/"] },
};
export const GROUPS: Group[] = [
  { key: "pages", title: "Trang chuẩn", types: ["page-copy", "home-projects"] },
  { key: "hero", title: "Ảnh hero", types: ["hero-slide"], create: "hero-slide", closed: true },
  { key: "projects", title: "Công trình", types: ["project"], create: "project", whole: true },
  { key: "news", title: "News", types: ["news"], create: "news" },
  { key: "cards", title: "Card Advertising", types: ["advertising-card"], create: "advertising-card", whole: true, closed: true },
  { key: "logos", title: "Logo khách hàng", types: ["client-logo"], create: "client-logo", whole: true, closed: true },
  { key: "site", title: "Menu và liên hệ", types: ["menu", "contact"] },
];
export const FILTERS = [
  { id: "all", label: "Tất cả", takes: () => true },
  { id: "draft", label: "Nháp", takes: (item: Item) => item.status === "draft" },
  { id: "error", label: "Có lỗi", takes: (item: Item) => item.variantError },
];
export const CREATE_TITLE: Record<Creatable, string> = { news: "Tạo bài News", project: "Tạo công trình", "advertising-card": "Tạo card Advertising", "hero-slide": "Thêm ảnh hero", "client-logo": "Thêm logo khách hàng" };

/** These records are always there: no trash (cms.md R4). */
export const isFixed = (type: string) => type in FIXED;
export const pageName = (id: string) => FIXED["page-copy"][id]?.[0] ?? id;
/** The kind of a record, as its group in Nội dung is called. */
export const kindOf = (type: string) => GROUPS.find(({ types }) => types.includes(type))?.title ?? (type === "media" ? "Media" : type);
/** A hero slide has no name of its own: its page, and what its id says after that. */
export const nameOf = (type: string, { id, name, page }: { id: string; name?: string | null; page?: string | null }) => (page
  ? `${pageName(page)} · ${id.replace(new RegExp(`^${page}-(hero-)?`), "")}` : FIXED[type]?.[id]?.[0] ?? name ?? id);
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
