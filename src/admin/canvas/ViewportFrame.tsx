import { memo, useEffect, useRef } from "react";
import { Help } from "../ui/Tooltip.tsx";
import { groupOf } from "./geometry.ts";
import { mountFrame, showFrame } from "./preview.ts";
import { nameOf, profileOf, type Viewport } from "./views.ts";

const NOTE = "Khung trên máy tính không giả lập được cảm ứng, nên trang chạy như khi dùng chuột. Kiểm lại trên máy thật trước khi phát hành.";
/** For the keys and the wheel inside a frame: does a field take the key, would the browser zoom the whole CMS? */
export const typing = (target: EventTarget | null) => (target as HTMLElement | null)?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes((target as Element | null)?.nodeName ?? "");
export const zooms = ({ ctrlKey, metaKey }: WheelEvent) => ctrlKey || metaKey;

// The page inside one viewport. It outlives zoom, pan and a trip out of sight; `onWindow` must stay the same function.
export const ViewportFrame = memo(function ViewportFrame({ at, tab, id, name, shown, onWindow }: { at: string; tab: string; id: string; name: string; shown: boolean; onWindow: (win: Window) => void }) {
  const node = useRef<HTMLIFrameElement>(null);
  useEffect(() => mountFrame({ at, tab, id, node: node.current!, onWindow }), [at, tab, id, onWindow]);
  useEffect(() => showFrame(node.current!, shown), [at, tab, id, shown]);
  return <iframe ref={node} className="viewport__frame" title={`Xem trước ${name}`} hidden={!shown} />;
});

/** What stands over a viewport (R1). */
export const ViewLabel = ({ view }: { view: Viewport }) => (
  <>
    <b>{nameOf(view)}</b><span>{view.width} x {view.height}</span>
    {groupOf({ group: profileOf(view)?.group, width: view.width }) !== "desktop" && <><em>Chưa giống máy thật</em><Help about={`${nameOf(view)} chưa giống máy thật`}>{NOTE}</Help></>}
  </>
);
