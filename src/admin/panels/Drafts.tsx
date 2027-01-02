// Chưa lưu panel (cms-editor R8, cms-account R5): every record with a draft of the account, on this machine or on the server, and whether the
// server has them all.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { discardDraft } from "../app/record.ts";
import type { DraftRow } from "../app/draft-sync.ts";
import type { Peek } from "../dock/EdgePeek.tsx";
import { SYNC } from "../app/store.ts";
import { drafts, loadDrafts } from "../drafts.js";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { DropConfirm } from "../ui/DropConfirm.tsx";
import { kindOf, nameOf } from "./content-records.ts";

const subscribe = (listener: () => void) => {
  drafts.events.addEventListener("change", listener);
  return () => drafts.events.removeEventListener("change", listener);
};

const useDrafts = () => useSyncExternalStore(subscribe, drafts.list);
type Open = (type: string, id: string) => void;

/** The same rows for the card of the strip icon (cms-layout R5). */
export function useDraftRows(open: Open): Peek {
  const { rows, failed } = useDrafts();
  return { rows: rows.map((row) => ({ text: nameOf(row.type, row), run: () => open(row.type, row.id) })), empty: failed ? "Chưa tải được danh sách nháp trên server." : "Không có gì chưa lưu" };
}

export function Drafts({ open }: { open: Open }) {
  const { rows, failed } = useDrafts();
  const name = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState<{ row: DraftRow; index: number } | null>(null);
  const dropped = useRef<number | null>(null); // the place of the row that "Bỏ thay đổi" takes away
  // The button that had the focus is gone with its row: the row that took its place has it next, then the last one, then the panel.
  useEffect(() => {
    const at = dropped.current;
    if (at === null) return;
    dropped.current = null;
    if (panel.current!.contains(document.activeElement) || document.activeElement === document.body) {
      const left = panel.current!.querySelectorAll<HTMLElement>(".drafts__open");
      (left[Math.min(at, left.length - 1)] ?? panel.current!).focus();
    }
  }, [rows]);
  const worst = (["clash", "full", "large", "waiting"] as const).find((sync) => rows.some((row) => row.sync === sync)) ?? "synced";
  const discard = ({ type, id }: DraftRow, index: number) => {
    dropped.current = index;
    void discardDraft(type, id);
  };
  return (
    <div className="drafts" ref={panel} tabIndex={-1} role="group" aria-label="Chưa lưu">
      {failed && <p className="group__note">Chưa tải được danh sách nháp trên server. <button type="button" className="link" onClick={loadDrafts}>Thử lại</button></p>}
      {rows.length === 0 && !failed && <div className="empty"><p className="empty__title">Không có gì chưa lưu</p><p>Thay đổi chưa lưu của bạn sẽ hiện ở đây.</p></div>}
      {rows.length > 0 && <>
        <p className="drafts__sync"><Badge tone={worst === "synced" ? "ok" : "warn"} icon={worst === "synced" ? undefined : "triangle-alert"}>{SYNC[worst]}</Badge></p>
        <ul>
          {rows.map((row, index) => (
            <li key={`${row.type}:${row.id}`} className="drafts__row">
              <span className="drafts__name" id={`${name}${index}`} title={nameOf(row.type, row)}>
                {nameOf(row.type, row)}
                <small>{[kindOf(row.type), `${row.changes} thay đổi`, worst !== "synced" && SYNC[row.sync]].filter(Boolean).join(" · ")}</small>
              </span>
              <Button size="s" label="Mở" className="drafts__open" aria-describedby={`${name}${index}`} onClick={() => open(row.type, row.id)} />
              <Button size="s" kind="danger" label="Bỏ thay đổi" aria-describedby={`${name}${index}`} onClick={() => setAsking({ row, index })} />
            </li>
          ))}
        </ul>
      </>}
      {asking && <DropConfirm name={nameOf(asking.row.type, asking.row)} onGo={() => discard(asking.row, asking.index)} onClose={() => setAsking(null)} />}
    </div>
  );
}
