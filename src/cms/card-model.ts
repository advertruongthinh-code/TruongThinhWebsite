// Edits of an Advertising card (cms-editor-media R6). Pure module: the editor and the tests share it. Every media of a card has one
// frame (media-card R1); `media` is a copy of the cover, as the build reads it.
import { ADVERTISING_PRODUCTS } from "../site/advertising-products/taxonomy.mjs";
import type { CardData, CardMedia, Media, ProjectData } from "./contract.ts";
import type { Crop, MediaById } from "./media-ref.ts";
import { CARD_RATIOS, matchesRatio, type Ratio } from "./ratios.ts";

const nearest = ({ width, height }: Media) => CARD_RATIOS.toSorted((a, b) => Math.abs(Math.log((width / height) * (a[1] / a[0]))) - Math.abs(Math.log((width / height) * (b[1] / b[0]))))[0];
// The frame in use; undefined for a card without media or with a seeded size that is none of the frames.
export function frameOf([first]: readonly CardMedia[]): Ratio | undefined {
  return first && CARD_RATIOS.find((ratio) => matchesRatio(first.crop ?? [0, 0, first.width!, first.height!], ratio));
}
// The largest centred crop. Whole multiples of the ratio: the build compares the sizes of a card's media exactly.
export function centredCrop({ width, height }: Pick<Media, "width" | "height">, [w, h]: Ratio): Crop {
  const scale = Math.floor(Math.min(width / w, height / h));
  return [Math.round((width - w * scale) / 2), Math.round((height - h * scale) / 2), w * scale, h * scale];
}

/** The frame that keeps a video of the CMS in the card: a video is not cropped. */
export const videoFrame = (items: readonly CardMedia[]) => (items.some(({ kind, mediaId, legacySrc }) => kind === "video" && mediaId && !legacySrc) ? frameOf(items) : undefined);

// The cover as the site's image-only places read it: of a video, its poster.
const coverCopy = ({ id: _id, kind: _kind, titleVi: _vi, titleEn: _en, productIds: _products, posterId, ...media }: CardMedia & Partial<CardData>): CardMedia => (posterId ? { mediaId: posterId } : media);
export function setCardMedia(data: CardData, items: CardMedia[], cover = data.mediaItems?.length ? data.coverMediaId : items[0]?.id) {
  data.mediaItems = items;
  data.coverMediaId = cover;
  // Without its cover the card says so (validateAdvertisingCardMedia); the first media stands in until one is chosen.
  if (items.length) data.media = structuredClone(coverCopy(items.find(({ id }) => id === cover) ?? items[0]));
  else delete data.media;
}
function itemOf(media: Media, frame: Ratio): CardMedia {
  if (media.kind === "video") return { id: media.id, kind: "video", mediaId: media.id, posterId: media.posterId, width: media.width, height: media.height };
  // A file of the repo carries its origin, which the build asks for (media-contract.mjs).
  const origin = media.source === "repo" ? { sourceId: `cms:${media.id}`, source: media.path, sha256: media.hash.replace("sha256:", ""), provenance: "CMS media library" } : {};
  return { id: media.id, kind: "image", mediaId: media.id, crop: centredCrop(media, frame), ...origin };
}
export function addCardMedia(data: CardData, media: Media) {
  const items = data.mediaItems ?? [];
  setCardMedia(data, [...items, itemOf(media, frameOf(items) ?? nearest(media))]);
}
/** Another media in the place of one, in the frame of the card; in the place of the cover it is the cover. */
export function swapCardMedia(data: CardData, nth: number, media: Media) {
  const items = data.mediaItems!;
  setCardMedia(data, items.with(nth, itemOf(media, frameOf(items) ?? nearest(media))), items[nth].id === data.coverMediaId ? media.id : data.coverMediaId);
}
// A new frame puts every media back to the middle and drops the framing tag, which deriveCard writes again.
export function setCardFrame(data: CardData, ratio: Ratio, mediaById: MediaById) {
  setCardMedia(data, (data.mediaItems ?? []).map((item) => {
    const media = mediaById.get(item.mediaId);
    if (!media) return item;
    const { legacySrc: _, ...rest } = item;
    return { ...rest, crop: centredCrop(media, ratio) };
  }));
  data.tagIds = data.tagIds?.filter((tag) => !tag.startsWith("format-"));
}
/** The crop of one media of a card; a photo from before the CMS becomes a crop of its original. */
export function setCardCrop(data: CardData, id: string, crop: Crop) {
  setCardMedia(data, (data.mediaItems ?? []).map((item) => {
    if (item.id !== id) return item;
    const { legacySrc: _, ...rest } = item;
    return { ...rest, crop };
  }));
}
// productIds[0] is the main product. A card moved to a main product of another cluster takes that cluster (deriveCard).
export function setCardProducts(data: CardData, ids: string[]) {
  const cluster = (id?: string) => ADVERTISING_PRODUCTS.find((product) => product.id === id)?.cluster;
  if (cluster(ids[0]) !== cluster(data.productIds?.[0])) delete data.category;
  data.productIds = ids;
}

// The card of a project (cms-editor-media R7): media of its own page in one frame, the first one is the cover. width and height hold the
// frame, also before the first media.
type ProjectCard = NonNullable<ProjectData["card"]>;
export const projectFrame = (card?: ProjectCard): Ratio | undefined => (card?.width && card.height ? CARD_RATIOS.find((ratio) => matchesRatio([0, 0, card.width!, card.height!], ratio)) : undefined);
export function addProjectMedia(card: ProjectCard | undefined, media: Media): ProjectCard {
  const frame = projectFrame(card) ?? nearest(media);
  return { width: frame[0], height: frame[1], ...card, media: [...(card?.media ?? []), { mediaId: media.id, crop: centredCrop(media, frame) }] };
}
export const setProjectCrop = (card: ProjectCard, index: number, crop: Crop): ProjectCard => ({ ...card, media: (card.media ?? []).with(index, { mediaId: card.media![index].mediaId, crop }) });
// A seeded photo of a card is a file cut for its old frame, mostly of no use to the page: it goes with that frame.
export function setProjectFrame(card: ProjectCard | undefined, frame: Ratio, onPage: Set<unknown>, mediaById: MediaById): ProjectCard {
  const kept = (card?.media ?? []).filter(({ mediaId }) => onPage.has(mediaId) && mediaById.has(mediaId));
  return { width: frame[0], height: frame[1], media: kept.map(({ mediaId }) => ({ mediaId, crop: centredCrop(mediaById.get(mediaId)!, frame) })) };
}
