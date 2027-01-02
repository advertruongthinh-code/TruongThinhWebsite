// Shared record contract of the CMS (cms-plan Q1, Q5, Q10): record types, names and slugs, and the two error levels the
// Worker and the build both use. Pure module: must not import catalog.mjs (it drags the 733 KB card manifest into the Worker).
import { BLOCK_TYPES, blockMarksErrors, validateBlockPage } from "../../scripts/site/blocks.mjs";
import { kindFieldErrors, menuShapeErrors } from "../../scripts/site/block-pages.mjs";
import { heroSlideErrors } from "../../scripts/site/hero-slides.mjs";
import { HOME_PROJECTS_MAX, validateHomeProjects } from "../../scripts/site/home-projects.mjs";
import { validateAdvertisingCardMedia } from "../../src/site/advertising-products/media-contract.mjs";
import { IMAGE_SRC } from "../../scripts/site/lib-pure.mjs";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../src/site/advertising-products/taxonomy.mjs";
import { layoutErrors } from "./layouts.ts";
import { isLegacy, mediaRefs } from "./media-ref.ts";
import { SLOTS } from "./slots.generated.ts";
import { marksErrors, plainText } from "./inline-marks.ts";
import { CARD_RATIOS, isFrameOf, ratioErrors, RATIOS } from "./ratios.ts";
import { crossErrors } from "./rules.ts";
import { CONTACT_CHANNELS, CTA_KEYS, SLOT_PAGES } from "../../scripts/site/slots.mjs";
import { CONTACT_HREF } from "./links.ts";
import type { MarksKind } from "./inline-marks.ts";
import type { PageKind } from "./layouts.ts";
import type { Loose, MediaById, MediaRef, Raw } from "./media-ref.ts";
import type { CrossContext, ProductClusters } from "./rules.ts";

export const TYPES = ["media", "news", "project", "advertising-card", "hero-slide", "home-projects", "menu", "client-logo", "contact", "page-copy"] as const;
export type RecordType = (typeof TYPES)[number];
/** The logo strip of the homepage keeps this many (owner 2026-12-28). */
export const LOGOS_MIN = 6;
export const SINGLETON_TYPES: readonly RecordType[] = ["home-projects", "menu", "contact"];
export const OPEN_TYPES: readonly RecordType[] = ["media", "news", "project", "advertising-card", "hero-slide", "home-projects", "menu", "page-copy", "contact", "client-logo"];
export const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
export const SVG = "image/svg+xml";
export const HERO_PAGES = ["home", "residential", "commercial"] as const;

// Data shapes of the records, as they are after shapeErrors passed: a field that only fullErrors asks for is optional.
export interface Text { vi: string; en: string }
export interface Media {
  id: string;
  kind: "image" | "video";
  source: "repo" | "r2";
  path?: string;
  originalKey?: string;
  hash: string;
  bytes: number;
  mime: string;
  width: number;
  height: number;
  viewBox?: string;
  duration?: number;
  posterId?: string;
  altVi: string;
  altEn: string;
  tags: string[];
}
export interface Block {
  id: string;
  type: string;
  image?: MediaRef;
  images?: MediaRef[];
  video?: MediaRef;
  position?: string;
  layout?: string;
  text?: Text;
  title?: Text;
  caption?: Text;
  tagline?: Text[];
  items?: { label: Text; text: Text }[];
  hrefVi?: string;
  hrefEn?: string;
  projectIds?: string[];
}
export interface PageData {
  id: string;
  layout: string;
  blocks?: Block[];
  cover?: MediaRef;
  title?: Text;
  description?: Text;
  seoTitle?: Text;
  slugVi?: string;
  slugEn?: string;
  /** Only on a page to render (scripts/site/description.mjs:plainPage): its name and description as they are stored. */
  marked?: { title?: Text; description?: Text };
}
export interface NewsData extends PageData { group?: string; published?: string; homeNews?: boolean }
export interface ProjectData extends PageData { sector?: string; type?: string; card?: { width?: number; height?: number; media?: MediaRef[] } }
export interface CardMedia extends MediaRef { id?: string; kind?: "image" | "video"; sourceId?: string; source?: string; sha256?: string; provenance?: string; posterId?: string }
export interface CardData {
  id: string;
  category?: string;
  productKey?: string;
  productIds?: string[];
  tagIds?: string[];
  titleVi?: string;
  titleEn?: string;
  descriptionVi?: string;
  descriptionEn?: string;
  media?: CardMedia;
  mediaItems?: CardMedia[];
  coverMediaId?: string;
  sourceOrder?: number;
}
export interface HeroSlideData extends MediaRef { id: string; page: (typeof HERO_PAGES)[number] }
/** The project strip of the homepage. `photos`: by project, the photo of its card where that is not the cover. */
export interface StripData { ids: string[]; photos?: Record<string, MediaRef> }
export interface MenuItem { label?: Text; link: string }
export interface MenuData { groups: { title: Text; aria?: Text; link: string; items: MenuItem[] }[] }
export interface ContactData {
  channels: Record<string, { href: string; text?: string }>;
  cta: Record<string, Text & { channel: string; aria?: Text }>;
}
export interface LogoData extends MediaRef { id: string; name: string; nameEn?: string }
export type SlotValue = Partial<Text> & MediaRef;
export interface PageCopyData { id: string; slots: Record<string, SlotValue> }
export type Slot = { kind: "text"; marks: MarksKind } | { kind: "media"; ratio?: number };

