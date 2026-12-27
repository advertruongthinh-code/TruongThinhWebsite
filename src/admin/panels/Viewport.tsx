import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Panel } from "../app/Panel.tsx";
import { useApp } from "../app/store.ts";
import { CropFrame } from "../canvas/CropFrame.tsx";
import { usePhoto } from "../canvas/photo.ts";
import { usePreview } from "../canvas/preview.ts";
import { canvasNow, change, useCanvas } from "../canvas/store.ts";
import { ViewportBar } from "../canvas/ViewportBar.tsx";
import { typing, ViewLabel, ViewportFrame, zooms } from "../canvas/ViewportFrame.tsx";
import { nameOf, setApart, type Canvas, type Viewport as View } from "../canvas/views.ts";
import { closeViewports, setPanelTitle, useDock, viewportsApart, viewportTab, viewportTitle } from "../dock/controller.ts";

const GAP = 24; // px around the viewport
const LABEL = 28; // px for the label over it

/** The panels Viewport riêng of the open record (cms-viewports R7). A tab that the user, an undo or the record's own tab closes puts its
    viewport back on the canvas; another record closes them all. */
export function Viewports() {
  const { at } = useApp();
  const canvas = useCanvas(at);
  useDock();
  useLayoutEffect(() => () => closeViewports(), [at]);
  useLayoutEffect(() => {
    change((now) => setApart(now, viewportsApart()));
    closeViewports(canvasNow().apart.map(({ id }) => id)); // one that an undo opened again and that is gone, or the last one of the canvas
  });
  return canvas.apart.map((view) => <Panel key={view.id} id={viewportTab(view.id)}><Viewport canvas={canvas} view={view} /></Panel>);
}

// One viewport as large as the panel lets it be, at most its own size.
function Viewport({ canvas, view }: { canvas: Canvas; view: View }) {
  const { note, empty } = usePreview();
  const photo = usePhoto();
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const name = nameOf(view);
  useEffect(() => setPanelTitle(viewportTab(view.id), viewportTitle(name)), [view.id, name]);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => setRoom({ width, height }));
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  const onWindow = useRef((win: Window) => {
    win.addEventListener("wheel", (event) => {
      if (!zooms(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation(); // the site's smooth scroll
    }, { passive: false, capture: true });
    win.addEventListener("keydown", (event) => { if (event.key === "Escape" && !typing(event.target)) stage.current?.focus(); }, true);
  }).current;
  const zoom = Math.max(0, Math.min((room.width - 2 * GAP) / view.width, (room.height - 2 * GAP - LABEL) / view.height, 1));
  const [left, top] = [(room.width - view.width * zoom) / 2, GAP + LABEL];

  return (
    <>
      <ViewportBar canvas={canvas} apart={view} />
      <div ref={stage} className="canvas-stage viewport-stage" tabIndex={0} role="group" aria-label={viewportTitle(name)}>
        <p className="preview__note" role="status" hidden={!note}>{note}</p>
        {room.width > 0 && <>
          <div className="viewport" style={{ left, top, width: view.width, height: view.height, scale: zoom, "--px": `${1 / zoom}px` } as React.CSSProperties}>
            <ViewportFrame id={view.id} name={name} shown={!empty} onWindow={onWindow} />
          </div>
          <div className="viewport__label" style={{ left, top, width: view.width * zoom }}><ViewLabel view={view} /></div>
          {photo?.view === view.id && <CropFrame key={`${photo.media.id} ${photo.rect.x} ${photo.rect.y}`} photo={photo} zoom={zoom} page={{ x: left, y: top }} room={room} />}
        </>}
      </div>
    </>
  );
}
