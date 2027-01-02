// Data and HTML of the editor preview (cms-editor R3, CMS plan E13). Pure module: the editor and tests import it. The page HTML comes
// from the build's own functions (renderBlockPage, renderStandardPage or renderCardPage, then finishPage and localeHtml), so the preview is the build HTML,
// not a copy of it.
import { compileCard, renderCardPage } from "../../scripts/site/advertising-card-page.mjs";
import { renderBlockPage, pageHref, KINDS } from "../../scripts/site/block-pages.mjs";
import { plainPage } from "../../scripts/site/description.mjs";
import { cardHref, escapeHtml, localeHtml } from "../../scripts/site/lib-pure.mjs";
import { stripOf } from "../../scripts/site/home-projects.mjs";
import { finishPage } from "../../scripts/site/page-finish.mjs";
import { fillPageSource, linkContext, renderStandardPage, standardPageHref } from "../../scripts/site/page-source.mjs";
import { SLOT_PAGES } from "../../scripts/site/slots.mjs";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../site/advertising-products/taxonomy.mjs";
import { scheduleRank } from "../site/masonry/layout.mjs";
import { deriveCard } from "./contract.ts";
import { materialize, mediaRefs } from "./media-ref.ts";
import { snapshotToFiles } from "./projection.ts";
import { textsOf } from "./texts.ts";
import type { CardData, ContactData, HeroSlideData, MenuData, NewsData, PageData, RecordData, RecordType, Snapshot } from "./contract.ts";
import type { MediaById } from "./media-ref.ts";

const VARIANT_SRC = /^\/v\/([0-9a-f]{32})\//;

// Placements of a record rewritten as the Worker saves them (src, size, alt from the media record), for validation and preview.
export async function viewData<T extends RecordData>(type: RecordType, data: T, mediaById: MediaById): Promise<T> {
  return (await materialize(type, data, mediaById)).data;
}

// Fields the build writes into attributes and URLs as they are (not escaped): a draft that holds markup characters there must not be
// rendered into the same-origin preview iframe. Returns their paths; empty text is fine (a new draft), the Còn thiếu tab reports it.
const BARE_FIELDS = new Set(["slugVi", "slugEn", "published", "group", "hrefVi", "hrefEn", "kind"]);
const MARKUP = /["'<>&`\s]/;
// Sizes and focal points, written as they are too: only a number is one.
const NUMBER_FIELDS = new Set(["width", "height", "x", "y"]);
const isUnsafe = (key: string, value: unknown) => (BARE_FIELDS.has(key) && typeof value === "string" && MARKUP.test(value))
  || (NUMBER_FIELDS.has(key) && value !== undefined && typeof value !== "number");
export function unsafeFields(node: unknown, path = ""): string[] {
  if (node === null || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, value]) => (isUnsafe(key, value) ? [`${path}${key}`] : unsafeFields(value, `${path}${key}.`)));
}

// An R2 variant is public only once the media origin serves it (E21) and its variant is ready: until then (or while it is still
// being made) the preview shows the original through media-file; the crop rides in the URL fragment for the overlay to apply.
// Mutates `data`. `ready`: set of ready variant keys. Without `mediaOrigin` every variant falls back.
export interface PreviewSrcOptions { mediaOrigin?: string; ready?: ReadonlySet<string> }
export function previewSrcs<T extends RecordData>(type: RecordType, data: T, { mediaOrigin = "", ready = new Set() }: PreviewSrcOptions = {}): T {
  const file = (id: string) => `/api/admin/media-file?id=${encodeURIComponent(id)}`;
  for (const ref of mediaRefs(type, data)) {
    // The rungs of a video are known only to the build: the preview plays the original.
    if (ref.hlsSrc) {
      const [, key, posterId] = /^\/v\/([0-9a-f]{32})\/(.+)\.webp$/.exec(ref.poster ?? ref.posterSrc ?? "") ?? [];
      ref.src = file(ref.mediaId as string);
      if (key) ref[ref.poster ? "poster" : "posterSrc"] = mediaOrigin && ready.has(key) ? `${mediaOrigin}/v/${key}/${posterId}.webp` : file(posterId);
      continue;
    }
    const key = VARIANT_SRC.exec(ref.src ?? "")?.[1];
    if (!key) continue;
    // Only materialize writes a /v/ src, and only on a placement with a mediaId.
    ref.src = mediaOrigin && ready.has(key) ? `${mediaOrigin}${ref.src}` : `${file(ref.mediaId as string)}${ref.crop ? `#crop=${ref.crop.join(",")}` : ""}`;
  }
  return data;
}

