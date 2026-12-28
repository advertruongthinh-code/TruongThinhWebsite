// "Quay về bản trước" of the panels Trạng thái and So sánh (cms-editor-ops R3): the builds a site had, and for the owner the way back to one.
import { useState } from "react";
import { call } from "../api.js";
import { toast } from "../app/store.ts";
import { time } from "../dom.js";
import { look } from "../panels/status-store.ts";
import { runText, same, type BuildStatus, type Marker } from "../panels/status-words.ts";
import { Button } from "../ui/Button.tsx";
import { Confirm } from "../ui/Confirm.tsx";

type Target = "staging" | "production";
const REFUSED: Record<string, string> = {
  version: "Bản này không quay về được nữa. Chọn bản khác.",
  "release-running": "Site chính đang có một lần phát hành chưa xong. Chờ xong, hoặc hủy nó trên GitHub, rồi bấm lại.",
};
const failed = (error: string) => REFUSED[error] ?? "Chưa gọi được GitHub. Thử lại sau.";

/** Staging has stopped taking what is saved, until the owner lets it go on. */
export function Paused({ status, owner }: { status: BuildStatus; owner: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = status.rollbackRuns?.[0];
  if (!status.paused) return null;
  async function resume() {
    setBusy(true);
    const { error } = await call("resume-publish", { body: {} });
    toast(error ? "Chưa tiếp tục được. Thử lại sau." : "Đã tiếp tục đưa lên staging, đang dựng lại.");
    await look();
    setBusy(false);
  }
  return (
    <div className="note">
      Nội dung lưu bây giờ chưa lên staging. Sửa xong chỗ lỗi thì bấm Tiếp tục đưa lên staging.
      {run && <> Lần quay về: <a className="link" href={run.html_url} target="_blank" rel="noopener noreferrer">{runText(run)}</a>.</>}
      {owner && <div className="trash__does"><Button size="s" label="Tiếp tục đưa lên staging" busy={busy} onClick={resume} /></div>}
    </div>
  );
}

export function Rollback({ status, owner, open }: { status: BuildStatus; owner: boolean; open?: boolean }) {
  const [asking, setAsking] = useState<{ target: Target; marker: Marker } | null>(null);
  async function back({ target, marker }: NonNullable<typeof asking>) {
    const { error } = await call("rollback", { body: { versionId: marker.versionId, target } });
    toast(error ? failed(error) : target === "staging" ? "Đang quay staging về bản trước. Tự đưa lên staging đã tạm dừng." : "Đang quay site chính về bản trước.");
    await look();
  }
  const list = (target: Target, title: string, markers: Marker[]) => markers.length > 0 && (
    <details open={open}>
      <summary>{title}</summary>
      <ul className="status">
        {markers.map((marker, index) => {
          const site = target === "staging" ? status.staging : status.live;
          const runs = site ? same(marker, site) : false;
          return (
            <li key={marker.versionId ?? index}>
              {time(marker.at)}
              <small>{[marker.commit?.slice(0, 7), marker.snapshotId?.slice(0, 8), runs && "đang chạy"].filter(Boolean).join(" · ")}</small>
              {/* Not to the one that runs; the server also refuses the newest build of staging. */}
              {owner && marker.versionId && !runs && !(target === "staging" && index === 0) && (
                <div className="trash__does"><Button size="s" label={`Quay ${target === "staging" ? "staging" : "site chính"} về bản này`} onClick={() => setAsking({ target, marker })} /></div>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
  return (
    <>
      {list("staging", "Các bản trước của staging", status.deployments)}
      {list("production", "Các bản trước của site chính", status.releases)}
      {asking && (
        <Confirm stay="Để nguyên" go="Quay về bản này" onGo={() => void back(asking)} onClose={() => setAsking(null)}
          text={asking.target === "staging"
            ? `Staging quay về bản lên lúc ${time(asking.marker.at)}. Nội dung trong CMS giữ nguyên, nhưng những gì lưu sau đó chưa lên staging, tới khi bấm "Tiếp tục đưa lên staging".`
            : `Khách sẽ thấy site chính như bản phát hành lúc ${time(asking.marker.at)}, sau vài phút. Staging và nội dung trong CMS không đổi.`} />
      )}
    </>
  );
}
