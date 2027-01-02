// The unsaved drafts of the account (docs/designs/cms/cms-account.md R5): a change is in localStorage at once and on the server a moment
// later. The server compares `rev`, so a draft from elsewhere is never written over: the person chooses. API and storage come in, so
// tests run it with fakes. No draft of another account is read, listed or sent, and only copies the server has are cleared.
import { draftName, type Drafts, type ServerDraft, type StoredDraft } from "../../cms/draft-session.ts";

/** The part of localStorage the CMS uses. */
export type DraftStorage = { readonly length: number; key(index: number): string | null; getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
type Answer = { status: number; error: string | null; data: any };
type Call = (command: "get" | "draft-put" | "draft-delete" | "draft-list", request?: { query?: Record<string, unknown>; body?: unknown; keepalive?: boolean }) => Promise<Answer>;
/** clash: another draft of the same account is on the server, and the person has not chosen yet. large: over the server's limit. full: the account has all the drafts it may. */
export type Sync = "synced" | "waiting" | "large" | "full" | "clash";
export type DraftRow = { type: string; id: string; name: string | null; changes: number; sync: Sync };

export const DRAFT_PREFIX = "tt-cms-draft:";
/** The keys of one account. Drafts from before R5 have the record type in this place: nothing reads or clears them. */
export const accountPrefix = (accountKey: string) => `${DRAFT_PREFIX}${accountKey}:`;
const OF_AN_ACCOUNT = /^tt-cms-draft:[0-9a-f]{16}:/;

const WAIT_MS = 3000;
const LONGEST_MS = 30_000;
const RETRY_MS = [10_000, 30_000, 60_000]; // the last one repeats
const KEEPALIVE_BYTES = 60_000; // a shorter request outlives its page; the browser refuses a longer one
const TRIED_MAX = 20;

const newEntry = (type: string, id: string) => ({
  type, id,
  text: null as string | null, // the draft as JSON; null: none
  name: null as string | null,
  changes: 0,
  edited: 0, // time of the last change
  rev: 0, // of the server's draft this one goes on from; 0: the server has none
  dirty: false, // the server does not have this text, or still has a draft that was dropped here
  whole: false, // the drop is of the server's draft itself, whatever its rev: this machine had none of its own
  put: null as { id: string; text: string } | null, // the last one sent; the same text goes again under the same id
  tried: [] as string[], // ids of the puts since the last good answer: any of them may have arrived
  known: false, // compared with the server in this page; from then on only this page writes it (R3)
  due: Infinity, // the latest time for the first change that has not gone out
  timer: undefined as ReturnType<typeof setTimeout> | undefined,
  failures: 0,
  refused: undefined as string | null | undefined, // the text the server does not take: it does not go again by itself
  full: false,
  limit: Infinity, // a size the server found too large
  out: null as Promise<void> | null,
  held: false, // a save is out
  clash: null as ServerDraft | null,
});
type Entry = ReturnType<typeof newEntry>;

export function createDraftSync({ call, storage }: { call: Call; storage: DraftStorage }) {
  const events = new EventTarget(); // "change"
  const entries = new Map<string, Entry>(); // by "<type>:<id>"
  let prefix = ""; // empty while this page does not hold the place: then nothing is written, here or on the server
  let remote: { type: string; id: string; name: string | null; changes: number }[] = [];
  let failed = false;
  let rows: Map<string, DraftRow> | null = null;
  let view: { rows: DraftRow[]; failed: boolean } | null = null;

  function emit() {
    rows = view = null;
    events.dispatchEvent(new Event("change"));
  }

  function entryOf(at: string) {
    let entry = entries.get(at);
    if (!entry) {
      const [type, ...rest] = at.split(":");
      entries.set(at, entry = newEntry(type, rest.join(":")));
    }
    return entry;
  }

  function setDraft(entry: Entry, draft: StoredDraft | null) {
    entry.text = draft && JSON.stringify(draft);
    entry.name = draft && draftName(draft.data, entry.id);
    entry.changes = draft?.changes ?? 0;
  }

  /** The entry in localStorage; false: it does not fit. */
  function keep({ type, id, text, rev, dirty, tried, edited }: Entry) {
    if (!prefix) return true;
    const key = `${prefix}${type}:${id}`;
    try {
      const mark = JSON.stringify({ rev, dirty, tried, edited });
      if (text !== null) storage.setItem(key, `${text.slice(0, -1)},${mark.slice(1)}`);
      else if (dirty && (rev || tried.length)) storage.setItem(key, mark); // a drop the server has not heard of: the next page sends it
      else storage.removeItem(key);
      return true;
    } catch {
      if (!dirty) storage.removeItem(key); // the server has the newer text, so the older one here must not come back as a second draft
      return false;
    }
  }

  const knownOf = ({ rev, tried }: Entry) => ({ rev, puts: tried });
  const mayGo = (entry: Entry) => prefix !== "" && entry.dirty && !entry.out && !entry.held && !entry.clash && entry.text !== entry.refused;

  function schedule(entry: Entry) {
    clearTimeout(entry.timer);
    entry.timer = undefined;
    if (!mayGo(entry)) return;
    const wait = entry.failures ? RETRY_MS[Math.min(entry.failures, RETRY_MS.length) - 1] : Math.min(WAIT_MS, entry.due - Date.now());
    entry.timer = setTimeout(send, Math.max(0, wait), entry);
  }

  /** One request at a time for a record. */
  function send(entry: Entry): Promise<void> | undefined {
    clearTimeout(entry.timer);
    entry.timer = undefined;
    if (!mayGo(entry)) return;
    entry.out = deliver(entry).finally(() => {
      entry.out = null;
      schedule(entry);
      emit();
    });
    return entry.out;
  }

  async function deliver(entry: Entry): Promise<void> {
    const { type, id, text, rev } = entry;
    let size = 0;
    let answer: Answer;
    entry.due = Infinity;
    if (text === null) answer = await call("draft-delete", { body: { type, id, draft: entry.whole ? undefined : knownOf(entry) }, keepalive: true });
    else {
      if (entry.put?.text !== text) entry.put = { id: crypto.randomUUID(), text };
      const put = entry.put.id;
      const body = { ...JSON.parse(text), put };
      size = new Blob([JSON.stringify(body)]).size;
      if (size >= entry.limit) {
        entry.refused = text;
        return;
      }
      entry.tried = [...new Set([...entry.tried, put])].slice(-TRIED_MAX);
      keep(entry); // before it goes: a page that closes now never hears the answer, and the next one must know the draft as its own
      answer = await call("draft-put", { query: { type, id, rev, baseVersion: body.baseVersion, changes: body.changes ?? 1 }, body, keepalive: size < KEEPALIVE_BYTES });
    }
    if (!prefix) return; // another page may already write these keys
    const { status, error, data } = answer;
    if (!error) {
      Object.assign(entry, { rev: text === null ? 0 : data.rev, dirty: entry.text !== text, tried: [], known: entry.known || entry.whole || text !== null, failures: 0, refused: undefined, full: false, limit: Infinity });
      keep(entry);
      if (!entry.known) await load(); // a draft from elsewhere may still be there, and this page never compared: the list shows it
    } else if (error === "stale") {
      const got = await call("get", { query: { type, id } });
      if (!prefix) return;
      if (!got.error) reconcile(entry, got.data.draft ?? null);
      if (got.error || entry.rev === rev) entry.failures += 1;
      else if (entry.dirty && !entry.clash) return deliver(entry);
    } else if (error === "offline" || error === "unavailable") entry.failures += 1;
    else {
      entry.refused = text;
      entry.full = error === "limit";
      if (status === 413) entry.limit = size;
    }
  }

  /** Meets the server's draft, or null when it has none. `take`: the person wants that one. */
  function reconcile(entry: Entry, server: ServerDraft | null, take = false) {
    const same = server !== null && (server.rev === entry.rev || entry.tried.includes(server.body.put ?? "")); // an earlier state of this one
    entry.known = true;
    entry.clash = null;
    if (!server) {
      entry.rev = 0; // nothing there to write over
      if (!entry.dirty) setDraft(entry, null);
    } else if (take || !entry.dirty || (entry.text === null && !entry.whole && !same)) { // a drop was of the draft it knew, never of a newer one
      const { put: _put, ...draft } = server.body;
      setDraft(entry, draft);
      Object.assign(entry, { rev: server.rev, dirty: false, tried: [], failures: 0, refused: undefined });
    } else if (entry.text === null || same) entry.rev = server.rev;
    else entry.clash = server;
    keep(entry);
  }

  /** Every record with a draft, on this machine or on the server. */
  function all() {
    if (rows) return rows;
    rows = new Map(remote.map(({ type, id, name, changes }) => [`${type}:${id}`, { type, id, name, changes, sync: "synced" }]));
    for (const [at, { type, id, text, name, changes, dirty, known, clash, limit, full }] of entries) {
      if (!known && !dirty) continue; // a copy of an earlier page: the server says whether it is still there
      if (text !== null) rows.set(at, { type, id, name, changes, sync: clash ? "clash" : !dirty ? "synced" : limit < Infinity ? "large" : full ? "full" : "waiting" });
      else rows.delete(at);
    }
    return rows;
  }

  /** The names of the drafts on the server, for the Chưa lưu panel and the "Chưa lưu" labels. */
  async function load() {
    const { error, data } = await call("draft-list");
    failed = error !== null;
    if (!failed) remote = data;
    emit();
  }

  const forSession: Drafts = {
    events,
    opened(at, server, take) {
      const entry = entryOf(at);
      // A record this page has compared once is newer here than in any answer: that may come from before the last put or delete.
      if (!entry.known || take) {
        reconcile(entry, server, take);
        schedule(entry);
        emit();
      }
      return forSession.read(at);
    },
    read(at) {
      const text = entries.get(at)?.text;
      return text ? JSON.parse(text) : null;
    },
    write(at, draft) {
      if (!prefix) return true;
      const entry = entryOf(at);
      if (!draft && entry.clash) {
        // The person has not seen the other draft, so only the one of this machine goes.
        setDraft(entry, null);
        Object.assign(entry, { rev: 0, dirty: false, tried: [], known: false, clash: null });
        keep(entry);
        emit();
        return true;
      }
      const before = entry.text;
      setDraft(entry, draft);
      if (entry.text === before && entry.known) return keep(entry);
      entry.whole = draft === null && !entry.known && (entry.whole || !entry.dirty);
      entry.dirty = draft !== null || !entry.known || entry.rev > 0 || entry.out !== null || entry.tried.length > 0;
      entry.edited = Date.now();
      entry.due = Math.min(entry.due, entry.edited + LONGEST_MS);
      const kept = keep(entry);
      if (!entry.failures || !entry.timer) schedule(entry); // typing does not put off a retry
      emit();
      return kept;
    },
    clash(at) {
      const entry = entries.get(at);
      return entry?.clash ? { server: entry.clash, edited: entry.edited, changes: entry.changes } : null;
    },
    keepMine(at) {
      const entry = entryOf(at);
      if (!entry.clash) return;
      Object.assign(entry, { rev: entry.clash.rev, clash: null, failures: 0 });
      keep(entry);
      void send(entry);
      emit();
    },
    hold(at) {
      const entry = entryOf(at);
      entry.held = true;
      schedule(entry); // takes the waiting put away
      return entry.out;
    },
    known: (at) => knownOf(entryOf(at)),
    release(at, saved) {
      const entry = entryOf(at);
      entry.held = false;
      if (saved) Object.assign(entry, { rev: 0, dirty: entry.text !== null, tried: [], failures: 0, refused: undefined, full: false });
      schedule(entry);
    },
    sync: (at) => all().get(at)?.sync ?? null,
  };

  return {
    ...forSession,
    /** From here on this page holds the place of the account. Drafts it left on this machine go up again. */
    start(accountKey: string) {
      prefix = accountPrefix(accountKey);
      for (const key of Array.from({ length: storage.length }, (_, index) => storage.key(index)!)) {
        const own = key.startsWith(prefix);
        if (!own && !OF_AN_ACCOUNT.test(key)) continue;
        try {
          const { rev = 0, dirty = true, tried = [], edited = 0, ...draft } = JSON.parse(storage.getItem(key)!);
          if (own && (draft.data || rev || tried.length)) {
            const entry = entryOf(key.slice(prefix.length));
            setDraft(entry, draft.data ? draft : null);
            Object.assign(entry, { rev, dirty, tried, edited });
            schedule(entry);
          } else if (!own && !dirty) storage.removeItem(key);
        } catch { /* a damaged draft is not listed, and stays where it is */ }
      }
      emit();
    },
    load,
    list: () => view ??= { rows: [...all().values()].toSorted((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id, "vi")), failed },
    /** Sends everything that waits, without its delay; also when the page may go away. */
    async flush() {
      await Promise.all([...entries.values()].map(async (entry) => {
        if (entry.out) await entry.out;
        await send(entry);
      }));
    },
    /** Drafts with text that is not on the server. */
    unsynced: () => [...entries.values()].filter(({ text, dirty }) => text !== null && dirty).length,
    /** The place is gone: another page may already write these drafts. */
    stop() {
      prefix = "";
      for (const entry of entries.values()) clearTimeout(entry.timer);
    },
  };
}
