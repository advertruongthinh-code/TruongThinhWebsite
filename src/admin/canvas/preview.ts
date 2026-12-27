// The page every viewport shows (cms-editor R3, cms-viewports R1, R2): one build of a record on screen per change, by the build's own pure
// modules (src/cms/preview-data.ts), then each frame takes over what changed or loads again. The shell /admin/preview.html and overlay.js
// ask for it through window.TTPreview.
import { useRef, useSyncExternalStore } from "react";
import { KINDS } from "../../../scripts/site/block-pages.mjs";
import { shapeErrors, type PageData, type RecordData, type RecordType } from "../../cms/contract.ts";
import { kindOf } from "../../cms/page-model.ts";
import type { Place } from "../../cms/place.ts";
import { previewContext, previewPath, renderCardPreview, renderPreview, renderStandardPreview, standardPageOf, unsafeFields, viewData, type Catalog } from "../../cms/preview-data.ts";
import { sessionOf } from "../app/open-records.ts";
import { store } from "../app/store.ts";
import { workIn } from "../dock/controller.ts";
import { h } from "../dom.js";
import { loadAdvertising, loadContext, loadFrame, loadHeadInline, loadHeroOrder, loadRepoFiles, loadStandardPage, validationContext } from "../site-context.js";
import { placeAt, select, state, type How } from "../state.js";
import { failureOf } from "./failure.ts";
import { changesOf, patch } from "./patch.ts";
import { closePhoto, knows, leavePicked, openPhoto, type Picked, type Shown } from "./photo.ts";
import { canvasOf, keyNow } from "./store.ts";

const DELAY = 300; // R2: a build this long after the last change
const RETRY = 5000; // and this long after what it needs did not load

interface Page { at: string; locale: string; html: string; path: string; doc: Document; catalog?: (built: Catalog) => Catalog }
interface Frame { at: string; tab: string; id: string; node: HTMLIFrameElement; shown: boolean; loading: boolean; page: Page | null; onWindow: (win: Window) => void }
type Overlay = Window & { TruongThinhMotion: { getLogicalScroll: () => number }; TTOverlay?: { scrollTo: (y: number) => void; select: (place: Place | null, options?: { scroll?: boolean }) => boolean; photo: (block: number | string, nth: number) => void } };

const frames = new Map<HTMLIFrameElement, Frame>();
const scrolls = new Map<string, number>(); // by record and viewport: a frame that comes back is where it was (R1)
const seen = new Map<string, Place | null>(); // the same way: the place it has gone to
let loads = 0;
let composing = false;

// ---------- What the panel shows around the frames ----------

/** `empty`: there is no page to show; undefined while the first one is being built. */
interface View { note: string; empty: boolean | undefined }
interface Preview { page: Page | null; turn: number; timer: ReturnType<typeof setTimeout> | undefined; view: View }
const previews = new Map<string, Preview>(); // by recordKey
const NEW: View = { note: "", empty: undefined };
const listeners = new Set<() => void>();
function say(preview: Preview, note: string, empty = preview.view.empty) {
  if (note === preview.view.note && empty === preview.view.empty) return;
  preview.view = { note, empty };
  listeners.forEach((listener) => listener());
}
/** `note`: a line over the canvas. `empty`: there is no page to show. A tab that goes on to another record keeps the page of the one before
    until the new one is there. */
export function usePreview(at: string) {
  const { note, empty } = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, () => previews.get(at)?.view ?? NEW);
  const was = useRef(true);
  was.current = empty ?? was.current;
  return { note, empty: was.current };
}

// ---------- Build ----------

/** The page of the record on staging, for a published one. */
export const pathOf = (type: string, data: unknown, locale: string): string => previewPath(type as RecordType, data as PageData, locale);

