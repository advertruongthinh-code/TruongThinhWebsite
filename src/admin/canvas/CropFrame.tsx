import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cropOf, movedBy, viewOf, wholeView, withRatio, zoomedAt, zoomOf } from "../../cms/crop.ts";
import { ratioLabel } from "../../cms/ratios.ts";
import { Button } from "../ui/Button.tsx";
import type { Size } from "../dock/rules.ts";
import type { Rect } from "./geometry.ts";
import { closePhoto, savePhoto, type Photo } from "./photo.ts";

const PLAIN = "tt-cms-crop-plain"; // localStorage: only the frame, without the rest of the photo
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// The crop frame (cms-editor-media R4, R5) over the photo of the page. `page`: its viewport on screen; `zoom`: of that viewport; `room`: around it.
// The site may cut the lowest 5% of a photo of a card (R5): the frame dims it.
export function CropFrame({ photo, page, zoom, room }: { photo: Photo; page: Rect; zoom: number; room: Size }) {
  const { media, ref, ratios, rect, seen, wide } = photo;
  const [view, setView] = useState(() => viewOf(media, ratios, ref.legacySrc ? undefined : ref.crop));
  const [moving, setMoving] = useState(false);
  const [plain, setPlain] = useState(() => localStorage.getItem(PLAIN) === "1");
  const last = useRef({ x: 0, y: 0 });
  const frame = useRef<HTMLDivElement>(null);
  const crop = cropOf(view);
  const onCard = !photo.view;
  // The column holds the width of a photo, the carousel its height.
  const height = wide?.side === 3 ? rect.height : rect.width / (crop[2] / crop[3]);
  const place = { left: page.x + rect.x * zoom, top: page.y + rect.y * zoom, width: height * (crop[2] / crop[3]) * zoom, height: height * zoom };
  const scale = place.width / crop[2]; // px on screen for one px of the original
  const now = useRef({ crop, scale });
  now.current = { crop, scale };

  useEffect(() => {
    const node = frame.current!;
    const doc = node.ownerDocument;
    const opener = doc.activeElement?.closest<HTMLElement>("button"); // none when it opens from a press on the page
    const plane = node.closest<HTMLElement>(".canvas, .viewport-stage")!;
    node.focus({ preventScroll: true });
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation(); // the canvas would pan
      const { left, top } = node.getBoundingClientRect();
      const { crop: [x, y], scale: per } = now.current;
      setView((old) => zoomedAt(media, old, Math.exp(-Math.max(-50, Math.min(50, event.deltaY)) * 0.004), { x: x + (event.clientX - left) / per, y: y + (event.clientY - top) / per }));
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => {
      node.removeEventListener("wheel", wheel);
      if (doc.activeElement === doc.body) (opener?.isConnected ? opener : plane).focus({ preventScroll: true }); // it was in the frame
    };
  }, [media]);

  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    const step = event.shiftKey ? 0.1 : 0.01;
    if (event.key === "Escape") closePhoto();
    else if (event.target !== frame.current) return;
    else if (event.key === "Enter") savePhoto(view);
    else if (arrow) setView((old) => movedBy(media, old, arrow[0] * step * crop[2], arrow[1] * step * crop[3]));
    else if ("+=-".includes(event.key)) setView((old) => zoomedAt(media, old, event.key === "-" ? 1 / 1.1 : 1.1));
    else return;
    event.preventDefault();
    event.stopPropagation(); // the keys of the canvas and of the editor
  };
  const onDown = (event: PointerEvent) => {
    if (event.button) return;
    last.current = { x: event.clientX, y: event.clientY };
    frame.current!.setPointerCapture(event.pointerId);
    setMoving(true);
  };
  const onMove = (event: PointerEvent) => {
    if (!moving) return;
    const [dx, dy] = [event.clientX - last.current.x, event.clientY - last.current.y];
    last.current = { x: event.clientX, y: event.clientY };
    setView((old) => movedBy(media, old, -dx / scale, -dy / scale));
  };
  const image = { src: `/api/admin/media-file?id=${encodeURIComponent(media.id)}`, alt: "", draggable: false };
  const size = { width: media.width * scale, height: media.height * scale };
  // Plain, only what the page shows of the photo: inside its viewport, and inside the frame that a slot has there.
  const [left, top] = [Math.max(page.x, seen ? page.x + seen.x * zoom : page.x), Math.max(page.y, seen ? page.y + seen.y * zoom : page.y)];
  const [right, bottom] = [Math.min(page.x + page.width, seen ? page.x + (seen.x + seen.width) * zoom : Infinity), Math.min(page.y + page.height, seen ? page.y + (seen.y + seen.height) * zoom : Infinity)];
  const small = wide && crop[wide.side] < wide.px;

  return (
    <div className="crop" role="group" aria-label="Cắt ảnh" onKeyDown={onKeyDown} onPointerDown={(event) => event.button !== 1 && event.stopPropagation()}>
      <div className="crop__shade" data-plain={plain || undefined} />
      <div className="crop__on" data-plain={plain || undefined} style={plain ? { clipPath: `inset(${top}px calc(100% - ${right}px) calc(100% - ${bottom}px) ${left}px)` } : undefined}>
        {plain ? <div className="crop__ground" style={{ left: place.left, top: place.top, width: rect.width * zoom, height: rect.height * zoom }} />
          : <img {...image} className="crop__rest" style={{ ...size, left: place.left - crop[0] * scale, top: place.top - crop[1] * scale }} />}
        <div ref={frame} className="crop__frame" tabIndex={0} role="application" aria-label="Kéo ảnh hoặc bấm mũi tên để dời, lăn chuột hoặc bấm + và - để phóng" data-moving={moving || undefined} style={place}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => setMoving(false)} onPointerCancel={() => setMoving(false)}>
          <img {...image} style={{ ...size, left: -crop[0] * scale, top: -crop[1] * scale }} />
          {onCard && <i className="crop__edge" />}
        </div>
        {seen && <div className="crop__seen" style={{ left: page.x + seen.x * zoom, top: page.y + seen.y * zoom, width: seen.width * zoom, height: seen.height * zoom }} />}
      </div>
      <div className="crop__bar" style={{ "--x": `${place.left + place.width / 2}px`, "--y": `${place.top + place.height + 12}px`, "--w": `${room.width}px`, "--h": `${room.height}px` } as React.CSSProperties}>
        {ratios.length > 1 && <div className="segs" role="group" aria-label="Tỷ lệ">
          {ratios.map((ratio) => <button key={ratioLabel(ratio)} type="button" className="seg" aria-pressed={ratioLabel(ratio) === ratioLabel(view.ratio)} onClick={() => setView((old) => withRatio(media, old, ratio))}>{ratioLabel(ratio)}</button>)}
        </div>}
        <input type="range" aria-label="Phóng ảnh" min={1} max={8} step={0.01} value={zoomOf(media, view)} onChange={({ target }) => setView((old) => zoomedAt(media, old, Number(target.value) / zoomOf(media, old)))} />
        <Button kind="ghost" size="s" label="Chỉ ô ảnh" aria-pressed={plain} onClick={() => {
          localStorage.setItem(PLAIN, plain ? "0" : "1");
          setPlain(!plain);
        }} />
        <Button kind="ghost" size="s" label="Đặt lại" onClick={() => setView((old) => wholeView(media, old.ratio))} />
        <Button kind="ghost" size="s" label="Bỏ" onClick={closePhoto} />
        <Button kind="primary" size="s" label="Xong" onClick={() => savePhoto(view)} />
        {ref.legacySrc && <p className="crop__note">Ảnh cắt cũ. Bấm Xong để cắt lại từ ảnh gốc.</p>}
        {small && <p className="crop__note" role="status">{`Ảnh có thể mờ trên màn hình rộng: vùng cắt ${crop[wide.side]} px, khung ${wide.px} px`}</p>}
      </div>
    </div>
  );
}
