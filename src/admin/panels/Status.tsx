// Trạng thái panel (cms-editor-ops R1): what staging and the live site run, the latest builds, and what waits for its media.
import { useEffect, useRef, useState } from "react";
import { call } from "../api.js";
import { toast, useApp } from "../app/store.ts";
import { time } from "../dom.js";
import { Button } from "../ui/Button.tsx";
import { nameOf } from "./content-records.ts";
import { isBusy, liveText, runText, stagingText, type BuildStatus } from "./status-words.ts";

const BUSY_MS = 15_000;
const IDLE_MS = 60_000;

/** The answer of `build-status`, asked again while the panel is in sight and the browser tab is open. */
function useStatus(panel: { current: HTMLElement | null }) {
  const [state, setState] = useState<{ status: BuildStatus | null; failed: boolean }>({ status: null, failed: false });
  const look = useRef(async () => {});
  useEffect(() => {
    const gone = new AbortController();
    let seen = false;
    let turn = 0;
    let timer: ReturnType<typeof setTimeout>;
    look.current = async () => {
      clearTimeout(timer);
      const mine = turn += 1;
      if (!seen || document.hidden) return;
      const { error, data } = await call("build-status");
      if (mine !== turn || gone.signal.aborted) return;
      setState((now) => ({ status: error ? now.status : data, failed: Boolean(error) }));
      timer = setTimeout(() => look.current(), !error && isBusy(data) ? BUSY_MS : IDLE_MS);
    };
    const observer = new IntersectionObserver((entries) => {
      seen = entries.at(-1)!.isIntersecting;
      void look.current();
    });
    observer.observe(panel.current!);
    document.addEventListener("visibilitychange", () => void look.current(), { signal: gone.signal });
    return () => {
      gone.abort();
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);
  return { ...state, look: () => look.current() };
}

export function Status({ open }: { open: (type: string, id: string) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const { status, failed, look } = useStatus(panel);
  const [asking, setAsking] = useState(false);
  const origin = useApp().user?.stagingOrigin;

  async function rebuild() {
    setAsking(true);
    const { error } = await call("rebuild", { body: {} });
    toast(!error ? "Đã gọi dựng lại staging." : error === "paused" ? "Tự đăng đang tạm dừng nên chưa dựng lại được." : "Chưa gọi được lần dựng. Thử lại sau.");
    await look();
    setAsking(false);
  }

  return (
    <div ref={panel} className="drafts" role="group" aria-label="Trạng thái">
      {failed && <p className="group__note">Chưa tải được trạng thái. <button type="button" className="link" onClick={look}>Thử lại</button></p>}
      {!status && !failed && <p className="group__note">Đang tải</p>}
      {status && <>
        {!status.cmsLive && <p className="note">CMS chưa bật: staging và site chính còn dựng từ code, nội dung lưu ở đây chưa lên hai nơi đó.</p>}
        <dl className="status__sites">
          <div><dt>Staging</dt><dd>{stagingText(status)}</dd></div>
          <div><dt>Site chính</dt><dd>{liveText(status)}</dd></div>
        </dl>
        <div className="trash__does">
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
      </>}
    </div>
  );
}
