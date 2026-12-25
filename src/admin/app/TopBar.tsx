import { session } from "../drafts.js";
import { focusPanel, redoLayout, resetLayout, undoLayout } from "../editor.js";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { MenuButton } from "../ui/Menu.tsx";
import { Segmented, type Option } from "../ui/Segmented.tsx";
import { KEYS } from "./keymap.ts";
import { panelTitles } from "./panel-hosts.ts";
import { saveRecord } from "./record.ts";
import { useApp } from "./store.ts";

const STATUS: Record<string, string> = { draft: "Nháp", published: "Đã đăng", trashed: "Trong thùng rác" };
const THEMES: Option[] = [
  { id: "light", label: "Giao diện sáng", icon: "sun" },
  { id: "dark", label: "Giao diện tối", icon: "moon" },
  { id: "system", label: "Theo hệ thống", icon: "monitor" },
];

// Top bar (cms-editor R1, R8, R10). The buttons come first, so nothing that changes in the bar moves them.
export function TopBar({ onTheme }: { onTheme: (pref: string) => void }) {
  const { user, name, status, changes, canUndo, saving, pref, canUndoLayout, canRedoLayout } = useApp();
  return (
    <header className="topbar">
      <h1 className="topbar__brand">Trường Thịnh CMS</h1>
      <div className="topbar__actions">
        <Button id="undo" kind="ghost" icon="undo-2" label="Hoàn tác" keys={KEYS.undo} disabled={!canUndo} onClick={() => session.undo()} />
        <Button id="save" kind="primary" icon="save" label="Lưu" keys={KEYS.save} busy={saving} disabled={changes === 0 && !saving} onClick={saveRecord} />
        {/* Step D2 (new dock) takes away this menu and moves the record's name, status and unsaved mark to its tab. */}
        <MenuButton id="panels" kind="ghost" label="Bảng" disabled={!user} items={user ? [
          ...Object.entries(panelTitles(user.role)).filter(([id]) => id !== "accounts").map(([id, title]) => ({ label: title, run: () => focusPanel(id) })),
          null,
          { label: "Bố cục mặc định", run: resetLayout },
          ...(canUndoLayout ? [{ label: "Hoàn tác bố cục", keys: KEYS.undoLayout, run: undoLayout }] : []),
          ...(canRedoLayout ? [{ label: "Làm lại bố cục", keys: KEYS.redoLayout, run: redoLayout }] : []),
        ] : []} />
      </div>
      <div className="topbar__record">
        <span className="topbar__name" id="record-name" title={name}>{name}</span>
        <span id="record-status">{status && <Badge tone={status === "published" ? "ok" : undefined}>{STATUS[status]}</Badge>}</span>
        <span id="record-unsaved">{changes > 0 && <Badge tone="warn">{`Chưa lưu · ${changes} thay đổi`}</Badge>}</span>
      </div>
      {/* Someone else is editing (cms-presence R3): empty until that step, and as wide as it will be then. */}
      <div className="topbar__presence" id="presence" role="status" />
      <Segmented label="Giao diện CMS" options={THEMES} value={pref} onChange={onTheme} />
    </header>
  );
}
