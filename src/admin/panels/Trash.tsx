// Thùng rác panel (cms-editor-ops R4): what was deleted in the last 30 days, by kind; brought back by anyone, gone for good by the owner.
import { useEffect, useId, useRef, useState } from "react";
import { purgeRecord, restoreRecord } from "../app/record.ts";
import { useApp } from "../app/store.ts";
import { shortTime, time } from "../dom.js";
import { Button } from "../ui/Button.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Loading } from "../ui/Loading.tsx";
import { kindOf, nameOf } from "./content-records.ts";
import { useShown } from "./shown.ts";
import { daysLeft, loadTrash, useTrash, type Trashed } from "./trash-list.ts";

export function Trash() {
  const { items, done, error } = useTrash();
  const owner = useApp().user?.role === "owner";
  const [purging, setPurging] = useState<Trashed | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  useShown("trash", loadTrash);
  // The button that had the focus goes with its row.
  const leaving = useRef(false);
  useEffect(() => {
    if (leaving.current && document.activeElement === document.body) panel.current!.focus();
    leaving.current = false;
  }, [items]);
  const leave = (run: Promise<void>) => {
    leaving.current = true;
    void run;
  };
  return (
    <div className="drafts" ref={panel} tabIndex={-1} role="group" aria-label="Thùng rác">
      {error && <p className="group__note">Chưa tải được thùng rác. <button type="button" className="link" onClick={loadTrash}>Thử lại</button></p>}
      {!done && !error && <Loading />}
      {done && !items.length && <div className="empty"><p className="empty__title">Thùng rác trống</p><p>Mục bị xóa nằm ở đây 30 ngày, khôi phục được.</p></div>}
      {[...Map.groupBy(items, ({ type }) => type)].map(([type, rows]) => (
        <section key={type} aria-label={kindOf(type)}>
          <h3>{kindOf(type)}</h3>
          <ul className="trash">
            {rows.map((item) => {
              const left = daysLeft(item.trashedAt);
              return (
                <li key={item.id}>
                  <span className="drafts__name" id={id + type + item.id} title={[nameOf(type, item), item.trashedBy, time(item.trashedAt)].join("\n")}>
                    {nameOf(type, item)}
                    <small>{`${left ? `Còn ${left} ngày` : "Đã quá 30 ngày"} · xóa ${shortTime(item.trashedAt)} · ${item.trashedBy}`}</small>
                  </span>
                  <span className="trash__does">
                    <Button size="s" label="Khôi phục" aria-describedby={id + type + item.id} onClick={() => leave(restoreRecord(type, item.id))} />
                    {owner && <Button size="s" kind="danger" label="Xóa hẳn" aria-describedby={id + type + item.id} onClick={() => setPurging(item)} />}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {purging && <Confirm text={`"${nameOf(purging.type, purging)}" sẽ mất hẳn, không khôi phục được.`} typed={purging.name ?? ""} stay="Giữ lại" go="Xóa hẳn"
        onGo={() => leave(purgeRecord(purging.type, purging.id, purging.name ?? ""))} onClose={() => setPurging(null)} />}
    </div>
  );
}
