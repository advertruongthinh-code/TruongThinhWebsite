import { useEffect, useRef } from "react";
import { time } from "../dom.js";
import { resolveConflict } from "./record.ts";
import { store, type Conflict } from "./store.ts";

// R8: the other version's author and time, then "Lấy bản mới" or "Giữ bản của tôi".
export function ConflictDialog({ current }: Conflict) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  // close() gives the focus back; its event then takes the dialog off the page.
  const choose = (choice: "take" | "keep") => {
    dialog.current!.close();
    resolveConflict(choice);
  };
  return (
    <dialog className="conflict" ref={dialog} onClose={() => store.set({ conflict: null })}>
      <h2>Bài này đã có bản mới hơn</h2>
      <p>{`${current.updatedBy ?? "Một người khác"} đã lưu bản mới lúc ${time(current.updatedAt)}. Nháp của bạn chưa mất.`}</p>
      <menu>
        <button type="button" onClick={() => choose("take")}>Lấy bản mới</button>
        <button type="button" className="is-primary" onClick={() => choose("keep")}>Giữ bản của tôi</button>
      </menu>
    </dialog>
  );
}
