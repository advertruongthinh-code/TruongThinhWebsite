import { session } from "../drafts.js";
import { Button } from "../ui/Button.tsx";
import { Segmented, type Option } from "../ui/Segmented.tsx";
import { KEYS } from "./keymap.ts";
import { saveRecord } from "./record.ts";
import { useApp } from "./store.ts";

const THEMES: Option[] = [
  { id: "light", label: "Giao diện sáng", icon: "sun" },
  { id: "dark", label: "Giao diện tối", icon: "moon" },
  { id: "system", label: "Theo hệ thống", icon: "monitor" },
];

type OnTheme = { onTheme: (pref: string) => void };
export const ThemePicker = ({ onTheme }: OnTheme) => <Segmented label="Giao diện CMS" options={THEMES} value={useApp().pref} onChange={onTheme} />;

// Top bar (cms-editor R1, R10). The open record's name, status and unsaved changes are on its tab (dock/Dock.tsx).
export function TopBar({ onTheme }: OnTheme) {
  const { changes, canUndo, saving } = useApp();
  return (
    <header className="topbar">
      <h1 className="topbar__brand">Trường Thịnh CMS</h1>
      <div className="topbar__actions">
        <Button id="undo" kind="ghost" icon="undo-2" label="Hoàn tác" keys={KEYS.undo} disabled={!canUndo} onClick={() => session.undo()} />
        <Button id="save" kind="primary" icon="save" label="Lưu" keys={KEYS.save} busy={saving} disabled={changes === 0 && !saving} onClick={saveRecord} />
      </div>
      {/* Someone else is editing (cms-presence R3): empty until that step, and as wide as it will be then. */}
      <div className="topbar__presence" id="presence" role="status" />
      <ThemePicker onTheme={onTheme} />
    </header>
  );
}
