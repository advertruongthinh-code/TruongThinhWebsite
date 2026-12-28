// Shared editor state (CMS plan E12): the signed-in user and the record in hand. Panels listen to "open" on `state`.
/** @typedef {import("../cms/place.ts").Place} Place */
/** Who asked for a place: the window of the page that was pressed, where no page moves then, or "props", which stays itself. `focus`: its input takes the focus.
 * @typedef {{ by?: Window | "props", focus?: boolean }} How */
const OPEN_KEY = "tt-cms-open";
export const state = Object.assign(new EventTarget(), {
  user: /** @type {import("./app/store.ts").User | null} */ (null),
  open: /** @type {{ type: string, id: string } | null} */ (null),
  place: /** @type {Place | null} */ (null),
});

// record: { type, id, name, status, version, data } as `get` returns it.
export function setOpen(record) {
  state.open = record;
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify({ type: record.type, id: record.id }));
  } catch {}
  state.dispatchEvent(new Event("open"));
}

export function lastOpen() {
  try {
    const value = JSON.parse(localStorage.getItem(OPEN_KEY));
    if (typeof value?.type === "string" && typeof value?.id === "string") return value;
  } catch {}
  return { type: "page-copy", id: "home" };
}

/** What is selected in each open record, by recordKey: it is there again when the work comes back to that record. */
export const places = /** @type {Map<string, Place | null>} */ (new Map());
export const placeAt = (at) => places.get(at) ?? null;

/** Selects a place of the record in hand: every page of it marks it, the selected viewport and Thuộc tính go there.
 * @param {Place | null} place
 * @param {How} [how] */
export function select(place, how = {}) {
  state.place = place;
  if (state.open) places.set(`${state.open.type}:${state.open.id}`, place);
  state.dispatchEvent(new CustomEvent("place", { detail: how }));
}
