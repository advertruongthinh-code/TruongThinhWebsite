import { memo, useEffect, useRef } from "react";
import { mountFrame, showFrame } from "./preview.ts";

// The page inside one viewport. It outlives zoom, pan and a trip out of sight; `onWindow` must stay the same function.
export const ViewportFrame = memo(function ViewportFrame({ id, name, shown, onWindow }: { id: string; name: string; shown: boolean; onWindow: (win: Window) => void }) {
  const node = useRef<HTMLIFrameElement>(null);
  useEffect(() => mountFrame(id, node.current!, onWindow), [id, onWindow]);
  useEffect(() => showFrame(node.current!, shown), [shown]);
  return <iframe ref={node} className="viewport__frame" title={`Xem trước ${name}`} hidden={!shown} />;
});
