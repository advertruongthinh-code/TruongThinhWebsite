// Daily report on the pinned status issue (#1668): card-report.mjs keeps one marked comment on issue #1325 with the PRs
// merged in the last 24 hours, the CI green rate and the needs:owner queue, and labels the issue `stale` while no scheduled
// (nightly) ci.yml run started in 48 hours. Pure: card-report.mjs reads and writes GitHub.
export const STATUS_ISSUE = 1325;
export const MARK = "<!-- daily-report -->";
export const STALE = "stale";

export const nightlyStale = (createdAt, now = Date.now()) => !createdAt || now - Date.parse(createdAt) > 48 * 3600e3;

// `merged`: [{ number, title }]; `runs`: completed ci.yml runs of the day; `queue`: open issues and PRs with needs:owner.
export function dailyBody({ date, merged, runs, queue, nightlyAt, now = Date.now() }) {
  const green = runs.filter((run) => run.conclusion === "success").length;
  const counted = runs.filter((run) => ["success", "failure"].includes(run.conclusion)).length;
  const list = (items) => items.map((item) => `#${item.number} ${item.title.replaceAll("\n", " ").slice(0, 80)}`).join("; ") || "không";
  return [
    MARK,
    `Báo cáo ngày ${date} (card-report.yml, sửa mỗi đêm):`,
    `- PR đã merge trong 24 giờ: ${list(merged)}`,
    `- CI xanh: ${counted ? `${green}/${counted} lượt (${Math.round((100 * green) / counted)}%)` : "không có lượt nào xong"}`,
    `- Chờ owner (needs:owner): ${list(queue)}`,
    `- Nightly gần nhất: ${nightlyAt ?? "không thấy"}${nightlyStale(nightlyAt, now) ? " (quá 48 giờ: nhãn stale)" : ""}`,
  ].join("\n");
}
