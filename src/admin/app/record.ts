// Commands on the open record (cms-editor R1, R8): open, save, and the two answers of the conflict dialog.
import type { RecordType } from "../../cms/contract.ts";
import { MESSAGES } from "../api.js";
import { draftKey, session as draftSession } from "../drafts.js";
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
  const wanted = () => turn === opened;
  const result = await session.open(type as RecordType, id, wanted); // the server refuses a type it does not know
  if (!wanted()) return false;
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
function afterSave(result: { kind: string; message: string; errors?: unknown[] }) {
  if (result.kind === "conflict") return sync(); // opens the conflict dialog
  toast(result.message);
  if (["saved", "draft"].includes(result.kind)) {
    refreshContext();
    announce();
    if (result.kind === "draft") pageProps?.show("checks");
  } else if (result.errors) pageProps?.showErrors(result.errors) || pageProps?.show("checks");
  else if (result.kind === "slug") pageProps?.show("info");
  sync();
}

export async function resolveConflict(choice: "take" | "keep") {
  const result = await session.resolve(choice);
  if ("kind" in result) return afterSave(result); // "keep" saves again
  if (result.error) toast("Chưa lấy được bản mới. Nháp vẫn ở máy này, thử lại sau.");
  else selectBlock(null);
  sync();
}

// The same record edited in another tab of this browser.
export function onStorage(event: StorageEvent) {
  const { record } = session.state;
  if (record && event.key === draftKey(record.type, record.id)) session.otherTab();
}