// A new post has a name and a group only: what it still misses shows empty, and a News post carries today's date (cms-editor R3).
const withBlanks = (type: RecordType, page: PageData): PageData => {
  const both = { vi: "", en: "" };
  const slugVi = page.slugVi || page.id;
  return { title: both, description: both, cover: { src: "", altVi: "", altEn: "" }, blocks: [], ...page, slugVi, slugEn: page.slugEn || slugVi,
    ...(type === "news" && !(page as NewsData).published && { published: new Date().toISOString().slice(0, 10) }) } as PageData;
};

// The context renderBlockPage reads (blockContext of the build): published News and projects from the `context` command, the open
// page added or replaced by its draft, the lists the links resolve against, and the contact record.
export function previewContext({ news, projects }: { news: PageData[]; projects: PageData[] }, contact: ContactData | null | undefined, type: RecordType, page: PageData, { editor = false, srcs }: { editor?: boolean; srcs?: PreviewSrcOptions } = {}) {
  const prepare = (rowType: RecordType) => (row: PageData): [string, PageData] => {
    const copy = previewSrcs(rowType, structuredClone(row), srcs);
    return [copy.id, plainPage(copy)];
  };
  const maps = { news: new Map(news.map(prepare("news"))), projects: new Map(projects.map(prepare("project"))) };
  const [id, entry] = prepare(type)(withBlanks(type, page));
  const texts = new Map(textsOf(type, { ...entry, ...entry.marked }).map(({ name, text }) => [text, name]));
  maps[type === "project" ? "projects" : "news"].set(id, entry);
  return { ...linkContext({ news: [], projects: [] }, contact), ...maps, editor, ...(editor && { texts }) };
}

// The page of the open record as the visitor sees it. frame: HTML of the kind's frame page; page: the view data (placements
// materialized, previewSrcs applied). finish: { hasFile, mediaOrigin, headInline } of finishPage.
export function renderPreview(type: RecordType, frame: string, page: PageData, context: ReturnType<typeof previewContext>, { locale = "vi", finish }: { locale?: string; finish: Record<string, unknown> }): string {
  const kind = type === "project" ? "projects" : "news";
  const entry = context[kind === "projects" ? "projects" : "news"].get(page.id);
  const html = finishPage(renderBlockPage(kind, frame, entry, context), { file: `${KINDS[kind].dir}/${page.id}`, ...finish });
  return localeHtml(html, locale);
}

// The standard page that shows a record: its own, a hero slide's, and home for the records every page shares; null for a record with a
// page of another kind.
export function standardPageOf(type: RecordType, data: RecordData): string | null {
  if (type === "page-copy") return data.id as string;
  if (type === "hero-slide") return data.page as string;
  return ["home-projects", "menu", "contact", "client-logo"].includes(type) ? "home" : null;
}

// Answer of the `context` command: the published records, `shared` by type.
export interface PublishedContext { news: PageData[]; projects: PageData[]; shared: Snapshot["records"] }
export interface StandardOptions { locale?: string; orderScript: string; finish: Record<string, unknown>; srcs?: PreviewSrcOptions; editor?: boolean }

/** The rows with the open one in its place. */
const withRow = (rows: RecordData[], view: RecordData) => {
  const at = rows.findIndex((row) => row.id === view.id); // a single record has no id, and one row
  return at < 0 ? [...rows, view] : rows.with(at, view);
};
/** The context with the other open records of a page in it (cms-editor R4). `slide`: the one hero photo its page shows; the site shows them in a random
    order, so the one that is being edited stands alone. */
export function withParts(context: PublishedContext, parts: { type: RecordType; data: RecordData }[], slide?: string): PublishedContext {
  const shared = { ...context.shared } as Record<string, RecordData[]>;
  for (const { type, data } of parts) shared[type] = withRow(shared[type] ?? [], data);
  const chosen = (shared["hero-slide"] as HeroSlideData[] | undefined)?.find(({ id }) => id === slide);
  if (chosen) shared["hero-slide"] = (shared["hero-slide"] as HeroSlideData[]).filter((row) => row === chosen || row.page !== chosen.page);
  return { ...context, shared: shared as PublishedContext["shared"] };
}

/** The entries of the open menu get their names before those without a page drop out (projection.ts), so a name stays that of the record. */
const nameEntries = ({ groups }: MenuData) => groups.forEach((group, nth) => {
  Object.assign(group, { at: `groups.${nth}` });
  group.items.forEach((item, index) => Object.assign(item, { at: `groups.${nth}.items.${index}` }));
});

