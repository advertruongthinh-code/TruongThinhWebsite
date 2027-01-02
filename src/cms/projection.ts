// Snapshot projection (cms-plan Q2): repo content files <-> CMS records <-> snapshot <-> content files the build reads.
// Pure module: callers read and write files; fileFacts carries each media file's { hash, bytes } computed by the seed.
import { deriveCard, HERO_PAGES, OPEN_TYPES, SINGLETON_TYPES, SVG } from "./contract.ts";
import type { CardData, CardMedia, ContactData, HeroSlideData, LogoData, Media, MenuData, NewsData, PageCopyData, ProjectData, RecordData, RecordDataMap, RecordType, Redirect, Snapshot, StoredRecord } from "./contract.ts";
import { mediaRefs } from "./media-ref.ts";
import { TAXONOMY, type Taxonomy } from "./taxonomy.ts";
import type { MediaRef } from "./media-ref.ts";

// The repo content files the seed reads (parsed), plus `cards`.
export interface ContentFiles {
  "news.json"?: NewsData[];
  "projects.json"?: ProjectData[];
  "hero-slides.json"?: Partial<Record<string, Omit<HeroSlideData, "page">[]>>;
  "home-projects.json"?: string[] | RecordDataMap["home-projects"];
  "menu.json"?: MenuData;
  "contact.json"?: ContactData;
  "page-copy.json"?: Record<string, Omit<PageCopyData, "id">>;
  "client-logos.json"?: (LogoData & { order?: number })[];
  cards?: CardData[];
}
// A placement of a repo file has its src and size; a logo has viewBox and names instead of a size.
type SeedRef = MediaRef & { src: string; width: number; height: number; altVi: string; altEn: string; viewBox: string; name: string; nameEn: string };

// The seed has facts for every file; a caller without them gets media without hash and bytes.
type FileFacts = Pick<Media, "hash" | "bytes">;

const FILES: Record<string, string> = { news: "news.json", project: "projects.json", "advertising-card": "advertising-cards.json", "hero-slide": "hero-slides.json", "home-projects": "home-projects.json", menu: "menu.json", "page-copy": "page-copy.json", contact: "contact.json", "client-logo": "client-logos.json" };
// Media id = file name without extension, cut to the 80-character id limit (a few Advertising audit files are longer).
const stem = (path: string) => (path.split("/").pop() as string).replace(/\.[^.]+$/, "").slice(0, 80).replace(/-+$/, "");

const stripRecord = (file: string[] | RecordDataMap["home-projects"]): RecordDataMap["home-projects"] => (Array.isArray(file) ? { ids: file } : file);
/** Without the projects that are gone; a photo that its project no longer has leaves the cover in its place. */
function stripFile({ ids, photos = {} }: RecordDataMap["home-projects"], projects: ReadonlyMap<string, ProjectData>) {
  const live = ids.filter((id) => projects.has(id));
  const kept = live.filter((id) => photos[id] && mediaRefs("project", projects.get(id)).some(({ mediaId }) => mediaId === photos[id].mediaId));
  return kept.length ? { ids: live, photos: Object.fromEntries(kept.map((id) => [id, photos[id]])) } : live;
}

