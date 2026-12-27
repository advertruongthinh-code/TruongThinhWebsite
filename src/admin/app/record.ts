// Commands on records (cms-editor R1, R8): open, save, drop a draft, and the answers of the two dialogs.
import type { RecordType } from "../../cms/contract.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { call, MESSAGES } from "../api.js";
import { drafts, session as draftSession } from "../drafts.js";
import { refreshContext } from "../site-context.js";
import { selectBlock, setOpen, state } from "../state.js";
import { pageProps } from "./panel-hosts.ts";
import { recordName, store, syncRecord, toast, type Session } from "./store.ts";

const session: Session = draftSession;
const sync = () => syncRecord(store, session, state);
const announce = () => setOpen({ ...session.state.record, data: session.state.data, name: recordName(session) });

let opened = 0;
// Opens a record in the editor (get + its draft); a missing record falls back to Trang chủ. False: nothing opened, and a message says so,
// or the user has opened another record since.
export async function openRecord(type: string, id: string): Promise<boolean> {
  const turn = opened += 1;
  const result = await session.open(type as RecordType, id); // the server refuses a type it does not know
  if (turn !== opened) return false;
  if (result.error) {
    if (result.status === 404 && !(type === "page-copy" && id === "home")) return openRecord("page-copy", "home");
    toast(result.error === "forbidden" ? MESSAGES.forbidden : "Chưa mở được mục này. Thử lại sau.");
    return false;
  }
  selectBlock(null);
  announce();
  return true;
}

// The Lưu button and Ctrl+S.
export async function saveRecord() {
  if (session.state.changes === 0 || session.saving()) return;
  const saving = session.save();
  sync(); // the button waits until this save is back
  afterSave(await saving);
}

// R8 table: what the editor shows after a save; the record is already reloaded when it went through.
function afterSave(result: { kind: string; message: string; errors?: unknown[]; field?: string; away?: string }) {
  const through = ["saved", "draft"].includes(result.kind);
  if (through) refreshContext();
  if (result.away) { // another record is on screen: say how the save went, and leave its panels alone
    toast(`${result.away}: ${result.message}`);
    state.dispatchEvent(new Event("draft")); // the "Chưa lưu" label of the saved one
    return sync();
  }
  if (result.kind === "conflict") return sync(); // opens the conflict dialog
  toast(result.message);
  if (through) {
    announce();
    if (result.kind === "draft") pageProps?.show("checks");
  } else if (result.errors) pageProps?.showErrors(result.errors) || pageProps?.show("checks");
  else if (result.kind === "slug") pageProps?.linkTaken(result.message, result.field);
  sync();
}

export async function resolveConflict(choice: "take" | "keep") {
  const result = await session.resolve(choice);
  if ("kind" in result) return afterSave(result); // "keep" saves again
  if (result.error) toast("Chưa lấy được bản mới. Nháp vẫn ở máy này, thử lại sau.");
  else selectBlock(null);
  sync();
}

/** The answer of the two-drafts dialog (cms-account R5). */
export async function resolveDraft(choice: "take" | "keep") {
  const result = await session.resolveDraft(choice);
  if (result?.error) toast("Chưa lấy được bản trên server. Nháp vẫn ở máy này, thử lại sau.");
  else if (choice === "take") selectBlock(null);
  sync();
}

// Why the server keeps a record (cms-editor-ops R4), as what has to happen first.
const KEPT: Record<string, string> = { "last-slide": "Trang phải còn ít nhất một ảnh hero. Thêm ảnh khác trước.", forbidden: MESSAGES.forbidden };
/** Puts the open record in the trash, its draft included, and opens the page that showed it. */
export async function trashRecord(page: string) {
  const { type, id } = session.state.record!;
  const result = await call("trash", { body: { type, id } });
  if (result.error) return toast(KEPT[result.error] ?? "Chưa gỡ được. Thử lại sau.");
  session.discard();
  void drafts.flush();
  refreshContext();
  state.dispatchEvent(new CustomEvent("trashed", { detail: type })); // the Nội dung panel lists again
  toast("Đã gỡ. Bản này nằm trong thùng rác 30 ngày.");
  await openRecord("page-copy", page);
}

/** "Bỏ nháp" of the Nháp panel; the open record shows its saved text again. The server hears it at once: a drop is not kept for a reload. */
export async function discardDraft(type: string, id: string) {
  const { record } = session.state;
  if (record?.type === type && record.id === id) {
    session.discard();
    void drafts.flush();
    await openRecord(type, id);
  } else {
    drafts.write(recordKey(type, id), null);
    void drafts.flush();
    state.dispatchEvent(new Event("draft"));
  }
}
