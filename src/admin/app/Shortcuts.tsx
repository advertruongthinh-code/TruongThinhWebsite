import { useEffect, useRef, useState } from "react";
import { fold } from "../../cms/fold.ts";
import { Button } from "../ui/Button.tsx";
import { chordOf, KEY_GROUPS, spelled, type Key } from "./keymap.ts";
import { store } from "./store.ts";

const shownOf = ({ shown, keys }: Key) => shown ?? keys.map(spelled);
const MODIFIERS = ["Control", "Shift", "Alt", "Meta"];

// Every row of the key table (cms-keymap R3), in Cài đặt and in the dialog of Ctrl+/. "Ghi phím" takes the next keys pressed as the
// filter: they run nothing.
export function Shortcuts({ table, onClose }: { table: Key[]; onClose?: () => void }) {
  const [text, setText] = useState("");
  const [chord, setChord] = useState("");
  const [recording, setRecording] = useState(false);
  useEffect(() => {
    if (!recording) return;
    const heard = (event: KeyboardEvent) => {
      if (event.key === "Tab" && !event.ctrlKey && !event.altKey) return setRecording(false); // the way out by keyboard stays
      event.preventDefault();
      event.stopImmediatePropagation();
      if (MODIFIERS.includes(event.key) || event.isComposing) return;
      setChord(chordOf(event));
      setText("");
      setRecording(false);
    };
    window.addEventListener("keydown", heard, true);
    return () => window.removeEventListener("keydown", heard, true);
  }, [recording]);

  const query = fold(text.trim());
  const rows = KEY_GROUPS.flatMap((group) => table.filter((key) => key.group === group
    && (chord ? key.keys.includes(chord) : fold(`${key.label} ${shownOf(key).join(" ")}`).includes(query))));
  return (
    <div className="keys">
      <div className="keys__tools">
        <input type="search" className="search" aria-label="Tìm phím tắt" placeholder={recording ? "Nhấn tổ hợp phím" : "Tìm theo tên lệnh hoặc phím"} autoFocus={Boolean(onClose)} autoComplete="off" spellCheck={false}
          value={chord ? spelled(chord) : text} onChange={({ target }) => { setChord(""); setText(chord ? "" : target.value); }} />
        <Button label="Ghi phím" aria-pressed={recording} onClick={() => setRecording(!recording)} />
        {onClose && <Button kind="ghost" icon="x" iconOnly label="Đóng" keys="Esc" onClick={onClose} />}
      </div>
      <div className="keys__list">
        {rows.length > 0 && (
          <table className="data-table">
            <thead><tr><th scope="col">Phần</th><th scope="col">Lệnh</th><th scope="col" className="data-table__do">Phím</th></tr></thead>
            <tbody>
              {rows.map((key, index) => (
                <tr key={key.id}>
                  <td>{key.group !== rows[index - 1]?.group && key.group}</td>
                  <th scope="row">{key.label}</th>
                  <td className="data-table__do">{shownOf(key).map((one) => <kbd key={one}>{one}</kbd>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p role="status">{rows.length ? "" : "Không có phím tắt nào khớp"}</p>
      </div>
    </div>
  );
}

/** Mounted means open; Esc closes it as it does any dialog. */
export function ShortcutsDialog({ table }: { table: Key[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="keys-dialog" aria-label="Bảng phím tắt" onClose={() => store.set({ shortcuts: false })}>
      <Shortcuts table={table} onClose={() => dialog.current!.close()} />
    </dialog>
  );
}
