// Cross-record rules of the CMS (cms-plan part 2 K10, E10): one media one page, the Advertising pool, alt of card media and
// link targets. Pure module: the Worker (save, trash, update-media), the build checks and the editor share these functions.
import { blockTextFields } from "../../scripts/site/blocks.mjs";
import { PROJECT_TYPES, menuLinkErrors, menuShapeErrors } from "../../scripts/site/block-pages.mjs";
import { HOME_NEWS_MAX, HOME_NEWS_MIN } from "../../scripts/site/home-news.mjs";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../site/advertising-products/taxonomy.mjs";
import { linksOf } from "./inline-marks.ts";
import { resolveLink } from "./links.ts";
import type { LinkContext } from "./links.ts";
import { mediaRefs } from "./media-ref.ts";
import { SLOTS } from "./slots.generated.ts";
import type { CardData, CardMedia, RecordData, RecordError, RecordType } from "./contract.ts";
import type { Loose, MediaById } from "./media-ref.ts";

const missing = (message: string, code: string): RecordError => ({ message, level: "missing", code });
const isObject = <T>(value: T): value is T & Loose => value !== null && typeof value === "object" && !Array.isArray(value);

// One photo, one page (owner 2026-11-13, 2026-11-16). Placeholders wait for the real photo, so any page may show them.
export const isPlaceholder = (src: unknown) => /(^|\/)placeholder[^/]*$/.test(String(src ?? ""));
// Owner kinds: "news" and "project" photos stay on their own page and nowhere else; a "page" (standard page) photo may not
// appear on another page; anything else ("other": hero slides, cards, styles) may share a page photo.
const OWN = new Set<string>(["news", "project"]);
export const mayShare = (a: string, b: string) => !OWN.has(a) && !OWN.has(b) && !(a === "page" && b === "page");
const ownerKind = (type: RecordType) => (OWN.has(type) ? type : type === "page-copy" ? "page" : "other");
/** One photo in both records: what media-reuse and pool-dup of crossErrors let through, told by the types alone. */
export const mayBoth = (a: RecordType, b: RecordType) => share(a, b) && !(a === "advertising-card" && b === "advertising-card");
// The project strip of the homepage shows photos of its projects (owner 2026-12-28): the project that has the photo keeps it from other pages.
const share = (a: RecordType, b: RecordType) => a === "home-projects" || b === "home-projects" || mayShare(ownerKind(a), ownerKind(b));

// Advertising pool (advertising-masonry R2): each cluster keeps a portrait, near-square, landscape and extreme ratio card.
export const RATIO_CLASSES: Record<string, (ratio: number) => boolean> = {
  portrait: (ratio) => ratio < 0.9,
  "near-square": (ratio) => ratio >= 0.9 && ratio <= 1.1,
  landscape: (ratio) => ratio > 1.1,
  extreme: (ratio) => ratio <= 0.625 || ratio >= 1.6,
};
export const missingRatioClasses = (ratios: readonly number[]) => Object.entries(RATIO_CLASSES).filter(([, has]) => !ratios.some(has)).map(([name]) => name);

// First two items of one card that share an alt in the same language, as the build reports it; null when none.
// The same media placed twice (a placeholder in a project card) is one media, not two.
export function altDuplicate(cardId: string, items: Iterable<Pick<CardMedia, "id" | "altVi" | "altEn">>): string | null {
  const owners = new Map<string, string | undefined>();
  for (const item of items) {
    for (const alt of [`vi:${item.altVi}`, `en:${item.altEn}`]) {
      if (owners.has(alt) && owners.get(alt) !== item.id) return `${cardId} media ${owners.get(alt)} and ${item.id} share alt "${alt.slice(3)}"`;
      owners.set(alt, item.id);
    }
  }
  return null;
}
const cardItems = (type: RecordType, data: RecordData): CardMedia[] => {
  if (type === "advertising-card") return Array.isArray(data.mediaItems) ? data.mediaItems.filter(isObject) : [];
  return type === "project" && Array.isArray(data.card?.media) ? data.card.media.filter(isObject).map((ref) => ({ ...ref, id: ref.mediaId })) : [];
};
export function altErrors(type: RecordType, data: RecordData | null | undefined): RecordError[] {
  const duplicate = altDuplicate(data?.id ?? type, cardItems(type, data ?? {}));
  return duplicate ? [missing(duplicate, "alt-dup")] : [];
}