async function build(at: string) {
  const preview = previews.get(at)!;
  const mine = preview.turn += 1;
  const { record, data, mediaById } = sessionOf(at)!.state as { record: { type: RecordType; id: string }; data: RecordData; mediaById: Parameters<typeof viewData>[2] };
  const { type } = record;
  const { locale } = canvasOf(at);
  try {
    const [context, files, headInline] = await Promise.all([loadContext(), loadRepoFiles(), loadHeadInline()]);
    // The other records of the page come from people too: one with markup in a bare field stops the preview.
    const unsafe = unsafeFields(context);
    if (unsafe.length) throw new Error(`context ${unsafe[0]}`);
    const now = await viewData(type, data, mediaById);
    // A draft with a shape error or markup in a bare field is not rendered: the frames are same-origin, the old page stays.
    if (unsafeFields(now).length || (await shapeErrors(type, now, await validationContext(record, mediaById))).length) {
      if (mine === preview.turn) say(preview, `${preview.page ? "Xem trước giữ bản cũ" : "Chưa xem trước được"} vì bài có chỗ chưa hợp lệ. Xem panel Kiểm tra hiển thị.`, !preview.page);
      return;
    }
    const options = { locale, finish: { hasFile: (url: string) => files.has(url), mediaOrigin: "", headInline } };
    const standard = standardPageOf(type, now);
    const card = type === "advertising-card" ? renderCardPreview(now as any, await loadAdvertising(), context, options) : undefined;
    // The site shows its hero slides in a random order: here the open one is the only one.
    const alone = { ...context, shared: { ...context.shared, "hero-slide": [] } };
    const html = card === null ? null : card ? card.html : standard
      ? renderStandardPreview(type, await loadStandardPage(standard), now, type === "hero-slide" ? alone : context, { ...options, orderScript: await loadHeroOrder(), editor: true })
      : renderPreview(type, await loadFrame(KINDS[kindOf(type)].frame(now)), now as PageData, previewContext(context, context.shared.contact[0], type, now as PageData, { editor: true }), options);
    if (mine !== preview.turn) return;
    if (html === null) return say(preview, "Card chưa có ảnh nên chưa xem trước được.", true);
    // The site draws the first view of a card page before its scripts are there; that measures with the stylesheets, which a page written
    // into a frame does not wait for. Without the mark the page starts under its veil.
    preview.page = { at, locale, html: html.replace(" data-content-first", ""), path: pathOf(type, now, locale), doc: new DOMParser().parseFromString(html, "text/html"), catalog: card?.catalog };
    say(preview, "", false);
    frames.forEach(sync);
  } catch (error) {
    if (mine !== preview.turn) return;
    const { note, again } = failureOf(error);
    say(preview, note, !preview.page);
    if (again && !composing) preview.timer = setTimeout(build, RETRY, at);
  }
}
export function rebuild(at: string, delay = 0) {
  if (at === store.get().at) closePhoto(); // it is of the page before
  const preview = previews.get(at)!;
  clearTimeout(preview.timer);
  if (!composing) preview.timer = setTimeout(build, delay, at); // an input method that is still at a word: `compositionend` builds
}

// ---------- Frames ----------

let last: { from: Page; to: Page; changes: ReturnType<typeof changesOf> } | null = null; // the frames mostly go from the same page to the same page
function between(from: Page, to: Page) {
  if (last?.from !== from || last.to !== to) last = { from, to, changes: changesOf(from.doc, to.doc) };
  return last.changes;
}

const pageOf = ({ at }: Frame) => previews.get(at)?.page ?? null;
const keyOf = ({ at, id }: Frame) => `${at} ${id}`;
/** Marks what is selected, and goes there once: not again for a new build, nor where it was pressed (R11). True: it went. */
function show(frame: Frame, by?: unknown) {
  const { TTOverlay } = frame.node.contentWindow as Overlay;
  if (!TTOverlay || !frame.shown || frame.loading) return false;
  const place = placeAt(frame.at);
  const scroll = seen.get(keyOf(frame)) !== place && frame.node.contentWindow !== by;
  seen.set(keyOf(frame), place);
  return TTOverlay.select(place, { scroll });
}
function sync(frame: Frame) {
  const page = pageOf(frame);
  if (!page || !frame.shown || frame.page === page) return; // a record that just opened has no page yet
  const same = frame.page?.at === page.at && frame.page.locale === page.locale;
  if (same && frame.loading) return; // `ready` comes back here
  const changes = same ? between(frame.page!, page) : null;
  if (!changes || !patch(frame.node.contentDocument!, changes)) return load(frame, page);
  frame.page = page;
  show(frame);
}
function load(frame: Frame, page: Page) {
  // A new language puts the selected block back in the middle (R3).
  if (frame.page?.at === page.at && frame.page.locale !== page.locale) seen.delete(keyOf(frame));
  frame.loading = true;
  frame.node.src = `/admin/preview.html?path=${encodeURIComponent(page.path)}&n=${++loads}`;
}
function attach(frame: Frame) {
  const doc = frame.node.contentDocument;
  if (!doc?.body || !frame.loading) return;
  frame.onWindow(frame.node.contentWindow!);
  frame.node.contentWindow!.addEventListener("pointerdown", () => workIn(frame.node), true); // before the page hears it
  doc.head.append(h("link", { rel: "stylesheet", href: "/admin/overlay.css" }));
  doc.body.append(h("script", { src: "/admin/overlay.js" }));
}

