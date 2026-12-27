// Data and HTML of the editor preview (cms-editor R3, CMS plan E13). Pure module: the editor and tests import it. The page HTML comes
// from the build's own functions (renderBlockPage, renderStandardPage or renderCardPage, then finishPage and localeHtml), so the preview is the build HTML,
// not a copy of it.
import { compileCard, renderCardPage } from "../../scripts/site/advertising-card-page.mjs";
import { renderBlockPage, pageHref, KINDS } from "../../scripts/site/block-pages.mjs";
import { cardHref, escapeHtml, localeHtml } from "../../scripts/site/lib-pure.mjs";
import { finishPage } from "../../scripts/site/page-finish.mjs";
import { fillPageSource, linkContext, renderStandardPage, standardPageHref } from "../../scripts/site/page-source.mjs";
import { SLOT_PAGES } from "../../scripts/site/slots.mjs";
import { scheduleRank } from "../site/masonry/layout.mjs";
import { deriveCard } from "./contract.ts";
import { materialize, mediaRefs } from "./media-ref.ts";
import { snapshotToFiles } from "./projection.ts";
import { textsOf } from "./texts.ts";
import type { CardData, ContactData, NewsData, PageData, RecordData, RecordType, Snapshot } from "./contract.ts";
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
    return [copy.id, copy];
  };
  const maps = { news: new Map(news.map(prepare("news"))), projects: new Map(projects.map(prepare("project"))) };
  const [id, entry] = prepare(type)(withBlanks(type, page));
  maps[type === "project" ? "projects" : "news"].set(id, entry);
  return { ...linkContext({ news: [], projects: [] }, contact), ...maps, editor, ...(editor && { texts: new Map(textsOf(type, entry).map(({ name, text }) => [text, name])) }) };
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

// The content files and links of the build, from the published records with the open one put in its place. `draft`: a record without EN,
// the open one or another of the page, stops the build but not the preview.
function pageFiles(type: RecordType, view: RecordData, context: PublishedContext, srcs?: PreviewSrcOptions) {
  const records = structuredClone({ news: context.news, project: context.projects, ...context.shared }) as Partial<Record<RecordType, RecordData[]>>;
  const rows = records[type] ?? [];
  const at = rows.findIndex((row) => row.id === view.id); // a single record has no id, and one row
  records[type] = at < 0 ? [...rows, structuredClone(view)] : rows.with(at, structuredClone(view));
  for (const [rowType, list] of Object.entries(records) as [RecordType, RecordData[]][]) for (const row of list) previewSrcs(rowType, row, srcs);
  const files = snapshotToFiles({ records: records as Snapshot["records"] });
  const links = linkContext({ news: files["news.json"], projects: files["projects.json"] }, files["contact.json"]);
  return { files, links, fill: (shell: string, page: string): string => fillPageSource(shell, page, { menu: files["menu.json"], clientLogos: files["client-logos.json"], links, draft: true }) };
}

// Where a record without slots or blocks is on its page: data-place, which the editor selects by, is the name place.ts gives that place. `own`: the
// number of the open logo. The full menu and the bar on top both show the first groups.
const MARKS: Partial<Record<RecordType, [tag: RegExp, name: (nth: number, own: number, kind: string, key: string) => string | false][]>> = {
  "hero-slide": [[/<section(?=[^>]*\sclass="hero[ "])/g, () => "focal"]],
  "home-projects": [[/<a(?= class="project-card [^"]*blk-projects__card")/g, (nth) => `ids.${nth}`]],
  "client-logo": [[/<span(?= class="client-logo-slot")/g, (nth, own) => nth === own && "logo"]],
  menu: [[/<div(?= class="menu-group")/g, (nth) => `groups.${nth}`], [/<li(?=(?: class="selected")?><a href="[^"]*" data-vi=)/g, (nth) => `groups.${nth}`]],
  contact: [[/<\w+(?=\s[^>]*?\sdata-(channel|cta)="([\w-]+)")/g, (_nth, _own, kind, key) => `${kind === "cta" ? "cta" : "channels"}.${key}`]],
};
const markPlaces = (type: RecordType, html: string, own: number) => (MARKS[type] ?? []).reduce((page, [tag, name]) => {
  let nth = 0;
  return page.replace(tag, (start: string, kind: string, key: string) => {
    const place = name(nth++, own, kind, key);
    return place ? `${start} data-place="${place}"` : start;
  });
}, html);

// The standard page of the open record. shell: HTML of the page before any record fills it (readShellSource). `editor`: with the marks of its places.
export function renderStandardPreview(type: RecordType, shell: string, view: RecordData, context: PublishedContext, { locale = "vi", orderScript, finish, srcs, editor }: StandardOptions): string {
  const id = standardPageOf(type, view) as string;
  const { files, links, fill } = pageFiles(type, view, context, srcs);
  const html = renderStandardPage(id, fill(shell, SLOT_PAGES[id as keyof typeof SLOT_PAGES]), { pageCopy: files["page-copy.json"], homeProjectIds: files["home-projects.json"], hero: { data: files["hero-slides.json"], orderScript }, links, warn: undefined, draft: true });
  const page = localeHtml(finishPage(html, { file: id, ...finish }), locale);
  return editor ? markPlaces(type, page, (files["client-logos.json"] as RecordData[]).findIndex(({ id: logo }) => logo === view.id)) : page;
}

// Advertising template and list pages of the repo build, written by build-admin.
export interface AdvertisingSource { template: string; pages: object[] }
type CatalogCard = CardData & { sourceOrder: number; rank: number };
export interface Catalog { cards: CatalogCard[]; categories: { slug: string }[] }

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
  const html = localeHtml(finishPage(renderCardPage(card, fill(template, "advertising-products/index.html"), pages), { file: `advertising-products/p/${card.id}`, ...finish }), locale);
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
      return { ...catalog, cards: scheduleRank([...others, entry], catalog.categories.map(({ slug }) => slug)) };
    },
  };
}

// Real path of the page: the iframe shows the site's own scripts under this URL (they read location).
export const previewPath = (type: RecordType, page: PageData, locale = "vi"): string => type === "advertising-card" ? cardHref(locale, page) : standardPageOf(type, page) !== null
  ? standardPageHref(standardPageOf(type, page), locale) : pageHref(type === "project" ? "projects" : "news", locale, { slugVi: page.slugVi || page.id, slugEn: page.slugEn || page.slugVi || page.id });
