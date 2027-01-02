// The open record of the editor with its draft (cms-editor R8, CMS plan E13): open, change with undo, keep the draft, save with the
// result table of R8. No DOM and no globals: `call` (the admin API) and `drafts` (src/admin/app/draft-sync.ts, which keeps them on this
// machine and on the server) come in, so tests run it with fakes. Listeners hear "open", "change", "storage-full".
import { NounOf, nounOf } from "./nouns.ts";
import { plainText } from "./inline-marks.ts";
import { isLegacy, mediaIds, mediaRefs } from "./media-ref.ts";
import { fitMessage } from "./errors-vi.ts";
import { fitCrops, kindOf, pageMedia, relayout, sameMedia } from "./page-model.ts";
import type { Media, PageData, RecordData, RecordError, RecordType } from "./contract.ts";
import type { PageMedia } from "./page-model.ts";

type CallResult = { status: number; error: string | null; data: unknown };
type Call = (command: "get" | "save", request: { query?: { type: RecordType; id: string }; body?: unknown }) => Promise<CallResult>;
type Version = { version: number; data: PageData; updatedBy: string; updatedAt: string };
// Answers of the Worker commands get and save (src/worker/commands/), which are not checked again here.
type SessionRecord = { type: RecordType; id: string; status: string; version: number; pending: number; updatedBy: string; updatedAt: string; variants: { key: string; mediaId: string; status: string; error: string | null }[]; data?: undefined };
type GetAnswer = Omit<SessionRecord, "data"> & { data: PageData; media?: Record<string, Media>; draft?: ServerDraft | null };
type SaveAnswer = { version: number; status: string; missing: RecordError[]; pending: number };
type SaveRefusal = { errors?: RecordError[]; missing?: RecordError[]; current: Version; locale?: "vi" | "en" };
export type StoredDraft = { baseVersion: number; data: PageData; media?: PageMedia[] | null; changes?: number; records?: Record<string, Media> };
/** The caller's draft in the answer of `get`; updatedAt in seconds. `put` names the request that wrote it. */
export type ServerDraft = { baseVersion: number; rev: number; updatedAt: number; body: StoredDraft & { put?: string } };
/** Where the drafts are kept (cms-account R5), by recordKey. */
export interface Drafts {
  events: EventTarget; // "change": a draft came, went or reached the server
  /** The draft to show for a record that `get` has just answered; `take`: the one of the server, also over the one of this machine. */
  opened(at: string, server: ServerDraft | null, take?: boolean): StoredDraft | null;
  read(at: string): StoredDraft | null;
  /** false: the browser storage is full. */
  write(at: string, draft: StoredDraft | null): boolean;
  /** Another draft is on the server and the person has to choose; `edited` and `changes` are of the one on this machine. */
  clash(at: string): { server: ServerDraft; edited: number; changes: number } | null;
  keepMine(at: string): void;
  /** A save starts: no draft goes up until release(). The promise is the request that is still out. */
  hold(at: string): Promise<void> | null;
  /** The server's draft as this page knows it: a save drops that one, never a newer one. */
  known(at: string): { rev: number; puts: string[] };
  /** `saved`: the save went through, and the server dropped its draft with it. */
  release(at: string, saved: boolean): void;
  sync(at: string): "synced" | "waiting" | "large" | "full" | "clash" | null;
}
// data is a page: the editor opens other types too, but only a page has its layout and media edited (media is null for the others).
export interface SessionState {
  record: SessionRecord | null;
  data: PageData | null;
  saved: PageData | null; // as the server has it, never changed here
  media: PageMedia[] | null;
  mediaById: Map<string | undefined, Media>;
  baseVersion: number;
  changes: number;
  conflict: { current: Version } | null;
  storageFull: boolean;
}
export type OpenState = SessionState & { record: SessionRecord; data: PageData };
// `away`: the name of the record the save was for, when the person is on another one by the time the answer is here.
export interface SaveResult { kind: string; message: string; errors?: RecordError[]; missing?: RecordError[]; field?: string; away?: string }

export const recordKey = (type: string, id: string) => `${type}:${id}`;
const GROUP_MS = 800; // typing in one field inside this gap is one undo step
const UNDO_MAX = 100;
const RETRY = "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau.";

