// Media chọn nhanh panel (cms-layout R3): the photos of the library, to drag to a photo field of Thuộc tính.
import { useRef, useState } from "react";
import { focusPanel } from "../dock/controller.ts";
import { Picker } from "./props/MediaTab.tsx";
import { useShown } from "./shown.ts";

export function MediaPicker() {
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useShown(panel, () => setShown(true));
  return (
    <div className="drafts" ref={panel} role="group" aria-label="Media chọn nhanh">
      <p className="note">Kéo ảnh vào một ảnh trên trang hoặc ô ảnh ở Thuộc tính. <button type="button" className="link" onClick={() => focusPanel("media-manager")}>Tải ảnh lên, sửa mô tả</button></p>
      {shown && <Picker />}
    </div>
  );
}