// Returns [{ type, id, data, position }]: media records first, then content in OPEN_TYPES order. Inputs are not mutated.
export function filesToRecords(files: ContentFiles, fileFacts: ReadonlyMap<string, FileFacts> = new Map()): StoredRecord[] {
  const content: Partial<Record<RecordType, RecordData[]>> = {
    news: files["news.json"] ?? [],
    project: files["projects.json"] ?? [],
    "advertising-card": files.cards ?? [],
    "hero-slide": HERO_PAGES.flatMap((page) => (files["hero-slides.json"]?.[page] ?? []).map((slide) => ({ ...slide, page }))),
    "page-copy": Object.entries(files["page-copy.json"] ?? {}).map(([id, data]) => ({ id, ...data })),
    // order is the array position (records.position); snapshotToFiles writes it back.
    "client-logo": (files["client-logos.json"] ?? []).map(({ order: _, ...logo }) => logo),
  };
  const records: StoredRecord[] = [];
  const mediaByPath = new Map<string, Media>();
  const usedIds = new Set<string>();
  for (const type of OPEN_TYPES.filter((open) => content[open])) {
    for (const [position, source] of (content[type] as RecordData[]).entries()) {
      const data = structuredClone(source);
      for (const ref of mediaRefs(type, data) as SeedRef[]) {
        if (ref.mediaId !== undefined) continue;
        let media = mediaByPath.get(ref.src);
        const decorative = !ref.altVi || !ref.altEn;
        if (!media) {
          const base = stem(ref.src);
          let id = base;
          for (let n = 2; usedIds.has(id); n += 1) id = `${base.slice(0, 79 - String(n).length).replace(/-+$/, "")}-${n}`;
          usedIds.add(id);
          const name = decorative ? base : undefined;
          // An SVG logo's size is its viewBox rounded, at least 1 (K9).
          const box = type === "client-logo" ? ref.viewBox.trim().split(/[\s,]+/).map(Number) : null;
          media = box
            ? { id, kind: "image", source: "repo", path: ref.src, ...(fileFacts.get(ref.src) as FileFacts), mime: SVG, width: Math.max(1, Math.round(box[2])), height: Math.max(1, Math.round(box[3])), viewBox: ref.viewBox, altVi: ref.name, altEn: ref.nameEn, tags: [] }
            : { id, kind: "image", source: "repo", path: ref.src, ...(fileFacts.get(ref.src) as FileFacts), mime: "image/webp", width: ref.width, height: ref.height, altVi: name ?? ref.altVi, altEn: name ?? ref.altEn, tags: [] };
          mediaByPath.set(ref.src, media);
        }
        ref.mediaId = media.id;
        // A logo keeps src and viewBox; it has no crop or alt of its own (K9).
        if (type === "client-logo") continue;
        // Seeded placements kept byte for byte (Q6): project card crops, reused files with another alt, decorative hero slides.
        // Image slots of standard pages are seeded as they are (K7).
        const legacy = type === "page-copy" || type === "project" && data.card?.media?.includes(ref) || decorative || ref.altVi !== media.altVi || ref.altEn !== media.altEn;
        if (legacy) ref.legacySrc = ref.src;
        else ref.crop = [0, 0, media.width, media.height];
      }
      records.push({ type, id: data.id as string, data, position }); // every row of these files has an id
    }
  }
  const singles: { type: RecordType; data: RecordData | undefined }[] = [{ type: "home-projects", data: stripRecord(structuredClone(files["home-projects.json"] ?? [])) }, { type: "menu", data: structuredClone(files["menu.json"]) },
    { type: "contact", data: structuredClone(files["contact.json"]) }];
  for (const single of singles) if (single.data !== undefined) records.push({ ...single as { type: RecordType; data: RecordData }, id: "main", position: 0 });
  return [...[...mediaByPath.values()].map((data, position): StoredRecord => ({ type: "media", id: data.id, data, position })), ...records];
}

// Seed snapshot: every record counts as published with no pending variant.
export function recordsToSnapshot(records: readonly StoredRecord[], redirects: Redirect[] = [], takenAt = new Date(0).toISOString()): Snapshot {
  const byType: Partial<Record<RecordType, StoredRecord["data"][]>> = {};
  const sorted = records.filter(({ type }) => type !== "media").toSorted((a, b) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const { type, data } of sorted) (byType[type] ??= []).push(data);
  return { schema: 1, takenAt, records: byType as Snapshot["records"], redirects, held: [] };
}

