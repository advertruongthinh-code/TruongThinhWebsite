import { EdgeToggle } from "../dock/EdgeToggle.tsx";
import { session } from "../drafts.js";
import { ReleaseButton } from "../ops/Release.tsx";
import { useBuildStatus } from "../panels/status-store.ts";
import { versionOf } from "../panels/status-words.ts";
import { Button } from "../ui/Button.tsx";
import { Segmented, type Option } from "../ui/Segmented.tsx";
import { KEYS } from "./keymap.ts";
import { Boundary } from "./Panel.tsx";
import { PresenceSlot } from "./PresenceSlot.tsx";
import { saveRecord } from "./record.ts";
import { useApp } from "./store.ts";
import { useCmsVersion } from "./version.ts";

const THEMES: Option[] = [
  { id: "light", label: "Giao diện sáng", icon: "sun" },
  { id: "dark", label: "Giao diện tối", icon: "moon" },
  { id: "system", label: "Theo hệ thống", icon: "monitor" },
];

type OnTheme = { onTheme: (pref: string) => void };
export const ThemePicker = ({ onTheme }: OnTheme) => <Segmented label="Giao diện CMS" options={THEMES} value={useApp().pref} onChange={onTheme} />;

// The CMS and the public site that run now (versioning R4). It stands after the buttons, so a late answer moves none of them.
function Versions() {
  const { version } = useCmsVersion();
  const { status } = useBuildStatus();
  return <p className="topbar__versions">CMS {version}{status && ` · Site chính ${versionOf(status.live)}`}</p>;
}

// Top bar (cms-editor R1, R10). The open record's name, status and unsaved changes are on its tab (dock/Dock.tsx).
export function TopBar({ onTheme }: OnTheme) {
  const { changes, canUndo, saving, user, gate } = useApp();
  return (
    <header className="topbar">
      <EdgeToggle edge="left" />
      <h1 className="topbar__brand">Trường Thịnh CMS</h1>
      <div className="topbar__actions">
        <Button id="undo" kind="ghost" icon="undo-2" label="Hoàn tác" keys={KEYS.undo} disabled={!canUndo} onClick={() => session.undo()} />
        <Button id="save" kind="primary" icon="save" label="Lưu" keys={KEYS.save} busy={saving} disabled={changes === 0 && !saving} onClick={saveRecord} />
        {user && !gate && <Boundary fallback={null}><ReleaseButton /></Boundary>}
      </div>
      {user && !gate && <Boundary fallback={null}><Versions /></Boundary>}
      <PresenceSlot />
      <ThemePicker onTheme={onTheme} />
      <EdgeToggle edge="right" />
    </header>
  );
}
