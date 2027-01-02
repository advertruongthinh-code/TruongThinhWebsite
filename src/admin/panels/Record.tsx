import { useEffect, useRef, useState } from "react";
import { drafts, keepRecords, useRecord } from "../app/open-records.ts";
import { Panel } from "../app/Panel.tsx";
import { windowOf } from "../ui/place.ts";
import { fillTab, loadDrafted } from "../app/record.ts";
import { Canvas } from "../canvas/Canvas.tsx";
import { hasPageMap } from "../canvas/page-map.ts";
import { PageMap } from "../canvas/PageMap.tsx";
import { startPreview, usePreview } from "../canvas/preview.ts";
import { boxOf, keepCanvases, useCanvas } from "../canvas/store.ts";
import { ViewportBar } from "../canvas/ViewportBar.tsx";
import { keepTab, recordsShown, setPanelTitle, useDock, useOnScreen, usePageMap } from "../dock/controller.ts";
import { Viewports } from "./Viewport.tsx";

/** A panel for each tab "Bài", and the viewports of its record that have a panel of their own. */
export function Records() {
  const tabs = useDock()?.records ?? [];
  useEffect(() => { keepRecords(recordsShown); keepCanvases(recordsShown()); });
  return (
    <>
      {tabs.map(({ id, at, canvas, out }) => at && <Panel key={`${id} ${out}`} id={id}><Record id={id} at={at} tab={canvas} /></Panel>)}
      {[...new Set(recordsShown())].map((at) => <Open key={at} at={at} />)}
    </>
  );
}

// What a record with a tab has once, also with two tabs.
function Open({ at }: { at: string }) {
  const { loaded, name, changes } = useRecord(at);
  useEffect(() => (loaded ? startPreview(at) : undefined), [at, loaded]);
  useEffect(() => {
    if (!loaded) return;
    const look = () => void loadDrafted(at);
    look();
    drafts.events.addEventListener("change", look); // the list of the server may come later
    return () => drafts.events.removeEventListener("change", look);
  }, [at, loaded]);
  useEffect(() => { if (name) setPanelTitle(at, name); }, [at, name]);
  useEffect(() => { if (changes) keepTab(at); }, [at, changes]);
  return <Viewports at={at} />;
}

// The tab of a record (cms-editor R3): its page on the canvas. A tab that is not on screen holds no frame (cms-viewports R1), and one that
// was not on screen yet has not asked for its record.
function Record({ id, at, tab }: { id: string; at: string; tab: string }) {
  const { loaded } = useRecord(at);
  const { note, empty } = usePreview(at);
  const canvas = useCanvas(tab);
  const map = usePageMap() && hasPageMap(at);
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onScreen = useOnScreen(id) && size.width > 0;
  useEffect(() => { if (onScreen && !loaded) void fillTab(at); }, [at, onScreen, loaded]);
  useEffect(() => {
    const observer = new (windowOf(stage.current!).ResizeObserver)(([{ contentRect: { width, height } }]) => {
      if (width) Object.assign(boxOf(tab), { width, height });
      setSize({ width, height });
    });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, [tab]);
  return (
    <>
      <ViewportBar at={at} canvas={canvas} />
      <div className="canvas-area">
        <div ref={stage} className="canvas-stage">
          <p className="preview__note" role="status" hidden={!note}>{note}</p>
          {onScreen && <Canvas at={at} tab={tab} canvas={canvas} empty={empty} />}
        </div>
        {map && onScreen && <PageMap at={at} tab={tab} canvas={canvas} />}
      </div>
    </>
  );
}
