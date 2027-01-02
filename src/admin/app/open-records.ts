// The records that are open (cms-dock R5): a draft session for each, so that each keeps its undo steps, and the one in hand, which the undo
// and the right edge are about. A page may hold several (page-parts.ts): its tab and "Lưu" are about all of them.
import { useSyncExternalStore } from "react";
import type { HeroSlideData, RecordType } from "../../cms/contract.ts";
import { createSession, recordKey } from "../../cms/draft-session.ts";
import { call } from "../api.js";
import { createDraftSync, type Sync } from "./draft-sync.ts";
import { holdSlide, pageOf } from "./page-parts.ts";
import { recordName, type Session } from "./store.ts";

export const drafts = createDraftSync({ call, storage: localStorage });

const sessions = new Map<string, Session>(); // by recordKey
const loading = new Map<string, ReturnType<Session["open"]>>();
const events = new EventTarget();
/** "open" and "change" of every record; `detail` is its session, which may not be in the list yet. */
export const everyRecord = new EventTarget();
let inHand = make();

function make(): Session {
  const made = createSession({ call, drafts });
  for (const name of ["open", "change", "storage-full"]) made.events.addEventListener(name, () => {
    const { record, data } = made.state;
    if (name === "open" && record!.type === "hero-slide") holdSlide(record!.id, (data as unknown as HeroSlideData).page);
    if (made === inHand) events.dispatchEvent(new Event(name));
    look();
    everyRecord.dispatchEvent(new CustomEvent(name, { detail: made }));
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
export const isTaken = (at: string) => sessions.get(at) === inHand;
export const sessionOf = (at: string) => sessions.get(at);
export const keyOf = ({ state: { record } }: Session) => recordKey(record!.type, record!.id);
/** The open records of a page, its own first. */
export const recordsOf = (page: string) => [...sessions].filter(([at]) => pageOf(at) === page).sort(([a], [b]) => Number(b === page) - Number(a === page));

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
/** A record that went to the trash. */
export function dropRecord(at: string) {
  sessions.delete(at);
  look();
}
/** Lets go of every record whose page no tab shows: the next time it opens, it comes from the server again. One that is being saved stays until then. */
export function keepRecords(shown: () => readonly string[]) {
  for (const [at, { settled }] of sessions) {
    if (held.has(at) || shown().includes(pageOf(at))) continue;
    const saving = settled();
    if (saving) void saving.then(() => keepRecords(shown));
    else sessions.delete(at);
  }
  look();
}
const all = () => [...new Set([inHand, ...sessions.values()])];
/** The saves that are out, of every record. */
export const savesOut = () => all().flatMap((one) => one.settled() ?? []);

/** The one in hand first, then those with changes: the presence call takes only so many. */
export const openRecords = () => all().sort((a, b) => Number(b === inHand) - Number(a === inHand) || Number(b.state.changes > 0) - Number(a.state.changes > 0)).flatMap(({ state: { record } }) => (record ? [{ type: record.type, id: record.id }] : []));

// ---------- What a tab says of its page ----------

/** `changes`, `saving` and `sync` are of every record of the page. */
export interface Row { loaded: boolean; name: string; status: string; changes: number; saving: boolean; sync: Sync | null }
const NONE: Row = { loaded: false, name: "", status: "", changes: 0, saving: false, sync: null };
let rows = new Map<string, Row>();
const listeners = new Set<() => void>();
export function look() {
  const next = new Map([...sessions].map(([at, one]) => {
    const own = recordsOf(at);
    const row = {
      loaded: true, name: recordName(one), status: one.state.record!.status,
      changes: own.reduce((sum, [, { state }]) => sum + state.changes, 0), saving: own.some(([, { saving }]) => saving()), sync: own.map(([key]) => drafts.sync(key)).find(Boolean) ?? null,
    };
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