/** Gives a viewport's iframe its page from here on. `tab`: the canvas (store.ts) or the panel it is in. `onWindow` gets the window of every page it loads. */
export function mountFrame({ node, ...of }: Pick<Frame, "at" | "tab" | "id" | "node" | "onWindow">) {
  const frame: Frame = { ...of, node, shown: false, loading: false, page: null };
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
  show(frame);
}

/** Opens the crop frame of a photo again, as a click on it does. */
export function showPhoto({ view, block, nth }: Picked) {
  const all = [...frames.values()].filter(({ at, id }) => at === store.get().at && id === view);
  const frame = all.find(({ tab }) => tab === keyNow()) ?? all.at(0); // or it is in a panel of its own
  (frame?.node.contentWindow as Overlay | undefined)?.TTOverlay?.photo(block, nth);
}

/** "Làm mới" (cms-layout R10): the pages of a tab load again. */
export function reloadFrames(at: string, tab: string) {
  if (!previews.get(at)?.page) return rebuild(at);
  for (const frame of frames.values()) if (frame.tab === tab) sync(Object.assign(frame, { page: null }));
}
/** The record that the page in a frame is of. */
export const recordAt = (win: Window) => frameOf(win)!.at;
const frameOf = (win: Window) => frames.get(win.frameElement as HTMLIFrameElement);
Object.assign(window, { TTPreview: {
  // The browser loads a frame again by itself when its element moves in the page, so the page is the one of this moment.
  html(win?: Window) {
    const frame = win && frameOf(win);
    const page = frame ? pageOf(frame) : null;
    if (frame) Object.assign(frame, { page, loading: true });
    return page?.html ?? "";
  },
  catalog: (built: Catalog, win: Window) => frameOf(win)!.page!.catalog!(built),
  editMode: (win: Window) => canvasOf(frameOf(win)!.at).editing,
  /** `photo`: the one under the pointer, as `photo` below takes it. */
  select(win: Window, block: number | string | null, ...photo: [] | [nth: number, count: number, rect: Shown]) {
    const { at, id } = frameOf(win)!;
    const [nth, count] = photo;
    select(block === null ? null : { block, ...(nth !== undefined && knows(sessionOf(at)!.state.data as PageData, block, nth, count!) && { nth }) }, { by: win });
    if (block !== null && photo.length) openPhoto(id, block, ...photo);
  },
  photo: (win: Window, block: number | string, nth: number, count: number, rect: Shown) => openPhoto(frameOf(win)!.id, block, nth, count, rect),
  blocked: (href: string, win: Window) => say(previews.get(frameOf(win)!.at)!, `Link rời trang bị chặn trong xem trước: ${href}`),
  ready(win: Overlay) {
    const frame = frameOf(win);
    if (!frame?.page) return;
    const key = keyOf(frame);
    frame.loading = false;
    if (!show(frame)) win.TTOverlay!.scrollTo(scrolls.get(key) ?? 0);
    win.addEventListener("pagehide", () => scrolls.set(key, win.TruongThinhMotion.getLogicalScroll()));
    sync(frame);
  },
} });

/** Follows a record while its tab has it. */
export function startPreview(at: string) {
  const { events } = sessionOf(at)!;
  const preview: Preview = { page: null, turn: 0, timer: undefined, view: NEW };
  previews.set(at, preview);
  const gone = new AbortController();
  const { signal } = gone;
  events.addEventListener("open", () => rebuild(at), { signal });
  events.addEventListener("change", () => rebuild(at, DELAY), { signal });
  document.addEventListener("compositionstart", () => clearTimeout(preview.timer), { signal });
  document.addEventListener("compositionend", () => rebuild(at, DELAY), { signal });
  rebuild(at);
  return () => {
    gone.abort();
    clearTimeout(preview.timer);
    preview.turn += 1; // a build that is under way ends here
    previews.delete(at);
  };
}
document.addEventListener("compositionstart", () => { composing = true; }, true);
document.addEventListener("compositionend", () => { composing = false; }, true);
state.addEventListener("place", (event) => {
  const { by } = (event as CustomEvent<How>).detail;
  leavePicked(state.place, by);
  frames.forEach((frame) => frame.at === store.get().at && show(frame, by));
});
