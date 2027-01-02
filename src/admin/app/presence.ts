// Who else edits the open record, and whether a newer version of it was saved (docs/designs/cms/cms-presence.md R2, R3): when to ask,
// what an answer says, and the words for it. No DOM; clock, call and visibility come in or can be faked, so tests run it.
import { NounOf, nounOf } from "../../cms/nouns.ts";
import { recordKey } from "../../cms/draft-session.ts";
import type { App } from "./store.ts";

const BEAT_MS = 10_000;
const FAILED = "Không kiểm được ai đang sửa";

/** By recordKey: the names of the other editors, last edit first, and the version on the server. */
export type Presence = { failed: boolean; editing: Record<string, string[]>; versions: Record<string, number> };
export const NOBODY: Presence = { failed: false, editing: {}, versions: {} };

type Item = { type: string; id: string };
/** An answer of `presence` for the store. `before` itself when it says nothing new, so that nothing is drawn again. */
export function readPresence(before: Presence, { error, data }: { error: string | null; data: any }): Presence {
  const now: Presence = error ? { ...NOBODY, failed: true } : {
    failed: false,
    editing: Object.fromEntries(data.editing.map(({ type, id, by }: Item & { by: { name: string }[] }) => [recordKey(type, id), by.map(({ name }) => name)])),
    versions: Object.fromEntries(data.versions.map(({ type, id, version }: Item & { version: number }) => [recordKey(type, id), version])),
  };
  return JSON.stringify(now) === JSON.stringify(before) ? before : now;
}

/** The words of a mark, or "". In the order of the names: two people who type by turns do not change it. */
export const editors = ({ editing }: Presence, at: string) => (editing[at]?.length ? `${[...editing[at]].sort().join(", ")} đang sửa ${nounOf(at)} này` : "");

/** The slot for the open record (the first line of the table in R3 that is true), the same for a screen reader, and the popover's lines. */
export function notice({ presence, at, name, version, changes, saving, gate }: Pick<App, "gate" | "presence" | "at" | "name" | "version" | "changes" | "saving">) {
  if (!at || gate) return { text: "", spoken: "", lines: [] };
  if (presence.failed) return { text: FAILED, spoken: FAILED, lines: [] };
  const by = presence.editing[at] ?? [];
  // Greater, not other: after a save here the last answer is the older one. While that save is out, the newer version may be its own.
  const newer = !saving && (presence.versions[at] ?? 0) > version;
  const next = changes ? "Lưu sẽ hỏi giữ bản nào." : "Đóng tab rồi mở lại.";
  const text = newer ? `${NounOf(at)} này đã có bản lưu mới hơn. ${next}` : by.length ? `${by[0]}${by.length > 1 ? ` +${by.length - 1}` : ""} đang sửa ${nounOf(at)} này` : "";
  return {
    text,
    spoken: newer ? text : editors(presence, at),
    lines: [...(newer ? [`${name} đã có bản lưu mới hơn. ${next}`] : []), ...by.map((who) => `${who} đang sửa ${name}. Ai lưu sau sẽ được hỏi giữ bản nào.`)],
  };
}

/** The rhythm of R2. `ask` is the presence call of session.ts, which keeps its own 60 seconds for a page that is hidden or has nothing open. */
export function createPresence({ ask, visible }: { ask: () => Promise<void>; visible: () => boolean }) {
  let at = ""; // the open record
  let edited = false; // it has unsaved changes
  let extra = false; // the one call for an event between two beats is used; then `timer` is always set
  let out: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function send() {
    clearTimeout(timer);
    timer = setTimeout(beat, BEAT_MS);
    out ??= ask().finally(() => { out = null; });
  }
  function beat() {
    extra = false;
    if (at && visible()) send();
  }
  /** Something happened that the next beat is too late for. */
  function now() {
    if (extra || !visible()) return;
    extra = true;
    if (out) void out.then(send); // that one may be about the record before
    else send();
  }

  return {
    now,
    /** The record on screen and whether it has unsaved changes, after every change of either. */
    follow(record: string, changed: boolean) {
      const began = record !== at || (changed && !edited);
      at = record;
      edited = changed;
      if (began) now();
    },
  };
}
