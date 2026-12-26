// The theme and the workspace layout of the account on the server (docs/designs/cms/cms-account.md R4): saved by themselves a moment after
// the last change. What is on screen never waits for the server, and a page that lost its place sends nothing (R3).
import type { Frame } from "../dock/layout.ts";

export type Layout = { name: string; frame: Frame; updatedAt: number };
/** `prefs` of `whoami`; null until the account has saved something. */
export type Prefs = { theme: string; workspace: object | null; layouts: Layout[] };

const WAIT_MS = 3000;
const KEEPALIVE_BYTES = 60_000; // a shorter request outlives its page; the browser refuses a longer one

export function createPrefs({ send, refused }: {
  send: (body: object, keepalive: boolean) => Promise<{ status: number; error: string | null }>;
  refused: () => void; // told once, until a save goes through again
}) {
  let now: Record<string, unknown> = {}; // as it is on screen
  let sent: Record<string, string> = {}; // JSON of what the server has, or will have when the request on its way arrives
  let open = false;
  let told = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let out: Promise<void> | null = null;

  function tell() {
    if (open && !told) refused();
    told = true;
  }

  async function flush(last = false): Promise<void> {
    clearTimeout(timer);
    while (out && !last) await out; // one at a time, so an older layout never lands on a newer one
    const texts = Object.fromEntries(Object.entries(now).map(([name, value]) => [name, JSON.stringify(value)]).filter(([name, text]) => sent[name] !== text));
    const names = Object.keys(texts);
    if (!open || !names.length) return;
    const body = Object.fromEntries(names.map((name) => [name, now[name]]));
    Object.assign(sent, texts);
    const before = out;
    const request = send(body, new Blob([JSON.stringify(body)]).size < KEEPALIVE_BYTES).then(({ status, error }) => {
      if (!error) {
        told = false;
        return;
      }
      // Goes again with the next change or when the page is hidden; a value the server does not take (400) does not.
      for (const name of names) if (status !== 400 && sent[name] === texts[name]) delete sent[name];
      if (status > 0 && error !== "session") tell();
    });
    // The page may be going away, so this one went without waiting: nobody knows which of the two the server took last. A page that is
    // still there sends it once more.
    const both = !before ? request : Promise.all([before, request]).then(() => {
      for (const name of names) if (sent[name] === texts[name]) delete sent[name];
      clearTimeout(timer);
      if (open) timer = setTimeout(flush, WAIT_MS);
    });
    out = both;
    await both;
    if (out === both) out = null;
  }

  return {
    /** From here on this page holds the place; `saved` is what the server has. */
    start(saved: Prefs | null) {
      open = true;
      sent = saved ? { theme: JSON.stringify(saved.theme), workspace: JSON.stringify(saved.workspace) } : {};
    },
    /** `value` as it is on screen now; null is a workspace too long for the server. */
    set(name: "theme" | "workspace", value: unknown) {
      if (!open) return;
      if (value === null) return tell();
      now[name] = value;
      clearTimeout(timer);
      timer = setTimeout(flush, WAIT_MS);
    },
    /** Sends what the server does not have yet. `last`: the page may be going away, so it does not wait for the request before. */
    flush,
    /** The place is gone: another page may already save its own layout, also when this one is claimed again before it reloads. */
    stop() {
      open = false;
      clearTimeout(timer);
    },
  };
}
