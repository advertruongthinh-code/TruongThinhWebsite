// Data and HTML of the editor preview (cms-editor R3, CMS plan E13). Pure module: the editor and tests import it. The page HTML comes
// from the build's own functions (renderBlockPage or renderStandardPage, then finishPage and localeHtml), so the preview is the build HTML,
// not a copy of it.
import { renderBlockPage, pageHref, KINDS } from "../../scripts/site/block-pages.mjs";
import { localeHtml } from "../../scripts/site/lib-pure.mjs";
import { finishPage } from "../../scripts/site/page-finish.mjs";
import { fillPageSource, linkContext, renderStandardPage, standardPageHref } from "../../scripts/site/page-source.mjs";
import { SLOT_PAGES } from "../../scripts/site/slots.mjs";
import { materialize, mediaRefs } from "./media-ref.ts";
import { snapshotToFiles } from "./projection.ts";
import type { ContactData, PageData, RecordData, RecordType, Snapshot } from "./contract.ts";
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
  for (const ref of mediaRefs(type, data)) {
    const key = VARIANT_SRC.exec(ref.src ?? "")?.[1];
    if (!key) continue;
    // Only materialize writes a /v/ src, and only on a placement with a mediaId.
    ref.src = mediaOrigin && ready.has(key) ? `${mediaOrigin}${ref.src}` : `/api/admin/media-file?id=${encodeURIComponent(ref.mediaId as string)}${ref.crop ? `#crop=${ref.crop.join(",")}` : ""}`;
  }
  return data;
}

// The context renderBlockPage reads (blockContext of the build): published News and projects from the `context` command, the open
// page added or replaced by its draft, the lists the links resolve against, and the contact record.
export function previewContext({ news, projects }: { news: PageData[]; projects: PageData[] }, contact: ContactData | null | undefined, type: RecordType, page: PageData, { editor = false, srcs }: { editor?: boolean; srcs?: PreviewSrcOptions } = {}) {
  const prepare = (rowType: RecordType) => (row: PageData): [string, PageData] => {
    const copy = previewSrcs(rowType, structuredClone(row), srcs);
    return [copy.id, copy];
  };
  const maps = { news: new Map(news.map(prepare("news"))), projects: new Map(projects.map(prepare("project"))) };
  const [id, entry] = prepare(type)(page);
  maps[type === "project" ? "projects" : "news"].set(id, entry);
  return { ...linkContext({ news: [], projects: [] }, contact), ...maps, editor };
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
export interface StandardOptions { locale?: string; orderScript: string; finish: Record<string, unknown>; srcs?: PreviewSrcOptions }

// The standard page of the open record, built from the published records with the open one put in its place. shell: HTML of the page
// before any record fills it (readShellSource).
export function renderStandardPreview(type: RecordType, shell: string, view: RecordData, context: PublishedContext, { locale = "vi", orderScript, finish, srcs }: StandardOptions): string {
  const id = standardPageOf(type, view) as string;
  const records = structuredClone({ news: context.news, project: context.projects, ...context.shared }) as Partial<Record<RecordType, RecordData[]>>;
  const rows = records[type] ?? [];
  const at = rows.findIndex((row) => row.id === view.id); // a single record has no id, and one row
  records[type] = at < 0 ? [...rows, structuredClone(view)] : rows.with(at, structuredClone(view));
  for (const [rowType, list] of Object.entries(records) as [RecordType, RecordData[]][]) for (const row of list) previewSrcs(rowType, row, srcs);
  const files = snapshotToFiles({ records: records as Snapshot["records"] });
  const links = linkContext({ news: files["news.json"], projects: files["projects.json"] }, files["contact.json"]);
  const source = fillPageSource(shell, SLOT_PAGES[id as keyof typeof SLOT_PAGES], { menu: files["menu.json"], clientLogos: files["client-logos.json"], links });
  const html = renderStandardPage(id, source, { pageCopy: files["page-copy.json"], homeProjectIds: files["home-projects.json"], hero: { data: files["hero-slides.json"], orderScript }, links, warn: undefined });
  return localeHtml(finishPage(html, { file: id, ...finish }), locale);
}

// Real path of the page: the iframe shows the site's own scripts under this URL (they read location).
export const previewPath = (type: RecordType, page: PageData, locale = "vi"): string => standardPageOf(type, page) !== null
  ? standardPageHref(standardPageOf(type, page), locale) : pageHref(type === "project" ? "projects" : "news", locale, { slugVi: page.slugVi || page.id, slugEn: page.slugEn || page.slugVi || page.id });
