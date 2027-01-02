// The canvas of one record, as data (cms-viewports R1, R3, R4, R6, R7, R9): its viewports, the selection, the camera. Every command returns
// the next canvas and changes nothing in the one it got.
import { MAX_VIEWPORTS, PROFILES, SIDE, type Profile } from "../../cms/viewport-profiles.ts";
import type { Size } from "../dock/rules.ts";
import { arrange, fit, middle, VIEW_GAP, ZOOM_MAX, ZOOM_MIN, type Point, type Rect } from "./geometry.ts";

/** `width` and `height` are the ones shown, so already swapped when `rotated`. `profile` is the id of one that may be gone. */
export type Viewport = Rect & { id: string; profile: string; rotated: boolean };
export type Tool = "frame" | "lasso" | "hand";
/** screen = canvas * zoom + pan */
export interface Camera { zoom: number; pan: Point }
export interface Canvas {
  views: Viewport[];
  /** The ids of those in a panel of their own (R7): the canvas keeps their place. */
  apart: string[];
  /** The one picked last at the end: that one is the main viewport. */
  picked: string[];
  /** null: all viewports in sight, whatever the size of the panel. */
  camera: Camera | null;
  tool: Tool;
  // For the whole record, never saved (R7).
  locale: "vi" | "en";
  editing: boolean;
}

/** The profiles of the CMS now: the owner's list, or the one it starts with (R8). */
export let profiles = PROFILES;
export const setProfiles = (list: readonly Profile[]) => { profiles = list; };

export const profileOf = (view: Viewport): Profile | undefined => profiles.find(({ id }) => id === view.profile);
export const nameOf = (view: Viewport): string => profileOf(view)?.name ?? "Tùy chỉnh";
/** Where the tab of a viewport belongs in the tab group of its page (cms-layout R9): its screen size, and its turn among those of that size.
    Not its id: the canvas is saved by content type, so the ids of a page may be of another one. */
export function slotKey({ views }: Canvas, id: string): string {
  const { profile } = views.find((view) => view.id === id)!;
  const turn = views.filter((view) => view.profile === profile).findIndex((view) => view.id === id);
  return turn ? `${profile} ${turn + 1}` : profile;
}
/** None while nothing is selected: then no viewport takes the mouse (R4, R10). */
export const mainOf = ({ picked }: Canvas): string | undefined => picked[picked.length - 1];

const right = (views: readonly Rect[]): number => (views.length ? Math.max(...views.map((view) => view.x + view.width)) + VIEW_GAP : 0);
const top = (views: readonly Rect[]): number => (views.length ? Math.min(...views.map((view) => view.y)) : 0);
function freshId(views: readonly Viewport[]): string {
  let number = 1;
  while (views.some(({ id }) => id === `v${number}`)) number += 1;
  return `v${number}`;
}
const place = (views: Viewport[], { id: profile, width, height }: Profile): Viewport[] =>
  [...views, { id: freshId(views), profile, width, height, rotated: false, x: right(views), y: top(views) }];
const starting = (views: Viewport[]): Canvas =>
  ({ views, apart: [], picked: views.slice(-1).map(({ id }) => id), camera: null, tool: "frame", locale: "vi", editing: true });

/** The profiles marked open, side by side, the last one selected. */
export const firstCanvas = (): Canvas => starting(profiles.filter(({ open }) => open).reduce<Viewport[]>((views, profile) => place(views, profile), []));

/** Selects exactly `ids`, or with `toggle` adds and removes each of them. The last one becomes the main viewport. */
export function pick(canvas: Canvas, ids: readonly string[], toggle = false): Canvas {
  return { ...canvas, picked: toggle ? [...canvas.picked.filter((id) => !ids.includes(id)), ...ids.filter((id) => !canvas.picked.includes(id))] : [...ids] };
}
/** Adds `ids` to the selection of before. */
export const pickMore = (canvas: Canvas, ids: readonly string[]): Canvas => pick(canvas, [...canvas.picked.filter((id) => !ids.includes(id)), ...ids]);
export function pickNext(canvas: Canvas, step: 1 | -1): Canvas {
  const now = canvas.views.findIndex(({ id }) => id === mainOf(canvas));
  const next = now < 0 && step < 0 ? canvas.views.length - 1 : (now + step + canvas.views.length) % canvas.views.length;
  return pick(canvas, [canvas.views[next].id]);
}

