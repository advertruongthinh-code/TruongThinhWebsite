// Commands on records (cms-editor R1, R8): open, save, drop a draft, and the answers of the two dialogs.
import type { RecordType } from "../../cms/contract.ts";
import { explain } from "../../cms/errors-vi.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { call, MESSAGES } from "../api.js";
import { drafts, session as draftSession } from "../drafts.js";
import { refreshContext } from "../site-context.js";
import { nameOf } from "../panels/content-records.ts";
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

// Why the server refuses (cms-editor-ops R4), as what has to happen first.
const KEPT: Record<string, string> = {
  "last-slide": "Trang phải còn ít nhất một ảnh hero. Thêm ảnh khác trước.",
  "home-projects-min": "Dải công trình trang chủ phải còn ít nhất 3 công trình. Thêm công trình khác vào dải trước.",
  "home-news-min": "Khối News trang chủ phải còn ít nhất 3 bài. Bật \"Hiện ở trang chủ\" cho một bài khác trước.",
  "pool-min": "Thiếu card này thì trang Advertising không còn đủ khung ảnh ngang, dọc, vuông của nhóm. Đăng một card cùng loại khung trước.",
  "in-use": "Media này đang được dùng. Gỡ nó khỏi các bài đó trước.",
  "live-on-production": "Site chính còn dùng media này. Phát hành bản không còn nó trước.",
  slug: "Link của bài này đã có bài khác dùng, đổi link bài kia trước.",
  "not-found": "Mục này vừa đổi ở nơi khác. Tải lại danh sách.",
  forbidden: MESSAGES.forbidden,
};
/** What a change of the trash leaves behind: Nội dung and Thùng rác list again on `trashed`. */
async function changeTrash(command: string, body: { type: string; id: string; confirm?: string }, failed: string) {
  const { error, data } = await call(command, { body });
  if (error) toast(KEPT[error] ?? failed);
  if (error && error !== "not-found") return null;
  refreshContext();
  state.dispatchEvent(new CustomEvent("trashed", { detail: body.type }));
  return error ? null : data;
}
/** Drops the user's draft of a record; true when that record is the open one. */
function dropDraft(type: string, id: string) {
  const { record } = session.state;
  const isOpen = record?.type === type && record.id === id;
  if (isOpen) session.discard();
  else if (drafts.sync(recordKey(type, id))) drafts.write(recordKey(type, id), null);
  void drafts.flush();
  return isOpen;
}
/** Puts a record in the trash, the user's draft of it included. When it is the open one, the page that showed it opens. */
export async function trashRecord({ type, id, page }: { type: string; id: string; page?: string | null }) {
  const data = await changeTrash("trash", { type, id }, "Chưa đưa được vào thùng rác. Thử lại sau.");
  if (!data) return false;
  const places = data.referencedBy.map((place: string) => nameOf(place, { id: "main" })).join(", ");
  toast(places ? `Đã đưa vào thùng rác. ${type === "news" ? "Bài" : "Công trình"} này đang có trong: ${places}.` : "Đã đưa vào thùng rác, giữ 30 ngày.");
  if (dropDraft(type, id)) await openRecord("page-copy", page ?? "home");
  else state.dispatchEvent(new Event("draft"));
  return true;
}
export async function restoreRecord(type: string, id: string) {
  const data = await changeTrash("restore", { type, id }, "Chưa khôi phục được. Thử lại sau.");
  if (data) toast(data.missing ? `Đã khôi phục thành bản nháp, chưa lên web. ${explain(data.missing[0]).text}` : "Đã khôi phục.");
}
/** Owner only, for good. `confirm`: the record's name as the owner typed it. */
export async function purgeRecord(type: string, id: string, confirm: string) {
  if (await changeTrash("purge", { type, id, confirm }, "Chưa xóa được. Thử lại sau.")) toast("Đã xóa hẳn.");
}

/** "Bỏ nháp" of the Nháp panel; the open record shows its saved text again. The server hears it at once: a drop is not kept for a reload. */
export async function discardDraft(type: string, id: string) {
  if (dropDraft(type, id)) await openRecord(type, id);
  else state.dispatchEvent(new Event("draft"));
}
