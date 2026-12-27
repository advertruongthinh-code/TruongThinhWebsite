import { useEffect, useRef, useState } from "react";
import { useApp } from "../app/store.ts";
import { Canvas } from "../canvas/Canvas.tsx";
import { pathOf, startPreview, usePreview } from "../canvas/preview.ts";
import { box, useCanvas } from "../canvas/store.ts";
import { ViewportBar } from "../canvas/ViewportBar.tsx";
import { session } from "../drafts.js";

const STAGING = "https://staging.truongthinhads.vn";
const NARROW = 560; // px: under it the minimap would cover the tools

// The tab of a record (cms-editor R3): its page on the canvas. A tab that is not on screen holds no frame (cms-viewports R1).
export function Record() {
  const { at, status } = useApp();
  const { note, empty } = usePreview();
  const canvas = useCanvas(at);
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(startPreview, []);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      Object.assign(box, { width, height });
      setSize({ width, height });
    });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);
  const { record, data } = session.state as unknown as { record: { type: string } | null; data: unknown };
  return (
    <>
      <ViewportBar canvas={canvas} staging={record && status === "published" ? `${STAGING}${pathOf(record.type, data, canvas.locale)}` : null} />
      <div ref={stage} className="canvas-stage">
        <p className="preview__note" role="status" hidden={!note}>{note}</p>
        {size.width > 0 && at && <Canvas canvas={canvas} empty={empty} narrow={size.width < NARROW} />}
      </div>
    </>
  );
}