export const isFull = ({ views }: Canvas): boolean => views.length >= MAX_VIEWPORTS;
/** A viewport of the first profile that the record does not show yet, to the right of all others; the canvas unchanged when it is full. */
export function add(canvas: Canvas): Canvas {
  if (isFull(canvas)) return canvas;
  const views = place(canvas.views, profiles.find(({ id }) => !canvas.views.some((view) => view.profile === id)) ?? profiles[0]);
  return pick({ ...canvas, views, camera: null }, [views[views.length - 1].id]);
}
/** Whether the selection can go: a canvas keeps one viewport (R7). */
export const mayRemove = ({ views, picked }: Canvas): boolean => picked.length > 0 && picked.length < views.length;
export function remove(canvas: Canvas): Canvas {
  if (!mayRemove(canvas)) return canvas;
  const left = (id: string) => !canvas.picked.includes(id);
  return { ...canvas, views: canvas.views.filter(({ id }) => left(id)), apart: canvas.apart.filter(left), picked: [] };
}

/** Exactly the viewports `ids` in panels of their own (R7): their places stay on the canvas. One that comes back is the selected one. */
export function setApart(canvas: Canvas, ids: readonly string[]): Canvas {
  const apart = canvas.views.map(({ id }) => id).filter((id) => ids.includes(id));
  const back = canvas.apart.filter((id) => !apart.includes(id));
  if (!back.length && apart.length === canvas.apart.length) return canvas;
  return { ...canvas, apart, picked: back.length ? back : canvas.picked };
}

/** The viewport whose page is on the canvas; none for one that is in a panel. */
export const shownHere = ({ views, apart }: Canvas, id: string | undefined): Viewport | undefined => views.find((view) => view.id === id && !apart.includes(view.id));

/** `ids`: the selection, or the viewport of a panel. */
function forViews(canvas: Canvas, ids: readonly string[], change: (view: Viewport) => Viewport): Canvas {
  return { ...canvas, views: canvas.views.map((view) => (ids.includes(view.id) ? change(view) : view)) };
}
export const rotate = (canvas: Canvas, ids = canvas.picked): Canvas => forViews(canvas, ids, (view) => ({ ...view, width: view.height, height: view.width, rotated: !view.rotated }));
const ofProfile = (view: Viewport, { id: profile, width, height }: Profile): Viewport =>
  ({ ...view, profile, ...(view.rotated ? { width: height, height: width } : { width, height }) });
export const setProfile = (canvas: Canvas, profile: Profile, ids = canvas.picked): Canvas => forViews(canvas, ids, (view) => ofProfile(view, profile));
/** Each viewport at the size its profile has now; one whose profile is gone keeps its own (R8). */
export const followed = (canvas: Canvas): Canvas => forViews(canvas, canvas.views.map(({ id }) => id), (view) => {
  const profile = profileOf(view);
  return profile ? ofProfile(view, profile) : view;
});
export function arranged(canvas: Canvas, kind: "rows" | "columns"): Canvas {
  const places = arrange(canvas.views.map((view) => ({ ...view, group: profileOf(view)?.group })), kind);
  return { ...canvas, camera: null, views: canvas.views.map((view, index) => ({ ...view, x: places[index].x, y: places[index].y })) };
}

// ---------- Camera (R3, R5) ----------

