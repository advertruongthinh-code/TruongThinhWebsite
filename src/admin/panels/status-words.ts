// The words of the Trạng thái panel and the release dialog, and the warnings under the top bar (cms-editor-ops R1, R2, R7), from an answer of `build-status`. No DOM and no React: tests read them in Node.
import { time } from "../dom.js";

/** The build a site runs; null where it does not say. */
type Site = { commit: string | null; snapshotId: string | null; snapshotAt: string | null; version: string | null };
/** What the deploy job writes about one build; the live site has the same in `releases`. */
export type Marker = { at?: string; commit?: string; snapshotId?: string | null; versionId?: string };
/** `content`: what staging shows on the code of the live site; `all`: the code too, owner only. */
export type Scope = "content" | "all";
export type BuildStatus = {
  cmsLive: boolean; paused: boolean; dispatchError: string | null; stagingBehind: boolean;
  contentBuild: "pending" | "failed" | "idle"; buildRun: { status: string } | null;
  staging: Site | null; live: Site | null; deployments: Marker[]; releases: Marker[];
  releaseBlock: Record<Scope, string | null>;
  liveJob: { kind: "release" | "rollback"; phase: "running" | "done" | "failed" | null; reason: string | null; at: string; url: string | null } | null;
  held: { type: string; id: string; name: string | null; pending: number }[];
  rollbackRuns: { id: number; status: string; conclusion: string | null; html_url: string }[] | null;
  cronAt: string | null; cronStale: boolean; tokenExpiresAt: string | null; backupAt: string | null;
  accessDrift?: { onlyAccess: string[]; onlyAccounts: string[] } | null; // for the owner only
  runs: { id: number; status: string; conclusion: string | null; display_title: string; created_at: string; html_url: string }[] | null;
};

/** The number of the build that a site runs (versioning R4); a build from before the numbers has none. */
export const versionOf = (site: Pick<Site, "version"> | null | undefined) => (site ? site.version ?? "chưa đánh số" : "chưa đọc được");
export const same = (a: Pick<Marker, "commit" | "snapshotId"> | Site, b: Site) => a.commit === b.commit && (a.snapshotId ?? null) === (b.snapshotId ?? null);
/** When the build that a site runs went up. The newest marker may be of another build: a rollback writes none. */
export const upSince = (site: Site, markers: Marker[]) => time(markers.find((marker) => same(marker, site))?.at);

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

const BLOCKS: Record<string, string> = {
  "cms-not-live": "CMS chưa bật",
  paused: "Đang tạm dừng sau khi quay về bản trước",
  "staging-unreadable": "Chưa đọc được staging, thử lại sau",
  "staging-changed": "Staging vừa có bản mới. Xem lại danh sách rồi bấm lần nữa",
  "staging-behind": "Chờ staging cập nhật xong",
  "staging-failed": "Lần dựng gần nhất bị lỗi",
  "live-unreadable": "Chưa đọc được site chính, thử lại sau",
  "needs-code": "Cần owner phát hành code mới trước",
  "release-running": "Site chính đang phát hành hoặc quay về bản trước",
};
/** Why a release cannot go: a code of `releaseBlock`, or what `release` answered. */
export const blockText = (code: string, scope: Scope) => (code === "already-released"
  ? scope === "content" ? "Site chính đã có nội dung mới nhất" : "Site chính đã là bản này" : BLOCKS[code] ?? "Chưa phát hành được, thử lại sau");

const STOPS: Record<string, string> = {
  "staging-changed": "Staging vừa có bản mới. Xem lại rồi phát hành lại.",
  "snapshot-changed": "Nội dung vừa có thay đổi mới. Chờ staging cập nhật rồi phát hành lại.",
  "ci-red": "Bản code này chưa qua kiểm tra trên GitHub.",
  cancelled: "Lần chạy bị hủy trên GitHub.",
  unknown: "Không đọc được kết quả trên GitHub.",
};
/** Why the last job on the live site stopped. */
export const stopText = (reason: string | null) => STOPS[reason ?? ""] ?? "Dựng hoặc deploy lỗi, thử lại; vẫn lỗi thì báo owner.";

const DAY_MS = 86_400_000;
/** What someone must look at; `panel` tells where. Staff hear only of the build. */
export function warningsOf(status: BuildStatus, owner: boolean, now = Date.now()) {
  const { contentBuild, dispatchError, cronAt, cronStale, tokenExpiresAt, backupAt, accessDrift } = status;
  const drift = accessDrift ? accessDrift.onlyAccess.length + accessDrift.onlyAccounts.length : 0;
  const backupDays = backupAt ? (now - Date.parse(backupAt)) / DAY_MS : 0;
  const all: ({ text: string; panel?: "status" | "settings" } | false)[] = [
    contentBuild === "failed" && { text: "Lần đưa lên staging gần nhất bị lỗi.", panel: "status" },
    owner && Boolean(dispatchError) && { text: "CMS chưa gọi được lần dựng, đang tự thử lại mỗi 5 phút." },
    owner && cronStale && cronAt !== null && { text: `Cron của CMS không chạy từ ${time(cronAt)}: lần lưu tự gọi dựng thay Cron. Kiểm tra Triggers của Worker.` },
    owner && tokenExpiresAt !== null && Date.parse(tokenExpiresAt) - now < 14 * DAY_MS && { text: `Token GitHub hết hạn ngày ${time(tokenExpiresAt).slice(0, 10)}. Tạo token mới và nhập lại secret.` },
    owner && backupDays > 2 && { text: `Bản sao lưu gần nhất đã ${Math.floor(backupDays)} ngày. Kiểm tra sao lưu.` },
    owner && drift > 0 && { text: `Danh sách đăng nhập lệch với bảng tài khoản: ${drift} email.`, panel: "settings" },
  ];
  return all.filter((one) => !!one);
}
