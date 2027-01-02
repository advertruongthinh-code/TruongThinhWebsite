// Commands on records (cms-editor R1, R8): open, save, drop a draft, and the answers of the two dialogs.
import { NounOf } from "../../cms/nouns.ts";
import type { RecordData, RecordType } from "../../cms/contract.ts";
import type { Place } from "../../cms/place.ts";
import { explain } from "../../cms/errors-vi.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { call, MESSAGES } from "../api.js";
import { drafts, session as draftSession } from "../drafts.js";
import { refreshContext } from "../site-context.js";
import { nameOf } from "../panels/content-records.ts";
import { closeRecord, focusPanel, hasEmptyTab, recordInHand, recordsShown, setInHand, showRecord } from "../dock/controller.ts";
import { placeAt, places, select, setOpen, state } from "../state.js";
import { keepRecords, loadRecord, sessionOf, takeRecord } from "./open-records.ts";
import { pageProps } from "./panel-hosts.ts";
import { recordName, store, syncRecord, toast, type Session } from "./store.ts";

const session: Session = draftSession;
const sync = () => syncRecord(store, session, state);
const announce = () => setOpen({ ...session.state.record, data: session.state.data, name: recordName(session) });

/** For a record that came too late. Another call for that record shares the request, and shows it first. */
const tidy = () => void setTimeout(keepRecords, 0, recordsShown);

/** The work goes over to an open record: the top bar, the keys and the right edge are about it, with what was selected in it. */
export function turnToRecord(at: string) {
  if (!sessionOf(at)) return; // its tab is still getting it, and calls this again
  takeRecord(at);
  announce();
  select(placeAt(at));
}
/** Gets the record of a tab that has none yet, as after a start. A record that is gone closes its tab. */
export async function fillTab(at: string) {
  if (!recordsShown().includes(at)) return; // the tab has gone on to another record
  const [type, ...id] = at.split(":");
  const result = await loadRecord(type, id.join(":"));
  if (result.status === 404 || result.status === 400) return closeRecord(at);
  if (result.error) return toast("Chưa mở được mục này. Thử lại sau.");
  if (recordInHand() === at) turnToRecord(at);
  else tidy();
}

let opened = 0;
// Opens a record (get + its draft) in the tab it has or in the temporary one; a missing record falls back to Trang chủ. False: nothing
// opened, and a message says so, or the user has opened another record since.
export async function openRecord(type: string, id: string): Promise<boolean> {
  const turn = opened += 1;
  const at = recordKey(type, id);
  if (!sessionOf(at)) {
    const result = await loadRecord(type, id);
    if (turn !== opened) return tidy(), false;
    if (result.error) {
      if (result.status === 404 && !(type === "page-copy" && id === "home")) return openRecord("page-copy", "home");
      toast(result.error === "forbidden" ? MESSAGES.forbidden : "Chưa mở được mục này. Thử lại sau.");
      return false;
    }
    places.delete(at);
    if (recordInHand() === at) turnToRecord(at); // it was in hand when its tab closed, and this is a new session of it
  }
  showRecord(at, recordName(sessionOf(at)!));
  return true;
}
/** The one way to a place of a record (cms-editor R11): opens the record in its tab, then the pages and Thuộc tính go there. `place` may be looked up
 * in the data, once that is here. `focus`: its input takes the focus. */
export async function goTo({ type, id, place, focus }: { type: string; id: string; place: Place | ((data: RecordData) => Place | undefined); focus?: boolean }) {
  if (!await openRecord(type, id) || !isNow(recordKey(type, id))) return; // a record that is gone opens Trang chủ
  if (focus) focusPanel("props");
  const to = typeof place === "function" ? place(session.state.data as unknown as RecordData) : place;
  if (to) select(to, { focus });
}
/** The record that is in hand when the CMS starts and no tab shows one: it fills the empty tab of a first visit, else it has none until the
    user asks for it (cms-layout R13). */
export async function startRecord(type: string, id: string) {
  const at = recordKey(type, id);
  const { error, status } = await loadRecord(type, id);
  if (status === 404 && !(type === "page-copy" && id === "home")) return startRecord("page-copy", "home");
  if (error) return toast("Chưa mở được mục này. Thử lại sau.");
  if (recordInHand() && !hasEmptyTab()) return tidy(); // the user was faster
  setInHand(at, recordName(sessionOf(at)!));
  turnToRecord(at);
}
/** Gets an open record from the server again. */
async function reload(type: RecordType, id: string) {
  const at = recordKey(type, id);
  const { error } = await openSession(at)!.open(type, id);
  if (error) return toast("Chưa mở được mục này. Thử lại sau.");
  places.delete(at);
  if (!isNow(at)) return void state.dispatchEvent(new Event("draft"));
  select(null);
  announce();
}

// The Lưu button and Ctrl+S.
export async function saveRecord() {
  if (session.state.changes === 0 || session.saving()) return;
  const saving = told(session.save());
  sync(); // the button waits until this save is back
  afterSave(await saving);
}

