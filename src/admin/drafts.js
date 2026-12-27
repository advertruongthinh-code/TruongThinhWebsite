// The drafts of the account (cms-account R5, app/draft-sync.ts) and the session of the record in hand (cms-editor R8, app/open-records.ts).
import { drafts, session } from "./app/open-records.ts";
import { state } from "./state.js";

export { drafts, session };

/** The drafts on the server; "draft" tells the lists that "Chưa lưu" labels came or went. */
export async function loadDrafts() {
  await drafts.load();
  state.dispatchEvent(new Event("draft"));
}
