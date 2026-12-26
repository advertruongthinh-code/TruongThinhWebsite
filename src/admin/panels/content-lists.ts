import { useRef, useState } from "react";
import { call, MESSAGES } from "../api.js";
import { toast } from "../app/store.ts";
import type { Item } from "./content-records.ts";

/** What is loaded of one record type. `error`: the last request failed, and `next` is where a new try goes on. */
export type List = { items: Item[]; next: string | null; loading: boolean; done: boolean; error: boolean };
export const NOTHING: List = { items: [], next: null, loading: false, done: false, error: false };

/** The items with those of `ids` in the order of `ids`; the others keep their places. */
function arrange(items: Item[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const queue = [...ids];
  const moved = new Set(ids);
  return items.map((item) => (moved.has(item.id) ? byId.get(queue.shift()!)! : item));
}

// The lists of the Nội dung panel by type (cms-editor R2): the commands `list` and `reorder`.
export function useLists() {
  const [lists, setLists] = useState<Record<string, List>>({});
  const latest = useRef(lists); // what a request reads when it comes back, long after its render
  const turns = useRef<Record<string, object>>({});
  const moving = useRef<Record<string, { saved: Item[]; left: number; refused: boolean }>>({}); // moves on their way, and the order the server has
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
    const { items } = latest.current[type];
    const turn = turns.current[type];
    const move = moving.current[type] ??= { saved: items, left: 0, refused: false };
    move.left += 1;
    put(type, { items: arrange(items, ids) });
    const result = await call("reorder", { body: { type, ids, ...(scope ? { scope } : {}) } });
    move.left -= 1;
    if (!move.left) delete moving.current[type];
    const changed = result.status === 409;
    if (!result.error) move.saved = arrange(move.saved, ids);
    else {
      move.refused = true;
      toast(changed ? "Danh sách vừa đổi, xếp lại giúp." : result.error === "forbidden" ? MESSAGES.forbidden : "Chưa xếp được thứ tự. Thử lại sau.");
    }
    // A list that was asked for during the move may be from before it.
    if (changed || turns.current[type] !== turn) return load(type, { whole: true, reset: true });
    if (move.refused && !move.left) put(type, { items: move.saved });
  }

  // The row of the record that was just opened or saved, from the answer about that record.
  function renew(type: string, record: Item) {
    const { items } = latest.current[type] ?? NOTHING;
    const at = items.findIndex(({ id }) => id === record.id);
    const { status, pending, updatedAt, updatedBy, name } = record;
    if (at >= 0) put(type, { items: items.with(at, { ...items[at], status, pending, updatedAt, updatedBy, name }) });
  }

  return { lists, load, reorder, renew };
}
