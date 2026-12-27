// What `build-status` last answered (cms-editor-ops R1): one question for the whole editor, asked again while something shows it.
import { useSyncExternalStore } from "react";
import { call } from "../api.js";
import { isBusy, type BuildStatus } from "./status-words.ts";

const BUSY_MS = 15_000;
const IDLE_MS = 60_000;

let state = { status: null as BuildStatus | null, failed: false };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout>;
let turn = 0;

/** Asks now and gives what is known then. A hidden browser tab does not ask. */
export async function look(): Promise<BuildStatus | null> {
  clearTimeout(timer);
  const mine = turn += 1;
  if (!listeners.size || document.hidden) return state.status;
  const { error, data } = await call("build-status", { quiet: true });
  if (mine !== turn) return state.status;
  state = { status: error ? state.status : data, failed: Boolean(error) };
  listeners.forEach((listener) => listener());
  if (listeners.size) timer = setTimeout(look, !error && isBusy(data) ? BUSY_MS : IDLE_MS);
  return state.status;
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", look);
    void look();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    document.removeEventListener("visibilitychange", look);
    clearTimeout(timer);
  };
}
export const useBuildStatus = () => useSyncExternalStore(subscribe, () => state);
