// So sánh panel (cms-layout R2, cms-editor-ops R2, R3): what staging has and the live site does not, the release, and the ways back.
import { useEffect, useRef, useState } from "react";
import { call } from "../api.js";
import { useApp } from "../app/store.ts";
import { time } from "../dom.js";
import { kindOf, nameOf } from "../panels/content-records.ts";
import { useShown } from "../panels/shown.ts";
import { look, useBuildStatus } from "../panels/status-store.ts";
import { liveText, stagingText } from "../panels/status-words.ts";
import { state } from "../state.js";
import { Badge } from "../ui/Badge.tsx";
import { Loading } from "../ui/Loading.tsx";
import { KINDS, ReleaseButton, useRelease, type Changes } from "./Release.tsx";
import { Paused, Rollback } from "./Rollback.tsx";

const TONES = { new: "ok", edit: "warn", delete: "danger" } as const;

export function Compare({ open }: { open: (type: string, id: string) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const { user } = useApp();
  const { status, failed } = useBuildStatus();
  const { why } = useRelease();
  const [asked, setAsked] = useState(0); // 0: never on screen yet
  const [read, setRead] = useState<{ changes: Changes | null }>(); // null: it could not be read
  const reload = () => {
    void look();
    setAsked((times) => times + 1);
  };
  useShown(panel, reload);
  useEffect(() => { // "Làm mới" of its tab
    state.addEventListener("compare", reload);
    return () => state.removeEventListener("compare", reload);
  }, []);
  const sides = status && JSON.stringify([status.staging, status.live]); // another build on a side: another list
  useEffect(() => {
    if (!asked) return;
    let late = false;
    void call("release-changes", { quiet: true }).then(({ error, data }) => { if (!late) setRead({ changes: error ? null : data }); });
    return () => { late = true; };
  }, [asked, sides]);

  return (
    <div ref={panel} className="compare" role="group" aria-label="So sánh">
      <section>
        <div className="compare__head">
          <h2>Staging khác site chính</h2>
          {user?.stagingOrigin && <a className="link" href={user.stagingOrigin} target="_blank" rel="noopener noreferrer">Mở staging</a>}
          <ReleaseButton />
        </div>
        {status && why && <p className="note">Chưa phát hành được: {why}.</p>}
        {failed && <p className="group__note">Chưa tải được trạng thái. <button type="button" className="link" onClick={look}>Thử lại</button></p>}
        {status && <>
          <dl className="status__sites">
            <div><dt>Staging</dt><dd>{stagingText(status)}</dd></div>
            <div><dt>Site chính</dt><dd>{liveText(status)}</dd></div>
          </dl>
          <Paused status={status} owner={user?.role === "owner"} />
        </>}
        {!read ? <Loading /> : read.changes ? <Table changes={read.changes} open={open} />
          : <p className="group__note">Chưa tải được danh sách thay đổi. <button type="button" className="link" onClick={reload}>Thử lại</button></p>}
      </section>
      {status && <section className="drafts"><Rollback status={status} owner={user?.role === "owner"} open /></section>}
    </div>
  );
}

function Table({ changes: { since, until, items, truncated, codeChanged }, open }: { changes: Changes; open: (type: string, id: string) => void }) {
  return (
    <>
      {codeChanged && <p>Staging có code mới mà site chính chưa có.</p>}
      {!since ? <p>Site chính chưa có bản nào phát hành từ CMS nên chưa so được nội dung.</p>
        : !items.length ? <p>{since === until ? "Nội dung hai bên giống nhau." : "Có thay đổi thứ tự hoặc ảnh vừa xử lý xong, danh sách này không hiện."}</p> : <>
          <h3>{`${truncated ? "Hơn " : ""}${items.length} thay đổi nội dung`}</h3>
          <div className="data-scroll">
            <table className="data-table">
              <thead><tr>{["Thay đổi", "Bài", "Loại", "Người", "Giờ"].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
              <tbody>
                {items.map((item) => {
                  const { type, id, kind, pending, by, at } = item;
                  const name = nameOf(type, item);
                  return (
                    <tr key={`${type}:${id}`}>
                      <td><Badge tone={TONES[kind]}>{KINDS[kind]}</Badge></td>
                      <th scope="row">
                        {kind === "delete" || type === "media" ? name : <button type="button" className="link" onClick={() => open(type, id)}>{name}</button>}
                        {pending && <small>Đang chờ xử lý media, staging vẫn hiện bản trước</small>}
                      </th>
                      <td>{kindOf(type)}</td>
                      <td>{by}</td>
                      <td>{time(at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>}
    </>
  );
}
