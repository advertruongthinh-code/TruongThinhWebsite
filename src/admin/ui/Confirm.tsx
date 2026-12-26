import { useEffect, useId, useRef } from "react";
import { Button } from "./Button.tsx";

// Asks before something that is hard to undo (R8). Esc and `stay`, which has the focus first, leave everything as it is.
export function Confirm({ text, stay, go, onGo, onClose }: { text: string; stay: string; go: string; onGo: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  // close() gives the focus back; its event then takes the dialog off the page.
  return (
    <dialog className="ui-confirm" role="alertdialog" aria-label={go} aria-describedby={id} ref={dialog} onClose={onClose}>
      <p id={id}>{text}</p>
      <div className="ui-confirm__actions">
        <Button label={stay} onClick={() => dialog.current!.close()} />
        <Button kind="danger" label={go} onClick={() => { dialog.current!.close(); onGo(); }} />
      </div>
    </dialog>
  );
}
