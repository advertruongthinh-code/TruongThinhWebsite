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
import { placeAt, places, select, setOpen, state, type How } from "../state.js";
import { dropRecord, isTaken, keepRecords, keyOf, loadRecord, look, recordsOf, sessionOf, takeRecord } from "./open-records.ts";
import { HAS_PARTS, HOME, idOf, isPart, pageOf, PART_TYPES, typeOf } from "./page-parts.ts";
import { pageProps } from "./panel-hosts.ts";
import { recordName, store, syncRecord, toast, type Session } from "./store.ts";

const session: Session = draftSession;
const sync = () => syncRecord(store, session, state);
const announce = () => setOpen({ ...session.state.record, data: session.state.data, name: recordName(session) });

/** For a record that came too late. Another call for that record shares the request, and shows it first. */
const tidy = () => void setTimeout(keepRecords, 0, recordsShown);

const last = new Map<string, string>(); // by page: the record of it that was in hand
/** The work goes over to an open record: the undo and the right edge are about it, with what was selected in it, or `place`. */
function turnToRecord(at: string, place = placeAt(at), how?: How) {
  last.set(pageOf(at), at);
  takeRecord(at);
  announce();
  select(place, how);
}
/** The work goes over to a page: to the record of it that was in hand last. */
export function turnToPage(page: string) {
  if (!sessionOf(page)) return; // its tab is still getting it, and calls this again
  const at = last.get(page);
  turnToRecord(at && sessionOf(at) ? at : page);
}
/** Gets a record, and the page that holds it. */
async function ready(type: string, id: string) {
  const at = recordKey(type, id);
  const result = sessionOf(at) ? { error: null, status: 200 } : await loadRecord(type, id);
  const page = pageOf(at);
  return result.error || page === at || sessionOf(page) ? result : loadRecord(typeOf(page), idOf(page));
}
/** Gets the page of a tab that has none yet, as after a start. A page that is gone closes its tab. */
export async function fillTab(at: string) {
  if (!recordsShown().includes(at)) return; // the tab has gone on to another page
  const result = await loadRecord(typeOf(at), idOf(at));
  if (result.status === 404 || result.status === 400) return closeRecord(at);
  if (result.error) return toast("Chưa mở được mục này. Thử lại sau.");
  if (isPart(at)) { // a tab from before 0.09, when a photo had one of its own
    const wanted = recordInHand() === at;
    closeRecord(at);
    return wanted ? void openRecord(typeOf(at), idOf(at)) : tidy();
  }
  if (recordInHand() === at) turnToPage(at);
  else tidy();
}
/** Gets the records of a page that have a draft: its tab says that there is something to save, and its viewports show it. */
export async function loadDrafted(page: string) {
  if (!HAS_PARTS.includes(page)) return;
  await Promise.all(drafts.list().rows.filter(({ type, id }) => {
    const at = recordKey(type, id);
    return PART_TYPES.includes(type) && !sessionOf(at) && (type === "hero-slide" ? [page, at].includes(pageOf(at)) : page === HOME);
  }).map(({ type, id }) => loadRecord(type, id)));
  tidy();
}

let opened = 0;
// Opens a record (get + its draft), in the tab its page has or in the temporary one; a missing record falls back to Trang chủ. False: nothing
// opened, and a message says so, or the user has opened another record since.
export async function openRecord(type: string, id: string, place?: Place | null, how?: How): Promise<boolean> {
  const turn = opened += 1;
  const at = recordKey(type, id);
  const isNew = !sessionOf(at);
  if (isNew || !sessionOf(pageOf(at))) {
    const result = await ready(type, id);
    if (turn !== opened) return tidy(), false;
    if (result.error) {
      if (result.status === 404 && at !== HOME) return openRecord("page-copy", "home");
      toast(result.error === "forbidden" ? MESSAGES.forbidden : "Chưa mở được mục này. Thử lại sau.");
      return false;
    }
    if (isNew) places.delete(at);
  }
  const page = pageOf(at);
  last.set(page, at);
  if (recordInHand() === page && !isTaken(at)) turnToRecord(at, place, how); // the dock says so only when its page changes
  showRecord(page, recordName(sessionOf(page)!));
  if (place !== undefined && state.place !== place) select(place, how);
  return true;
}
/** The one way to a place of a record (cms-editor R11): opens the record in its tab, then the pages and Thuộc tính go there. `place` may be looked up
 * in the data, once that is here. `focus`: its input takes the focus. */
export async function goTo({ type, id, place, focus }: { type: string; id: string; place: Place | ((data: RecordData) => Place | undefined); focus?: boolean }) {
  if (!await openRecord(type, id) || !isNow(recordKey(type, id))) return; // a record that is gone opens Trang chủ
  const to = typeof place === "function" ? place(session.state.data as unknown as RecordData) : place;
  if (focus) focusPanel("props");
  if (to) select(to, { focus });
}
/** The record that is in hand when the CMS starts and no tab shows one: its page fills the empty tab of a first visit, else it has none until the
    user asks for it (cms-layout R13). */