const keyNow = () => recordKey(session.state.record!.type, session.state.record!.id);
const isNow = (at: string) => session.state.record !== null && keyNow() === at;
/** The one in hand is open also after its last tab closed. */
const openSession = (at: string) => (isNow(at) ? session : sessionOf(at));
/** The answer about the record in hand, with the name of that record when another one is in hand by then. */
function told<Answer>(coming: Promise<Answer>): Promise<Answer & { away?: string }> {
  const [at, name] = [keyNow(), recordName(session)];
  return coming.then((answer) => ({ ...answer, away: keyNow() === at ? undefined : name }));
}

// R8 table: what the editor shows after a save; the record is already reloaded when it went through.
function afterSave(result: { kind: string; message: string; errors?: unknown[]; field?: string; away?: string }) {
  const through = ["saved", "draft"].includes(result.kind);
  if (through) refreshContext();
  if (result.away) { // another record is on screen: say how the save went, and leave its panels alone
    toast(`${result.away}: ${result.message || "Chưa lưu được: có bản khác trên server. Mở lại để chọn."}`);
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
  const result = await told(session.resolve(choice));
  if ("kind" in result) return afterSave(result); // "keep" saves again
  if (result.error) toast("Chưa lấy được bản mới. Nháp vẫn ở máy này, thử lại sau.");
  else select(null);
  sync();
}

/** The answer of the two-drafts dialog (cms-account R5). */
export async function resolveDraft(choice: "take" | "keep") {
  const result = await session.resolveDraft(choice);
  if (result?.error) toast("Chưa lấy được bản trên server. Nháp vẫn ở máy này, thử lại sau.");
  else if (choice === "take") select(null);
  sync();
}

// Why the server refuses (cms-editor-ops R4), as what has to happen first.
const KEPT: Record<string, string> = {
  "last-slide": "Trang phải còn ít nhất một ảnh hero. Thêm ảnh khác trước.",
  "home-projects-min": "Dải công trình trang chủ phải còn ít nhất 3 công trình. Thêm công trình khác vào dải trước.",
  "home-news-min": "Khối News trang chủ phải còn ít nhất 3 bài. Bật \"Hiện ở trang chủ\" cho một bài khác trước.",
  "pool-min": "Thiếu card này thì trang Sản phẩm quảng cáo không còn đủ khung ảnh ngang, dọc, vuông của cụm. Đăng một card cùng loại khung trước.",
  "in-use": "Media này đang được dùng. Gỡ nó khỏi các chỗ đó trước.",
  "live-on-production": "Site chính còn dùng media này. Phát hành bản không còn nó trước.",
  "live-unreadable": "Chưa đọc được site chính nên chưa biết ảnh còn dùng ở đó không. Thử lại sau ít phút.",
  "release-running": "Đang có lần phát hành chạy. Đợi xong rồi xóa.",
  slug: "Link này đã có mục khác dùng, đổi link mục kia trước.",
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
/** Drops the user's draft of a record, also of one that is open in a tab. */
function dropDraft(at: string) {
  const open = openSession(at);
  if (open) open.discard();
  else if (drafts.sync(at)) drafts.write(at, null);
  void drafts.flush();
}
/** Puts a record in the trash, the user's draft of it included. When it is the open one, the page that showed it opens. */
export async function trashRecord({ type, id, page }: { type: string; id: string; page?: string | null }) {
  const data = await changeTrash("trash", { type, id }, "Chưa đưa được vào thùng rác. Thử lại sau.");
  if (!data) return false;
  const places = data.referencedBy.map((place: string) => nameOf(place, { id: "main" })).join(", ");
  toast(places ? `Đã đưa vào thùng rác. ${NounOf(type)} này đang có trong: ${places}.` : "Đã đưa vào thùng rác, giữ 30 ngày.");
  const at = recordKey(type, id);
  dropDraft(at);
  if (isNow(at)) await openRecord("page-copy", page ?? "home");
  closeRecord(at);
  state.dispatchEvent(new Event("draft"));
  return true;
}
export async function restoreRecord(type: string, id: string) {
  const data = await changeTrash("restore", { type, id }, "Chưa khôi phục được. Thử lại sau.");
  if (data) toast(data.missing ? `Đã khôi phục, chưa đăng. ${explain(data.missing[0]).text}` : "Đã khôi phục.");
}
/** Owner only, for good. `confirm`: the record's name as the owner typed it. */
export async function purgeRecord(type: string, id: string, confirm: string) {
  if (await changeTrash("purge", { type, id, confirm }, "Chưa xóa được. Thử lại sau.")) toast("Đã xóa hẳn.");
}

/** "Bỏ thay đổi" of the top bar and of the Chưa lưu panel; the open record shows its saved text again. The server hears it at once: a drop is not kept for a reload. */
export async function discardDraft(type: string, id: string) {
  const at = recordKey(type, id);
  dropDraft(at);
  if (openSession(at)) await reload(type as RecordType, id);
  else state.dispatchEvent(new Event("draft"));
}
