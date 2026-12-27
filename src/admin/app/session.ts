// This page as the account's one editing place (docs/designs/cms/cms-account.md R1 to R3): its id, the claim, the presence call and the
// way out. Storage, channel and navigation come in, so tests run it with fakes.
import { MESSAGES } from "../api.js";
import { accountPrefix, DRAFT_PREFIX, type DraftStorage } from "./draft-sync.ts";
import type { User } from "./store.ts";

/** The two sentences of the gate that come with "Dùng ở đây" (Gate.tsx). */
export const ASK = "CMS đang mở ở nơi khác. Dùng ở đây?";
export const AWAY = "CMS đang mở ở nơi khác";
export const MOVED = "CMS đã mở ở nơi khác, máy này đăng xuất";

const PREFIX = "tt-cms-";
const ID_KEY = `${PREFIX}client`;
const ANSWER_MS = 100; // how long another tab has to say that the id is its own
const PRESENCE_MS = 60_000;
const READ_MS = 3000; // the time to read MOVED

type Message = { kind: "asks" | "has" | "claimed"; id: string };
type Answer = { error: string | null; data: any };

/** The sentence for a CMS that does not open: no access, an expired Access session, or no connection. */
export const gateMessage = (error: string) =>
  error === "forbidden" ? "Tài khoản của bạn chưa được mở trong CMS." : error === "session" ? MESSAGES.session : "Chưa kết nối được CMS. Tải lại trang sau ít phút.";

const ANSWERED_MS = 20_000; // a call that hangs longer counts as no connection

export function createPlace({ call, setClient, channel, lock, tab, local, origin, gate, go, reload, watch, heard }: {
  call: (command: string, request?: { body?: unknown; timeout?: number }) => Promise<Answer>;
  setClient: (id: string) => void;
  channel: Pick<BroadcastChannel, "postMessage" | "onmessage">;
  lock: <T>(run: () => Promise<T>) => Promise<T>; // one tab of this browser at a time
  tab: DraftStorage; // sessionStorage
  local: DraftStorage; // localStorage
  origin: string;
  gate: (message: string) => void;
  go: (url: string) => void;
  reload: () => void;
  watch?: () => { type: string; id: string }[]; // the records on screen, for the presence call (cms-presence R1)
  heard?: (answer: Answer) => void; // its answer, or why there is none
}) {
  let id = "";
  let open = false; // the dock is on screen: this page holds the place, or has just lost it
  let left: boolean | undefined; // set once this page signs out: whether the drafts stay
  let own: string | null = null; // the keys of this account's drafts, once it is known
  let beat: ReturnType<typeof setInterval> | undefined;
  let bye: ReturnType<typeof setTimeout> | undefined;
  let out: Promise<void> | null = null; // the presence call without an answer yet

  const say = (kind: Message["kind"], about = id) => channel.postMessage({ kind, id: about } satisfies Message);
  const stop = () => {
    open = false;
    clearInterval(beat);
    clearTimeout(bye);
  };

  /** A reload keeps the id of its tab. A duplicated tab starts with a copy of it, and the first tab answers that it has it. */
  async function takeId() {
    const kept = tab.getItem(ID_KEY);
    let copied = false;
    if (kept) {
      channel.onmessage = ({ data }: { data: Message }) => { if (data.kind === "has" && data.id === kept) copied = true; };
      say("asks", kept);
      await new Promise((resolve) => setTimeout(resolve, ANSWER_MS));
    }
    id = kept && !copied ? kept : crypto.randomUUID();
    tab.setItem(ID_KEY, id);
    setClient(id);
    channel.onmessage = ({ data }: { data: Message }) => {
      if (data.kind === "asks" && data.id === id) say("has");
      // Another tab of this browser has the place now. Both share one Access session, so signing out here would sign it out too.
      if (data.kind === "claimed" && open) {
        stop();
        gate(AWAY);
      }
    };
  }

  // The other tabs hear of a claim before the next one goes out, so the last to be told is the one that has the place. A claim without an
  // answer may have reached the server, so they hear of it too.
  const claim = () => lock(async () => {
    const { error } = await call("claim", { body: {}, timeout: ANSWERED_MS });
    if (error) gate(gateMessage(error));
    if (!error || error === "offline") say("claimed");
    return !error;
  });

  /** Another machine has the place: say so, then sign this one out. */
  function moved() {
    if (!open || bye !== undefined) return;
    clearInterval(beat);
    gate(MOVED);
    bye = setTimeout(leave, READ_MS, true);
  }

  /** One call at a time, and each starts the 60 seconds again: a page that asks more often (presence.ts) sends none twice. */
  async function presence() {
    if (!open) return;
    clearInterval(beat);
    beat = setInterval(presence, PRESENCE_MS);
    await (out ??= report().finally(() => { out = null; }));
  }
  async function report() {
    const answer = await call("presence", { body: { watch: watch?.() }, timeout: ANSWERED_MS }); // one that hangs must not stop the beat: the place is lost after 180 seconds
    if (answer.data.active?.mine === false) moved();
    else heard?.(answer);
  }

  /** Signs this browser out (R1). The account's drafts stay unless the server has them all or the person let the rest go. */
  function leave(keepDrafts: boolean) {
    stop();
    left = keepDrafts;
    clear();
    go(`/cdn-cgi/access/logout?${new URLSearchParams({ returnTo: origin })}`);
  }

  /** What leave() lets go, once more when the page goes away. Drafts of another account, or from before drafts had one, always stay. */
  function clear() {
    if (left === undefined) return;
    for (const storage of [local, tab]) {
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)!);
      for (const key of keys) if (key.startsWith(PREFIX) && (!key.startsWith(DRAFT_PREFIX) || (!left && own !== null && key.startsWith(own)))) storage.removeItem(key);
    }
  }

  return {
    moved,
    presence,
    leave,
    clear,
    /** Who is signed in once this page holds the place; null while the gate says why it does not. */
    async start(): Promise<User | null> {
      await takeId();
      const { error, data } = await call("whoami", { timeout: ANSWERED_MS });
      if (error) gate(gateMessage(error));
      else if (!data.active.mine && !data.active.free) gate(ASK);
      else if (await claim()) {
        open = true;
        own = accountPrefix(data.accountKey);
        beat = setInterval(presence, PRESENCE_MS);
        return data;
      }
      return null;
    },
    /** "Dùng ở đây": the page starts again with the records and settings of now. */
    async take() {
      if (await claim()) reload();
    },
  };
}
