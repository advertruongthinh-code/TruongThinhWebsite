// What the React frame shows: one small store read with useSyncExternalStore, fed by the draft session and by the frame itself.
import { useSyncExternalStore } from "react";
import type { createSession } from "../../cms/draft-session.ts";
import { nameOf } from "../panels/content-records.ts";
import { hasDraft } from "../state.js";
import type { Prefs } from "./prefs.ts";

export type User = { email: string; role: string; stagingOrigin: string | null; prefs: Prefs | null; firstUse: boolean };
export type Conflict = { current: { updatedBy: string | null; updatedAt: string } };
export type Session = ReturnType<typeof createSession>;

/** Words for a record's status. */
export const STATUS: Record<string, string> = { draft: "Nháp", published: "Đã đăng", trashed: "Trong thùng rác" };

const initial = {
  user: null as User | null,
  gate: "", // a page-wide message in place of the dock
  toast: { text: "", shown: false, turn: 0 },
  pref: null as string | null, // light, dark or system once the theme is running
  name: "Đang tải",
  status: "",
  changes: 0,
  canUndo: false,
  saving: false,
  conflict: null as Conflict | null, // Esc takes it off the screen; the next session event asks again
  drafted: null as boolean | null,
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
// `turn` makes the same sentence a new node, so a screen reader says it again.
const show = (target: Store, text: string) => target.set({ toast: { text, shown: true, turn: target.get().toast.turn + 1 } });
export const toast = (text: string) => show(store, text);

// Every record type opens here, and each keeps its name in one of these fields.
type Named = { title?: { vi?: string }; titleVi?: string; name?: string } | null;
export function recordName({ state: { record, data } }: Session): string {
  const named = data as Named;
  return record ? nameOf(record.type, { id: record.id, name: named?.title?.vi ?? named?.titleVi ?? named?.name }) : "";
}

// Top bar and conflict dialog from the session (R8); "draft" on `state` tells the lists that a "Chưa lưu" label came or went.
export function syncRecord(target: Store, session: Session, state: EventTarget) {
  const { record, changes, conflict } = session.state;
  if (!record) return;
  const drafted = hasDraft(record.type, record.id);
  const flipped = drafted !== target.get().drafted;
  target.set({ name: recordName(session), status: record.status, changes, canUndo: session.canUndo(), saving: session.saving(), conflict, drafted });
  if (flipped) state.dispatchEvent(new Event("draft"));
}

export function followSession(target: Store, session: Session, state: EventTarget) {
  const gone = new AbortController();
  const { signal } = gone;
  for (const name of ["open", "change", "other-tab"]) session.events.addEventListener(name, () => syncRecord(target, session, state), { signal });
  session.events.addEventListener("storage-full", () => show(target, "Bộ nhớ trình duyệt đầy, nháp chưa ghi được. Lưu bài sớm."), { signal });
  return () => gone.abort();
}
