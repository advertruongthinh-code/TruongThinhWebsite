// "Phát hành" (cms-editor-ops R2): the button of the top bar and of the panels Trạng thái and So sánh, and the dialog that asks, sends and follows.
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { call } from "../api.js";
import { useApp } from "../app/store.ts";
import { time } from "../dom.js";
import { kindOf, nameOf } from "../panels/content-records.ts";
import { look, useBuildStatus } from "../panels/status-store.ts";
import { blockText, stopText, upSince, type BuildStatus, type Scope } from "../panels/status-words.ts";
import { Button } from "../ui/Button.tsx";
import { Loading } from "../ui/Loading.tsx";

const LIVE = "https://truongthinhads.vn";
const SHOWN = 50;
export const KINDS = { new: "Mới", edit: "Sửa", delete: "Xóa" };
/** The answer of `release-changes`. */
export type Changes = {
  since: string | null; until: string | null; truncated: boolean; codeChanged: boolean;
  items: { type: string; id: string; name: string | null; kind: keyof typeof KINDS; pending: boolean; by: string; at: string }[];
};

/** What this person may release, and why nothing can go now ("" when something can). */
export function useRelease() {
  const scopes: Scope[] = useApp().user?.role === "owner" ? ["all", "content"] : ["content"];
  const { status, failed } = useBuildStatus();
  const why = !status ? failed ? "Chưa đọc được trạng thái, thử lại sau" : "Đang đọc trạng thái"
    : scopes.every((scope) => status.releaseBlock[scope]) ? blockText(status.releaseBlock[scopes[0]]!, scopes[0]) : "";
  return { scopes, why };
}

export function ReleaseButton({ size }: { size?: "s" }) {
  const { scopes, why } = useRelease();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} icon="upload" label="Phát hành" data-tip={why || "Phát hành"} aria-description={why || undefined} aria-disabled={why ? true : undefined} onClick={() => { if (!why) setOpen(true); }} />
      {open && <ReleaseDialog scopes={scopes} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReleaseDialog({ scopes, onClose }: { scopes: Scope[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const { status } = useBuildStatus();
  const origin = useApp().user?.stagingOrigin;
  const [asked, setAsked] = useState<{ staging: BuildStatus["staging"]; changes: Changes | null } | null>(null); // what the person agrees to; null while it loads
  const [picked, setPicked] = useState<Scope | null>(null);
  const [refused, setRefused] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ before?: string } | null>(null); // the job there was before the press
  const progress = useRef<HTMLDivElement>(null);
  const block = status!.releaseBlock;
  const scope = picked ?? [...scopes].reverse().find((one) => !block[one]) ?? scopes[0]; // the smaller step first

  async function load() {
    setAsked(null);
    const now = await look();
    const { error, data } = await call("release-changes");
    setAsked({ staging: now?.staging ?? null, changes: error ? null : data });
  }
  useEffect(() => {
    dialog.current!.showModal();
    void load();
  }, []);

  async function send() {
    setSending(true);
    setRefused("");
    const { commit, snapshotId } = asked!.staging!;
    const before = status!.liveJob?.at;
    const { error } = await call("release", { body: { scope, commit, snapshotId } });
    if (!error) setSent({ before });
    else setRefused(`${blockText(error, scope)}.`);
    await (error === "staging-changed" ? load() : look());
    setSending(false);
  }

  const job = status!.liveJob?.at === sent?.before ? null : status!.liveJob; // null: the answer is still about the time before the press
  const phase = sent && !sending ? job?.phase ?? "running" : null;
  useEffect(() => { if (phase) progress.current!.focus(); }, [phase]); // the button that was pressed is gone
  const at = phase === "done" && status!.live && upSince(status!.live, status!.releases);
  return createPortal(
    <dialog className="dialog" ref={dialog} aria-labelledby={title} onClose={onClose}>
      <div className="dialog__form">
        <h2 id={title}>Phát hành lên site chính</h2>
        {phase ? (
          <div role="status" tabIndex={-1} ref={progress}>
            {phase === "running" && <p>Đang phát hành, khoảng vài phút. Đóng hộp thoại này thì lần phát hành vẫn chạy.</p>}
            {phase === "done" && <p>Đã lên site chính{at && ` lúc ${at}`}. <a className="link" href={LIVE} target="_blank" rel="noopener noreferrer">Mở site</a></p>}
            {phase === "failed" && <p className="warn">Phát hành lỗi: {stopText(job!.reason)}</p>}
            {job?.url && <p><a className="link" href={job.url} target="_blank" rel="noopener noreferrer">Xem trên GitHub</a></p>}
          </div>
        ) : <>
          {asked?.staging && <p>{asked.staging.snapshotAt && `Bản staging lấy nội dung lúc ${time(asked.staging.snapshotAt)}. `}{origin && <a className="link" href={origin} target="_blank" rel="noopener noreferrer">Mở staging</a>}</p>}
          {scopes.length > 1 && (
            <fieldset className="release__scopes">
              <legend>Phát hành gì</legend>
              {(["content", "all"] as const).map((one) => (
                <label key={one}>
                  <input type="radio" name={title} checked={scope === one} disabled={Boolean(block[one])} onChange={() => setPicked(one)} />
                  <span>{one === "content" ? "Chỉ nội dung" : "Nội dung và code mới"}{block[one] && <small>{blockText(block[one], one)}</small>}</span>
                </label>
              ))}
            </fieldset>
          )}
          {scopes.length === 1 && block[scope] && !refused && <p className="warn" role="status">{blockText(block[scope], scope)}.</p>}
          {asked ? <ChangeList changes={asked.changes} scope={scope} /> : <Loading />}
        </>}
        {refused && <p className="dialog__error" role="alert">{refused}</p>}
        <div className="dialog__actions">
          <Button label={phase ? "Đóng" : "Để sau"} onClick={() => dialog.current!.close()} />
          {phase === "failed" && <Button label="Thử lại" onClick={() => { setSent(null); void load(); }} />}
          {!phase && <Button kind="primary" label="Phát hành lên site chính" busy={sending} disabled={!asked?.staging || Boolean(block[scope])} onClick={send} />}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

function ChangeList({ changes, scope }: { changes: Changes | null; scope: Scope }) {
  if (!changes) return <p className="warn">Chưa tải được danh sách thay đổi. Vẫn phát hành được.</p>;
  const { items, since, truncated, codeChanged } = changes;
  return (
    <>
      {codeChanged && <p>{scope === "all" ? "Kèm code mới của site." : "Code mới chưa lên lần này, trang có thể trông hơi khác staging."}</p>}
      {!since ? <p>Đây là lần phát hành đầu tiên từ CMS.</p> : !items.length ? <p>Có thay đổi thứ tự hoặc ảnh vừa xử lý xong, danh sách này không hiện.</p> : <>
        <h3>{`${truncated ? "Hơn " : ""}${items.length} thay đổi nội dung`}</h3>
        <ul className="status release__changes" tabIndex={0} aria-label="Thay đổi nội dung">
          {items.slice(0, SHOWN).map((item) => (
            <li key={`${item.type}:${item.id}`}>{KINDS[item.kind]}: {nameOf(item.type, item)}<small>{kindOf(item.type)} · {item.by} · {time(item.at)}</small></li>
          ))}
        </ul>
        {items.length > SHOWN && <p className="note">{`Chỉ hiện ${SHOWN} thay đổi mới nhất.`}</p>}
      </>}
    </>
  );
}
