import { useBuildStatus } from "../panels/status-store.ts";
import { warningsOf } from "../panels/status-words.ts";

/** Under the top bar (cms-editor-ops R7): what someone must do before the CMS works as it should. */
export function Warnings({ owner, reveal }: { owner: boolean; reveal: (id: string) => void }) {
  const { status } = useBuildStatus();
  const warnings = status ? warningsOf(status, owner) : [];
  if (!warnings.length) return null;
  return (
    <ul className="warnings" aria-label="Cảnh báo">
      {warnings.map(({ text, panel }) => (
        <li key={text}>{text}{panel && <> <button type="button" className="link" onClick={() => reveal(panel)}>{panel === "status" ? "Xem lý do" : "Mở Tài khoản"}</button></>}</li>
      ))}
    </ul>
  );
}
