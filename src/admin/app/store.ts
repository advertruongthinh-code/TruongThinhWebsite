// What the React frame shows: one small store read with useSyncExternalStore, fed by the draft session and by the frame itself.
import { useSyncExternalStore } from "react";
import { plainText } from "../../cms/inline-marks.ts";
import { recordKey, type createSession } from "../../cms/draft-session.ts";
import type { Profile } from "../../cms/viewport-profiles.ts";
import { nameOf } from "../panels/content-records.ts";
import type { Clash } from "./DraftDialog.tsx";
import type { Sync } from "./draft-sync.ts";
import type { Prefs } from "./prefs.ts";
import { pageOf } from "./page-parts.ts";
import { editors, NOBODY } from "./presence.ts";

export type User = { email: string; accountKey: string; role: string; stagingOrigin: string | null; prefs: Prefs | null; firstUse: boolean; profiles?: readonly Profile[] | null };
export type Conflict = { current: { updatedBy: string | null; updatedAt: string } };
export type Session = ReturnType<typeof createSession>;

/** Words for a record's status. */
export const STATUS: Record<string, string> = { draft: "Chưa đăng", published: "Đã đăng", trashed: "Trong thùng rác" };
/** Words for where a draft is (cms-account R5). */
export const SYNC: Record<Sync, string> = {
  synced: "Nháp đã lên server", waiting: "Nháp chưa đồng bộ", large: "Nháp quá lớn để lên server, hãy Lưu", full: "Đã đủ 100 mục chưa lưu, hãy Lưu hoặc bỏ bớt", clash: "Khác nháp trên server, mở ra để chọn",
};

const initial = {
  user: null as User | null,
  gate: "", // a page-wide message in place of the dock
  toast: { text: "", shown: false, turn: 0 },
  said: "", // for a screen reader alone: what the eye sees happen
  pref: null as string | null, // light, dark or system once the theme is running
  at: "", // recordKey of the record in hand
  page: "", // recordKey of the page that holds it: its tab, its canvas
  version: 0, // the one its text goes on from
  name: "Đang tải",
  status: "",
  changes: 0,
  canUndo: false,
  saving: false,
  conflict: null as Conflict | null, // Esc takes it off the screen; the next session event asks again
  sync: undefined as Sync | null | undefined, // of the open record's draft; null: it has none
  clash: null as Clash | null, // like `conflict`, for two drafts of one account; it is asked first
  presence: NOBODY,
  finding: false, // the list of every tab is open (cms-layout R7)
  shortcuts: false, // the table of shortcuts is open (cms-keymap R3)
  losing: 0, // drafts that Đăng xuất would drop, while it asks
};
export type App = typeof initial;

export function createStore(value: App = initial) {
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(patch: Partial<App>) {
      const keys = Object.keys(patch) as (keyof App)[];
      if (keys.every((key) => Object.is(value[key], patch[key]))) return;
      value = { ...value, ...patch };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
export type Store = ReturnType<typeof createStore>;

export const store = createStore();
export const useApp = () => useSyncExternalStore(store.subscribe, store.get);
/** Who else edits a record, in words, or "": a string, so its reader draws again only when the words change. */
export const useEditing = (at: string) => useSyncExternalStore(store.subscribe, () => editors(store.get().presence, at));
// `turn` makes the same sentence a new node, so a screen reader says it again.
const show = (target: Store, text: string) => target.set({ toast: { text, shown: true, turn: target.get().toast.turn + 1 } });
export const toast = (text: string) => show(store, text);
export const say = (said: string) => store.set({ said });

// Every record type opens here, and each keeps its name in one of these fields.
type Named = { title?: { vi?: string }; titleVi?: string; name?: string; page?: string } | null;
export function recordName({ state: { record, data } }: Session): string {
  const named = data as Named;
  return record ? nameOf(record.type, { id: record.id, name: plainText(named?.title?.vi) || named?.titleVi || named?.name, page: named?.page }) : "";
}

// Top bar and conflict dialog from the session (R8); "draft" on `state` tells the lists that a "Chưa lưu" label came or went.
// Without `ask` the dialogs stay as they are.
export function syncRecord(target: Store, session: Session, state: EventTarget, ask = true) {
  const { record, changes, conflict } = session.state;
  if (!record) return;
  const at = recordKey(record.type, record.id);
  const sync = session.drafts.sync(at);
  const clash = session.drafts.clash(at);
  const before = target.get().sync;
  const flipped = before === undefined || (before === null) !== (sync === null);
  target.set({ at, page: pageOf(at), version: session.state.baseVersion, name: recordName(session), status: record.status, changes, canUndo: session.canUndo(), saving: session.saving(), sync, ...(ask && { conflict: clash ? null : conflict, clash }) });
  if (flipped) state.dispatchEvent(new Event("draft"));
}

const clashOf = ({ state: { record }, drafts }: Session) => (record && drafts.clash(recordKey(record.type, record.id))?.server) ?? null;
export function followSession(target: Store, session: Session, state: EventTarget) {
  const gone = new AbortController();
  const { signal } = gone;
  let asked = clashOf(session);
  for (const name of ["open", "change"]) session.events.addEventListener(name, () => {
    syncRecord(target, session, state);
    asked = clashOf(session);
  }, { signal });
  // A put that comes or goes only moves the mark: a dialog the person put away comes back with their next change, not by itself.
  session.drafts.events.addEventListener("change", () => {
    const clash = clashOf(session);
    syncRecord(target, session, state, clash !== asked);
    asked = clash;
  }, { signal });
  session.events.addEventListener("storage-full", () => show(target, "Bộ nhớ trình duyệt đầy, nháp chưa ghi được. Lưu sớm."), { signal });
  return () => gone.abort();
}
