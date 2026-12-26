// The signed-in account in this page (docs/designs/cms/cms-account.md R1 to R3): the editing place of session.ts on the real browser, and Đăng xuất.
import { call, MESSAGES, SESSION_EVENT, setClient } from "../api.js";
import { listDrafts, session } from "../drafts.js";
import { state } from "../state.js";
import { createPlace } from "./session.ts";
import { store } from "./store.ts";

export const place = createPlace({
  call, setClient,
  channel: new BroadcastChannel("tt-cms-place"),
  lock: (run) => navigator.locks.request("tt-cms-place", run),
  tab: sessionStorage,
  local: localStorage,
  origin: location.origin,
  gate: (gate) => store.set({ gate }),
  go: (url) => location.assign(url),
  reload: () => location.reload(),
});

/** Opens the CMS for the account, or the gate that says why not. */
export async function startAccount() {
  window.addEventListener(SESSION_EVENT, (event) => {
    const { detail } = event as CustomEvent<string>;
    if (detail === "moved") place.moved();
    else if (detail === "signed-out") place.leave(true);
    else store.set({ gate: MESSAGES.session });
  });
  window.addEventListener("focus", place.presence);
  window.addEventListener("pagehide", place.clear, { once: true }); // once: a page that Back brings back must not clear what a new sign-in wrote
  // Back after Đăng xuất brings the page back from memory with everything on it: ask the server who this is again.
  window.addEventListener("pageshow", ({ persisted }) => { if (persisted) location.reload(); });
  const user = await place.start();
  if (!user) return;
  Object.assign(state, { user });
  store.set({ user });
}

/** The Đăng xuất button: asks first while a draft would go with it. An edit under way to the server or refused by a full storage counts as one. */
export function signOut() {
  const drafts = Math.max(listDrafts(localStorage).length, session.state.changes > 0 || session.saving() ? 1 : 0);
  if (drafts) store.set({ losing: drafts });
  else place.leave(false);
}
