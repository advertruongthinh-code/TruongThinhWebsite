import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { clamp } from "./motion.ts";

const [LOW, HIGH, STEP] = [15, 85, 5]; // percent of the height

/** Two parts of a panel, one over the other, with a line between them that is dragged. `keep`: where this browser remembers its place. */
export function Split({ keep, label, names, top, bottom }: { keep: string; label: string; names: [top: string, bottom: string]; top: ReactNode; bottom: ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [share, setShare] = useState(() => {
    try {
      return clamp(Number(localStorage.getItem(keep)) || 50, LOW, HIGH);
    } catch {
      return 50;
    }
  });
  const put = (next: number) => {
    const now = Math.round(clamp(next, LOW, HIGH));
    setShare(now);
    try {
      localStorage.setItem(keep, String(now));
    } catch {}
  };
  const onPointerDown = (event: PointerEvent) => { if (!event.button) event.currentTarget.setPointerCapture(event.pointerId); };
  const onPointerMove = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { top: start, height } = box.current!.getBoundingClientRect();
    put(((event.clientY - start) / height) * 100);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowUp: share - STEP, ArrowDown: share + STEP, Home: LOW, End: HIGH }[event.key];
    if (to === undefined || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    put(to);
  };
  return (
    <div ref={box} className="split" style={{ "--share": `${share}%` } as CSSProperties}>
      <section id={id} className="split__part" aria-label={names[0]}>{top}</section>
      <div className="split__line" role="separator" tabIndex={0} aria-orientation="horizontal" aria-label={label} aria-controls={id} aria-valuemin={LOW} aria-valuemax={HIGH} aria-valuenow={share}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onKeyDown={onKeyDown} onDoubleClick={() => put(50)} />
      <section className="split__part" aria-label={names[1]}>{bottom}</section>
    </div>
  );
}