// Content files the build reads, as parsed JSON keyed by file name. R2 variant srcs (/v/...) get the media origin.
export function snapshotToFiles(snapshot: Partial<Snapshot>, { mediaOrigin = "" } = {}): Record<string, unknown> {
  const records = structuredClone(snapshot.records ?? {});
  for (const type of Object.keys(records) as RecordType[]) for (const data of records[type] as RecordData[]) for (const ref of mediaRefs(type, data)) {
    for (const field of ["src", "hlsSrc", "poster", "posterSrc"] as const) if (ref[field]?.startsWith("/v/")) ref[field] = mediaOrigin + ref[field];
    // The card artifact copies media fields as they are; the placement fields are CMS-only.
    if (type === "advertising-card") { delete ref.mediaId; delete ref.crop; delete (ref as CardMedia).posterId; }
  }
  const files: Record<string, unknown> = {};
  // Absent until the first change of the clusters and products: the build then reads those of the repo (advertising-taxonomy R2).
  const taxonomy = (records as Record<string, unknown[]>)[TAXONOMY]?.[0] as Taxonomy | undefined;
  if (taxonomy) files["advertising-taxonomy.json"] = taxonomy;
  const projectIds = new Set((records.project ?? []).map(({ id }) => id));
  const pages: Record<string, Set<unknown>> = { project: projectIds, news: new Set((records.news ?? []).map(({ id }) => id)) };
  const listOf: Record<string, string> = { project: "page:projects", news: "page:news" };
  // The kind of the page a link points to when that page is gone (trashed), else undefined.
  const goneKind = (link: string) => { const [, kind, id] = /^page:(project|news)\/(.+)$/.exec(link) ?? []; return kind && !pages[kind].has(id) ? kind : undefined; };
  for (const type of OPEN_TYPES.filter((open) => FILES[open])) {
    // The type picks the shape of the rows, which the compiler cannot follow across the branches below.
    const rows: unknown[] = records[type] ?? [];
    if (SINGLETON_TYPES.includes(type) && !rows.length) throw new Error(`snapshot: missing ${type}`);
    if (type === "hero-slide") files[FILES[type]] = Object.fromEntries(HERO_PAGES.map((page) => [page, (rows as HeroSlideData[]).filter((slide) => slide.page === page).map(({ page: _, ...slide }) => slide)]));
    else if (type === "home-projects") files[FILES[type]] = stripFile(rows[0] as RecordDataMap["home-projects"], new Map((records.project ?? []).map((project) => [project.id, project])));
    // An item on a trashed page leaves the menu file too; the group stays (cms-plan part 2 K8), on the list when its own page is gone.
    else if (type === "menu") files[FILES[type]] = { ...rows[0] as MenuData, groups: (rows[0] as MenuData).groups.map((group) => ({ ...group, link: listOf[goneKind(group.link) ?? ""] ?? group.link, items: group.items.filter(({ link }) => !goneKind(link)) })) };
    else if (type === "page-copy") files[FILES[type]] = Object.fromEntries((rows as PageCopyData[]).map(({ id, ...data }) => [id, data]));
    else if (type === "contact") files[FILES[type]] = rows[0];
    else if (type === "client-logo") files[FILES[type]] = (rows as LogoData[]).map(({ id, name, nameEn, src, viewBox }, index) => ({ id, name, nameEn, src, viewBox, order: index + 1 }));
    else if (type === "advertising-card") {
      // sourceOrder follows records.position within each category, from 0 (cms-plan part 2 K6).
      const next = new Map<string | undefined, number>();
      files[FILES[type]] = (rows as CardData[]).map((row) => {
        const card = deriveCard(row, taxonomy);
        const sourceOrder = next.get(card.category) ?? 0;
        next.set(card.category, sourceOrder + 1);
        return { ...card, sourceOrder };
      });
    } else files[FILES[type]] = rows;
  }
  files["redirects.json"] = snapshot.redirects ?? [];
  return files;
}

export async function snapshotId(text: string) {
  const bytes = new TextEncoder().encode(text.replace(/"takenAt":"[^"]*",/, ""));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
