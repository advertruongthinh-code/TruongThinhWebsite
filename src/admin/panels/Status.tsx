// Trạng thái panel (cms-editor-ops R1): what staging and the live site run, the latest builds, and what waits for its media.
import { useState } from "react";
import { call } from "../api.js";
import { toast, useApp } from "../app/store.ts";
import { focusPanel } from "../dock/controller.ts";
import { time } from "../dom.js";
import { ReleaseButton } from "../ops/Release.tsx";
import { Paused, Rollback } from "../ops/Rollback.tsx";
import { Button } from "../ui/Button.tsx";
import { Loading } from "../ui/Loading.tsx";
import { nameOf } from "./content-records.ts";
import { useShown } from "./shown.ts";
import { look, useBuildStatus } from "./status-store.ts";
import { liveText, runText, stagingText, stopText, versionOf } from "./status-words.ts";

export function Status({ open }: { open: (type: string, id: string) => void }) {
  const { status, failed } = useBuildStatus();
  useShown("status", look);
  const [asking, setAsking] = useState(false);
  const { user } = useApp();
  const origin = user?.stagingOrigin;
  const owner = user?.role === "owner";
  const job = status?.liveJob;

  async function rebuild() {
    setAsking(true);
    const { error } = await call("rebuild", { body: {} });
    toast(!error ? "Đã gọi dựng lại staging." : error === "paused" ? "Tự đưa lên staging đang tạm dừng nên chưa dựng lại được." : "Chưa gọi được lần dựng. Thử lại sau.");
    await look();
    setAsking(false);
  }

  return (
    <div className="drafts" role="group" aria-label="Tình trạng site">
      {failed && <p className="group__note">Chưa tải được trạng thái. <button type="button" className="link" onClick={look}>Thử lại</button></p>}
      {!status && !failed && <Loading />}
      {status && <>
        {!status.cmsLive && <p className="note">CMS chưa bật: staging và site chính còn dựng từ code, nội dung lưu ở đây chưa lên hai nơi đó.</p>}
        <dl className="status__sites">
          <div><dt>Staging</dt><dd><span>{stagingText(status)}</span><small>Phiên bản: {versionOf(status.staging)}</small></dd></div>
          <div><dt>Site chính</dt><dd>
            <span>{liveText(status)}</span>
            <small>Phiên bản: {versionOf(status.live)}</small>
            {job && job.phase !== "done" && <small>
              {job.phase === "failed" && `${job.kind === "release" ? "Lần phát hành" : "Lần quay về"} gần nhất lỗi. ${stopText(job.reason)} `}
              {job.url && <a className="link" href={job.url} target="_blank" rel="noopener noreferrer">Xem trên GitHub</a>}
            </small>}
          </dd></div>
        </dl>
        <Paused status={status} owner={owner} />
        <div className="trash__does">
          <ReleaseButton size="s" />
          <Button size="s" label="So với site chính" onClick={() => focusPanel("compare")} />
          {origin && <Button size="s" label="Mở staging" onClick={() => window.open(origin, "_blank", "noopener")} />}
          {status.cmsLive && <Button size="s" label="Dựng lại" busy={asking} onClick={rebuild} />}
        </div>
        {status.held.length > 0 && <>
          <h3>Chờ xử lý media xong mới lên staging</h3>
          <ul className="status">
            {status.held.map(({ type, id, name }) => <li key={`${type}:${id}`}><button type="button" className="link" onClick={() => open(type, id)}>{nameOf(type, { id, name })}</button></li>)}
          </ul>
        </>}
        <h3>Lần dựng gần nhất</h3>
        {status.runs ? <ul className="status">
          {status.runs.map((run) => (
            <li key={run.id}>
              <a className="link" href={run.html_url} target="_blank" rel="noopener noreferrer">{run.display_title}</a>
              <small>{runText(run)} · {time(run.created_at)}</small>
            </li>
          ))}
        </ul> : <p className="group__note">Không đọc được GitHub.</p>}
        <Rollback status={status} owner={owner} />
      </>}
    </div>
  );
}
