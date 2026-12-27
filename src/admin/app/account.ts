// The signed-in account in this page (docs/designs/cms/cms-account.md R1 to R5): the editing place of session.ts, the settings of
// prefs.ts, the drafts of draft-sync.ts and the rhythm of presence.ts on the real browser, and the ways to sign out.
import { recordKey } from "../../cms/draft-session.ts";
import { call, MESSAGES, SESSION_EVENT, setClient } from "../api.js";
import { setProfiles } from "../canvas/views.ts";
import { drafts, loadDrafts, session } from "../drafts.js";
import { state } from "../state.js";
import { createPrefs, type Layout } from "./prefs.ts";
import { createPresence, readPresence } from "./presence.ts";
import { createPlace } from "./session.ts";
import { store, toast } from "./store.ts";

const FLUSH_MS = 10_000; // the longest that Đăng xuất waits for the last saves (R1)

export const prefs = createPrefs({
  send: (body, keepalive) => call("prefs-set", { body, quiet: true, keepalive }),
  refused: () => toast("Chưa lưu được bố cục và giao diện lên server. Màn hình vẫn giữ nguyên."),
});
/** Replaces the named layouts on the server; false: it did not take them. The person asked for it, so a lost session shows its gate. */
export const saveLayouts = async (layouts: Layout[]) => !(await call("prefs-set", { body: { layouts } })).error;

/** The place is gone or given up: another page may already save the layout and the drafts. */
function stop() {
  prefs.stop();
  drafts.stop();
}
/** Every gate goes up through here: behind it this page saves nothing by itself. */
function showGate(gate: string) {
  stop();
  store.set({ gate });
}
/** The page may be going away. */
function flush() {
  void prefs.flush(true);
  void drafts.flush();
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
    stop();
    location.assign(url);
  },
  reload: () => location.reload(),
  watch: () => {
    const { record } = session.state;
    return record ? [{ type: record.type, id: record.id }] : [];
  },
  heard: (answer) => store.set({ presence: readPresence(store.get().presence, answer) }),
});
const presence = createPresence({ ask: place.presence, visible: () => !document.hidden });

/** Opens the CMS for the account, or the gate that says why not. */
export async function startAccount() {
  window.addEventListener(SESSION_EVENT, (event) => {
    const { detail } = event as CustomEvent<string>;
    if (detail === "moved") place.moved();
    else if (detail === "signed-out") place.leave(true);
    else showGate(MESSAGES.session);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  window.addEventListener("pagehide", flush);
  window.addEventListener("pagehide", place.clear, { once: true }); // once: a page that Back brings back must not clear what a new sign-in wrote
  // Back after Đăng xuất brings the page back from memory with everything on it: ask the server who this is again.
  window.addEventListener("pageshow", ({ persisted }) => { if (persisted) location.reload(); });
  const user = await place.start();
  if (!user) return;
  if (user.profiles) setProfiles(user.profiles);
  prefs.start(user.prefs);
  drafts.start(user.accountKey);
  void loadDrafts();
  window.addEventListener("online", () => {
    void drafts.flush();
    void loadDrafts();
  });
  window.addEventListener("focus", presence.now);
  document.addEventListener("visibilitychange", presence.now);
  for (const name of ["open", "change"]) session.events.addEventListener(name, () => {
    const { record, changes } = session.state;
    presence.follow(record ? recordKey(record.type, record.id) : "", changes > 0);
  });
  Object.assign(state, { user });
  store.set({ user });
}

const waited = () => Promise.race([
  Promise.all([prefs.flush(), Promise.resolve(session.settled()).then(drafts.flush)]),
  new Promise((resolve) => setTimeout(resolve, FLUSH_MS)),
]);

/** The Đăng xuất button, once the layout and the drafts are on the server: asks first while a draft is not, or a save is still out. */
export async function signOut() {
  await waited(); // before the count: the page can still be edited meanwhile
  const losing = Math.max(drafts.unsynced(), session.saving() ? 1 : 0);
  if (losing) store.set({ losing });
  else place.leave(false);
}

/** "Đăng xuất khỏi mọi máy" (R2). A draft that is not on the server stays on this machine; the question before it says so. */
export async function signOutEverywhere(email: string) {
  await waited();
  const { error } = await call("account-signout", { body: { email } });
  if (error) toast("Chưa đăng xuất được các máy. Thử lại sau.");
  else place.leave(true);
}