/** The cluster of each product. The Worker passes what its database holds; elsewhere it is the taxonomy of the page or the build. */
export type ProductClusters = readonly { id: string; cluster: string }[];

// Pool entry of a card: { id, clusters, ratio, keys }; keys are the src, sourceId and m:<mediaId> of every media of the card.
export interface PoolEntry { id?: string; clusters: string[]; ratio: number; keys: Set<string> }
export function poolEntry(card: Partial<CardData>, { products = ADVERTISING_PRODUCTS }: { products?: ProductClusters } = {}): PoolEntry {
  const cover = card.media ?? card.mediaItems?.[0];
  const clusters = [...new Set((card.productIds ?? []).map((id) => products.find((product) => product.id === id)?.cluster).filter(Boolean) as string[])];
  // mediaId too: an R2 media has no sourceId, and two crops of it have two src.
  const keys = new Set([card.media, ...(card.mediaItems ?? [])].filter(isObject).flatMap((item) => [item.src, item.sourceId, item.mediaId && `m:${item.mediaId}`]).filter((key) => typeof key === "string" && key) as string[]);
  // ratio is NaN without a cover size: no ratio class counts it.
  return { id: card.id, clusters, ratio: (cover?.width as number) / (cover?.height as number), keys };
}

// A published card as the Worker reads it for the pool, with its lists still JSON text (POOL_SQL of src/worker/records.ts).
export interface PoolRow { id: string; products: string | null; width: number; height: number; keys: string }
export const poolOf = ({ id, products, width, height, keys }: PoolRow, taxonomy?: ProductClusters): PoolEntry => ({ ...poolEntry({ id, productIds: JSON.parse(products ?? "[]"), media: { width, height } }, { products: taxonomy }), keys: new Set<string>(JSON.parse(keys)) });

// Clusters that lose a ratio class when the card `id` leaves the pool or is replaced by `next` (a pool entry or null).
export function poolLoss(pool: readonly PoolEntry[], id: string, next: PoolEntry | null | undefined, clusters: readonly { id: string }[] = ADVERTISING_CLUSTERS) {
  const after = [...pool.filter((card) => card.id !== id), ...(next ? [next] : [])];
  const ratiosOf = (cards: readonly PoolEntry[], cluster: string) => cards.filter((card) => card.clusters.includes(cluster)).map((card) => card.ratio);
  return clusters.flatMap(({ id: cluster }) => {
    const before = missingRatioClasses(ratiosOf(pool, cluster));
    return missingRatioClasses(ratiosOf(after, cluster)).filter((name) => !before.includes(name)).map((name) => `${cluster} missing ${name} ratio`);
  });
}

// Every K1 link of a record's marked text (news, project, page-copy) or menu.
function textLinks(type: RecordType, data: RecordData) {
  const values = type === "page-copy"
    ? Object.entries(isObject(data.slots) ? data.slots : {}).filter(([key, value]) => SLOTS[data.id as string]?.[key]?.kind === "text" && isObject(value)).map(([, value]) => value)
    : type === "news" || type === "project" ? blockTextFields(data).map(([, value]) => value) : [];
  return values.flatMap((value) => [...linksOf(value?.vi), ...linksOf(value?.en)]);
}

