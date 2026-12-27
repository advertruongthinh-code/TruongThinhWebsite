// The records in the trash (cms-editor-ops R4): `list` of every type that can go there, the newest first.
import { useEffect, useSyncExternalStore } from "react";
import type { RecordType } from "../../cms/contract.ts";
import { call } from "../api.js";
import { state } from "../state.js";
import { type Item, nameOf } from "./content-records.ts";
import type { Peek } from "../dock/EdgePeek.tsx";

export type Trashed = Item & { type: RecordType; trashedBy: string; trashedAt: string };
const TYPES: RecordType[] = ["project", "news", "advertising-card", "hero-slide", "client-logo", "media"];
const DAYS = 30;
const DAY = 86_400_000;

let list = { items: [] as Trashed[], done: false, error: false };
let turn = 0;
const listeners = new Set<() => void>();
const put = (next: Partial<typeof list>) => {
  list = { ...list, ...next };
  listeners.forEach((listener) => listener());
};

async function all(type: RecordType) {
  const items: Trashed[] = [];
  let cursor = null;
  do {
    const { error, data } = await call("list", { query: { type, status: "trashed", cursor } });
    if (error) throw new Error(error);
    items.push(...data.items.map((item: Omit<Trashed, "type">) => ({ ...item, type })));
    cursor = data.next;
  } while (cursor);
  return items;
}
/** Asks again; the rows of before stay until the new ones are here. */
export async function loadTrash() {
  const mine = turn += 1;
  try {
    const items = (await Promise.all(TYPES.map(all))).flat().toSorted((a, b) => b.trashedAt.localeCompare(a.trashedAt));
    if (mine === turn) put({ items, done: true, error: false });
  } catch {
    if (mine === turn) put({ error: true });
  }
}
state.addEventListener("trashed", () => list.done && loadTrash());

export const useTrash = () => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}, () => list);
/** Whole days before the record is gone. */
export const daysLeft = (trashedAt: string, now = Date.now()) => Math.max(0, DAYS - Math.floor((now - Date.parse(trashedAt)) / DAY));

/** The same rows for the card of the strip icon (cms-layout R5). */
export function useTrashRows(show: () => void): Peek {
  const { items, done, error } = useTrash();
  useEffect(() => void loadTrash(), []);
  return { rows: items.map((item) => ({ text: nameOf(item.type, item), run: show })), empty: error ? "Chưa tải được thùng rác." : done ? "Thùng rác trống" : "Đang tải" };
}
