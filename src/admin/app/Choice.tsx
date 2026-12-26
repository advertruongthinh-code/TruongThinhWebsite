import { useEffect, useId, useRef } from "react";

// Two versions and one has to go: the other one ("take") or the person's own ("keep"). Esc chooses nothing, and the next session event
// asks again.
export function Choice({ title, text, take, keep, choose, onClose }: {
  title: string; text: string; take: string; keep: string; choose: (choice: "take" | "keep") => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  // close() gives the focus back; its event then takes the dialog off the page.
  const pick = (choice: "take" | "keep") => {
    dialog.current!.close();
    choose(choice);
  };
  return (
    <dialog className="conflict" aria-labelledby={id} ref={dialog} onClose={onClose}>
      <h2 id={id}>{title}</h2>
      <p>{text}</p>
      <menu>
        <button type="button" onClick={() => pick("take")}>{take}</button>
        <button type="button" className="is-primary" onClick={() => pick("keep")}>{keep}</button>
      </menu>
    </dialog>
  );
}
