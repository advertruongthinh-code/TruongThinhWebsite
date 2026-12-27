// Shared editor state (CMS plan E12): the signed-in user and the record in hand. Panels listen to "open" on `state`.
const OPEN_KEY = "tt-cms-open";
export const state = Object.assign(new EventTarget(), {
  user: /** @type {import("./app/store.ts").User | null} */ (null),
  open: /** @type {{ type: string, id: string } | null} */ (null),
  block: /** @type {number | string | null} */ (null),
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
export const blocks = new Map();
export const blockOf = (at) => blocks.get(at) ?? null;

// What is selected on the preview: a block (index into the page's blocks), a slot of a standard page (its id) or null. Thuộc tính shows its fields.
export function selectBlock(index) {
  state.block = index;
  if (state.open) blocks.set(`${state.open.type}:${state.open.id}`, index);
  state.dispatchEvent(new Event("block"));
}
