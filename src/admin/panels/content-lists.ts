import { useEffect, useRef, useState } from "react";
import { call, MESSAGES } from "../api.js";
import { everyRecord } from "../app/open-records.ts";
import { recordName, toast, type Session } from "../app/store.ts";
import { state } from "../state.js";
import type { Item } from "./content-records.ts";
import { arrange } from "./content-tree.ts";

/** What is loaded of one record type. `error`: the last request failed, and `next` is where a new try goes on. */
export type List = { items: Item[]; next: string | null; loading: boolean; done: boolean; error: boolean };
export const NOTHING: List = { items: [], next: null, loading: false, done: false, error: false };

// The lists of the panels Nội dung and Asset by type (cms-editor R2): the commands `list` and `reorder`.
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

  // `ids` change places among themselves. The server wants every id of the type, or of one card product (`scope`). 409: the list changed elsewhere.
  async function reorder(type: string, ids: string[], scope?: string) {
    const { items } = latest.current[type];
    const turn = turns.current[type];
    const move = moving.current[type] ??= { saved: items, left: 0, refused: false };
    move.left += 1;
    const next = arrange(items, ids);
    put(type, { items: next });
    const result = await call("reorder", { body: { type, ...(scope ? { ids, scope } : { ids: next.filter(({ status }) => status !== "trashed").map(({ id }) => id) }) } });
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
  function renew(type: string, record: Item & { data?: { sector?: string; productIds?: string[] } }) {
    const { items } = latest.current[type] ?? NOTHING;
    const at = items.findIndex(({ id }) => id === record.id);
    const { status, pending, updatedAt, updatedBy, name, data } = record;
    if (at >= 0) put(type, { items: items.with(at, { ...items[at], status, pending, updatedAt, updatedBy, name, sector: data?.sector, product: data?.productIds?.[0] }) });
  }

  useEffect(() => {
    const gone = new AbortController();
    const { signal } = gone;
    everyRecord.addEventListener("open", (event) => {
      const one = (event as CustomEvent<Session>).detail;
      const { record, data } = one.state;
      renew(record!.type, { ...record, data, name: recordName(one) } as unknown as Item);
    }, { signal });
    // A record went to the trash, or came back from it; one of a kind that a page holds was made or moved (Asset.tsx).
    for (const name of ["trashed", "shared"]) state.addEventListener(name, (event) => {
      const { detail: type } = event as CustomEvent<string>;
      if (latest.current[type]) void load(type, { whole: true, reset: true });
    }, { signal });
    return () => gone.abort();
  }, []);

  return { lists, load, reorder };
}
