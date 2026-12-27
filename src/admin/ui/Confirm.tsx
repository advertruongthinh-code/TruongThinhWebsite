import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./Button.tsx";
import { Field } from "./Field.tsx";

// Asks before something that is hard to undo (R8). Esc and `stay`, which has the focus first, leave everything as it is.
// `typed`: what cannot be undone at all goes only after these words are written again.
export function Confirm({ text, typed, stay, go, onGo, onClose }: { text: string; typed?: string; stay: string; go: string; onGo: () => void; onClose: () => void }) {
  const [words, setWords] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  // close() gives the focus back; its event then takes the dialog off the page.
  return (
    <dialog className="ui-confirm" role="alertdialog" aria-label={go} aria-describedby={id} ref={dialog} onClose={onClose}>
      <p id={id}>{text}</p>
      {typed !== undefined && <Field label={`Gõ lại "${typed}" để xác nhận`} value={words} autoComplete="off" spellCheck={false} onInput={setWords} />}
      <div className="ui-confirm__actions">
        <Button label={stay} onClick={() => dialog.current!.close()} />
        <Button kind="danger" label={go} disabled={typed !== undefined && words !== typed} onClick={() => { dialog.current!.close(); onGo(); }} />
      </div>
    </dialog>
  );
}
