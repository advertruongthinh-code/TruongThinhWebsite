import { Component, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { panelHost } from "./panel-hosts.ts";

// A part that fails shows `fallback` in its own place; the rest of the editor keeps running.
export class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
const PANEL_FAILED = <div className="empty" role="alert"><p className="empty__title">Bảng này gặp lỗi</p><p>Tải lại trang để mở lại. Nháp vẫn ở máy này.</p></div>;

// A React panel inside its stable host element.
export const Panel = ({ id, children }: { id: string; children: ReactNode }) => createPortal(<Boundary fallback={PANEL_FAILED}>{children}</Boundary>, panelHost(id));

// Panels that later tasks fill (E14 to E16) show what they will hold, so the default layout is already the final one.
export const EmptyPanel = ({ id, title, text }: { id: string; title: string; text: string }) => (
  <Panel id={id}><div className="empty"><p className="empty__title">{title}</p><p>{text}</p></div></Panel>
);
