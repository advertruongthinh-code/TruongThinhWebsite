// The records that are open (cms-dock R5): a draft session for each, so that each keeps its undo steps, and the one in hand, which the top
// bar, the keys and the right edge are about.
import { useSyncExternalStore } from "react";
import type { RecordType } from "../../cms/contract.ts";
import { createSession, recordKey } from "../../cms/draft-session.ts";
import { call } from "../api.js";
import { createDraftSync, type Sync } from "./draft-sync.ts";
import { recordName, type Session } from "./store.ts";

export const drafts = createDraftSync({ call, storage: localStorage });

const sessions = new Map<string, Session>(); // by recordKey
const loading = new Map<string, ReturnType<Session["open"]>>();
const events = new EventTarget();
let inHand = make();

function make(): Session {
  const made = createSession({ call, drafts });
  for (const name of ["open", "change", "storage-full"]) made.events.addEventListener(name, () => {
    if (made === inHand) events.dispatchEvent(new Event(name));
    look();
  });
  return made;
}

/** The session of the record in hand, whichever that is. "open": another record is in hand now, or this one has another text. */
export const session: Session = new Proxy({} as Session, {
  get: (_, name) => {
    if (name === "events") return events;
    const value = Reflect.get(inHand, name);
    return typeof value === "function" ? value.bind(inHand) : value; // what it does after an answer is still about its own record
  },
});
export const sessionOf = (at: string) => sessions.get(at);

/** Gets a record with its draft. Two calls for one record are one request. */
export function loadRecord(type: string, id: string) {
  const at = recordKey(type, id);
  let request = loading.get(at);
  if (!request) {
    const made = make();
    request = made.open(type as RecordType, id).then((result) => { // the server refuses a type it does not know
      if (!result.error) sessions.set(at, made);
      look();
      return result;
    }).finally(() => loading.delete(at));
    loading.set(at, request);
  }
  return request;
}
export function takeRecord(at: string) {
  inHand = sessions.get(at)!;
  events.dispatchEvent(new Event("open"));
}
/** Records in work without a tab: "Thay ở mọi chỗ" (media/replace.ts). */
export const held = new Set<string>();
/** Lets go of every record that no tab shows: the next time it opens, it comes from the server again. One that is being saved stays until then. */
export function keepRecords(shown: () => readonly string[]) {
  for (const [at, { settled }] of sessions) {
    if (held.has(at) || shown().includes(at)) continue;
    const saving = settled();
    if (saving) void saving.then(() => keepRecords(shown));
    else sessions.delete(at);
  }
  look();
}
const all = () => [...new Set([inHand, ...sessions.values()])];
/** The saves that are out, of every record. */
export const savesOut = () => all().flatMap((one) => one.settled() ?? []);

/** The one in hand first. */
export const openRecords = () => all().flatMap(({ state: { record } }) => (record ? [{ type: record.type, id: record.id }] : []));

// ---------- What a tab says of its record ----------

export interface Row { loaded: boolean; name: string; status: string; changes: number; sync: Sync | null }
const NONE: Row = { loaded: false, name: "", status: "", changes: 0, sync: null };
let rows = new Map<string, Row>();
const listeners = new Set<() => void>();
function look() {
  const next = new Map([...sessions].map(([at, one]) => {
    const row = { loaded: true, name: recordName(one), status: one.state.record!.status, changes: one.state.changes, sync: drafts.sync(at) };
    const before = rows.get(at);
    return [at, before && (Object.keys(row) as (keyof Row)[]).every((key) => row[key] === before[key]) ? before : row];
  }));
  if (next.size === rows.size && [...next].every(([at, row]) => rows.get(at) === row)) return;
  rows = next;
  listeners.forEach((listener) => listener());
}
drafts.events.addEventListener("change", look);
export const useRecord = (at: string) => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}, () => rows.get(at) ?? NONE);
