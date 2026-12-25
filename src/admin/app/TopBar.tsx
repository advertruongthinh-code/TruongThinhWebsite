import { useEffect, useRef, type ReactNode } from "react";
import { focusPanel, redoLayout, resetLayout, undoLayout } from "../editor.js";
import { PREFS } from "../theme.mjs";
import { session } from "../drafts.js";
import { panelTitles } from "./panel-hosts.ts";
import { saveRecord } from "./record.ts";
import { store, useApp } from "./store.ts";

const STATUS: Record<string, string> = { draft: "Nháp", published: "Đã đăng", trashed: "Trong thùng rác" };
const THEMES: Record<string, { label: string; icon: ReactNode }> = {
  light: { label: "Giao diện sáng", icon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></> },
  dark: { label: "Giao diện tối", icon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /> },
  system: { label: "Theo hệ thống", icon: <><rect x="2" y="3" width="20" height="14" rx="2" /><path d="M8 21h8M12 17v4" /></> },
};

// Top bar (R1, R8, R10): record name, status, "Chưa lưu · n thay đổi", Hoàn tác, Lưu, the Bảng menu and the theme pill.
export function TopBar({ onTheme }: { onTheme: (pref: string) => void }) {
  const { name, status, changes, canUndo, saving, pref } = useApp();
  return (
    <header className="topbar">
      <strong className="topbar__brand">Trường Thịnh CMS</strong>
      <span className="topbar__sep" aria-hidden="true" />
      <div className="topbar__record">
        <span className="topbar__name" id="record-name">{name}</span>
        <span className="topbar__status" id="record-status" data-status={status || undefined}>{STATUS[status]}</span>
        <span className="topbar__unsaved" id="record-unsaved">{changes > 0 && `Chưa lưu · ${changes} thay đổi`}</span>
      </div>
      <button type="button" id="undo" disabled={!canUndo} title="Hoàn tác thay đổi nội dung cuối" onClick={() => session.undo()}>Hoàn tác</button>
      <button type="button" className="is-primary" id="save" disabled={changes === 0 || saving} title="Lưu bản ghi đang mở" onClick={saveRecord}>Lưu</button>
      <PanelMenu />
      <div className="theme-pill" role="group" aria-label="Giao diện CMS">
        {PREFS.map((id) => (
          <button key={id} type="button" data-theme-pref={id} aria-label={THEMES[id].label} title={THEMES[id].label} aria-pressed={pref ? pref === id : undefined} onClick={() => onTheme(id)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{THEMES[id].icon}</svg>
          </button>
        ))}
      </div>
    </header>
  );
}

function PanelMenu() {
  const { user, menuOpen, canUndoLayout, canRedoLayout } = useApp();
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (event: PointerEvent) => menu.current!.contains(event.target as Node) || store.set({ menuOpen: false });
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menuOpen]);
  const pick = (action: () => void) => () => {
    store.set({ menuOpen: false });
    action();
  };
  // The browser opens a <details> by itself too (find in page), so its state is read back.
  return (
    <details className="topbar__menu" open={menuOpen} ref={menu} onToggle={(event) => store.set({ menuOpen: event.currentTarget.open })}>
      <summary onClick={(event) => { event.preventDefault(); store.set({ menuOpen: !menuOpen }); }}>Bảng</summary>
      <div id="panel-menu">
        {user && <>
          {Object.entries(panelTitles(user.role)).filter(([id]) => id !== "accounts").map(([id, title]) => <button key={id} type="button" onClick={pick(() => focusPanel(id))}>{title}</button>)}
          <hr />
          <button type="button" onClick={pick(resetLayout)}>Bố cục mặc định</button>
          <button type="button" id="layout-undo" title="Ctrl+Alt+Z" disabled={!canUndoLayout} onClick={pick(undoLayout)}>Hoàn tác bố cục</button>
          <button type="button" id="layout-redo" title="Ctrl+Alt+Y" disabled={!canRedoLayout} onClick={pick(redoLayout)}>Làm lại bố cục</button>
        </>}
      </div>
    </details>
  );
}
