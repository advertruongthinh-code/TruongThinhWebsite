import { useId, type PointerEvent } from "react";
import type { MediaRef } from "../../../cms/media-ref.ts";
import { thumbOf } from "./MediaTab.tsx";

type Point = NonNullable<MediaRef["focal"]>;
const CENTRE: Point = { x: 50, y: 50 };

export function Slider({ label, value, min = 0, onInput }: { label: string; value: number; min?: number; onInput: (value: number) => void }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{`${label}: ${Math.round(value)}%`}</label><input id={id} type="range" min={min} max={100} value={value} onChange={(event) => onInput(Number(event.target.value))} /></div>;
}

/** The point the site keeps in a photo that fills its frame (cms-editor-media R4): pressed or dragged on the whole photo. `end`: where a hero photo pans to. */
export function FocalPoint({ image, point = CENTRE, end, onPoint }: { image: MediaRef; point?: Point; end?: Point; onPoint: (point: Point) => void }) {
  const at = ({ x, y }: Point) => ({ left: `${x}%`, top: `${y}%` });
  const take = ({ clientX, clientY, currentTarget }: PointerEvent) => {
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    const percent = (part: number) => Math.round(Math.max(0, Math.min(part, 1)) * 100);
    onPoint({ x: percent((clientX - left) / width), y: percent((clientY - top) / height) });
  };
  return (
    <>
      <div className="focal" onPointerDown={(event) => {
        if (event.button) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        take(event);
      }} onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && take(event)}>
        <img src={thumbOf(image)} alt="" draggable={false} />
        {end && <span className="focal__point focal__point--end" style={at(end)} />}
        <span className="focal__point" style={at(point)} />
      </div>
      <div className="props__pair">
        <Slider label="Ngang" value={point.x} onInput={(x) => onPoint({ ...point, x })} />
        <Slider label="Dọc" value={point.y} onInput={(y) => onPoint({ ...point, y })} />
      </div>
    </>
  );
}
