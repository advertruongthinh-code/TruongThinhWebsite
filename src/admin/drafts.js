// The editor's one session (cms-editor R8, src/cms/draft-session.ts) on the drafts of the account (cms-account R5, app/draft-sync.ts).
import { call } from "./api.js";
import { createDraftSync } from "./app/draft-sync.ts";
import { createSession } from "../cms/draft-session.ts";
import { state } from "./state.js";

export const drafts = createDraftSync({ call, storage: localStorage });
export const session = createSession({ call, drafts });

/** The drafts on the server; "draft" tells the lists that "Chưa lưu" labels came or went. */
export async function loadDrafts() {
  await drafts.load();
  state.dispatchEvent(new Event("draft"));
}
