// The page every viewport shows (cms-editor R3, cms-viewports R1, R2): one build of the open record per change, by the build's own pure
// modules (src/cms/preview-data.ts), then each frame takes over what changed or loads again. The shell /admin/preview.html and overlay.js
// ask for it through window.TTPreview.
import { useSyncExternalStore } from "react";
import { KINDS } from "../../../scripts/site/block-pages.mjs";
import { shapeErrors, type PageData, type RecordData, type RecordType } from "../../cms/contract.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { kindOf } from "../../cms/page-model.ts";
import { previewContext, previewPath, renderCardPreview, renderPreview, renderStandardPreview, standardPageOf, unsafeFields, viewData, type Catalog } from "../../cms/preview-data.ts";
import { store } from "../app/store.ts";
import { h } from "../dom.js";
import { session } from "../drafts.js";
import { loadAdvertising, loadContext, loadFrame, loadHeadInline, loadHeroOrder, loadRepoFiles, loadStandardPage, validationContext } from "../site-context.js";
import { selectBlock, state } from "../state.js";
import { failureOf } from "./failure.ts";
import type { Rect } from "./geometry.ts";
import { changesOf, patch } from "./patch.ts";
import { closePhoto, dropPicked, openPhoto, type Picked } from "./photo.ts";
import { canvasOf } from "./store.ts";

const DELAY = 300; // R2: a build this long after the last change
const RETRY = 5000; // and this long after what it needs did not load

interface Page { at: string; locale: string; html: string; path: string; doc: Document; catalog?: (built: Catalog) => Catalog }
interface Frame { id: string; node: HTMLIFrameElement; shown: boolean; loading: boolean; centre: boolean; page: Page | null; onWindow: (win: Window) => void }
type Overlay = Window & { TruongThinhMotion: { getLogicalScroll: () => number }; TTOverlay?: { scrollTo: (y: number) => void; select: (index: number | string | null, options?: { scroll?: boolean }) => void; photo: (block: number, nth: number) => void } };

const frames = new Map<HTMLIFrameElement, Frame>();
const scrolls = new Map<string, number>(); // by record and viewport: a frame that comes back is where it was (R1)
let page: Page | null = null;
let turn = 0;
let loads = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let composing = false;

// ---------- What the panel shows around the frames ----------

let view = { note: "", empty: true };
const listeners = new Set<() => void>();
function say(note: string, empty = view.empty) {
  if (note === view.note && empty === view.empty) return;
  view = { note, empty };
  listeners.forEach((listener) => listener());
}
/** `note`: a line over the canvas. `empty`: there is no page to show. */
export const usePreview = () => useSyncExternalStore((listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}, () => view);

// ---------- Build ----------

/** The page of the record on staging, for a published one. */
export const pathOf = (type: string, data: unknown, locale: string): string => previewPath(type as RecordType, data as PageData, locale);

// The frames still show the page of another record: a page that does not build must not leave it there under the name of this one.
const other = (at: string) => page?.at !== at;

async function build() {
  const mine = ++turn;
  const { record, data, mediaById } = session.state as { record: { type: RecordType; id: string } | null; data: RecordData; mediaById: Parameters<typeof viewData>[2] };
  if (!record) return say("", true);
  const { type } = record;
  const at = recordKey(type, record.id);
  const { locale } = canvasOf(at);
  try {
    const [context, files, headInline] = await Promise.all([loadContext(), loadRepoFiles(), loadHeadInline()]);
    // The other records of the page come from people too: one with markup in a bare field stops the preview.
    const unsafe = unsafeFields(context);
    if (unsafe.length) throw new Error(`context ${unsafe[0]}`);
    const now = await viewData(type, data, mediaById);
    // A draft with a shape error or markup in a bare field is not rendered: the frames are same-origin, the old page stays.
    if (unsafeFields(now).length || (await shapeErrors(type, now, await validationContext(record, mediaById))).length) {
      if (mine === turn) say(`${other(at) ? "Chưa xem trước được" : "Xem trước giữ bản cũ"} vì bài có chỗ chưa hợp lệ. Xem panel Kiểm tra hiển thị.`, other(at));
      return;
    }
    const options = { locale, finish: { hasFile: (url: string) => files.has(url), mediaOrigin: "", headInline } };
    const standard = standardPageOf(type, now);
    const card = type === "advertising-card" ? renderCardPreview(now as any, await loadAdvertising(), context, options) : undefined;
    // The site shows its hero slides in a random order: here the open one is the only one.
    const alone = { ...context, shared: { ...context.shared, "hero-slide": [] } };
    const html = card === null ? null : card ? card.html : standard
      ? renderStandardPreview(type, await loadStandardPage(standard), now, type === "hero-slide" ? alone : context, { ...options, orderScript: await loadHeroOrder() })
      : renderPreview(type, await loadFrame(KINDS[kindOf(type)].frame(now)), now as PageData, previewContext(context, context.shared.contact[0], type, now as PageData, { editor: true }), options);
    if (mine !== turn) return;
    if (html === null) return say("Card chưa có ảnh nên chưa xem trước được.", true);
    page = { at, locale, html, path: pathOf(type, now, locale), doc: new DOMParser().parseFromString(html, "text/html"), catalog: card?.catalog };
    say("", false);
    frames.forEach(sync);
  } catch (error) {
    if (mine !== turn) return;
    const { note, again } = failureOf(error);
    say(note, other(at));
    if (again && !composing) timer = setTimeout(build, RETRY);
  }
}
export function rebuild(delay = 0) {
  closePhoto(); // it is of the page before
  clearTimeout(timer);
  if (!composing) timer = setTimeout(build, delay); // an input method that is still at a word: `compositionend` builds
}

