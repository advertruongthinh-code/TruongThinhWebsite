// The words of the Trạng thái panel (cms-editor-ops R1), from an answer of `build-status`. No DOM and no React: tests read them in Node.
import { time } from "../dom.js";

/** The build a site runs; null where it does not say. */
type Site = { commit: string | null; snapshotId: string | null };
/** What the deploy job writes about one build; the live site has the same in `releases`. */
type Marker = { at?: string; commit?: string; snapshotId?: string | null };
export type BuildStatus = {
  cmsLive: boolean; paused: boolean; dispatchError: string | null; stagingBehind: boolean;
  contentBuild: "pending" | "failed" | "idle"; buildRun: { status: string } | null;
  staging: Site | null; live: Site | null; deployments: Marker[]; releases: Marker[];
  liveJob: { kind: "release" | "rollback"; phase: "running" | "done" | "failed" | null } | null;
  held: { type: string; id: string; name: string | null; pending: number }[];
  runs: { id: number; status: string; conclusion: string | null; display_title: string; created_at: string; html_url: string }[] | null;
};

const same = (a: Marker | Site, b: Site) => a.commit === b.commit && (a.snapshotId ?? null) === (b.snapshotId ?? null);
/** When the build that a site runs went up. The newest marker may be of another build: a rollback writes none. */
const upSince = (site: Site, markers: Marker[]) => time(markers.find((marker) => same(marker, site))?.at);

export function stagingText({ paused, dispatchError, contentBuild, buildRun, staging, deployments, stagingBehind }: BuildStatus) {
  if (paused) return "Tạm dừng sau khi quay về bản trước.";
  if (dispatchError) return "Lỗi: CMS chưa gọi được lần dựng, đang tự thử lại mỗi 5 phút.";
  if (contentBuild === "failed") return "Lỗi: lần dựng gần nhất hỏng, nội dung mới lưu chưa lên.";
  if (contentBuild === "pending") return `${buildRun && buildRun.status !== "completed" ? "Đang dựng" : "Đang chờ"}${stagingBehind ? ", lâu hơn thường lệ." : ""}`;
  if (!staging) return "Chưa đọc được, thử lại sau.";
  const at = upSince(staging, deployments);
  return at ? `Đã lên lúc ${at}` : "Đang chạy";
}

export function liveText({ staging, live, releases, liveJob }: BuildStatus) {
  if (liveJob?.phase === "running") return liveJob.kind === "release" ? "Đang phát hành" : "Đang quay về bản trước";
  if (!live) return "Chưa đọc được, thử lại sau.";
  const at = upSince(live, releases);
  const back = liveJob?.kind === "rollback" && liveJob.phase === "done";
  const now = at ? `${back ? "Đã quay về bản" : "Bản phát hành"} lúc ${at}` : "Đang chạy";
  return staging && !same(staging, live) ? `${now} · staging có thay đổi chưa phát hành` : now;
}

const ENDS: Record<string, string> = { success: "Xong", cancelled: "Bị hủy", skipped: "Bỏ qua" };
export const runText = ({ status, conclusion }: { status: string; conclusion: string | null }) => (status === "completed" ? ENDS[conclusion ?? ""] ?? "Lỗi" : status === "in_progress" ? "Đang chạy" : "Đang chờ");
/** Something is on its way, so the panel asks more often. */
export const isBusy = ({ contentBuild, liveJob }: BuildStatus) => contentBuild === "pending" || liveJob?.phase === "running";
