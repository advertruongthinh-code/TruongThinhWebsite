// What the Thuộc tính and Kiểm tra hiển thị panels show (cms-editor R4): the record in hand, what is selected in it, and what is missing or wrong.
// Every edit goes through the draft session (undo, draft in storage); the panels only read this copy of it.
import { isNamed, NounOf } from "../../../cms/nouns.ts";
import { useSyncExternalStore } from "react";
import { fullErrors, shapeErrors, type PageData, type RecordDataMap, type RecordError, type RecordType } from "../../../cms/contract.ts";
import { blockInput, explain } from "../../../cms/errors-vi.ts";
import type { Loose } from "../../../cms/media-ref.ts";
import { expandLayout, LAYOUTS } from "../../../cms/layouts.ts";
import { mediaPlaces } from "../../../cms/media-ref.ts";
import { kindOf, listedAt, relayout, type PageMedia } from "../../../cms/page-model.ts";
import { placeOf, type Place } from "../../../cms/place.ts";
import { viewData } from "../../../cms/preview-data.ts";
import type { Session } from "../../app/store.ts";
import { session as draftSession } from "../../drafts.js";
import { validationContext } from "../../site-context.js";
import { select, state, type How } from "../../state.js";

export const session: Session = draftSession;
export type Problem = ReturnType<typeof explain> & Pick<RecordError, "level"> & { input?: string | null };

// The session edits its data in place, so React sees a change as a new `view`, never by comparing data.
const copy = () => {
  const { record, data, saved, media, mediaById } = session.state;
  return { record, data, saved, media, mediaById, place: state.place };
};
let view = { ...copy(), how: {} as How, swap: null as { block: number | string; nth: number } | null, problems: [] as Problem[] };
export type View = typeof view;
export type Page = View & { record: NonNullable<View["record"]>; data: PageData; media: PageMedia[] };