/** What the camera looks at: a canvas, or the one viewport of a panel. */
export type Scene = Pick<Canvas, "views" | "camera">;
export const cameraOf = ({ camera, views }: Scene, box: Size): Camera => camera ?? fit(views, box);
/** Zooms around `at`, a point of the screen. */
export function zoomed<T extends Scene>(canvas: T, box: Size, zoom: number, at: Point): T {
  const now = cameraOf(canvas, box);
  const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
  const move = (from: number, point: number) => point - ((point - from) * next) / now.zoom;
  return { ...canvas, camera: { zoom: next, pan: { x: move(now.pan.x, at.x), y: move(now.pan.y, at.y) } } };
}
export function panned<T extends Scene>(canvas: T, box: Size, dx: number, dy: number): T {
  const { zoom, pan } = cameraOf(canvas, box);
  return { ...canvas, camera: { zoom, pan: { x: pan.x + dx, y: pan.y + dy } } };
}
export const pickedViews = ({ views, picked }: Canvas): Viewport[] => views.filter(({ id }) => picked.includes(id));
export const fitPicked = (canvas: Canvas, box: Size): Canvas => (canvas.picked.length ? { ...canvas, camera: fit(pickedViews(canvas), box) } : canvas);

/** Whether every viewport is on screen as a whole: then the minimap has nothing to tell (R5). */
export function allSeen(canvas: Canvas, box: Size): boolean {
  const { zoom, pan } = cameraOf(canvas, box);
  return canvas.views.every(({ x, y, width, height }) => x * zoom + pan.x > -1 && y * zoom + pan.y > -1 && (x + width) * zoom + pan.x < box.width + 1 && (y + height) * zoom + pan.y < box.height + 1);
}
/** Selects a viewport and brings it to the middle at the zoom of now; one that is too large shows its start. */
export function goTo(canvas: Canvas, box: Size, id: string): Canvas {
  const { zoom } = cameraOf(canvas, box);
  const { x, y, width, height } = canvas.views.find((view) => view.id === id)!;
  return pick({ ...canvas, camera: { zoom, pan: middle({ x: x * zoom, y: y * zoom, width: width * zoom, height: height * zoom }, box) } }, [id]);
}

// ---------- Saved (R9) ----------

const round = (value: number): number => Math.round(value * 1000) / 1000;
/** What the account keeps for a record type: no selection, no language, every viewport on the canvas. */
export const toSaved = ({ views, camera, tool }: Canvas) => ({
  views: views.map((view) => ({ ...view, x: Math.round(view.x), y: Math.round(view.y) })),
  camera: camera && { zoom: round(camera.zoom), pan: { x: Math.round(camera.pan.x), y: Math.round(camera.pan.y) } },
  tool,
});

const isNumber = (value: unknown): value is number => Number.isFinite(value);
const isPoint = (value: any): value is Point => isNumber(value?.x) && isNumber(value?.y);
const isSide = (value: unknown): boolean => isNumber(value) && value >= SIDE.min && value <= SIDE.max;
const isView = (value: any): boolean => typeof value?.id === "string" && typeof value.profile === "string" && isPoint(value) && isSide((value as Viewport).width) && isSide((value as Viewport).height);
/** The canvas of a saved value, whatever it is; without one viewport that can be read it is the first canvas. */
export function fromSaved(saved: unknown): Canvas {
  const { views, camera, tool } = (saved ?? {}) as Record<string, any>;
  const kept: Viewport[] = (Array.isArray(views) ? views : []).filter((view, index, all) => isView(view) && all.findIndex((other) => other?.id === view.id) === index).slice(0, MAX_VIEWPORTS)
    .map(({ id, profile, width, height, rotated, x, y }) => ({ id, profile, width, height, rotated: rotated === true, x, y }));
  if (!kept.length) return firstCanvas();
  return followed({
    ...starting(kept),
    camera: isPoint(camera?.pan) && isNumber(camera.zoom) && camera.zoom >= ZOOM_MIN && camera.zoom <= ZOOM_MAX ? { zoom: camera.zoom, pan: { x: camera.pan.x, y: camera.pan.y } } : null,
    tool: tool === "lasso" || tool === "hand" ? tool : "frame",
  });
}
