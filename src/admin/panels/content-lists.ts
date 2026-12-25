import { useRef, useState } from "react";
import { call, MESSAGES } from "../api.js";
import { toast } from "../app/store.ts";
import type { Item } from "./content-records.ts";

/** What is loaded of one record type. `error`: the last request failed, and `next` is where a new try goes on. */
export type List = { items: Item[]; next: string | null; loading: boolean; done: boolean; error: boolean };
export const NOTHING: List = { items: [], next: null, loading: false, done: false, error: false };

// The lists of the Nội dung panel by type (cms-editor R2): the commands `list` and `reorder`.
export function useLists() {
  const [lists, setLists] = useState<Record<string, List>>({});
  const latest = useRef(lists); // what a request reads when it comes back, long after its render
  const turns = useRef<Record<string, object>>({});
  const put = (type: string, patch: Partial<List>) => {
    latest.current = { ...latest.current, [type]: { ...(latest.current[type] ?? NOTHING), ...patch } };
    setLists(latest.current);
  };

  // The next page, or with `whole` every page that is left. `reset` starts over and overtakes a request that is still out; the old rows
  // stay until the new ones are here, so the row with the focus is not lost.
  async function load(type: string, { whole = false, reset = false } = {}) {
    const { items: known, next, loading, done } = latest.current[type] ?? NOTHING;
    if (!reset && (loading || done)) return;
    const turn = turns.current[type] = {};
    put(type, { loading: true });
    let items = reset ? [] : known;
    let cursor = reset ? null : next;
    let error;
    do {
      const result = await call("list", { query: { type, cursor } });
      if (turns.current[type] !== turn) return;
      error = result.error;
      if (error) break;
      items = [...items, ...result.data.items];
      cursor = result.data.next;
    } while (whole && cursor);
    put(type, { items, next: cursor, loading: false, done: !error && !cursor, error: Boolean(error) });
  }

  // Sends the full id list of the type, or of one card product (`scope`), whose rows alone change places. 409: the list changed elsewhere.
  async function reorder(type: string, ids: string[], scope?: string) {
    const before = latest.current[type].items;
    const byId = new Map(before.map((item) => [item.id, item]));
    const queue = [...ids];
    const moved = new Set(ids);
    const after = before.map((item) => (moved.has(item.id) ? byId.get(queue.shift()!)! : item));
    put(type, { items: after });
    const result = await call("reorder", { body: { type, ids, ...(scope ? { scope } : {}) } });
    if (!result.error) return;
    if (result.status === 409) {
      toast("Danh sách vừa đổi, xếp lại giúp.");
      return load(type, { whole: true, reset: true });
    }
    toast(result.error === "forbidden" ? MESSAGES.forbidden : "Chưa xếp được thứ tự. Thử lại sau.");
    if (latest.current[type].items === after) put(type, { items: before }); // not over a newer move or list
  }

  return { lists, load, reorder };
}