let count = (_problems: number) => {};
const listeners = new Set<() => void>();
export function setView(patch: Partial<Pick<View, "how" | "swap" | "problems">> = {}) {
  view = { ...view, ...copy(), ...patch };
  if (patch.problems) count(patch.problems.length);
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** What a photo is asked for now; what comes in later than another answer has no place to go. */
export const swapNow = () => view.swap;
export const useView = () => useSyncExternalStore(subscribe, () => view);
export const isPage = (value: View): value is Page => value.record !== null && ["news", "project"].includes(value.record.type);
export type Open<T extends RecordType> = Omit<View, "data"> & { record: NonNullable<View["record"]>; data: RecordDataMap[T] };
export type Card = Open<"advertising-card">;
// Types the browser checks, with what the panels call them; the others wait for their inputs.
export const nounOf = ({ record }: View): string | undefined => (record && isNamed(record.type) ? NounOf(record.type) : undefined);

type Path = (string | number)[];
export const valueAt = (data: PageData, path: Path) => (path.reduce<unknown>((node, key) => (node as Loose | undefined)?.[key], data) ?? "") as string;
export const edit = (path: Path, value: string | boolean, of: Pick<typeof session, "mutate"> = session) => of.mutate((draft) => {
  const parent = path.slice(0, -1).reduce<Loose>((node, key) => (node[key] ??= {}) as Loose, draft.data as unknown as Loose);
  parent[path.at(-1)!] = value;
}, { group: path.join(".") });

/** Whether the layout of the page has a place for a quote (R4). */
export const takesQuote = ({ data, media }: Page) => Boolean(LAYOUTS[data.layout]?.chain.some(({ optional }) => optional)) && !expandLayout(data.layout, media.length).error;
export const setQuote = (on: boolean) => session.mutate((draft) => {
  const blocks = (draft.data.blocks ?? []).filter(({ type }) => type !== "quote");
  const page = { ...draft.data, blocks: on ? [...blocks, { id: "quote-1", type: "quote", text: { vi: "", en: "" } }] : blocks };
  const result = relayout(kindOf(draft.record.type), page, draft.data.layout, draft.media!);
  if (!result.error) draft.data.blocks = result.blocks;
});

// The input a problem belongs to, as its data-field: the English half of a text is "<field>.en".
export const inputOf = ({ field, chip, input }: Problem) => input ?? (chip?.startsWith("EN") && ["title", "description", "seoTitle"].includes(field!) ? `${field}.en` : field);

/** The input of a place, as its data-field: of a photo its row in Media của bài, or the kept point of a photo that fills the screen. */
export function fieldAt({ data, media }: Pick<View, "data" | "media">, place: Place | null): string | undefined {
  const { block, nth, field } = place ?? {};
  if (field !== undefined) return field;
  if (typeof block !== "number") return block === "mediaItems" && nth !== undefined ? `${block}.${nth}` : block;
  if (nth !== undefined && (data as PageData).blocks?.[block]?.type === "hero-project") return `blocks.${block}.image`;
  const row = nth === undefined ? -1 : listedAt({ data: data as PageData, media }, block, nth);
  return row < 0 ? `blocks.${block}` : `media.${row}`;
}
/** The place on the page of a row in its list of media; only the input of one that the layout has not taken. */
export function placeOfRow({ record, data, media }: Pick<View, "record" | "data" | "media">, row: number): Place {
  return mediaPlaces(record!.type, data).map(({ place }) => place).find(({ block, nth }) => typeof block === "number" && listedAt({ data: data as PageData, media }, block, nth!) === row) ?? { field: `media.${row}` };
}
/** The row of a place in the list of media of a page; -1 without one. */
export function rowOf({ data, media }: Pick<View, "data" | "media">, place: Place | null): number {
  const [, row] = /^media\.(\d+)$/.exec(place?.field ?? "") ?? [];
  if (row !== undefined) return Number(row);
  return typeof place?.block === "number" && place.nth !== undefined ? listedAt({ data: data as PageData, media }, place.block, place.nth) : -1;
}
/** An input took the focus: the pages show its place. */
export function lookAt(field: string) {
  const [, row] = /^media\.(\d+)$/.exec(field) ?? [];
  const [, screen] = /^blocks\.(\d+)\.image$/.exec(field) ?? []; // the kept point is of the photo in hand, not of the words on it
  const place = row !== undefined ? placeOfRow(view, Number(row)) : screen !== undefined ? { block: Number(screen), nth: 0 } : placeOf(view.record!.type, field);
  if (place.block !== undefined) select({ ...place, field }, { by: "props" });
}

// shapeErrors and fullErrors in the browser after each change (R4); server answers (400) go through showErrors.
let validating = 0;
async function validate() {
  const mine = ++validating;
  if (!nounOf(view)) return;
  const { record, data, mediaById } = view as Page;
  try {
    const page = await viewData(record.type, data, mediaById);
    const ctx = await validationContext(record, mediaById);
    const errors = [...await shapeErrors(record.type, page, ctx), ...await fullErrors(record.type, page, ctx)];
    if (mine === validating) showErrors(errors);
  } catch {
    /* the context is not reachable: the list keeps what it had */
  }
}
function showErrors(errors: unknown[]) {
  const problems = (errors as RecordError[]).map((error) => ({ ...explain(error), level: error.level, input: blockInput(error.message) }));
  setView({ problems: [...new Map(problems.map((problem) => [JSON.stringify(problem), problem])).values()] });
}

// onCount(n) names the Kiểm tra hiển thị tab; reveal(id) opens a panel ("props" or "checks").
export function startPageProps({ onCount, reveal }: { onCount: (count: number) => void; reveal: (id: string) => void }) {
  count = onCount;
  session.events.addEventListener("open", () => {
    // A save opens the record again, then puts back what was typed meanwhile. Two microtasks later both are in: the focused field never
    // shows the older text, so its caret stays.
    queueMicrotask(() => queueMicrotask(() => {
      setView({ problems: [] });
      validate();
    }));
  });
  session.events.addEventListener("change", () => {
    setView();
    validate();
  });
  state.addEventListener("place", (event) => {
    const { detail: how } = event as CustomEvent<How>;
    if (how.by !== "props") setView({ how, swap: null });
    else setView({ how, ...(view.swap?.block !== state.place!.block && { swap: null }) });
  });
  return {
    showErrors,
    /** The server refused a link (409): its input says so until the next edit is checked. */
    linkTaken(text: string, field?: string) {
      if (field) setView({ problems: [...view.problems, { text, block: null, field, chip: null, level: "shape" }] });
      if (field) select({ field });
      reveal("props");
    },
    /** Asks for the media that takes the place of a photo of the page. */
    swap({ block, nth }: { block: number | string; nth: number }) {
      setView({ swap: { block, nth } });
      reveal("props");
    },
    show: reveal,
  };
}
