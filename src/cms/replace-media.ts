// Another media in the place of one (cms-editor-media R1, R6; cms-editor R7). Pure module: the editor and its tests share it.
import { centredCrop, frameOf, projectFrame, swapCardMedia } from "./card-model.ts";
import type { CardData, HeroSlideData, LogoData, Media, PageCopyData, ProjectData } from "./contract.ts";
import type { OpenState } from "./draft-session.ts";
import { mediaPlaces } from "./media-ref.ts";
import { cropTo, fitCrops, listedAt, pageMedia } from "./page-model.ts";
import type { Place } from "./place.ts";
import { isFrameOf, RATIOS } from "./ratios.ts";
import { SLOTS } from "./slots.generated.ts";

type Draft = Pick<OpenState, "data" | "media" | "mediaById"> & { record: Pick<OpenState["record"], "type" | "id"> };

/** The places of a record that show a media and can take another one. Not the cover of a card, which is a copy, nor the card of a project,
 * which shows media of its page only,
 * nor the project strip, whose photos are of its projects. */
export const whereUsed = ({ record: { type }, data, media }: Draft, id: string): Place[] => (type === "home-projects" ? [] : mediaPlaces(type, data))
  .filter(({ ref, place: { block, nth, field } }) => ref.mediaId === id && field !== "card" && ref !== (data as CardData).media && (typeof block !== "number" || listedAt({ data, media }, block, nth!) >= 0))
  .map(({ place }) => place);

/** A video goes to the wide frame of one media, or in a card that has its frame already. */
export function takesMedia({ record: { type }, data }: Draft, { block }: Place, media: Media): boolean {
  if (media.kind !== "video") return media.mime !== "image/svg+xml";
  if (type === "advertising-card") {
    const frame = frameOf((data as CardData).mediaItems!);
    return frame !== undefined && isFrameOf(media, [frame]);
  }
  const here = typeof block === "number" ? data.blocks![block] : undefined;
  return here?.type === "media-single" && here.position === "wide" && isFrameOf(media, RATIOS["media-single"].video);
}

const onPage = (data: OpenState["data"]) => new Set([data.cover, ...pageMedia(data).map(({ image }) => image)].flatMap((image) => image?.mediaId ?? []));
/** The media at these places, in the largest centred crop of each frame. Mutates `draft`, which has its record in `mediaById`. */
export function putMedia(draft: Draft, places: readonly Place[], media: Media) {
  const { record: { type, id }, mediaById } = draft;
  const before = onPage(draft.data);
  for (const { block, nth = 0, field } of places) {
    const { data } = draft;
    if (type === "advertising-card") swapCardMedia(data as CardData, nth, media);
    else if (type === "hero-slide") {
      const { page, focal, phoneMove } = data as unknown as HeroSlideData;
      draft.data = { id: data.id, page, focal, phoneMove, mediaId: media.id } as unknown as typeof data;
    } else if (type === "client-logo") {
      const { name, nameEn } = data as unknown as LogoData;
      draft.data = { id: data.id, name, nameEn, mediaId: media.id } as unknown as typeof data;
    } else if (type === "page-copy") {
      const slot = SLOTS[id][block!];
      (data as unknown as PageCopyData).slots[block!] = { mediaId: media.id, crop: cropTo(media, (slot.kind === "media" && slot.ratio) || 1) };
    } else if (field === "cover") data.cover = { mediaId: media.id };
    else {
      const kind = media.kind === "video" ? "video" : "image";
      const at = listedAt(draft, block!, nth);
      const here = data.blocks![block as number];
      if (here.images) here.images[nth] = { mediaId: media.id };
      else {
        delete here.image;
        delete here.video;
        here[kind] = { mediaId: media.id };
      }
      draft.media![at] = { [kind]: { mediaId: media.id } };
    }
  }
  if (type !== "news" && type !== "project") return;
  const { data } = draft;
  const { card } = data as ProjectData;
  if (card?.media) {
    const here = onPage(data);
    // What has just left the page leaves its card too.
    const frame = projectFrame(card);
    const next = { mediaId: media.id, ...(frame && { crop: centredCrop(media, frame) }) };
    let has = media.kind === "video" || card.media.some(({ mediaId }) => mediaId === media.id);
    card.media = card.media.flatMap((ref) => {
      if (!before.has(ref.mediaId!) || here.has(ref.mediaId!)) return [ref];
      const put = has ? [] : [next];
      has = true;
      return put;
    });
  }
  fitCrops(type, data, mediaById);
}