export interface RecordDataMap {
  media: Media;
  news: NewsData;
  project: ProjectData;
  "advertising-card": CardData;
  "hero-slide": HeroSlideData;
  "home-projects": StripData;
  menu: MenuData;
  "client-logo": LogoData;
  contact: ContactData;
  "page-copy": PageCopyData;
}
type Merge<U> = (U extends unknown ? (value: U) => void : never) extends (value: infer All) => void ? All : never;
// Data of a record whose type is only known at run time: every field of every type, each one possibly absent.
export type RecordData = Partial<Merge<RecordDataMap[Exclude<RecordType, "media">]>>;

export interface StoredRecord { type: RecordType; id: string; data: RecordData | Media; position: number }
export interface Redirect { type: string; locale: string; slug: string; id: string }
export interface Snapshot {
  schema: number;
  takenAt: string;
  records: { [T in RecordType]?: RecordDataMap[T][] };
  redirects: Redirect[];
  held: { type: string; id: string }[];
}
// One validation error. missing and extra count the media a layout lacks or has too many of.
export interface RecordError { message: string; level: "shape" | "missing"; code?: string; missing?: number; extra?: number }

export function recordName(type: RecordType, data: RecordData | null | undefined): string | undefined {
  if (SINGLETON_TYPES.includes(type)) return "main";
  if (type === "news" || type === "project") return data?.title?.vi === undefined ? undefined : plainText(data.title.vi);
  if (type === "advertising-card") return data?.titleVi;
  if (type === "client-logo") return data?.name;
  return data?.id;
}

export const recordSlugs = (type: RecordType, data: RecordData | null | undefined) => (type === "news" || type === "project" ? { vi: data?.slugVi || null, en: data?.slugEn || null } : { vi: null, en: null });

const isObject = <T>(value: T): value is T & Loose => value !== null && typeof value === "object" && !Array.isArray(value);
const isSize = (value: unknown) => Number.isSafeInteger(value) && (value as number) > 0;
const shape = (message: string, code?: string): RecordError => ({ message, level: "shape", ...(code ? { code } : {}) });
const missing = (message: string): RecordError => ({ message, level: "missing" });
const pageKind = (type: RecordType): PageKind => (type === "project" ? "projects" : "news");

export function mediaErrors(media: Raw<Media> | null | undefined): string[] {
  const at = media?.id ?? "media";
  return [
    ...(["altVi", "altEn"] as const).filter((field) => typeof media?.[field] !== "string" || !media[field].trim()).map((field) => `${at}: missing ${field}`),
    ...(isSize(media?.width) && isSize(media?.height) ? [] : [`${at}: width and height must be positive integers`]),
    ...(media?.kind === "video" ? [
      ...(typeof media.duration === "number" && media.duration > 0 && media.duration <= 600 ? [] : [`${at}: duration must be a number in (0, 600]`]),
      ...(typeof media.posterId === "string" && ID.test(media.posterId) ? [] : [`${at}: posterId must be a media id`]),
    ] : []),
  ];
}

const cropErrors = (crop: unknown, media: Media, where: string) => {
  if (crop === undefined) return [];
  const [x, y, w, h] = Array.isArray(crop) ? crop : [];
  const ok = Array.isArray(crop) && crop.length === 4 && crop.every(Number.isSafeInteger) && x >= 0 && y >= 0 && w >= 1 && h >= 1
    && x + w <= media.width && y + h <= media.height;
  return ok ? [] : [shape(`${where}: crop must be 4 integers [x, y, w, h] inside ${media.width}x${media.height}`, "crop")];
};