// The content files and links of the build, from the published records with the open one put in its place. `draft`: a record without EN,
// the open one or another of the page, stops the build but not the preview.
function pageFiles(type: RecordType, view: RecordData, context: PublishedContext, srcs?: PreviewSrcOptions, editor?: boolean) {
  const records = structuredClone({ news: context.news, project: context.projects, ...context.shared }) as Partial<Record<RecordType, RecordData[]>>;
  records[type] = withRow(records[type] ?? [], structuredClone(view));
  if (editor && type === "menu") nameEntries(records.menu![0] as unknown as MenuData);
  for (const [rowType, list] of Object.entries(records) as [RecordType, RecordData[]][]) for (const row of list) previewSrcs(rowType, row, srcs);
  const files = snapshotToFiles({ records: records as Snapshot["records"] });
  const links = linkContext({ news: files["news.json"], projects: files["projects.json"] }, files["contact.json"]);
  return { files, links, fill: (shell: string, page: string): string => fillPageSource(shell, page, { menu: files["menu.json"], clientLogos: files["client-logos.json"], links, draft: true }) };
}

// Where the records without slots or blocks are on a page: the editor selects by these marks. data-place is the name that place.ts gives the place, on
// a page that shows the contact record (page-source.mjs names those of the menu); data-part is a recordKey with that name, of a record that the page holds. The
// strip of logos has all of them twice.
type Names = { slides: string[]; logos: string[] };
const HERO: [tag: RegExp, name: (nth: number, names: Names) => string][] = [[/<figure(?= class="hero-slide[ "])/g, (nth, { slides }) => `hero-slide:${slides[nth]} focal`]];
const HOME: typeof HERO = [ // Giới thiệu shows the logos too: they are edited at Trang chủ
  [/<span(?= class="client-logo-slot")/g, (nth, { logos }) => `client-logo:${logos[nth % logos.length]} logo`],
  [/<a(?= class="project-card [^"]*blk-projects__card")/g, (nth) => `home-projects:main ids.${nth}`],
];
const markParts = (page: string, html: string, names: Names) => [...HERO, ...(page === "home" ? HOME : [])].reduce((marked, [tag, name]) => {
  let nth = 0;
  return marked.replace(tag, (start: string) => `${start} data-part="${name(nth++, names)}"`);
}, html);
const MARKS: Partial<Record<RecordType, [tag: RegExp, name: (nth: number, kind: string, key: string) => string][]>> = {
  contact: [[/<\w+(?=\s[^>]*?\sdata-(channel|cta)="([\w-]+)")/g, (_nth, kind, key) => `${kind === "cta" ? "cta" : "channels"}.${key}`]],
};
const markPlaces = (type: RecordType, html: string) => (MARKS[type] ?? []).reduce((page, [tag, name]) => {
  let nth = 0;
  return page.replace(tag, (start: string, kind: string, key: string) => `${start} data-place="${name(nth++, kind, key)}"`);
}, html);

// The standard page of the open record. shell: HTML of the page before any record fills it (readShellSource). `editor`: with the marks of its places.
export function renderStandardPreview(type: RecordType, shell: string, view: RecordData, context: PublishedContext, { locale = "vi", orderScript, finish, srcs, editor }: StandardOptions): string {
  const id = standardPageOf(type, view) as string;
  const { files, links, fill } = pageFiles(type, view, context, srcs, editor);
  const html = renderStandardPage(id, fill(shell, SLOT_PAGES[id as keyof typeof SLOT_PAGES]), { pageCopy: files["page-copy.json"], homeProjects: stripOf(files["home-projects.json"]), hero: { data: files["hero-slides.json"], orderScript }, links, warn: undefined, draft: true });
  const page = localeHtml(finishPage(html, { file: id, ...finish }), locale);
  if (!editor) return page;
  const idsOf = (rows?: unknown[]) => ((rows ?? []) as { id: string }[]).map((row) => row.id);
  return type === "page-copy" ? markParts(id, page, { slides: idsOf((files["hero-slides.json"] as Record<string, unknown[]>)?.[id]), logos: idsOf(files["client-logos.json"] as unknown[]) }) : markPlaces(type, page);
}

// Advertising template and list pages of the repo build, written by build-admin.
export interface AdvertisingSource { template: string; pages: ListPage[] }
type ListPage = { filter: string; labelVi: string; labelEn: string; vi: string; en: string };
// The names and links of the list pages as the CMS has them now: a cluster or product renamed or moved since that build (taxonomy R4).
const pagesNow = <T extends ListPage>(pages: readonly T[]): T[] => pages.map((page) => {
  const product = ADVERTISING_PRODUCTS.find(({ id }) => id === page.filter);
  const cluster = ADVERTISING_CLUSTERS.find(({ id }) => id === (product?.cluster ?? page.filter));
  if (!cluster) return page;
  const { labelVi, labelEn } = product ?? cluster;
  const [vi, en] = product ? [`${cluster.slugVi}/${product.slugVi}`, `${cluster.slugEn}/${product.slugEn}`] : [cluster.slugVi, cluster.slugEn];
  return { ...page, labelVi, labelEn, vi, en };
});
type CatalogCard = CardData & { sourceOrder: number; rank: number };
export interface Catalog { cards: CatalogCard[]; categories: { slug: string; titleVi: string; titleEn: string }[]; pages: ListPage[] }

// The page of an open Advertising card, and the catalog its scripts read: the one of the repo build with the open card in it. The page asks
// for `catalog` through window.parent.TTPreview (CATALOG_SCRIPT). Null for a card without media: the site has no page for it.
const CATALOG_SCRIPT = '<script>window.__TT_ADVERTISING_ARTIFACT__=import("/advertising-products/catalog-artifact.mjs").then(({default:catalog})=>window.parent.TTPreview.catalog(catalog,window))</script>';
export function renderCardPreview(view: CardData, { template, pages }: AdvertisingSource, context: PublishedContext, { locale = "vi", finish, srcs, editor }: Omit<StandardOptions, "orderScript">) {
  const { files, fill } = pageFiles("advertising-card", view, context, srcs);
  const [record] = files["advertising-cards.json"] as CardData[];
  const mediaItems = (record.mediaItems?.length ? record.mediaItems : record.media ? [{ id: record.id, kind: "image", ...record.media }] : [])
    .map((item) => ({ ...item, altVi: item.altVi ?? "", altEn: item.altEn ?? "" }));
  if (!mediaItems.length) return null;
  const cover = mediaItems.find(({ id }) => id === record.coverMediaId) ?? mediaItems[0];
  const text = (field: "titleVi" | "titleEn" | "descriptionVi" | "descriptionEn") => ({ [field]: record[field] ?? "" });
  const card = compileCard({ ...deriveCard(record), ...text("titleVi"), ...text("titleEn"), ...text("descriptionVi"), ...text("descriptionEn"), media: record.media ?? cover }, { mediaItems, coverMediaId: cover.id });
  const html = localeHtml(finishPage(renderCardPage(card, fill(template, "advertising-products/index.html"), pagesNow(pages)), { file: `advertising-products/p/${card.id}`, ...finish }), locale);
  // Where the scripts of the page show the photo in view, the description and the name (cms-editor R5, R11).
  const marked = !editor ? html : html
    .replace(/<figure(?=[^>]*\sdata-detail-hero[\s>])/, () => `<figure data-place="mediaItems" data-media-ids="${mediaItems.map(({ id: item }) => escapeHtml(item)).join(" ")}"`)
    .replace("<p data-detail-description", '$& data-place="description" data-text="description"')
    .replace(/<p(?=[^>]*\sdata-ask-sample[\s>])/, '$& data-place="title" data-text="title"');
  return {
    card,
    html: marked.replace("</head>", () => `${CATALOG_SCRIPT}</head>`),
    // A saved card keeps its place in the grid; a new one, or one moved to another cluster, goes last in its cluster. The page refuses a
    // catalog whose ranks are not the ones the build gives.
    catalog(catalog: Catalog): Catalog {
      const saved = catalog.cards.find(({ id }) => id === card.id);
      const others = catalog.cards.filter((other) => other !== saved);
      const last = Math.max(-1, ...others.filter(({ category }) => category === card.category).map(({ sourceOrder }) => sourceOrder));
      const entry = { ...card, sourceOrder: saved && saved.category === card.category ? saved.sourceOrder : last + 1 };
      const categories = catalog.categories.map((category) => {
        const { railVi, railEn } = ADVERTISING_CLUSTERS.find(({ id }) => id === category.slug) ?? { railVi: category.titleVi, railEn: category.titleEn };
        return { ...category, titleVi: railVi, titleEn: railEn };
      });
      return { ...catalog, categories, pages: pagesNow(catalog.pages), cards: scheduleRank([...others, entry], catalog.categories.map(({ slug }) => slug)) };
    },
  };
}

// Real path of the page: the iframe shows the site's own scripts under this URL (they read location).
export const previewPath = (type: RecordType, page: PageData, locale = "vi"): string => type === "advertising-card" ? cardHref(locale, page) : standardPageOf(type, page) !== null
  ? standardPageHref(standardPageOf(type, page), locale) : pageHref(type === "project" ? "projects" : "news", locale, { slugVi: page.slugVi || page.id, slugEn: page.slugEn || page.slugVi || page.id });