// What the Worker gets: a placement inside a record is only its media, crop, kept point and motion (the Worker writes src, size and alt itself); a seeded one stays as is.
// A media of a card is more than its placement (id, kind, origin, its own name and products), and a hero slide or a logo is its placement:
// there only what the Worker writes goes.
const WHOLE: RecordType[] = ["advertising-card", "hero-slide", "client-logo"];
const SENT = ["mediaId", "crop", "focal", "phoneMove"];
const WRITTEN = ["src", "legacySrc", "width", "height", "altVi", "altEn", "viewBox"];
export function wireData<T extends RecordData>(type: RecordType, data: T): T {
  const copy = structuredClone(data);
  for (const ref of mediaRefs(type, copy)) {
    if (isLegacy(ref)) continue;
    for (const key of Object.keys(ref) as (keyof typeof ref)[]) if (WHOLE.includes(type) ? WRITTEN.includes(key) : !SENT.includes(key)) delete ref[key];
  }
  return copy;
}

export const draftName = (data: { title?: { vi?: string }; titleVi?: string; name?: string } | null | undefined, id: string) => plainText(data?.title?.vi) || data?.titleVi || data?.name || id;
// What a save sends, as text: tells whether a draft was edited since.
const content = ({ data, media }: Pick<StoredDraft, "data" | "media">) => JSON.stringify([data, media]);

type DraftOf = (server: ServerDraft | null) => StoredDraft | null;

