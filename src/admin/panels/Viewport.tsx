import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { Panel } from "../app/Panel.tsx";
import { windowOf } from "../ui/place.ts";
import { CropFrame } from "../canvas/CropFrame.tsx";
import { STEP } from "../canvas/commands.ts";
import type { Point } from "../canvas/geometry.ts";
import { ZoomButtons } from "../canvas/CanvasTools.tsx";
import { usePhoto } from "../canvas/photo.ts";
import { usePlane } from "../canvas/plane.ts";
import { usePreview } from "../canvas/preview.ts";
import { canvasOf, change, useCanvas } from "../canvas/store.ts";
import { ViewportBar } from "../canvas/ViewportBar.tsx";
import { ViewLabel, ViewportFrame } from "../canvas/ViewportFrame.tsx";
import { cameraOf, nameOf, panned, setApart, zoomed, type Camera, type Canvas, type Scene, type Viewport as View } from "../canvas/views.ts";
import { closeViewports, inWindow, setPanelTitle, useDock, useOnScreen, viewportsApart, viewportTab, viewportTitle } from "../dock/controller.ts";
import type { Size } from "../dock/rules.ts";

/** The panels Viewport riêng of a record (cms-viewports R7). A tab that the user, an undo or the record's own tab closes puts its viewport
    back on the canvas; they all close with the record. */
export function Viewports({ at }: { at: string }) {
  const canvas = useCanvas(at);
  useDock();
  useLayoutEffect(() => () => closeViewports(at), [at]);
  useLayoutEffect(() => {
    change((now) => setApart(now, viewportsApart(at)), at);
    closeViewports(at, canvasOf(at).apart); // one that is gone, or that an undo opened again
  });
  return canvas.views.filter(({ id }) => canvas.apart.includes(id)).map((view) => <Panel key={`${view.id} ${inWindow(viewportTab(at, view.id))}`} id={viewportTab(at, view.id)}><Viewport at={at} canvas={canvas} view={view} /></Panel>);
}

// One viewport on a plane of its own: all of it in sight, until the user zooms or moves it.
function Viewport({ at, canvas, view }: { at: string; canvas: Canvas; view: View }) {
  const { note, empty } = usePreview(at);
  const photo = usePhoto();
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [camera, setCamera] = useState<Camera | null>(null);
  const [last, setLast] = useState<Point | null>(null); // of a drag that moves the plane
  const scene = { views: [{ ...view, x: 0, y: 0 }], camera };
  const now = useRef({ scene, box }); // for what a frame or a listener keeps
  now.current = { scene, box };
  const name = nameOf(view);
  const tab = viewportTab(at, view.id);
  const onScreen = useOnScreen(tab);
  useEffect(() => setPanelTitle(tab, viewportTitle(name)), [tab, name]);
  useEffect(() => {
    const observer = new (windowOf(stage.current!).ResizeObserver)(([{ contentRect: { width, height } }]) => setBox({ width, height }));
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  const move = (command: (scene: Scene, box: Size) => Scene) => setCamera((camera) => command({ ...now.current.scene, camera }, now.current.box).camera);
  const zoomBy = (factor: number | null, at?: Point) =>
    move((scene, box) => zoomed(scene, box, factor === null ? 1 : cameraOf(scene, box).zoom * factor, at ?? { x: box.width / 2, y: box.height / 2 }));
  const pan = (dx: number, dy: number) => move((scene, box) => panned(scene, box, dx, dy));
  const { space, place, onPage } = usePlane(stage, { box: () => now.current.box, zoomBy, pan });
  const onWindow = useRef((win: Window) => onPage(win, () => true)).current;
  const { zoom, pan: { x, y } } = cameraOf(scene, box);

  const onPointerDown = (event: PointerEvent) => {
    if ((event.button !== 1 && (event.button || !space)) || (event.target as Element).closest(".canvas__float")) return;
    event.preventDefault();
    stage.current!.setPointerCapture(event.pointerId);
    setLast(place(event));
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!last) return;
    const to = place(event);
    pan(to.x - last.x, to.y - last.y);
    setLast(to);
  };
  const onPointerUp = () => setLast(null);

  return (
    <>
      <ViewportBar at={at} canvas={canvas} apart={view} />
      <div ref={stage} className="canvas-stage viewport-stage" tabIndex={0} role="group" aria-label={viewportTitle(name)} data-cursor={last ? "grabbing" : space ? "grab" : undefined} data-busy={last || space || undefined}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <p className="preview__note" role="status" hidden={!note}>{note}</p>
        {onScreen && box.width > 0 && <>
          <div className="viewport" style={{ left: x, top: y, width: view.width, height: view.height, scale: zoom, "--px": `${1 / zoom}px` } as React.CSSProperties}>
            <ViewportFrame at={at} tab={tab} id={view.id} name={name} shown={!empty} onWindow={onWindow} />
          </div>
          <div className="viewport__label" style={{ left: x, top: y, width: view.width * zoom }}><ViewLabel view={view} /></div>
          {photo?.at === at && photo.view === view.id ? <CropFrame key={`${photo.media.id} ${photo.rect.x} ${photo.rect.y}`} photo={photo} zoom={zoom} page={{ x, y, width: view.width * zoom, height: view.height * zoom }} room={box} />
            : <div className="canvas__float canvas__nav" role="toolbar" aria-label="Điều hướng viewport"><ZoomButtons zoom={zoom} on={{ zoomIn: () => zoomBy(STEP), zoomOut: () => zoomBy(1 / STEP), full: () => zoomBy(null), fit: () => setCamera(null) }} /></div>}
        </>}
      </div>
    </>
  );
}
