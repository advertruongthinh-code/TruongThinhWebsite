// The whole media library as the Media panel lists it (cms-editor-media R1, R8).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Media } from "../../cms/contract.ts";
import type { Place } from "../../cms/place.ts";
import { call } from "../api.js";
import { nameOf } from "../panels/content-records.ts";
import { whereabouts } from "../panels/content-tree.ts";
import { state } from "../state.js";

/** A record that shows a media, at places with the names of Thuộc tính; as it is saved. */
export interface Use { type: string; id: string; name: string | null; status: string; page?: string; sector?: string; product?: string; places: (Place & { name: string })[] }
/** Its way in the tree of the site, and its own name at the end. */
export const titleOf = (use: Use) => [...whereabouts(use.type, use).path, nameOf(use.type, { ...use, page: null })].join(" › ");

export interface Item {
  id: string;
  status: string;
  updatedAt: string;
  usedBy: Use[];
  usedByCount: number;
  data: Media;
  /** The whole photo or video as the site needs it; null when nothing has to be made. */
  variant: { key: string; status: string; error: string | null } | null;
}

/** What the server filters by, and its words here. */
export const FILTERS = { "": "Tất cả", image: "Ảnh", video: "Video", used: "Đang dùng", unused: "Chưa dùng", alt: "Thiếu alt", error: "Có lỗi" };

const ERRORS: Record<string, string> = { timeout: "Xử lý quá lâu", size: "Kích thước file không khớp, tải lại file" };
/** What a media that is not simply ready says (R8), and why it failed. */
export function labelsOf({ data, variant }: Pick<Item, "data" | "variant">): { text: string; tone?: "warn" | "danger"; why?: string }[] {
  return [
    variant?.status === "error" && { text: "Lỗi", tone: "danger" as const, why: ERRORS[variant.error ?? ""] ?? "Chưa xử lý được" },
    variant?.status === "pending" && { text: "Đang xử lý" },
    (!data.altVi?.trim() || !data.altEn?.trim()) && { text: "Thiếu alt", tone: "warn" as const },
  ].filter((label) => !!label);
}

/** One list before the other, a media once. */
export const merged = (fresh: Item[], old: Item[]) => {
  const ids = new Set(fresh.map(({ id }) => id));
  return [...fresh, ...old.filter(({ id }) => !ids.has(id))];
};

/** The first page read again: what was scrolled in stays below it. One that is newer than its last but not in it is no longer in the list:
    it went to the trash, or the filter leaves it out now. */
export const refreshed = (fresh: Item[], more: boolean, old: Item[]) => (more ? merged(fresh, old.filter(({ updatedAt }) => updatedAt <= fresh.at(-1)!.updatedAt)) : fresh);

const POLL_MS = 20_000;
// `turn`: which reading from the top the list is of.
const START = { items: [] as Item[], next: null as string | null, done: false, failed: false, turn: 0, by: null as unknown };

const PAGE = 100; // as many as media-list gives and takes
/** Reads once `wanted`; `ids`: only these media, in this order, with commas between. `refresh` keeps what was scrolled in; it runs by itself while a media is being processed and the panel is in sight (`on`). */
export function useLibrary(ids: string | null, filter: string, within: string, wanted: boolean, on: () => boolean) {
  const [found, setFound] = useState(START);
  const turn = useRef(0);
  const refreshes = useRef(0);
  const read = useCallback(async (how: "start" | "more" | "refresh", from: string | null = null) => {
    // Only a new start makes the others late: the next page and a refresh may be under way at the same time.
    const mine = how === "start" ? turn.current += 1 : turn.current;
    const nth = how === "refresh" ? refreshes.current += 1 : refreshes.current;
    const order = ids?.split(",") ?? [];
    const asked = order.slice(Number(from), Number(from) + PAGE);
    const { error, data } = ids === "" ? { error: null, data: { items: [], next: null } }
      : await call("media-list", { query: { filter, in: within, ...(ids === null ? { cursor: from } : { ids: asked.join() }) }, quiet: how === "refresh" });
    // A refresh that was asked for before a save would bring the old words back.
    if (mine !== turn.current || (how === "refresh" && nth !== refreshes.current)) return;
    if (error) return how === "refresh" ? undefined : setFound((now) => ({ ...now, failed: true }));
    if (ids) {
      data.items.sort((a: Item, b: Item) => order.indexOf(a.id) - order.indexOf(b.id));
      data.next = order.length > Number(from) + PAGE ? String(Number(from) + PAGE) : null;
    }
    setFound((now) => ({
      items: how === "start" ? data.items : how === "more" ? merged(now.items, data.items) : ids ? merged(data.items, now.items.filter(({ id }) => !asked.includes(id))) : refreshed(data.items, data.next !== null, now.items),
      next: how === "refresh" && now.done && data.next ? now.next : data.next, done: true, failed: false, turn: mine, by: read,
    }));
  }, [ids, filter, within]);
  useEffect(() => {
    if (!wanted) return;
    const again = () => void read("start");
    again();
    state.addEventListener("trashed", again); // a media went to the trash, or came back
    return () => {
      state.removeEventListener("trashed", again);
      turn.current += 1; // an answer to the old question is late
    };
  }, [read, wanted]);
  /** What was just saved shows at once; the refresh after it brings the rest. */
  const put = (id: string, data: Media) => setFound((now) => ({ ...now, items: now.items.map((item) => (item.id === id ? { ...item, data } : item)) }));
  const busy = found.items.some(({ variant }) => variant?.status === "pending");
  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => { if (!document.hidden && on()) void read("refresh"); }, POLL_MS);
    return () => clearInterval(timer);
  }, [busy, read]);
  /** `late`: the list is still the one of the question before. */
  return { ...found, late: found.by !== read, read, put };
}
