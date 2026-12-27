import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { inFrame, inLasso, snap, SNAP_PX, type Point } from "./geometry.ts";
import { NavCluster } from "./NavCluster.tsx";
import { takeBack } from "./commands.ts";
import { CropFrame } from "./CropFrame.tsx";
import { usePhoto } from "./photo.ts";
import { boxOf, change as changeOf, zoomBy } from "./store.ts";
import { ToolCluster } from "./ToolCluster.tsx";
import { openViewport } from "../dock/controller.ts";
import type { Size } from "../dock/rules.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { windowOf } from "../ui/place.ts";
import { typing, ViewLabel, ViewportFrame, zooms } from "./ViewportFrame.tsx";
import { cameraOf, mainOf, nameOf, panned, pick, pickMore, shownHere, type Canvas as State, type Viewport } from "./views.ts";

const PRESS = 4; // px a press may move and still be a click; also the distance between two points of a lasso
/** Which viewports a drawn shape takes, and whether it is the crossing kind (R4). */
const taken = (points: Point[], views: Viewport[], lasso: boolean) => (lasso ? inLasso(points, views) : inFrame(points[0], points[1], views)).map(({ id }) => id);
const isCrossing = (points: Point[], lasso: boolean) => (lasso
  ? points.reduce((area, a, index) => area + a.x * points[(index + 1) % points.length].y - points[(index + 1) % points.length].x * a.y, 0) < 0
  : points[1].x < points[0].x);

type Gesture = { kind: "pan" | "move" | "draw"; from: Point; last: Point; moved: boolean; id?: string; base?: Map<string, Viewport>; points: Point[] };

