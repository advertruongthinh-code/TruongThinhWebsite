// The tree of the Nội dung panel (cms-editor R2): the loaded lists as the pages and sections of the site, and the rows on show. No DOM.
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../site/advertising-products/taxonomy.mjs";
import type { IconName } from "../ui/icons.ts";
import type { List } from "./content-lists.ts";
import { inOrder, nameOf, SECTORS, type Item, type Named } from "./content-records.ts";

export type Node = {
  key: string;
  name: string;
  icon: IconName;
  /** A record: its name opens it. A branch without one only opens and closes. */
  type?: string;
  item?: Item;
  children?: Node[];
  /** The records that its page holds (app/page-parts.ts), which are no rows: a search finds the page by them, and it says what is unsaved in them. */
  parts?: { type: string; item: Item }[];
  /** The list its rows come from: it loads when the branch opens. */
  list?: string;
  create?: Named;
  /** What the new record starts with (the product of a card), and whose cards an order is sent for. */
  scope?: string;
  /** The records in it as `media-list` names them (`in`), for a branch that does not hold them one by one. */
  takes?: string;
  /** A cluster or a product of Advertising: its row changes it (advertising-taxonomy R2). */
  taxon?: string;
};
export type Note = "loading" | "error" | "empty" | "more";
export type Row = Partial<Node> & { key: string; name: string; level: number; parent?: Row; /** For each branch it is in, the outermost first: does another row of that branch follow? The lines at its left say so. */ lines: boolean[]; note?: Note; /** The list that a branch or a note is about. */ of?: string };
type Lists = Partial<Record<string, List>>;

const ICON: Record<string, IconName> = { "advertising-card": "image", project: "images", menu: "list", contact: "info" };
const NOTES: Record<Note, string> = { loading: "Đang tải", error: "Chưa tải được danh sách. Thử lại", empty: "Chưa có mục nào", more: "Đang tải thêm" };
export const TREE_TYPES = ["page-copy", "home-projects", "hero-slide", "client-logo", "project", "advertising-card", "news", "menu", "contact"];