// ---------- Frames ----------

let last: { from: Page; to: Page; changes: ReturnType<typeof changesOf> } | null = null; // the frames mostly go from the same page to the same page
function between(from: Page, to: Page) {
  if (last?.from !== from || last.to !== to) last = { from, to, changes: changesOf(from.doc, to.doc) };
  return last.changes;
}

function sync(frame: Frame) {
  if (!page || page.at !== store.get().at || !frame.shown || frame.page === page) return; // a record that just opened has no page yet
  const same = frame.page?.at === page.at && frame.page.locale === page.locale;
  if (same && frame.loading) return; // `ready` comes back here
  const changes = same ? between(frame.page!, page) : null;
  if (!changes || !patch(frame.node.contentDocument!, changes)) return load(frame);
  frame.page = page;
  (frame.node.contentWindow as Overlay).TTOverlay?.select(state.block);
}
function load(frame: Frame) {
  // A new language puts the selected block back in the middle (R3).
  frame.centre = state.block !== null && frame.page?.at === page!.at && frame.page.locale !== page!.locale;
  frame.loading = true;
  frame.node.src = `/admin/preview.html?path=${encodeURIComponent(page!.path)}&n=${++loads}`;
}
function attach(frame: Frame) {
  const doc = frame.node.contentDocument;
  if (!doc?.body || !frame.loading) return;
  frame.onWindow(frame.node.contentWindow!);
  doc.head.append(h("link", { rel: "stylesheet", href: "/admin/overlay.css" }));
  doc.body.append(h("script", { src: "/admin/overlay.js" }));
}

/** Gives a viewport's iframe its page from here on. `onWindow` gets the window of every page it loads. */
export function mountFrame(id: string, node: HTMLIFrameElement, onWindow: Frame["onWindow"]) {
  const frame: Frame = { id, node, shown: false, loading: false, centre: false, page: null, onWindow };
  frames.set(node, frame);
  const listen = () => attach(frame);
  node.addEventListener("load", listen);
  return () => {
    frames.delete(node);
    node.removeEventListener("load", listen);
  };
}
/** A frame out of sight keeps its page as it is, and takes the changes over when it is back (R1). */
export function showFrame(node: HTMLIFrameElement, shown: boolean) {
  const frame = frames.get(node)!;
  frame.shown = shown;
  sync(frame);
}

/** Opens the crop frame of a photo again, as a click on it does. */
export function showPhoto({ view, block, nth }: Picked) {
  for (const { id, node } of frames.values()) if (id === view) (node.contentWindow as Overlay).TTOverlay?.photo(block, nth);
}

const frameOf = (win: Window) => frames.get(win.frameElement as HTMLIFrameElement);
Object.assign(window, { TTPreview: {
  // The browser loads a frame again by itself when its element moves in the page, so the page is the one of this moment.
  html(win?: Window) {
    const frame = win && frameOf(win);
    if (frame) Object.assign(frame, { page, loading: true });
    return page?.html ?? "";
  },
  catalog: (built: Catalog) => page!.catalog!(built),
  editMode: () => !page || canvasOf(page.at).editing,
  select: (index: number | string | null) => selectBlock(index),
  photo: (win: Window, block: number, nth: number, count: number, rect: Rect) => openPhoto(frameOf(win)!.id, block, nth, count, rect),
  blocked: (href: string) => say(`Link rời trang bị chặn trong xem trước: ${href}`),
  ready(win: Overlay) {
    const frame = frameOf(win);
    if (!frame?.page) return;
    const key = `${frame.page.at} ${frame.id}`;
    frame.loading = false;
    if (!frame.centre) win.TTOverlay!.scrollTo(scrolls.get(key) ?? 0);
    win.TTOverlay!.select(state.block, { scroll: frame.centre });
    win.addEventListener("pagehide", () => scrolls.set(key, win.TruongThinhMotion.getLogicalScroll()));
    sync(frame);
  },
} });

/** Follows the open record. */
export function startPreview() {
  const gone = new AbortController();
  const { signal } = gone;
  session.events.addEventListener("open", () => rebuild(), { signal });
  session.events.addEventListener("change", () => rebuild(DELAY), { signal });
  state.addEventListener("block", dropPicked, { signal });
  state.addEventListener("block", () => frames.forEach(({ node, loading }) => loading || (node.contentWindow as Overlay | null)?.TTOverlay?.select(state.block, { scroll: true })), { signal });
  document.addEventListener("compositionstart", () => {
    composing = true;
    clearTimeout(timer);
  }, { signal });
  document.addEventListener("compositionend", () => {
    composing = false;
    rebuild(DELAY);
  }, { signal });
  rebuild();
  return () => {
    gone.abort();
    clearTimeout(timer);
  };
}