// Derived fields of an Advertising card (cms-plan part 2 K6), set on save over what the client sent. category: the legacySlug
// (else slugEn) of the main product's cluster; productKey: <category>-product-<id> for a new card. A card that already has
// them keeps them (10 seeded cards sit in another category than their main product's cluster; changing that moves cards).
// tagIds: one group-<category>; a framing tag from the cover ratio when none is set. sourceOrder: snapshotToFiles renumbers.
export function deriveCard<T extends Partial<CardData>>(data: T, { products = ADVERTISING_PRODUCTS, clusters = ADVERTISING_CLUSTERS }: { products?: ProductClusters; clusters?: readonly { id: string; slugEn: string; legacySlug?: string }[] } = {}) {
  const product = products.find(({ id }) => id === data.productIds?.[0]);
  const cluster = clusters.find(({ id }) => id === product?.cluster);
  const category = data.category ?? cluster?.legacySlug ?? cluster?.slugEn;
  const productKey = data.productKey ?? `${category}-product-${data.id}`;
  const cover = data.mediaItems?.find(({ id }) => id === data.coverMediaId) ?? data.mediaItems?.[0] ?? data.media;
  // NaN without a cover size: the framing check below takes that as "no ratio".
  const ratio = (cover?.width as number) / (cover?.height as number);
  const tags = (data.tagIds ?? []).filter((tag) => !tag.startsWith("group-"));
  const framing = tags.some((tag) => tag.startsWith("format-")) || !(ratio > 0) ? []
    : [ratio < 0.9 ? "format-portrait" : ratio <= 1.1 ? "format-square" : "format-landscape"];
  return { ...data, category, productKey, tagIds: data.tagIds?.length ? [`group-${category}`, ...tags, ...framing] : [] };
}

// Page copy (cms-plan part 2 K7): one record per standard page; every key is a slot of that page, text checked by its kind's
// marks, media by the placement rules below. An empty slot is valid (the page shows a placeholder); a text slot with only one
// language is a missing error (pageCopyMissing), and page-copy has no drafts, so its save is a 400 (cms-content R2).
function pageCopyErrors(data: Loose & { id: string }, at: unknown) {
  if (!Object.hasOwn(SLOT_PAGES, data.id)) return [shape(`${at}: page-copy id must be ${Object.keys(SLOT_PAGES).join(", ")}`, "page-id")];
  if (!isObject(data.slots)) return [shape(`${at}: slots must be an object`)];
  const errors: RecordError[] = [];
  for (const [key, value] of Object.entries(data.slots)) {
    const slot = SLOTS[data.id]?.[key];
    if (!slot) errors.push(shape(`${at}: ${key} is not a slot of this page`, "slot-unknown"));
    else if (!isObject(value)) errors.push(shape(`${at}: ${key} must be an object`));
    else if (slot.kind === "text") errors.push(...marksErrors(value.vi, value.en, slot.marks).map((error) => ({ ...error, message: `${at}: ${key}: ${error.message}` })));
    else if (["vi", "en"].some((side) => Object.hasOwn(value, side))) errors.push(shape(`${at}: ${key} is an image slot`));
  }
  return errors;
}

/** Errors of the marks of a text that is a field of its own; what it misses is an error of fullErrors. */
const pairErrors = (text: Raw<Text> | undefined, kind: MarksKind, where: string) => (typeof text?.vi === "string" && ["string", "undefined"].includes(typeof text.en)
  ? marksErrors(text.vi, text.en, kind).map((error) => ({ ...error, message: `${where}: ${error.message}` })) : []);

