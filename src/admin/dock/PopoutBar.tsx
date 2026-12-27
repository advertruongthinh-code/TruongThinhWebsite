import { Gate } from "../app/Gate.tsx";
import { useApp } from "../app/store.ts";
import { Toast } from "../app/Toast.tsx";
import { Button } from "../ui/Button.tsx";
import { Tooltips } from "../ui/Tooltip.tsx";
import { bringBack, useDock } from "./controller.ts";

/** The head of a panel's own window (cms-layout R12), with what floats over the page there. */
export function PopoutBar({ id }: { id: string }) {
  const title = useDock()!.out.find((panel) => panel.id === id)?.title;
  const { conflict, clash, gate } = useApp();
  return (
    <>
      <h1>{title}</h1>
      {(conflict || clash) && <p role="alert">CMS đang chờ chọn bản để giữ ở cửa sổ chính.</p>}
      <Button size="s" label="Đưa về cửa sổ chính" onClick={() => bringBack(id)} />
      <Gate message={gate} />
      <Tooltips />
      <Toast />
    </>
  );
}
