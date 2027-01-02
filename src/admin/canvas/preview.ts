// The page every viewport shows (cms-editor R3, cms-viewports R1, R2): one build of a record on screen per change, by the build's own pure
// modules (src/cms/preview-data.ts), then each frame takes over what changed or loads again. The shell /admin/preview.html and overlay.js
// ask for it through window.TTPreview.
import { useRef, useSyncExternalStore } from "react";
import { KINDS } from "../../../scripts/site/block-pages.mjs";
import { shapeErrors, type PageData, type RecordData, type RecordType } from "../../cms/contract.ts";
import { kindOf } from "../../cms/page-model.ts";
import type { Place } from "../../cms/place.ts";
import { textName } from "../../cms/errors-vi.ts";
import { slotName } from "../../cms/site-model.ts";
import { MISMATCH, evenSides, textsOf } from "../../cms/texts.ts";
import { previewContext, previewPath, renderCardPreview, renderPreview, renderStandardPreview, standardPageOf, unsafeFields, viewData, withParts, type Catalog } from "../../cms/preview-data.ts";
import { everyRecord, keyOf, recordsOf, sessionOf } from "../app/open-records.ts";
import { idOf, isPart, pageOf, typeOf } from "../app/page-parts.ts";
import { openRecord } from "../app/record.ts";
import { store, type Session } from "../app/store.ts";
import { workIn } from "../dock/controller.ts";
import { pages } from "../dock/popout.ts";
import { h } from "../dom.js";
import { loadAdvertising, loadContext, loadFrame, loadHeadInline, loadHeroOrder, loadRepoFiles, loadStandardPage, validationContext } from "../site-context.js";
import { edit, setView, swapNow } from "../panels/props/page.ts";
import { isHeld, lookKey, setTyping, type Typing } from "../panels/props/words.ts";
import { placeAt, select, state, type How } from "../state.js";
import { failureOf } from "./failure.ts";
import { changesOf, patch, patchCard, photoInView, type ShownCard } from "./patch.ts";
import { closePhoto, knows, leavePicked, openPhoto, type Picked, type Shown } from "./photo.ts";
import { canvasOf, keyNow } from "./store.ts";

const DELAY = 300; // R2: a build this long after the last change
const RETRY = 5000; // and this long after what it needs did not load

interface Page { at: string; locale: string; html: string; path: string; doc: Document; card?: ShownCard; catalog?: (built: Catalog) => Catalog }
interface Frame { at: string; tab: string; id: string; node: HTMLIFrameElement; shown: boolean; loading: boolean; pressed: number; page: Page | null; card?: ShownCard; asked?: () => void; onWindow: (win: Window) => void }
type Overlay = Window & { TruongThinhMotion: { getLogicalScroll: () => number }; TTOverlay?: { scrollTo: (y: number) => void; select: (place: Place | null, options?: { scroll?: boolean }) => boolean; stopTyping: () => void; settle: () => void; refuse: () => void; photo: (block: number | string, nth: number) => void; topOf: (place: Place) => number | null } };

const frames = new Map<HTMLIFrameElement, Frame>();
const scrolls = new Map<string, number>(); // by record and viewport: a frame that comes back is where it was (R1)
const goes = new Map<string, Frame | null>(); // by record: the one viewport that has yet to go to the selected place; null: not chosen yet, as none is there
const asked = new Map<string, Place | null>(); // by record: the place that was asked for last; the work that comes back to a record finds its pages where they were
let typed: Frame | null = null; // the one a text is being typed in (cms-editor R5): it takes no build until that ends
let typedText: Pick<Typing, "name" | "kind"> | null = null;
function leaveTyped() {
  typed = typedText = null;
  setTyping(null);
}
let loads = 0;
let presses = 0;
let composing = false;

// ---------- What the panel shows around the frames ----------

/** `empty`: there is no page to show; undefined while the first one is being built. */
interface View { note: string; empty: boolean | undefined }
interface Preview { page: Page | null; turn: number; timer: ReturnType<typeof setTimeout> | undefined; view: View }
const previews = new Map<string, Preview>(); // by recordKey
const NEW: View = { note: "", empty: undefined };
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
function say(preview: Preview, note: string, empty = preview.view.empty) {
  if (note === preview.view.note && empty === preview.view.empty) return;
  preview.view = { note, empty };
  listeners.forEach((listener) => listener());
}
/** `note`: a line over the canvas. `empty`: there is no page to show. A tab that goes on to another record keeps the page of the one before
    until the new one is there. */
