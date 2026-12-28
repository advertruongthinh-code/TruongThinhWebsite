// "Thay ở chỗ này", "Thay ở mọi chỗ đang dùng" (cms-editor-media R1): another media in the place of one, as drafts of the records that show it.
import type { RecordType } from "../../cms/contract.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { mediaRefs } from "../../cms/media-ref.ts";
import type { Place } from "../../cms/place.ts";
import { putMedia, takesMedia, whereUsed } from "../../cms/replace-media.ts";
import { isPlaceholder, mayBoth } from "../../cms/rules.ts";
import { call } from "../api.js";
import { drafts, held, keepRecords, loadRecord, sessionOf } from "../app/open-records.ts";
import { recordName, toast, type Session } from "../app/store.ts";
import { recordsShown } from "../dock/controller.ts";
import { titleOf, type Item, type Use } from "./library.ts";

/** A place where the media can be another one. The card of a project follows its page; a logo is a file of its own. */
export const isOpen = ({ type, status }: Use, { field }: Place) => type !== "media" && type !== "client-logo" && status !== "trashed" && field !== "card";
const keyOf = ({ type, id }: Use) => recordKey(type, id);
/** What may stand at all of these at once: two of them may be of records that cannot share a photo, as with a placeholder. */
export const mayShareAll = (uses: readonly Use[]) => uses.every((a, index) => uses.slice(index + 1).every((b) => mayBoth(a.type as RecordType, b.type as RecordType)));

/** The choice of the new media: what goes, and the records it goes from. `only`: at this place, else everywhere in them. */
export interface Swap { old: Item; uses: Use[]; only?: Place; sessions: Session[] }

/** Gets every record first, so that all of them change or none; null, with the reason told, when one cannot. */
export async function startSwap({ old, uses, only }: Omit<Swap, "sessions">): Promise<Swap | null> {
  uses.forEach((use) => held.add(keyOf(use)));
  const failed = await Promise.all(uses.map(async ({ type, id }) => !sessionOf(recordKey(type, id)) && (await loadRecord(type, id)).error));
  const why = (use: Use, index: number) => {
    if (failed[index]) return "chưa đọc được";
    return sessionOf(keyOf(use))!.state.conflict || drafts.clash(keyOf(use)) ? "đang có hai bản khác nhau, mở ra để chọn một bản trước" : null;
  };
  const bad = uses.findIndex(why);
  if (bad < 0) return { old, uses, only, sessions: uses.map((use) => sessionOf(keyOf(use))!) };
  toast(`Chưa thay được: ${titleOf(uses[bad])} ${why(uses[bad], bad)}.`);
  endSwap(uses);
  return null;
}
export function endSwap(uses: readonly Use[]) {
  uses.forEach((use) => held.delete(keyOf(use)));
  keepRecords(recordsShown);
}

type Open = Parameters<typeof whereUsed>[0];
const openOf = ({ state }: Session) => state as Open;
const isAt = (a: Place, b: Place) => a.block === b.block && a.nth === b.nth && a.field === b.field;
const placesIn = ({ old, only }: Swap, session: Session) => whereUsed(openOf(session), old.id).filter((place) => !only || isAt(place, only));

/** Why a media of the library cannot come in: the rules that a save would hold against it (src/cms/rules.ts), and the frames. */
export function refusalOf({ id, data, usedBy }: Pick<Item, "id" | "data" | "usedBy">, swap: Swap): string | null {
  if (id === swap.old.id) return "Đang thay ảnh này";
  const own = swap.sessions.find(({ state: { record, data: now } }) => record!.type === "advertising-card" && mediaRefs(record!.type, now).some(({ mediaId }) => mediaId === id));
  if (own) return `Đã có trong card ${recordName(own)}`;
  const other = !isPlaceholder(data.path) && usedBy.find(({ type, status }) => status === "published" && swap.uses.some((use) => type !== "media" && !mayBoth(use.type as RecordType, type as RecordType)));
  if (other) return `Đang dùng ở ${titleOf(other)}`;
  return swap.sessions.every((session) => placesIn(swap, session).every((place) => takesMedia(openOf(session), place, data))) ? null : "Không vừa khung ở đây";
}

/** The new media goes into a draft of each record; none is saved. False: nothing changed, and a message says so. */
export async function finishSwap(swap: Swap, { data: media }: Item): Promise<boolean> {
  const { error, data: poster } = media.posterId ? await call("get", { query: { type: "media", id: media.posterId } }) : { error: null, data: null };
  if (error) return toast("Chưa đọc được video này. Thử lại sau."), false;
  let count = 0;
  for (const session of swap.sessions) {
    const places = placesIn(swap, session);
    if (!places.length) continue;
    if (poster) session.addMediaRecord(poster.data);
    session.addMediaRecord(media);
    session.mutate((draft) => putMedia(draft, places, media));
    count += 1;
  }
  toast(count ? `Đã thay ở ${count} bản ghi, mở Chưa lưu để xem và lưu.` : "Ảnh ở đây đã đổi trong nháp.");
  return true;
}