// The plane with the viewports of one record (cms-viewports R1, R3, R4, R10). Every viewport takes the mouse like a page, but for the middle
// button, and the wheel over one that is not the main one; during a gesture none does (canvas.css), so the pointer stays on the canvas.
// `tab`: the key of the canvas (store.ts).
export function Canvas({ at, tab, canvas, empty, narrow }: { at: string; tab: string; canvas: State; empty: boolean; narrow: boolean }) {
  const mine = useRef(tab); // for what a frame or a listener keeps
  mine.current = tab;
  const box = boxOf(tab);
  const change = useRef((command: (canvas: State) => State) => changeOf(command, mine.current)).current;
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture>(null);
  const [busy, setBusy] = useState<Gesture["kind"] | null>(null);
  const [space, setSpace] = useState(false);
  const [drawn, setDrawn] = useState<Point[]>([]); // in canvas units
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const camera = cameraOf(canvas, box);
  const { zoom, pan } = camera;
  const main = mainOf(canvas);
  const open = usePhoto();
  const photo = open?.tab === tab ? open : null;
  const lasso = canvas.tool === "lasso";
  const hand = space || canvas.tool === "hand";
  const onScreen = ({ x, y }: Point): Point => ({ x: x * zoom + pan.x, y: y * zoom + pan.y });
  const home = shownHere(canvas, photo?.view);

  const place = (event: { clientX: number; clientY: number }): Point => {
    const { left, top } = root.current!.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  const wheel = (event: WheelEvent, at: Point) => {
    const box = boxOf(mine.current);
    if (zooms(event)) zoomBy(wheelFactor(event, box), at, mine.current);
    else if (event.shiftKey && !event.deltaX) change((now) => panned(now, box, -event.deltaY, 0));
    else change((now) => panned(now, box, -event.deltaX, -event.deltaY));
  };

  useEffect(() => {
    const node = root.current!;
    const gone = new AbortController();
    const { signal } = gone;
    // Not React's onWheel: that one is passive, and the browser would zoom the whole CMS.
    node.addEventListener("wheel", (event) => {
      event.preventDefault();
      wheel(event, place(event));
    }, { passive: false, signal });
    const spaceKey = (event: KeyboardEvent) => onSpace(event, setSpace);
    node.addEventListener("keydown", (event) => { if (event.target === node) spaceKey(event); }, { signal });
    windowOf(node).addEventListener("keyup", spaceKey, { signal });
    windowOf(node).addEventListener("blur", () => setSpace(false), { signal });
    return () => gone.abort();
  }, []);

  // Runs once per page a frame loads, so it reads nothing of a render but refs and setters.
  const onWindow = useRef((win: Window) => {
    const { dataset } = win.frameElement!.parentElement!;
    // The same press goes on into the page.
    win.addEventListener("pointerdown", ({ button }) => { if (!button && !dataset.main) change((state) => pick(state, [dataset.view!])); }, true);
    const at = (event: MouseEvent): Point => {
      const { left, top, width } = win.frameElement!.getBoundingClientRect();
      const scale = width / win.innerWidth;
      return place({ clientX: left + event.clientX * scale, clientY: top + event.clientY * scale });
    };
    // Where the middle button pans the canvas from, on the canvas: the frame moves under the pointer, and screen pixels leave out the
    // zoom of the browser.
    let from: Point | null = null;
    win.addEventListener("wheel", (event) => {
      if (!zooms(event) && !from && dataset.main) return; // the page scrolls
      event.preventDefault();
      event.stopImmediatePropagation(); // the site's smooth scroll
      if (zooms(event) || !from) wheel(event, at(event));
    }, { passive: false, capture: true });
    win.addEventListener("keydown", (event) => {
      if (typing(event.target)) return;
      onSpace(event, setSpace);
      if (event.key === "Escape") root.current?.focus();
    }, true);
    win.addEventListener("keyup", (event) => onSpace(event, setSpace), true);
    // The page never gets the middle button: the browser would scroll it, a drag of the site would start, and a release over a link, which
    // came along under the pointer, would open a tab.
    for (const type of ["pointerdown", "mousedown", "auxclick"] as const) win.addEventListener(type, (event) => {
      if (event.button !== 1) return;
      event.stopImmediatePropagation();
      if (type !== "pointerdown") event.preventDefault();
      if (type === "mousedown") from = at(event);
    }, true);
    win.addEventListener("pointermove", (event) => {
      if (!(event.buttons & 4)) from = null; // released where no page could see it
      if (!from) return;
      const [now, { x, y }] = [at(event), from];
      from = now;
      change((state) => panned(state, boxOf(mine.current), now.x - x, now.y - y));
    }, true);
    win.addEventListener("pointerup", () => { from = null; }, true);
  }).current;

  const onPointerDown = (event: ReactPointerEvent) => {
    if (event.button > 1 || (event.target as Element).closest(".canvas__float, .ui-help, .viewport button")) return;
    if (event.button === 1) event.preventDefault();
    const id = (event.target as Element).closest<HTMLElement>("[data-view]")?.dataset.view;
    const from = place(event);
    root.current!.setPointerCapture(event.pointerId);
    const kind = hand || event.button === 1 ? "pan" : id ? "move" : "draw";
    const moving = id && (canvas.picked.includes(id) ? canvas.picked : [id]);
    gesture.current = { kind, from, last: from, moved: false, id, points: [from], base: moving ? new Map(canvas.views.filter((view) => moving.includes(view.id)).map((view) => [view.id, view])) : undefined };
    setBusy(kind);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const now = gesture.current;
    if (!now) return;
    const at = place(event);
    const step = Math.hypot(at.x - now.last.x, at.y - now.last.y);
    if (step < (now.moved && now.kind !== "draw" ? 1 : PRESS)) return;
    now.moved = true;
    if (now.kind === "pan") change((state) => panned(state, box, at.x - now.last.x, at.y - now.last.y));
    else if (now.kind === "move") move(now, at, event.altKey);
    else {
      now.points = lasso ? [...now.points, at] : [now.from, at];
      setDrawn(now.points);
    }
    now.last = at;
  };
  function move(now: Gesture, at: Point, free: boolean) {
    const lead = now.base!.get(now.id!)!;
    const target = { ...lead, x: lead.x + (at.x - now.from.x) / zoom, y: lead.y + (at.y - now.from.y) / zoom };
    const others = canvas.views.filter(({ id }) => !now.base!.has(id));
    const landed = free ? { ...target, guides: { x: null, y: null } } : snap(target, others, SNAP_PX / zoom);
    setGuides(landed.guides);
    // The camera stops following the viewports, or a drag would zoom the canvas under the pointer.
    change((state) => ({ ...state, camera, views: state.views.map((view) => {
      const start = now.base!.get(view.id);
      return start ? { ...view, x: start.x + landed.x - lead.x, y: start.y + landed.y - lead.y } : view;
    }) }));
  }

  const onPointerUp = (event: ReactPointerEvent) => {
    const now = gesture.current;
    if (!now) return;
    gesture.current = null;
    setBusy(null);
    setDrawn([]);
    setGuides({ x: null, y: null });
    if (event.type === "pointercancel" || now.kind === "pan") return;
    if (now.id) {
      if (!now.moved) change((state) => pick(state, [now.id!], event.shiftKey));
      return;
    }
    const points = now.points.map(({ x, y }) => ({ x: (x - pan.x) / zoom, y: (y - pan.y) / zoom }));
    const ids = now.moved ? taken(points, canvas.views, lasso) : [];
    change((state) => (event.shiftKey ? (ids.length ? pickMore(state, ids) : state) : pick(state, ids)));
  };

  // The press captured the pointer, so the event is the canvas's own: what lies there is asked.
  const onDoubleClick = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const id = root.current!.ownerDocument.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-view]")?.dataset.view;
    const view = canvas.views.find((view) => view.id === id);
    if (view && canvas.apart.includes(view.id)) openViewport(at, view.id, nameOf(view));
  };

  const crossing = drawn.length > 1 && isCrossing(drawn, lasso);
  const shape = lasso || drawn.length < 2 ? drawn : [drawn[0], { x: drawn[1].x, y: drawn[0].y }, drawn[1], { x: drawn[0].x, y: drawn[1].y }];
  const guide = onScreen({ x: guides.x ?? 0, y: guides.y ?? 0 });

  return (
    <div ref={root} className="canvas" tabIndex={0} role="group" aria-label="Canvas xem trước" data-cursor={busy === "pan" ? "grabbing" : hand ? "grab" : lasso ? "lasso" : undefined} data-busy={busy !== null || hand || undefined}
      style={{ backgroundPosition: `${pan.x}px ${pan.y}px` }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick}>
      <div className="canvas__world" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, "--px": `${1 / zoom}px` } as React.CSSProperties}>
        {canvas.views.map((view) => {
          const { x, y } = onScreen(view);
          const seen = x < box.width && y < box.height && x + view.width * zoom > 0 && y + view.height * zoom > 0;
          return (
            <div key={view.id} className="viewport" data-view={view.id} data-main={view.id === main || undefined} data-picked={canvas.picked.includes(view.id) || undefined} style={{ left: view.x, top: view.y, width: view.width, height: view.height }}>
              {canvas.apart.includes(view.id)
                ? <div className="viewport__place" style={{ width: view.width * zoom, height: view.height * zoom, scale: 1 / zoom }}>
                  <Icon name="monitor" /><p>Đang mở ở panel riêng</p><Button size="s" label="Đưa về đây" onClick={() => takeBack(at, view.id)} />
                </div>
                : <ViewportFrame at={at} tab={tab} id={view.id} name={nameOf(view)} shown={seen && !empty} onWindow={onWindow} />}
            </div>
          );
        })}
      </div>
      {canvas.views.map((view) => {
        const { x, y } = onScreen(view);
        return (
          <div key={view.id} className="viewport__label" data-view={view.id} data-main={view.id === main || undefined} style={{ left: x, top: y, width: view.width * zoom }}>
            <ViewLabel view={view} />
          </div>
        );
      })}
      {guides.x !== null && <i className="canvas__guide" style={{ left: guide.x, top: 0, width: 1, height: "100%" }} />}
      {guides.y !== null && <i className="canvas__guide" style={{ left: 0, top: guide.y, width: "100%", height: 1 }} />}
      {drawn.length > 1 && <svg className="canvas__drawn" data-crossing={crossing || undefined} aria-hidden="true"><polygon points={shape.map(({ x, y }) => `${x},${y}`).join(" ")} /></svg>}
      {photo && (home || !photo.view) ? <CropFrame key={`${photo.media.id} ${photo.rect.x} ${photo.rect.y}`} photo={photo} zoom={home ? zoom : 1} page={home ? onScreen(home) : { x: 0, y: 0 }} room={box} />
        : <><ToolCluster canvas={canvas} />{canvas.nav && !narrow && <NavCluster canvas={canvas} box={box} />}</>}
    </div>
  );
}

/** Zoom of one wheel step or pinch, the same for a mouse and a touchpad. */
function wheelFactor({ deltaY, deltaMode }: WheelEvent, box: Size) {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? box.height : 1;
  return Math.exp(-Math.max(-50, Math.min(50, deltaY * unit)) * 0.005);
}
function onSpace(event: KeyboardEvent, set: (down: boolean) => void) {
  if (event.code !== "Space") return;
  if (event.type === "keydown") event.preventDefault(); // or the page inside scrolls by a screen
  set(event.type === "keydown");
}
