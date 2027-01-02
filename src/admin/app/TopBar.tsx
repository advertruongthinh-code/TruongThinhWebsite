import { useState } from "react";
import { EdgeToggle } from "../dock/EdgeToggle.tsx";
import { session } from "../drafts.js";
import { ReleaseButton } from "../ops/Release.tsx";
import { useBuildStatus } from "../panels/status-store.ts";
import { versionOf } from "../panels/status-words.ts";
import { Button } from "../ui/Button.tsx";
import { DropConfirm } from "../ui/DropConfirm.tsx";
import { Segmented, type Option } from "../ui/Segmented.tsx";
import { KEYS } from "./keymap.ts";
import { Boundary } from "./Panel.tsx";
import { PresenceSlot } from "./PresenceSlot.tsx";
import { useRecord } from "./open-records.ts";
import { discardPage, saveRecord } from "./record.ts";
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
  const { status, failed } = useBuildStatus();
  const text = `CMS ${version}${status ? ` · Site chính ${versionOf(status.live)}` : failed ? " · Site chính chưa đọc được" : ""}`;
  return <p className="topbar__versions" title={text}>{text}</p>;
}

// Top bar (cms-editor R1, R10). The open record's name, status and unsaved changes are on its tab (dock/Dock.tsx).
export function TopBar({ onTheme }: OnTheme) {
  const { canUndo, user, gate, ...own } = useApp();
  const page = useRecord(own.page);
  const { name, changes, saving } = page.loaded ? page : own; // the record in hand is there also after its tab closed
  const [dropping, setDropping] = useState(""); // the name of the page that is asked about
  return (
    <header className="topbar">
      <EdgeToggle edge="left" />
      <h1 className="topbar__brand">Trường Thịnh CMS</h1>
      <div className="topbar__actions">
        {/* aria-disabled: the last undo and a drop keep the keyboard focus. */}
        <Button id="undo" kind="ghost" icon="undo-2" label="Hoàn tác" keys={KEYS.undo} aria-disabled={!canUndo || undefined} onClick={() => canUndo && session.undo()} />
        <Button id="drop" kind="ghost" icon="rotate-ccw" label="Bỏ thay đổi" aria-disabled={changes === 0 || saving || undefined} onClick={() => changes === 0 || saving || setDropping(name)} />
        <Button id="save" kind="primary" icon="save" label="Lưu" keys={KEYS.save} busy={saving} disabled={changes === 0 && !saving} onClick={saveRecord} />
        {user && !gate && <Boundary fallback={null}><ReleaseButton /></Boundary>}
      </div>
      {user && !gate && <Boundary fallback={null}><Versions /></Boundary>}
      <PresenceSlot />
      <ThemePicker onTheme={onTheme} />
      <EdgeToggle edge="right" />
      {dropping && <DropConfirm name={dropping} onGo={() => void discardPage()} onClose={() => setDropping("")} />}
    </header>
  );
}