export function usePreview(at: string) {
  const { note, empty } = useSyncExternalStore(listen, () => previews.get(at)?.view ?? NEW);
  const was = useRef(true);
  was.current = empty ?? was.current;
  return { note, empty: was.current };
}

// ---------- Build ----------

type Loaded = { record: { type: RecordType; id: string }; data: RecordData; mediaById: Parameters<typeof viewData>[2] };
/** A record as the page would show it. null: a shape error or markup in a bare field, which is not rendered, as the frames are same-origin. */
async function viewOf(at: string, locale: string) {
  const { record, data, mediaById } = sessionOf(at)!.state as Loaded;
  const now = await viewData(record.type, data, mediaById);
  if (unsafeFields(now).length || (await shapeErrors(record.type, now, await validationContext(record, mediaById))).some(({ code }) => !MISMATCH.has(code))) return null;
  evenSides(record.type, now, locale);
  return { type: record.type, data: now };
}

/** The page of the record on staging, for a published one. */
export const pathOf = (type: string, data: unknown, locale: string): string => previewPath(type as RecordType, data as PageData, locale);

async function build(at: string) {
  const preview = previews.get(at)!;
  const mine = preview.turn += 1;
  const { locale } = canvasOf(at);
  try {
    const [context, files, headInline] = await Promise.all([loadContext(), loadRepoFiles(), loadHeadInline()]);
    // The other records of the page come from people too: one with markup in a bare field stops the preview.
    const unsafe = unsafeFields(context);
    if (unsafe.length) throw new Error(`context ${unsafe[0]}`);
    const views = await Promise.all([at, ...recordsOf(at).flatMap(([key]) => (key === at ? [] : [key]))].map((key) => viewOf(key, locale)));
    if (mine !== preview.turn) return;
    if (views.includes(null)) { // the old page stays
      frames.forEach((frame) => frame.at === at && (frame.node.contentWindow as Overlay).TTOverlay?.refuse());
      return say(preview, `${preview.page ? "Xem trước giữ bản cũ" : "Chưa xem trước được"} vì có chỗ chưa hợp lệ. Xem panel Chỗ cần sửa.`, !preview.page);
    }
    const [{ type, data: now }, ...parts] = views as NonNullable<(typeof views)[number]>[];
    const options = { locale, finish: { hasFile: (url: string) => files.has(url), mediaOrigin: "", headInline } };
    const standard = standardPageOf(type, now);
    const card = type === "advertising-card" ? renderCardPreview(now as any, await loadAdvertising(), context, { ...options, editor: true }) : undefined;
    const html = card === null ? null : card ? card.html : standard
      ? renderStandardPreview(type, await loadStandardPage(standard), now, withParts(context, parts), { ...options, orderScript: await loadHeroOrder(), editor: true })
      : renderPreview(type, await loadFrame(KINDS[kindOf(type)].frame(now)), now as PageData, previewContext(context, context.shared.contact[0], type, now as PageData, { editor: true }), options);
    if (mine !== preview.turn) return;
    if (html === null) return say(preview, "Card chưa có ảnh nên chưa xem trước được.", true);
    // The site draws the first view of a card page before its scripts are there; that measures with the stylesheets, which a page written
    // into a frame does not wait for. Without the mark the page starts under its veil.
    preview.page = { at, locale, html: html.replace(" data-content-first", ""), path: pathOf(type, now, locale), doc: new DOMParser().parseFromString(html, "text/html"), card: card?.card as ShownCard | undefined, catalog: card?.catalog };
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
  if (at === store.get().page) closePhoto(); // it is of the page before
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

const builtOf = ({ at }: Frame) => previews.get(at)?.page ?? null;
const scrollKey = ({ at, id }: Frame) => `${at} ${id}`;
/** The one that was pressed or picked last, else the first. */
const latest = (list: Frame[]) => list.reduce<Frame | undefined>((best, frame) => (best && best.pressed >= frame.pressed ? best : frame), undefined);
/** Marks what is selected. Each viewport keeps its own scroll: only the selected one goes there, once (cms-editor R11). True: it went. */
function show(frame: Frame) {
  const { TTOverlay } = frame.node.contentWindow as Overlay;
  if (!TTOverlay || !frame.shown || !frame.page || frame.loading) return false; // without a page of its own it still has that of the record before
  if (goes.get(frame.at) === null) goes.set(frame.at, latest([...frames.values()].filter(({ at, shown }) => at === frame.at && shown))!);
  const scroll = goes.get(frame.at) === frame;
  if (scroll) goes.delete(frame.at);
  return TTOverlay.select(placeOn(frame.at), { scroll });
}
/** The pages of a record are to work in again, after a look as a visitor: what is selected is there, and the menu is open (overlay.js:openMenu). */
export const showPages = (at: string) => frames.forEach((frame) => frame.at === at && show(frame));
/** Looking as a visitor starts clean: what was not taken over yet, as a crop, is dropped, and nothing of the page is marked. */
export function lookOn(at: string) {
  if (at === store.get().page) closePhoto();
  if (swapNow()) setView({ swap: null });
  for (const frame of frames.values()) {
    if (frame.at !== at || frame.loading) continue;
    const { TTOverlay } = frame.node.contentWindow as Overlay;
    TTOverlay?.stopTyping();
    TTOverlay?.select(null);
  }
}
/** What is selected on a page: a place of another record that the page holds has the recordKey before its name, as on the page (preview-data.ts). */
function placeOn(page: string) {
  const at = pageOf(store.get().at) === page ? store.get().at : page;
  const place = placeAt(at);
  return place && placeOf(at, place);
}
export const placeOf = (at: string, place: Place): Place => (isPart(at) ? { ...place, block: `${at} ${place.block}` } : place);
function sync(frame: Frame) {
  const page = builtOf(frame);
  if (!page || !frame.shown || frame.page === page || frame === typed) return; // a record that just opened has no page yet
  const same = frame.page?.at === page.at && frame.page.locale === page.locale;
  if (same && frame.loading) return; // `ready` comes back here
  const changes = same ? between(frame.page!, page) : null;
  (frame.node.contentWindow as Overlay).TTOverlay?.settle();
  const doc = frame.node.contentDocument!;
  if (!changes || !(page.card ? patchCard(doc, changes, page.locale, page.card, frame.card) : patch(doc, changes))) return load(frame, page);
  frame.page = page;
  show(frame);
}
function load(frame: Frame, page: Page) {
  // A new language puts the selected block back in the middle (R3).
  if (frame.page?.at === page.at && frame.page.locale !== page.locale) goes.set(frame.at, null);
  Object.assign(frame, { loading: true, card: undefined });
  const url = `/admin/preview.html?n=${++loads}`;
  // Not `src` again: each one would be a step of the browser's history, and Back would open the CMS inside the viewport.
  if (frame.node.hasAttribute("src")) frame.node.contentWindow!.location.replace(url);
  else frame.node.src = url;
  tell(); // its document is about to go
}
function attach(frame: Frame) {
  const doc = frame.node.contentDocument;
  if (!doc?.body) return;
  if (!frame.loading) return frame.page ? load(frame, frame.page) : undefined; // the page went to another one by itself
  if (frame === typed) leaveTyped(); // the browser loaded it again
  frame.onWindow(frame.node.contentWindow!);
  frame.node.contentWindow!.addEventListener("pointerdown", () => {
    workIn(frame.node);
    press(frame);
  }, true); // before the page hears it
  for (const type of ["compositionstart", "compositionend"]) doc.addEventListener(type, () => document.dispatchEvent(new Event(type)));
  doc.head.append(h("link", { rel: "stylesheet", href: "/admin/overlay.css" }));
  doc.body.append(h("script", { src: "/admin/overlay.js" }));
}

/** Gives a viewport's iframe its page from here on. `tab`: the canvas (store.ts) or the panel it is in. `onWindow` gets the window of every page it loads. */
export function mountFrame({ node, ...of }: Pick<Frame, "at" | "tab" | "id" | "node" | "onWindow">) {
  const frame: Frame = { ...of, node, shown: false, loading: false, pressed: 0, page: null };
  frames.set(node, frame);
  const loaded = () => attach(frame);
  node.addEventListener("load", loaded);
  return () => {
    if (frame === typed) leaveTyped();
    frames.delete(node);
    node.removeEventListener("load", loaded);
    tell();
  };
}
/** A frame out of sight keeps its page as it is, and takes the changes over when it is back (R1). */
export function showFrame(node: HTMLIFrameElement, shown: boolean) {
  const frame = frames.get(node)!;
  if (!shown && frame === typed) (node.contentWindow as Overlay).TTOverlay!.stopTyping();
  frame.shown = shown;
  sync(frame);
  show(frame);
  tell();
}

const tell = () => listeners.forEach((listener) => listener());
function press(frame: Frame) {
  frame.pressed = ++presses;
  tell();
}
/** A press on the label of a viewport, or a key that picks it, is about its page too. */
export const pressView = (tab: string, id: string) => frames.forEach((frame) => frame.tab === tab && frame.id === id && press(frame));
/** The frame that the map of the page beside canvas `tab` is about: of those in sight there or in a panel of their own the one that was
    pressed last, else the first. Only a page with its overlay: a page whose own window was just closed has no window, and one that the
    browser loaded again by itself is the plain page of the site. */
const mapped = (at: string, tab: string) => latest([...frames.values()].filter((frame) => frame.at === at && (frame.tab === tab || frame.tab.startsWith("viewport:")) && frame.shown && !frame.loading && frame.page?.at === at && (frame.node.contentDocument?.defaultView as Overlay | null | undefined)?.TTOverlay));
/** Its document: another one when the page loads again. */
export const useMapped = (at: string, tab: string) => useSyncExternalStore(listen, () => mapped(at, tab)?.node.contentDocument ?? null);
/** The viewport it is in. */
export const useMappedView = (at: string, tab: string) => useSyncExternalStore(listen, () => mapped(at, tab)?.id);
export const scrollPage = (doc: Document, y: number) => (doc.defaultView as unknown as Overlay).TTOverlay!.scrollTo(y);
/** Where on that page a place is; null also on one that the browser is loading again. */
export const topOnPage = (doc: Document, place: Place) => (doc.defaultView as unknown as Overlay | null)?.TTOverlay?.topOf(place) ?? null;

/** Opens the crop frame of a photo again, as a click on it does. A page that is loading, as after another photo came in, does it once it is
 * there, unless the user went on meanwhile. */
export function showPhoto({ view, block, nth }: Picked) {
  const all = [...frames.values()].filter(({ at, id }) => at === store.get().page && id === view);
  const frame = all.find(({ tab }) => tab === keyNow()) ?? all.at(0); // or it is in a panel of its own
  if (!frame) return;
  const from = document.activeElement;
  const open = () => (frame.node.contentWindow as Overlay).TTOverlay?.photo(block, nth);
  if (frame.loading) frame.asked = () => frame.at === store.get().page && document.activeElement === from && open();
  else open();
}

/** Whether the page already draws a text in the heaviest weight of the site: bold would not show on it. */
export function boldOnPage(name: string) {
  const node = [...frames.values()].filter(({ at, page }) => page && at === store.get().page).map(({ node: { contentDocument } }) => contentDocument?.querySelector(`[data-text="${CSS.escape(name)}"], [data-slot="${CSS.escape(name)}"]`)).find(Boolean);
  return Boolean(node) && Number(node!.ownerDocument.defaultView!.getComputedStyle(node!).fontWeight) >= 600;
}
/** "Làm mới" (cms-layout R10): the pages of a tab load again. */
export function reloadFrames(at: string, tab: string) {
  if (!previews.get(at)?.page) return rebuild(at);
  for (const frame of frames.values()) if (frame.tab === tab) sync(Object.assign(frame, { page: null }));
}
/** The page in a frame, by its recordKey. */
export const recordAt = (win: Window) => frameOf(win)!.at;
const frameOf = (win: Window) => frames.get(win.frameElement as HTMLIFrameElement);
Object.assign(window, { TTPreview: {
  // The browser loads a frame again by itself when its element moves in the page, so the page is the one of this moment.
  html(win?: Window) {
    const frame = win && frameOf(win);
    const page = frame ? builtOf(frame) : null;
    if (frame) Object.assign(frame, { page, loading: true });
    return page?.html ?? "";
  },
  path: (win: Window) => frameOf(win)?.page?.path ?? "/",
  catalog(built: Catalog, win: Window) {
    const frame = frameOf(win)!;
    const { card, catalog } = frame.page!;
    const own = catalog!(built);
    frame.card = own.cards.find(({ id }) => id === card!.id) as unknown as ShownCard; // the scripts keep this object
    return own;
  },
  editMode: (win: Window) => canvasOf(frameOf(win)!.at).editing,
  /** `text`: the name of the one under the pointer, `photo`: the photo, as `photo` below takes it. */
  select(win: Window, block: number | string | null, text?: string, ...photo: [] | [nth: number, count: number, rect: Shown]) {
    const { at, id } = frameOf(win)!;
    const [nth, count] = photo;
    const [, part, name] = (typeof block === "string" && /^(\S+:\S+) (.+)$/.exec(block)) || [];
    if (part) return void openRecord(typeOf(part), idOf(part), { block: name }, { by: win });
    if (store.get().at !== at) void openRecord(typeOf(at), idOf(at), null, { by: win }); // from a photo of the page back to its own words
    select(block === null ? null : { block, ...(text && { field: canvasOf(at).locale === "en" ? `${text}.en` : text }), ...(nth !== undefined && knows(sessionOf(at)!.state.data as PageData, block, nth, count!) && { nth }) }, { by: win });
    if (block !== null && photo.length) openPhoto(id, block, ...photo);
  },
  photo: (win: Window, block: number | string, nth: number, count: number, rect: Shown) => openPhoto(frameOf(win)!.id, block, nth, count, rect),
  /** The words of a text of the page as they are stored, in the language on show, for typing them there; none for a text of another record. */
  text(win: Window, name: string) {
    const frame = frameOf(win)!;
    const { record, data } = sessionOf(frame.at)!.state;
    const found = textsOf(record!.type, data!).find((text) => text.name === name);
    // A photo of a card may have words of its own: the page shows those.
    const id = frame.card && photoInView(win.document);
    const own = id && (name === "title" ? frame.card!.mediaItems.find((item) => item.id === id)?.titleVi : frame.card!.mediaDescriptions?.[id]);
    if (!found || own) return null;
    typed = frame;
    typedText = { name, kind: found.kind };
    return { value: found.text[canvasOf(frame.at).locale as "vi" | "en"] ?? "", lines: found.lines, label: record!.type === "page-copy" ? slotName(name) : name === "title" ? "Tên" : name === "description" ? "Mô tả" : textName(name.split(".").slice(2)) };
  },
  typing(win: Window, box: HTMLElement) {
    const { at, id } = frameOf(win)!;
    setTyping({ at, view: id, ...typedText!, box });
  },
  lookKey: (event: KeyboardEvent, box: HTMLElement) => lookKey(event, box, typedText!.kind),
  type: (win: Window, name: string, words: string) => {
    const { at } = frameOf(win)!;
    const { record, data } = sessionOf(at)!.state;
    edit(textsOf(record!.type, data!).find((text) => text.name === name)!.path[canvasOf(at).locale as "vi" | "en"], words, sessionOf(at));
  },
  typed(win: Window, changed: boolean) {
    const frame = frameOf(win);
    leaveTyped();
    if (!frame) return;
    sessionOf(frame.at)?.endStep();
    if (changed) rebuild(frame.at);
    else sync(frame);
  },
  inUse: () => !isHeld() && pages().some((page) => page.hasFocus()),
  blocked: (href: string, win: Window) => say(previews.get(frameOf(win)!.at)!, `Link rời trang bị chặn trong xem trước: ${href}`),
  ready(win: Overlay) {
    const frame = frameOf(win);
    if (!frame?.page) return;
    const key = scrollKey(frame);
    frame.loading = false;
    if (!show(frame)) win.TTOverlay!.scrollTo(scrolls.get(key) ?? 0);
    win.addEventListener("pagehide", () => scrolls.set(key, win.TruongThinhMotion?.getLogicalScroll() ?? 0));
    sync(frame);
    tell();
    if (frame.loading) return; // a newer page: that one answers
    frame.asked?.();
    frame.asked = undefined;
  },
} });

/** Follows a record while its tab has it. */
export function startPreview(at: string) {
  const preview: Preview = { page: null, turn: 0, timer: undefined, view: NEW };
  previews.set(at, preview);
  const gone = new AbortController();
  const { signal } = gone;
  for (const [name, delay] of [["open", 0], ["change", DELAY]] as const) {
    everyRecord.addEventListener(name, (event) => { if (pageOf(keyOf((event as CustomEvent<Session>).detail)) === at) rebuild(at, delay); }, { signal });
  }
  for (const name of ["trashed", "shared", "taxonomy"]) state.addEventListener(name, () => rebuild(at), { signal }); // a photo or a logo of the page went, came back or moved; or a name that its links show changed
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
  const { page: at } = store.get();
  leavePicked(state.place, by);
  if (typeof by === "object") goes.delete(at); // it was pressed on a page: that one stays too
  else if (asked.get(at) !== state.place) goes.set(at, null);
  asked.set(at, state.place);
  frames.forEach((frame) => frame.at === at && show(frame));
});