export function createSession({ call, drafts, now = Date.now }: { call: Call; drafts: Drafts; now?: () => number }) {
  const events = new EventTarget();
  const emit = (name: string) => events.dispatchEvent(new Event(name));
  type Step = Pick<OpenState, "data" | "media" | "changes">;
  const undoStack: Step[] = [];
  const redoStack: Step[] = [];
  let lastGroup: string | null = null;
  let lastAt = 0;
  // The record on its way: only the last one asked for gets the editor. `again`: the same record asked for once more meanwhile.
  let opening: { at: string; again?: Promise<CallResult> } | null = null;
  let sending: SessionRecord | null = null; // the open record of the save that has no answer yet
  let inflight: Promise<SaveResult> | null = null;
  // record: { type, id, status, version, pending, updatedBy, updatedAt, variants }; conflict: { current } of R8's 409 dialog.
  // Inside the session every function but open runs on an open record, so s is typed as open; `state` below shows the nulls.
  const s = { record: null, data: null, saved: null, media: null, mediaById: new Map(), baseVersion: 0, changes: 0, conflict: null, storageFull: false } as SessionState as OpenState;
  const key = () => recordKey(s.record.type, s.record.id);
  const isPage = () => s.record.type === "news" || s.record.type === "project";

  // An undo back to the server copy is still a draft while the save is out: that save may put the undone text on the server.
  const draftNow = (): StoredDraft | null => (s.changes === 0 && s.record !== sending ? null
    : { baseVersion: s.baseVersion, data: s.data, media: s.media, changes: s.changes || 1, records: placedRecords() });
  const persist = () => write(key(), draftNow());
  function write(at: string, draft: StoredDraft | null) {
    s.storageFull = !drafts.write(at, draft);
    if (s.storageFull) emit("storage-full");
  }
  // Media records the draft places: a record picked in the library is not in the server copy, so the draft carries it.
  const placedRecords = (): Record<string, Media> => Object.fromEntries(mediaIds(s.record.type, s.data, s.mediaById).map((id) => [id, s.mediaById.get(id)]).filter(([id, record]) => id && record) as [string, Media][]);
  function restore(draft: StoredDraft) {
    Object.assign(s, { data: draft.data, media: draft.media ?? (isPage() ? pageMedia(draft.data) : null), baseVersion: draft.baseVersion, changes: draft.changes ?? 1 });
    for (const [id, record] of Object.entries(draft.records ?? {})) s.mediaById.set(id, record);
  }

  // The edits of another server version or another draft are not this one's history.
  function forget() {
    undoStack.length = redoStack.length = 0;
    lastGroup = null;
  }
  function travel(from: Step[], to: Step[]) {
    const step = from.pop();
    if (!step) return false;
    to.push({ data: s.data, media: s.media, changes: s.changes });
    Object.assign(s, step);
    lastGroup = null;
    persist();
    emit("change");
    return true;
  }

  // Layout and media of a page: null while the blocks hold exactly the media list, else why the layout cannot hold it (the save waits).
  // A page always has a media list (open and restore set it).
  const fit = () => (!isPage() || sameMedia(pageMedia(s.data), s.media as PageMedia[]) ? null
    : relayout(kindOf(s.record.type), s.data, s.data.layout, s.media as PageMedia[]).error ?? "stale");

  return {
    state: s as SessionState,
    events,
    drafts,
    fit,
    // An answer that comes after another record was asked for changes nothing. `draftOf` is asked when the answer is here.
    open(type: RecordType, id: string, draftOf: DraftOf = (server) => drafts.opened(recordKey(type, id), server)): Promise<CallResult> {
      const before = opening;
      const turn: NonNullable<typeof opening> = opening = { at: recordKey(type, id) };
      const done = this.load(turn, type, id, draftOf);
      if (before?.at === turn.at) before.again = done;
      return done;
    },
    async load(turn: NonNullable<typeof opening>, type: RecordType, id: string, draftOf: DraftOf): Promise<CallResult> {
      const result = await call("get", { query: { type, id } });
      if (opening !== turn) return turn.again ?? result;
      opening = null;
      if (result.error) return result;
      const { data, media, draft: server, ...record } = result.data as GetAnswer;
      const draft = draftOf(server ?? null);
      forget();
      s.record = { ...record, data: undefined };
      s.mediaById = new Map(Object.entries(media ?? {}));
      Object.assign(s, { data: structuredClone(data), saved: data, media: isPage() ? pageMedia(data) : null, baseVersion: record.version, changes: 0, conflict: null });
      if (draft) {
        restore(draft);
        // A draft made on an older version: R8 shows the 409 dialog before any more editing.
        if (draft.baseVersion < record.version) s.conflict = { current: { version: record.version, data, updatedBy: record.updatedBy, updatedAt: record.updatedAt } };
      }
      emit("open");
      return result;
    },
    // fn changes s.data and s.media; `group` merges typing in one field into one undo step.
    mutate(fn: (state: OpenState) => void, { group }: { group?: string } = {}) {
      const at = now();
      const merged = Boolean(group) && group === lastGroup && at - lastAt < GROUP_MS;
      const before = structuredClone({ data: s.data, media: s.media, changes: s.changes });
      try {
        fn(s);
      } catch (error) {
        Object.assign(s, before); // a failed edit leaves no half change, no undo step
        throw error;
      }
      if (!merged) {
        undoStack.push(before);
        if (undoStack.length > UNDO_MAX) undoStack.shift();
        s.changes += 1;
      }
      redoStack.length = 0;
      lastGroup = group ?? null;
      lastAt = at;
      persist();
      emit("change");
    },
    /** What is typed from here on is a step of its own, however soon it comes. */
    endStep() { lastGroup = null; },
    undo: () => travel(undoStack, redoStack),
    redo: () => travel(redoStack, undoStack),
    canUndo: () => undoStack.length > 0,
    // Puts a new media list on the page under `layoutId` (default: the current one); the block chain follows when the count fits.
    setMedia(list: PageMedia[], layoutId = s.data.layout) {
      this.mutate(() => {
        s.media = list;
        s.data.layout = layoutId;
        const result = relayout(kindOf(s.record.type), s.data, layoutId, list);
        if (!result.error) {
          s.data.blocks = result.blocks;
          fitCrops(s.record.type, s.data, s.mediaById);
        }
      });
    },
    // A media record picked in the library: kept so the draft can be validated and previewed with it.
    addMediaRecord(record: Media) {
      s.mediaById.set(record.id, record);
    },
    // The library has saved a media record with other alts: a draft kept with the old one shows the new too.
    mediaSaved(record: Media) {
      this.addMediaRecord(record);
      persist();
      emit("change");
    },
    discard() {
      s.record = { ...s.record }; // a save that is out finds no edits of its own here
      // The saved text is back at once: without a connection no answer brings it, and the next edit would keep what was dropped.
      Object.assign(s, { data: structuredClone(s.saved), media: isPage() ? pageMedia(s.saved!) : null, changes: 0 });
      forget();
      persist();
      emit("change");
    },
    // "Lấy bản mới" (take) or "Giữ bản của tôi" (keep) of the 409 dialog.
    async resolve(choice: "take" | "keep"): Promise<CallResult | SaveResult> {
      const { current } = s.conflict as NonNullable<SessionState["conflict"]>; // only the conflict dialog calls this
      if (choice === "take") {
        const at = key(); // another record may be open when the answer is here
        return this.open(s.record.type, s.record.id, () => {
          drafts.write(at, null); // only now: the draft stays when the new version cannot be fetched
          return null;
        });
      }
      const { record } = s;
      await inflight; // the save of another record: `save` would hand out that one
      if (s.record !== record) return { kind: "conflict", message: "" };
      s.baseVersion = current.version;
      s.conflict = null;
      persist();
      const done = this.save();
      emit("change"); // it is being saved
      return done;
    },
    // "Lấy bản trên server" (take) or "Giữ bản trên máy này" (keep) when this machine and the server have different drafts (cms-account R5).
    async resolveDraft(choice: "take" | "keep"): Promise<CallResult | null> {
      const at = key();
      if (choice === "take") return this.open(s.record.type, s.record.id, (server) => drafts.opened(at, server, true));
      drafts.keepMine(at);
      return null;
    },
    saving: () => inflight !== null,
    // The save that is out, for who has to wait for it.
    settled: () => inflight,
    // R8 table. Returns { kind, message, errors?, missing?, field? }; the draft stays unless the save went through. One save at a time:
    // a second call gets the one that is out (it would send the same baseVersion and conflict with the first).
    save(): Promise<SaveResult> {
      if (!inflight) {
        const at = key();
        const name = draftName(s.data, s.record.id);
        inflight = this.send().then((result) => (key() === at ? result : { ...result, away: name })).finally(() => { inflight = null; });
      }
      return inflight;
    },
    async send(): Promise<SaveResult> {
      if (s.conflict) return { kind: "conflict", message: "" };
      const blocked = fit();
      if (blocked) return { kind: "fit", message: fitMessage(blocked) };
      const { record } = s;
      const { type, id } = record;
      const at = key();
      const sent = content(s);
      const sentChanges = s.changes;
      const body = { type, id, version: s.baseVersion, data: wireData(type, s.data) };
      sending = record;
      const put = drafts.hold(at);
      if (put) await put; // it would write the draft again after the save has dropped it
      // A save drops the server's draft too: not while the person has to choose between that one and this one.
      const result = drafts.clash(at) ? { status: 409, error: "clash", data: {} } : await call("save", { body: { ...body, draft: drafts.known(at) } });
      sending = null;
      if (result.error && s.record === record) persist(); // an undo back to the server copy is no draft any more
      drafts.release(at, !result.error);
      if (!result.error) {
        const { version, status, missing, pending } = result.data as SaveAnswer;
        // Edits made while the request was out stay as a draft on top of the saved version. Once the user opened another record,
        // `s` is about that one: the saved one is then only its draft on this machine.
        const here = key() === at;
        const draft = !here ? drafts.read(at) : s.record === record || s.changes > 0 ? s : null; // opened again without a draft: nothing is left
        const edited = draft && content(draft) !== sent;
        const changes = edited ? Math.max(1, (draft.changes ?? 1) - sentChanges) : 0;
        if (here) {
          Object.assign(s, { baseVersion: version, changes, conflict: null });
          forget(); // the next letter is a change of its own, also right after the last one
          persist();
        } else write(at, draft && changes ? { ...draft, baseVersion: version, changes } : null);
        // Never over another record, open or on its way. What is typed until the answer is here stays, also when the storage is full.
        if ((opening?.at ?? key()) === at) await this.open(type, id, here ? draftNow : () => drafts.read(at));
        if (status === "draft") return { kind: "draft", message: `Đã lưu, chưa đăng. Còn thiếu ${missing.length} mục.`, missing };
        return { kind: "saved", message: pending > 0 ? `Đã lưu. Đang xử lý ${pending} media, xong sẽ tự lên staging.` : "Đã lưu. Đang đưa lên staging." };
      }
      const { error, status, data } = result as CallResult & { data: SaveRefusal };
      if (error === "forbidden") return { kind: "forbidden", message: "Tài khoản không có quyền này." };
      if (error === "session") return { kind: "session", message: "Phiên đăng nhập hết hạn. Tải lại trang, nháp vẫn ở máy này." };
      if (error === "unavailable" || error === "offline") return { kind: "retry", message: RETRY };
      if (error === "shape") return { kind: "invalid", message: "Chưa lưu được: có chỗ chưa hợp lệ.", errors: data.errors ?? [] };
      if (error === "missing") return { kind: "invalid", message: `Chưa lưu được: còn thiếu ${data.missing?.length ?? 0} mục.`, errors: data.missing ?? [] };
      if (error === "version") {
        // The dialog is for the open record; the other one shows its own when it is opened, because its draft is the older version.
        if (key() !== at) return { kind: "conflict", message: "Chưa lưu được: đã có bản mới hơn. Mở lại để chọn." };
        s.conflict = { current: data.current };
        emit("change");
        return { kind: "conflict", message: "" };
      }
      if (error === "clash") return { kind: "conflict", message: key() === at ? "" : "Chưa lưu được: trên server có bản nháp khác. Mở lại để chọn." };
      if (error === "slug") return { kind: "slug", message: `Link này đã có ${nounOf(at)} khác dùng.`, field: data.locale === "en" ? "slugEn" : "slugVi" };
      if (error === "slug-history-full") return { kind: "slug", message: "Đã đổi link quá nhiều lần. Dùng lại một link cũ." };
      if (error === "trashed") return { kind: "trashed", message: `${NounOf(at)} này đã vào thùng rác.` };
      if (error === "too-large" || status === 413) return { kind: "invalid", message: "Nội dung quá lớn để lưu. Bỏ bớt nội dung.", errors: [] };
      return { kind: "retry", message: RETRY };
    },
  };
}
