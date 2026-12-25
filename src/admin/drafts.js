// The editor's one session: the open record and its draft on this machine (cms-editor R8). Logic in src/cms/draft-session.ts.
import { call } from "./api.js";
import { createSession } from "../cms/draft-session.ts";

export { DRAFT_PREFIX, draftKey, listDrafts } from "../cms/draft-session.ts";
export const session = createSession({ call, storage: localStorage });