/** The items with those of `ids` in the order of `ids`; the others keep their places. */
export function arrange(items: Item[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const queue = [...ids];
  const moved = new Set(ids);
  return items.map((item) => (moved.has(item.id) ? byId.get(queue.shift()!)! : item));
}

/** `strip`: the names of the projects in the strip of Trang chủ. */
export function contentTree(lists: Lists, strip: string[] = []): Node[] {
  const live = (type: string) => inOrder(type, (lists[type]?.items ?? []).filter(({ status }) => status !== "trashed"));
  const record = (type: string, item: Item): Node => ({ key: `${type}:${item.id}`, name: nameOf(type, item), icon: ICON[type] ?? "file-text", type, item });
  const branch = (key: string, name: string, children: Node[], more: Partial<Node> = {}): Node => ({ key, name, icon: "folder", children, ...more });
  const records = (type: string, takes: (item: Item) => boolean = () => true) => live(type).filter(takes).map((item) => record(type, item));
  // A fixed record is always there, so its row does not wait for the list.
  const always = { status: "published", pending: 0, variantError: false };
  const fixed = (type: string, id = "main") => record(type, live(type).find((item) => item.id === id) ?? { id, ...always });
  const part = (type: string, item: Item) => ({ type, item });
  const heroes = (page: string) => live("hero-slide").filter((item) => item.page === page).map((item) => part("hero-slide", item));
  const page = (id: string, parts: Node["parts"] = [], more = ""): Node => ({ ...fixed("page-copy", id), parts: [...heroes(id), ...parts], takes: `page-copy/${id},hero-slide@${id}${more}` });

  const homeless = records("project", ({ sector }) => !SECTORS.some(({ id }) => id === sector));
  const cards = Map.groupBy(records("advertising-card"), ({ item }) => item!.product);
  return [
    page("home", [part("home-projects", { id: "main", ...always }), ...strip.map((name) => part("home-projects", { id: name, name, ...always })), ...live("client-logo").map((item) => part("client-logo", item))], ",client-logo"),
    page("residential"),
    page("commercial"),
    branch("projects", "Công trình", [
      ...SECTORS.map(({ id, label }) => branch(`projects:${id}`, `Công trình ${label.toLowerCase()}`, records("project", ({ sector }) => sector === id), { takes: `project@${id}` })),
      ...(homeless.length ? [branch("projects:none", "Chưa chọn mảng", homeless)] : []),
    ], { list: "project", create: "project", takes: "project" }),
    branch("cards", "Sản phẩm quảng cáo", ADVERTISING_CLUSTERS.map((cluster) => branch(`cards:${cluster.id}`, cluster.labelVi, ADVERTISING_PRODUCTS.filter((product) => product.cluster === cluster.id)
      .map(({ id, labelVi }) => branch(`cards:${id}`, labelVi, cards.get(id) ?? [], { create: "advertising-card", scope: id, takes: `advertising-card@${id}`, taxon: id })), { taxon: cluster.id })), { list: "advertising-card", takes: "advertising-card" }),
    branch("news", "News", records("news"), { list: "news", create: "news", takes: "news" }),
    fixed("page-copy", "about"),
    branch("site", "Chung cả site", [fixed("menu"), fixed("contact")]),
  ];
}

/** The branches to open for a record to be on show; `scope` is its page, sector or product. */
export const branchesTo = (type: string, scope?: string | null): string[] => ({
  "hero-slide": [`page-copy:${scope}`],
  "client-logo": ["page-copy:home"],
  "home-projects": ["page-copy:home"],
  project: ["projects", `projects:${scope ?? "none"}`],
  "advertising-card": ["cards", `cards:${ADVERTISING_PRODUCTS.find(({ id }) => id === scope)?.cluster}`, `cards:${scope}`],
}[type] ?? [type]);

/** The records that match, and their parents; what is missing of the lists is then said once, for the whole tree. */
export const search = (nodes: Node[], takes: (type: string, item: Item) => boolean): Node[] => nodes.flatMap((node) => {
  const children = search(node.children ?? [], takes);
  return children.length || (node.item && takes(node.type!, node.item)) || node.parts?.some(({ type, item }) => takes(type, item)) ? [{ ...node, list: undefined, children: children.length ? children : undefined }] : [];
});

/** The rows on show. An open branch ends with a note while its list is not all there. */
export function rowsOf(nodes: Node[], lists: Lists, isOpen: (key: string) => boolean): Row[] {
  const walk = (at: Node[], level: number, parent?: Row, from?: string, noted = false): Row[] => at.flatMap((node, index) => {
    const type = node.list ?? from;
    const row: Row = { ...node, level, parent, of: type, lines: parent ? [...parent.lines, noted || index < at.length - 1] : [] };
    if (!node.children || !isOpen(node.key)) return [row];
    const note = noteOf(node, type);
    return [row, ...walk(node.children, level + 1, row, type, note !== undefined && note !== "more"), ...(note ? [{ key: `${node.key}:note`, name: NOTES[note], level: level + 1, parent: row, lines: [...row.lines, false], note, of: type }] : [])];
  });
  function noteOf({ list, children }: Node, type?: string): Note | undefined {
    const { error = false, done = false, next = null, items = [] } = lists[type ?? ""] ?? {};
    if (list && error) return "error";
    if (list && next) return "more";
    if (list && !done && !items.length) return "loading";
    return done && !children!.length ? "empty" : undefined;
  }
  return walk(nodes, 1);
}

/** How many records are in a branch. */
export const countOf = (nodes: Node[]): number => nodes.reduce((sum, { item, children = [] }) => sum + (item ? 1 : 0) + countOf(children), 0);

const PHOTOLESS = ["menu", "contact"];
const within = ({ takes, type, item, children = [] }: Node): string => takes ?? [...(item && !PHOTOLESS.includes(type!) ? [`${type}/${item.id}`] : []), ...children.map(within).filter(Boolean)].join();
const flat = (nodes: Node[], level = 0): { key: string; name: string; level: number; at: string }[] => nodes.flatMap((node) => [{ key: node.key, name: node.name, level, at: within(node) }, ...flat(node.children ?? [], level + 1)]);
let known: { of: unknown[]; all: ReturnType<typeof flat> } | undefined; // until the clusters or the products change
function places() {
  const of = [ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS];
  if (!known || of.some((list, index) => list !== known!.of[index])) known = { of, all: flat(contentTree({})) };
  return known.all;
}
/** The pages and groups of the site that show media, whatever records there are: `at` is what `media-list` takes as `in`. */
export const pagesWithMedia = () => places().filter(({ at }) => at);

/** Where a record is in the tree: the names of the branches it is in, and its turn among records of any kind. */
export function whereabouts(type: string, { id, page, sector, product }: Pick<Item, "id" | "page" | "sector" | "product">): { path: string[]; turn: number } {
  const all = places();
  const own = all.findIndex(({ key }) => key === `${type}:${id}`);
  if (own >= 0) return { path: [], turn: own };
  const path = all.filter(({ key }) => branchesTo(type, page ?? sector ?? product).includes(key));
  return { path: path.map(({ name }) => name), turn: path.length ? all.indexOf(path.at(-1)!) : all.length };
}
