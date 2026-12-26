// The signed-in account in this page (docs/designs/cms/cms-account.md R1 to R4): the editing place of session.ts and the settings of
// prefs.ts on the real browser, and the ways to sign out.
import { call, MESSAGES, SESSION_EVENT, setClient } from "../api.js";
import { listDrafts, session } from "../drafts.js";
import { state } from "../state.js";
import { createPrefs, type Layout } from "./prefs.ts";
import { createPlace } from "./session.ts";
import { store, toast } from "./store.ts";

const FLUSH_MS = 10_000; // the longest that Đăng xuất waits for the last save (R1)
const setPrefs = (body: object, keepalive = false) => call("prefs-set", { body, quiet: true, keepalive });

export const prefs = createPrefs({
  send: setPrefs,
  refused: () => toast("Chưa lưu được bố cục và giao diện lên server. Màn hình vẫn giữ nguyên."),
});
/** Replaces the named layouts on the server; false: it did not take them. */
export const saveLayouts = async (layouts: Layout[]) => !(await setPrefs({ layouts })).error;

/** Every gate goes up through here: behind it this page no longer saves its layout. */
function showGate(gate: string) {
  prefs.stop();
  store.set({ gate });
}

export const place = createPlace({
  call, setClient,
  channel: new BroadcastChannel("tt-cms-place"),
  lock: (run) => navigator.locks.request("tt-cms-place", run),
  tab: sessionStorage,
  local: localStorage,
  origin: location.origin,
  gate: showGate,
  go: (url) => {
    prefs.stop();
    location.assign(url);
  },
  reload: () => location.reload(),
});

/** Opens the CMS for the account, or the gate that says why not. */
export async function startAccount() {
  window.addEventListener(SESSION_EVENT, (event) => {
    const { detail } = event as CustomEvent<string>;
    if (detail === "moved") place.moved();
    else if (detail === "signed-out") place.leave(true);
    else showGate(MESSAGES.session);
  });
  window.addEventListener("focus", place.presence);
  document.addEventListener("visibilitychange", () => { if (document.hidden) void prefs.flush(true); });
  window.addEventListener("pagehide", () => void prefs.flush(true));
  window.addEventListener("pagehide", place.clear, { once: true }); // once: a page that Back brings back must not clear what a new sign-in wrote
  // Back after Đăng xuất brings the page back from memory with everything on it: ask the server who this is again.
  window.addEventListener("pageshow", ({ persisted }) => { if (persisted) location.reload(); });
  const user = await place.start();
  if (!user) return;
  prefs.start(user.prefs);
  Object.assign(state, { user });
  store.set({ user });
}

/** The Đăng xuất button: asks first while a draft would go with it. An edit under way to the server or refused by a full storage counts as one. */
export function signOut() {
  const drafts = Math.max(listDrafts(localStorage).length, session.state.changes > 0 || session.saving() ? 1 : 0);
  if (drafts) store.set({ losing: drafts });
  else void leave(false);
}

const saved = () => Promise.race([prefs.flush(), new Promise((resolve) => setTimeout(resolve, FLUSH_MS))]);
/** Signs this browser out once the last layout is on the server. */
export async function leave(keepDrafts: boolean) {
  await saved();
  place.leave(keepDrafts);
}

/** "Đăng xuất khỏi mọi máy" (R2). The drafts of this machine stay: nobody was asked about them. */
export async function signOutEverywhere(email: string) {
  await saved();
  const { error } = await call("account-signout", { body: { email } });
  if (error) toast("Chưa đăng xuất được các máy. Thử lại sau.");
  else place.leave(true);
}