// contact.json (K8): the six channels and the fixed CTA keys, nothing more; href is empty or one of the allowed schemes.
const sameKeys = (value: unknown, keys: readonly string[]): value is Loose => isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
const isText = (value: unknown) => typeof value === "string" && value.trim() !== "";
function contactErrors(data: Loose) {
  const errors: RecordError[] = [];
  if (!sameKeys(data.channels, CONTACT_CHANNELS)) errors.push(shape(`contact: channels must be exactly ${CONTACT_CHANNELS.join(", ")}`, "contact-channels"));
  else for (const [key, channel] of Object.entries(data.channels)) {
    if (!isObject(channel) || typeof channel.href !== "string" || (channel.href && !CONTACT_HREF.test(channel.href))) errors.push(shape(`contact: ${key}.href must be empty, https://, tel: or mailto:`, "contact-href"));
    else if (channel.text !== undefined && typeof channel.text !== "string") errors.push(shape(`contact: ${key}.text must be text`));
  }
  if (!sameKeys(data.cta, CTA_KEYS)) return [...errors, shape(`contact: cta must be exactly ${CTA_KEYS.join(", ")}`, "contact-cta")];
  for (const [key, cta] of Object.entries(data.cta)) {
    const aria = (cta as Loose | null | undefined)?.aria; // cta itself is checked on the next line
    if (!isObject(cta) || !isText(cta.vi) || !isText(cta.en)) errors.push(shape(`contact: cta ${key} needs vi and en`));
    else if (!(CONTACT_CHANNELS as unknown[]).includes(cta.channel)) errors.push(shape(`contact: cta ${key} channel must be one of ${CONTACT_CHANNELS.join(", ")}`, "contact-channel"));
    else if (aria !== undefined && !(isObject(aria) && isText(aria.vi) && isText(aria.en))) errors.push(shape(`contact: cta ${key} aria needs vi and en`));
  }
  return errors;
}

