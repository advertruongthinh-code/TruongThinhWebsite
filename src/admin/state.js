// Shared editor state (CMS plan E12): the signed-in user and the open record. Panels listen to "open" on `state`.
const OPEN_KEY = "tt-cms-open";
export const state = Object.assign(new EventTarget(), {
  user: /** @type {import("./app/store.ts").User | null} */ (null),
  open: /** @type {{ type: string, id: string } | null} */ (null),
  block: /** @type {number | string | null} */ (null),
  previewError: "",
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

// What is selected on the preview: a block (index into the page's blocks), a slot of a standard page (its id) or null. Thuộc tính shows its fields.
export function selectBlock(index) {
  state.block = index;
  state.dispatchEvent(new Event("block"));
}