export async function startRecord(type: string, id: string) {
  const at = recordKey(type, id);
  const { error, status } = await ready(type, id);
  if (status === 404 && at !== HOME) return startRecord("page-copy", "home");
  if (error) return toast("Chưa mở được mục này. Thử lại sau.");
  if (recordInHand() && !hasEmptyTab()) return tidy(); // the user was faster
  const page = pageOf(at);
  setInHand(page, recordName(sessionOf(page)!));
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

const keyNow = () => keyOf(session);
const isNow = (at: string) => session.state.record !== null && keyNow() === at;
/** The one in hand is open also after its last tab closed. */
const openSession = (at: string) => (isNow(at) ? session : sessionOf(at));
/** The records of the page in hand. */
const recordsNow = (): (readonly [string, Session])[] => {
  const all = recordsOf(pageOf(keyNow()));
  return all.length ? all : [[keyNow(), session]];
};

type Saved = Awaited<ReturnType<Session["save"]>>;
const wentThrough = ({ kind }: Saved) => kind === "saved" || kind === "draft";

// The Lưu button and Ctrl+S: every record of the page that has changes, one after another. One that the server refuses keeps its draft and is the
// one in hand then; the others are saved all the same.
export async function saveRecord() {
  const waiting = recordsNow().filter(([, { state }]) => state.changes > 0);
  if (!waiting.length || waiting.some(([, { saving }]) => saving())) return;
  await saveAll(waiting);
}
async function saveAll(waiting: (readonly [string, Session])[]) {
  const page = pageOf(waiting[0][0]);
  const results: { at: string; name: string; result: Saved }[] = [];
  for (const [at, one] of waiting) {
    const name = recordName(one);
    const saving = one.save();
    look();
    sync(); // the button waits until this save is back
    results.push({ at, name, result: await saving });
  }
  look();
  if (results.some(({ result }) => wentThrough(result))) refreshContext();
  state.dispatchEvent(new Event("draft")); // the "Chưa lưu" labels of the saved ones
  const { at, name, result } = results.find((one) => !wentThrough(one.result)) ?? results.find((one) => one.result.kind === "draft") ?? results.at(-1)!;
  if (pageOf(keyNow()) !== page) { // another page is on screen: say how the save went, and leave its panels alone
    toast(`${name}: ${result.message || "Chưa lưu được: có bản khác trên server. Mở lại để chọn."}`);
    return sync();
  }
  if (!wentThrough(result) && !isNow(at)) turnToRecord(at);
  afterSave(result, isNow(at), results.length > 1 && !wentThrough(result) ? name : "");
}

// R8 table: what the editor shows after a save; the record is already reloaded when it went through. `name`: others were saved with it.
function afterSave(result: Saved, inHand: boolean, name = "") {
  if (result.kind === "conflict") return sync(); // opens the conflict dialog
  toast(name ? `${name}: ${result.message}` : result.message);
  if (wentThrough(result)) {
    announce();
    if (result.kind === "draft" && inHand) pageProps?.show("checks");
  } else if (result.errors) pageProps?.showErrors(result.errors) || pageProps?.show("checks");
  else if (result.kind === "slug") pageProps?.linkTaken(result.message, result.field);
  sync();
}

export async function resolveConflict(choice: "take" | "keep") {
  const [at, name, one] = [keyNow(), recordName(session), recordsNow().find(([, { state }]) => state === session.state)![1]];
  const result = await one.resolve(choice);
  look();
  if ("kind" in result) { // "keep" saves again
    if (wentThrough(result)) refreshContext();
    if (!isNow(at)) toast(`${name}: ${result.message || "Chưa lưu được: có bản khác trên server. Mở lại để chọn."}`);
    else afterSave(result, true);
  } else if (result.error) toast("Chưa lấy được bản mới. Nháp vẫn ở máy này, thử lại sau.");
  else if (isNow(at)) select(null);
  sync();
  const next = isNow(at) && !one.state.conflict && recordsNow().find(([, { state }]) => state.conflict);
  if (next) turnToRecord(next[0]); // it asks about the next one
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
  "in-strip": "Công trình đang ở Dải công trình trang chủ. Đổi sang công trình khác trước.",
  "logos-min": "Dải logo phải còn ít nhất 6 logo. Thêm logo khác trước.",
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
  const wasNow = isNow(at);
  if (isPart(at)) dropRecord(at);
  if (wasNow) await openRecord("page-copy", page ?? "home");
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
/** "Bỏ thay đổi" of the top bar: every record of the page. */
export const discardPage = () => Promise.all(recordsNow().filter(([, { state }]) => state.changes > 0).map(([at]) => discardDraft(typeOf(at), idOf(at))));
