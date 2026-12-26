import { useEffect, useId, useRef, useState } from "react";
import { saveLayouts } from "../../app/account.ts";
import type { Layout } from "../../app/prefs.ts";
import { toast } from "../../app/store.ts";
import { applyFrame, frameNow } from "../../dock/controller.ts";
import { Button } from "../../ui/Button.tsx";
import { Confirm } from "../../ui/Confirm.tsx";

// What prefs-set takes (cms-account R4).
const MAX_LAYOUTS = 20;
const MAX_NAME = 40;
const DEFAULT = "Mặc định";
const FAILED = "Chưa lưu được bố cục. Thử lại sau.";
const nameOf = (text: string) => text.normalize("NFC").trim();
const keyOf = (name: string) => name.toLowerCase();

// The named layouts of the account (cms-account R4). The list on screen is the one the server has; the whole list goes up with each change.
export function Layouts({ saved }: { saved: Layout[] }) {
  const [layouts, setLayouts] = useState(saved);
  const [naming, setNaming] = useState(false);
  const [removing, setRemoving] = useState<Layout | null>(null);
  const add = useRef<HTMLButtonElement>(null);

  async function keep(next: Layout[]) {
    const kept = await saveLayouts(next);
    if (kept) setLayouts(next);
    return kept;
  }
  function saveAs(name: string) {
    const layout = { name, frame: frameNow(), updatedAt: Date.now() };
    const at = layouts.findIndex((other) => keyOf(other.name) === keyOf(name));
    return keep(at < 0 ? [...layouts, layout] : layouts.with(at, layout));
  }
  async function remove(layout: Layout) {
    if (!await keep(layouts.filter((other) => other !== layout))) toast(FAILED);
    else add.current?.focus(); // the button that had the focus went with its row
  }

  return (
    <>
      <ul className="settings-layouts" aria-label="Bố cục">
        <li><Button kind="ghost" label={DEFAULT} onClick={() => applyFrame(null)} /></li>
        {layouts.map((layout) => (
          <li key={layout.name}>
            <Button kind="ghost" label={layout.name} onClick={() => applyFrame(layout.frame)} />
            <Button kind="ghost" size="s" icon="trash-2" iconOnly label={`Xóa bố cục ${layout.name}`} onClick={() => setRemoving(layout)} />
          </li>
        ))}
      </ul>
      <Button ref={add} label="Lưu thành..." onClick={() => setNaming(true)} />
      {naming && <SaveAs names={layouts.map(({ name }) => name)} save={saveAs} onClose={() => setNaming(false)} />}
      {removing && <Confirm text={`Xóa bố cục "${removing.name}"?`} stay="Giữ lại" go="Xóa bố cục" onGo={() => void remove(removing)} onClose={() => setRemoving(null)} />}
    </>
  );
}

function SaveAs({ names, save, onClose }: { names: string[]; save: (name: string) => Promise<boolean>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const id = useId();
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  const name = nameOf(text);
  const taken = names.some((other) => keyOf(other) === keyOf(name));
  const error = keyOf(name) === keyOf(DEFAULT) ? `Tên "${DEFAULT}" là của bố cục gốc.`
    : name && !taken && names.length >= MAX_LAYOUTS ? `Đã đủ ${MAX_LAYOUTS} bố cục. Xóa bớt, hoặc gõ tên có sẵn để ghi đè.`
    : failed ? FAILED : "";
  async function submit() {
    if (busy) return;
    setBusy(true);
    const kept = await save(name);
    setBusy(false);
    if (kept) dialog.current?.close();
    else setFailed(true);
  }

  return (
    <dialog className="dialog" ref={dialog} aria-labelledby={`${id}-title`} onClose={onClose}>
      <form className="dialog__form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <h2 id={`${id}-title`}>Lưu bố cục</h2>
        <label className="field">
          <span>Tên bố cục</span>
          <input type="text" value={text} maxLength={MAX_NAME} autoComplete="off" aria-invalid={error !== ""} aria-describedby={`${id}-error`}
            onChange={({ target }) => { setText(target.value); setFailed(false); }} />
        </label>
        <p className="dialog__error" id={`${id}-error`} role="alert">{error}</p>
        <div className="ui-confirm__actions">
          <Button label="Hủy" onClick={() => dialog.current!.close()} />
          <Button type="submit" kind="primary" label={taken ? "Ghi đè" : "Lưu"} busy={busy} disabled={!name || (error !== "" && !failed)} />
        </div>
      </form>
    </dialog>
  );
}