// mediaById holds media that are not trashed, so a trashed id reads as unknown.
export async function shapeErrors(type: RecordType, data: unknown, ctx: { id?: string; mediaById?: MediaById; products?: ProductClusters } = {}): Promise<RecordError[]> {
  if (!isObject(data)) return [shape(`${type}: data must be an object`)];
  if (!TYPES.includes(type)) return [shape(`unknown type ${type}`)];
  const errors: RecordError[] = [];
  if (SINGLETON_TYPES.includes(type)) {
    if (Object.hasOwn(data, "id")) errors.push(shape(`${type}: a single record has no id field`));
  } else if (typeof data.id !== "string" || !ID.test(data.id)) errors.push(shape(`${type}: id must match ${ID}`));
  else if (ctx.id !== undefined && data.id !== ctx.id) errors.push(shape(`${type}: data.id ${data.id} differs from record id ${ctx.id}`));
  const at = data.id ?? type;
  if (type === "news" || type === "project") {
    for (const [index, block] of (Array.isArray(data.blocks) ? data.blocks : []).entries()) {
      if (!BLOCK_TYPES.includes(block?.type)) errors.push(shape(`${at}: blocks[${index}] unknown block type ${block?.type}`));
    }
    if (errors.length && Array.isArray(data.blocks) && !data.blocks.every(isObject)) return errors; // nothing below can read such a block
    // layoutErrors checks the layout and the block chain itself.
    errors.push(...layoutErrors(pageKind(type), data as unknown as PageData).filter((error) => error.level === "shape").map((error) => ({ ...error, message: `${at}: ${error.message}` })));
    errors.push(...blockMarksErrors(data, at));
    for (const [field, kind] of [["title", "name"], ["description", "card"]] as const) errors.push(...pairErrors(data[field] as Raw<Text>, kind, `${at}.${field}`));
  }
  if (type === "advertising-card" && !(ctx.products ?? ADVERTISING_PRODUCTS).some(({ id }) => id === (data.productIds as unknown[] | undefined)?.[0])) errors.push(shape(`${at}: a card needs a known main product (productIds[0])`, "card-product"));
  if (type === "advertising-card") errors.push(...pairErrors({ vi: data.descriptionVi, en: data.descriptionEn }, "card", `${at}.description`));
  // fullErrors reads both lists.
  if (type === "advertising-card" && data.tagIds != null && !(Array.isArray(data.tagIds) && data.tagIds.every((tag) => typeof tag === "string"))) errors.push(shape(`${at}: tagIds must be a list of strings`));
  if (type === "advertising-card" && data.mediaItems != null && !(Array.isArray(data.mediaItems) && data.mediaItems.every(isObject))) errors.push(shape(`${at}: mediaItems must be a list of objects`));
  if (type === "page-copy") errors.push(...pageCopyErrors(data as Loose & { id: string }, at)); // an id that is no string is no page either
  if (type === "contact") errors.push(...contactErrors(data));
  // A photo of no project of the strip would be stored and never checked below.
  if (type === "home-projects" && data.photos !== undefined && !(isObject(data.photos) && Object.entries(data.photos).every(([id, ref]) => Array.isArray(data.ids) && data.ids.includes(id) && isObject(ref)))) errors.push(shape("home-projects: photos must be of projects of the strip", "strip-photos"));
  // Client logo (K9): the name is the alt; src and viewBox come from the SVG media on save; a logo is never cropped.
  if (type === "client-logo") {
    if (typeof data.name !== "string") errors.push(shape(`${at}: name must be a string`, "logo-name"));
    if (data.nameEn !== undefined && typeof data.nameEn !== "string") errors.push(shape(`${at}: nameEn must be a string`, "logo-name"));
    if (data.crop !== undefined) errors.push(shape(`${at}: a logo is not cropped`, "crop"));
  }
  // Menu (cms-content R7): 6 groups, item and link shape; a deleted group is a 400.
  if (type === "menu") errors.push(...menuShapeErrors(data, "menu").map((message: string) => shape(message, "menu-shape")));
  const mediaById = ctx.mediaById ?? new Map();
  const videos = new Set(Array.isArray(data.blocks) ? data.blocks.map((block) => block?.video) : []);
  for (const ref of mediaRefs(type, data)) {
    // A seeded video keeps its poster, which goes into the card page as it is; every other one gets it from its media record.
    const { kind, posterSrc, posterWidth, posterHeight }: Loose = ref;
    if (kind === "video" && isLegacy(ref) && !(typeof posterSrc === "string" && IMAGE_SRC.test(posterSrc) && isSize(posterWidth) && isSize(posterHeight))) {
      errors.push(shape(`${at}: posterSrc must be a repo image path with its size`, "poster-src"));
    }
    // legacySrc keeps seeded fields as is, so it must not let a client keep its own src (Q6: legacySrc equals the seeded src).
    if (isLegacy(ref) && !videos.has(ref)) {
      if (typeof ref.legacySrc !== "string" || ref.src !== ref.legacySrc || !IMAGE_SRC.test(ref.src)) errors.push(shape(`${at}: legacySrc must equal src and be a repo image path`, "legacy-src"));
      // The Worker keeps these as sent and the build writes them into the page as they are.
      if (!isSize(ref.width) || !isSize(ref.height)) errors.push(shape(`${at}: a legacy placement needs its width and height`, "legacy-size"));
      continue;
    }
    if (ref.mediaId === undefined) { errors.push(shape(`${at}: a media placement needs mediaId`, "media-id")); continue; }
    const media = mediaById.get(ref.mediaId);
    if (!media) errors.push(shape(`${at}: media ${ref.mediaId} does not exist`, "media-unknown"));
    // SVG media go only into client logos, and a logo takes only SVG (K9).
    // A video goes only into the video field of a block, whole and 16:9 (cms-content R5), or into a card whose frame it has.
    else if ((media.kind === "video") !== (videos.has(ref) || (type === "advertising-card" && kind === "video")) || (media.mime === SVG) !== (type === "client-logo")) errors.push(shape(`${at}: media ${ref.mediaId} (${media.mime}) cannot be placed in ${type}`, "media-kind"));
    else if (media.kind === "video" && !isFrameOf(media, videos.has(ref) ? RATIOS["media-single"].video : CARD_RATIOS)) errors.push(shape(`${at}: video ${ref.mediaId} has none of the frames of its place`, "video-ratio"));
    else errors.push(...cropErrors(ref.crop, media, `${at}: media ${ref.mediaId}`));
  }
  // crop-ratio (K10): only once every crop is a valid rectangle.
  if (!errors.some((error) => error.code === "crop")) errors.push(...ratioErrors(type, data, mediaById, at));
  // Project card (cms-content R4): card media come from the page's own media; seeded crops (legacySrc) are exempt.
  if (type === "project" && Array.isArray((data.card as Raw<{ media: unknown }> | undefined)?.media)) {
    const pageMedia = pageMediaIds(data);
    for (const [index, ref] of (data.card as { media: unknown[] }).media.entries()) {
      if (isObject(ref) && !isLegacy(ref) && !pageMedia.has(ref.mediaId)) errors.push(shape(`${at}: card.media[${index}] must be a media of this page`, "card-foreign"));
    }
  }
  return errors;
}

// Media ids of a news or project page: cover and every block image (a project card may use only these).
export const pageMediaIds = (data: Loose): Set<unknown> => new Set(mediaRefs("news", data).map((ref) => ref.mediaId).filter((id) => id !== undefined));

// Text slots: vi and en; image slots: the alts of the placed media (a draft media may lack one).
const pageCopyMissing = (data: RecordData, at: string) => Object.entries(isObject(data?.slots) ? data.slots : {}).flatMap(([key, value]) => {
  const text = SLOTS[data.id as string]?.[key]?.kind === "text";
  const [vi, en] = text ? [value?.vi, value?.en] : [value?.altVi, value?.altEn];
  if (!isObject(value) || isText(vi) === isText(en)) return [];
  return [`${at}.${key}: missing ${text ? `${isText(vi) ? "EN" : "VI"} text` : `alt${isText(vi) ? "En" : "Vi"}`}`];
});

