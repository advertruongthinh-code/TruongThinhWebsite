// The map of the page beside the inputs of Thuộc tính (cms-editor R4): the page of the viewport in hand made small, what of it is in sight, and
// marks where something is wrong, empty or not saved yet.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { changedPlaces, nameOfPlace } from "../../../cms/changed-places.ts";
import type { RecordData, SlotValue } from "../../../cms/contract.ts";
import { recordKey } from "../../../cms/draft-session.ts";
import type { Place } from "../../../cms/place.ts";
import { SLOTS } from "../../../cms/slots.generated.ts";
import { dragged, drawPage, mapOf, pageAt, pressed, scrollOf, topOf, type PageMap as Shape } from "../../canvas/page-map.ts";
import { scrollPage, selectOnPage, topOnPage, useMapped, usePreview } from "../../canvas/preview.ts";
import { windowOf } from "../../ui/place.ts";
import { lineOf, placeIn } from "../Checks.tsx";
import { useView, type View } from "./page.ts";
import { isEmpty } from "./StandardProps.tsx";

const REDRAW = 300; // ms: the first draw waits this long for the changes that come with it

interface Mark { place: Place; name: string; bad?: boolean; unsaved?: boolean }
function marksOf(view: View): Mark[] {
  const { type, id } = view.record!;
  const data = view.data as RecordData;
  const slots = type === "page-copy" ? Object.entries((data as { slots: Record<string, SlotValue> }).slots) : [];
  const named = (place: Place, what: string) => ({ place, name: [nameOfPlace(type, id, data, place), what].filter(Boolean).join(": ") });
  return [
    ...(view.saved ? changedPlaces(type, view.saved as RecordData, data) : []).map((place) => ({ ...named(place, "chưa lưu"), unsaved: true })),
    ...slots.filter(([slot, value]) => SLOTS[id][slot] && isEmpty(SLOTS[id][slot].kind, value)).map(([block]) => named({ block }, "đang hiện chữ mẫu")),
    // Last, so that they lie over the others.
    ...view.problems.map((problem) => ({ place: placeIn(view, problem), name: (problem.level === "shape" ? "Lỗi: " : "") + lineOf(problem), bad: problem.level === "shape" })).sort((a, b) => Number(a.bad) - Number(b.bad)),
  ];
}

export function PageMap() {
  const view = useView();
  const { type, id } = view.record!;
  const at = recordKey(type, id);
  const doc = useMapped(at);
  const { empty } = usePreview(at);
  if (doc) return <Strip key={at} doc={doc} marks={marksOf(view)} />;
  return !empty && <div className="page-map" />; // the inputs beside it do not move while a page loads
}

function Strip({ doc, marks }: { doc: Document; marks: Mark[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLElement>(null);
  const map = useRef<Shape>(null);
  const drag = useRef<{ y: number; from: number }>(null);
  const [, setDrawn] = useState({}); // the marks stand by the page as it was drawn last

  // Where the page is, without a render: it scrolls at every frame.
  function follow() {
    if (!map.current) return;
    const y = scrollOf(doc);
    sheet.current!.style.translate = `0 ${topOf(map.current, y) - y * map.current.scale}px`;
    Object.assign(box.current!.style, { translate: `0 ${topOf(map.current, y)}px`, height: `${map.current.box}px` });
    strip.current!.ariaValueNow = String(map.current.end ? Math.round(y / map.current.end * 100) : 0);
  }
  useLayoutEffect(() => { // its end comes with that of the elements: a draw in between has none
    const win = doc.defaultView;
    if (!win) return; // the page went in this very update: `useMapped` reads again after it
    let timer: ReturnType<typeof setTimeout> | undefined;
    const draw = () => {
      timer = undefined;
      const { clientWidth, clientHeight } = strip.current!;
      if (!clientWidth || !doc.defaultView) return; // out of sight, or a page that is gone
      map.current = mapOf({ page: doc.documentElement.scrollHeight, seen: win.innerHeight, width: win.innerWidth, room: clientHeight });
      if (picture.current!.checkVisibility()) drawPage(doc, picture.current!, map.current);
      follow();
      setDrawn({});
    };
    const soon = () => { timer ??= setTimeout(draw, REDRAW); };
    const sizes = new (windowOf(strip.current!).ResizeObserver)(soon);
    sizes.observe(strip.current!);
    const page = new (win as Window & typeof globalThis).ResizeObserver(soon);
    page.observe(doc.body);
    const changes = new MutationObserver(soon);
    changes.observe(doc.body, { childList: true, characterData: true, subtree: true });
    const gone = new AbortController();
    const { signal } = gone;
    doc.addEventListener("load", soon, { capture: true, signal }); // the photos that come while the page scrolls
    for (const kind of ["scroll", "site:scroll"]) win.addEventListener(kind, follow, { signal });
    soon();
    return () => {
      clearTimeout(timer);
      sizes.disconnect();
      page.disconnect();
      changes.disconnect();
      gone.abort();
    };
  }, [doc]);

  const at = ({ clientY }: PointerEvent) => clientY - strip.current!.getBoundingClientRect().top;
  const go = (y: number) => {
    scrollPage(doc, y);
    follow();
  };
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button || !map.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const from = pressed(map.current, scrollOf(doc), at(event));
    drag.current = { y: at(event), from };
    go(from);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (drag.current && at(event) !== drag.current.y) go(dragged(map.current!, drag.current.from, at(event) - drag.current.y));
  };
  // The part of Thuộc tính about it opens once the pointer is let go: not each one on the way.
  const onPointerUp = (event: PointerEvent) => {
    if (!drag.current) return;
    drag.current = null;
    if (event.type === "pointerup") selectOnPage(doc, pageAt(map.current!, scrollOf(doc), at(event)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (!map.current) return;
    const { seen, end } = map.current;
    if (event.key === "Enter") return selectOnPage(doc, scrollOf(doc) + seen / 2);
    const by = { ArrowUp: -seen / 10, ArrowDown: seen / 10, PageUp: -seen, PageDown: seen, Home: -end, End: end }[event.key];
    if (by === undefined || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    go(Math.min(map.current.end, Math.max(0, scrollOf(doc) + by)));
  };
  return (
    <div ref={strip} className="page-map" role="scrollbar" tabIndex={0} aria-label="Bản đồ trang" aria-controls={doc.defaultView?.frameElement?.id} aria-description={["Enter: chọn chỗ ở giữa", ...marks.filter(({ unsaved }) => unsaved).map(({ name }) => name)].join(". ") /* the other marks are in the panels as words */} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKeyDown}>
      <div ref={sheet} className="page-map__sheet">
        <canvas ref={picture} />
        {map.current && marks.map(({ place, name, bad }, index) => {
          const top = topOnPage(doc, place);
          return top !== null && <i key={index} className="page-map__mark" data-bad={bad || undefined} title={name} style={{ top: top * map.current!.scale }} />;
        })}
      </div>
      <i ref={box} className="page-map__seen" />
    </div>
  );
}