// The home page News set has 3 to 9 published posts (news R4). `set`: ids of the published ones, this post as stored.
export function homeNewsErrors(id: string, ticked: boolean, set: readonly string[]): RecordError[] {
  const others = set.filter((other) => other !== id).length;
  if (ticked && others >= HOME_NEWS_MAX) return [missing(`${id}.homeNews: the home page already shows ${others} posts`, "home-news-max")];
  return !ticked && set.includes(id) && others < HOME_NEWS_MIN ? [missing(`${id}.homeNews: the home page needs ${HOME_NEWS_MIN} posts`, "home-news-min")] : [];
}

export interface CrossContext {
  products?: ProductClusters;
  homeNews?: readonly string[]; // published news on the home page, as stored
  projects?: LinkContext["projects"]; // published records by id
  news?: LinkContext["news"];
  mediaById?: MediaById;
  usage?: ReadonlyMap<string, readonly { type: RecordType; id: string }[]>; // media id -> the other records that place it
  pool?: readonly PoolEntry[]; // published cards, this card included as stored
}
export function crossErrors(type: RecordType, id: string, data: RecordData, ctx: CrossContext = {}): RecordError[] {
  if (!isObject(data)) return [];
  const at = data.id ?? type;
  const errors = [...altErrors(type, data)];
  // media-reuse: one media in one news, project or standard page.
  const usage: NonNullable<CrossContext["usage"]> = ctx.usage ?? new Map();
  const reported = new Set<string>();
  for (const ref of mediaRefs(type, data)) {
    const media = ctx.mediaById?.get(ref.mediaId);
    if (typeof ref.mediaId !== "string" || reported.has(ref.mediaId) || media?.mime === "image/svg+xml" || isPlaceholder(media?.path ?? ref.src)) continue;
    const other = (usage.get(ref.mediaId) ?? []).find((use) => !(use.type === type && use.id === id) && !share(type, use.type));
    if (!other) continue;
    reported.add(ref.mediaId);
    errors.push(missing(`${at}: media ${ref.mediaId} is already used by ${other.type} ${other.id} (one photo, one page)`, "media-reuse"));
  }
  if (type === "home-projects" && ctx.usage) for (const [nth, project] of (Array.isArray(data.ids) ? data.ids : []).entries()) {
    const photo = data.photos?.[project]?.mediaId;
    if (photo !== undefined && !ctx.usage.get(photo)?.some((use) => use.type === "project" && use.id === project)) errors.push(missing(`home-projects[${nth}]: media ${photo} is not a photo of project ${project}`, "strip-photo"));
  }
  if (type === "news" && ctx.homeNews) errors.push(...homeNewsErrors(id, data.homeNews === true, ctx.homeNews));
  // Advertising pool: no media shared with another card, and no cluster loses a ratio class.
  if (type === "advertising-card" && ctx.pool) {
    const entry = poolEntry(data, ctx);
    const clash = ctx.pool.find((card) => card.id !== id && [...entry.keys].some((key) => card.keys.has(key)));
    if (clash) errors.push(missing(`${at}: media already used by card ${clash.id}`, "pool-dup"));
    for (const loss of poolLoss(ctx.pool, id, entry)) errors.push(missing(`${at}: ${loss}`, "pool-min"));
  }
  // link-target: a page link to a record or key that does not exist; contact links render disabled and are not checked here.
  const linkCtx = { projects: ctx.projects ?? new Map(), news: ctx.news ?? new Map(), clusters: ADVERTISING_CLUSTERS.map(({ id: slug }) => ({ slug })), projectTypes: Object.keys(PROJECT_TYPES) };
  if (type === "menu") {
    if (!menuShapeErrors(data, "menu").length) errors.push(...menuLinkErrors(data, linkCtx, "menu").map((message: string) => missing(message, "link-target")));
  } else {
    for (const link of new Set(textLinks(type, data))) {
      if (link.startsWith("page:") && resolveLink(link, linkCtx) === null) errors.push(missing(`${at}: link ${link} points to a page that does not exist`, "link-target"));
    }
  }
  return errors;
}