export interface FullContext extends CrossContext {
  id?: string;
  checkImage?: (image: Raw<MediaRef>, where: string) => string[] | Promise<string[]>;
}
// Call with data that passed shapeErrors.
export async function fullErrors(type: RecordType, data: RecordData, ctx: FullContext = {}): Promise<RecordError[]> {
  const at = data?.id ?? type;
  const projects = ctx.projects ?? new Map();
  let messages: string[] = [];
  let layout: RecordError[] = [];
  const cardMin: RecordError[] = [];
  if (type === "news" || type === "project") {
    const kind = pageKind(type);
    layout = layoutErrors(kind, data as PageData);
    // kindFieldErrors already appends every layout error as text; keep only the field errors and add the missing-level layout ones below.
    // Mark errors are shape errors (shapeErrors reports them), so the mark check does not run again here.
    const reported = new Set(layout.map(({ message }) => `${at}: ${message}`));
    messages = [
      ...(await validateBlockPage(data, { checkImage: ctx.checkImage, projects, news: ctx.news ?? new Map(), marks: false })).filter((message) => !reported.has(message)),
      ...kindFieldErrors(kind, data, at).filter((message) => !reported.has(message)),
    ];
    // cms-content R4: a project card always has 2 or more media, so a page without a card is missing them too.
    if (type === "project" && !(Array.isArray(data.card?.media) && data.card.media.length >= 2)) cardMin.push({ ...missing(`${at}: card công trình cần ít nhất 2 media`), code: "card-min" });
  } else if (type === "hero-slide") {
    messages = [
      ...await heroSlideErrors(data, at, ctx.checkImage),
      ...((HERO_PAGES as readonly unknown[]).includes(data.page) ? [] : [`${at}: page must be ${HERO_PAGES.join(", ")}`]),
    ];
  } else if (type === "home-projects") messages = validateHomeProjects(data.ids, projects, HOME_PROJECTS_MAX);
  else if (type === "advertising-card") {
    // A variant gets the media origin in snapshotToFiles; the validator tells a media of the library by it.
    // The build finds out whether a video has sound.
    const served = <M extends MediaRef | undefined>(media: M): M => (media?.hlsSrc?.startsWith("/v/") ? { ...media, src: `https://media${media.hlsSrc}`, hasAudio: false }
      : media?.src?.startsWith("/v/") ? { ...media, src: `https://media${media.src}` } : media);
    const card = deriveCard({ ...data, media: served(data.media), mediaItems: data.mediaItems?.map(served) });
    // Title and description in both languages (cms-content R2): the build's card check needs them too.
    for (const field of ["title", "description"]) for (const [side, lang] of [["Vi", "VI"], ["En", "EN"]]) if (!isText((data as Loose)[`${field}${side}`])) messages.push(`${at}.${field}: missing ${lang} text`);
    if (!card.tagIds.length) messages.push(`${at}: a card needs tagIds`);
    try { validateAdvertisingCardMedia(card); } catch (error) { messages.push((error as Error).message); }
  } else if (type === "media") messages = mediaErrors(data);
  else if (type === "page-copy") messages = pageCopyMissing(data, at);
  else if (type === "client-logo") messages = [...(isText(data.name) ? [] : [`${at}: logo cần tên (alt)`]), ...(isText(data.nameEn) ? [] : [`${at}: logo cần tên EN (alt EN)`])];
  // A button on a channel without a link renders disabled: the save goes through, and the editor lists it as something to look at.
  else if (type === "contact") messages = Object.entries(data.cta ?? {}).filter(([, cta]) => !data.channels?.[cta?.channel]?.href).map(([key, cta]) => `contact: cta ${key} points to ${cta?.channel}, which has no link`);
  // Cross-record rules (K10) carry their code; the same text from a build validator is not listed twice.
  const cross = crossErrors(type, ctx.id ?? data?.id ?? "main", data, ctx);
  const crossText = new Set(cross.map(({ message }) => message));
  return [
    ...messages.filter((message) => !crossText.has(message)).map(missing),
    ...cross,
    ...cardMin,
    ...layout.filter((error) => error.level === "missing").map((error) => ({ ...error, message: `${at}: ${error.message}` })),
  ];
}
