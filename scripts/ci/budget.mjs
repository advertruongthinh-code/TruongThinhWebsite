// Hosted Actions minutes of the whole account (scripts/tooling/pc-ci/README.md "Ngân sách"): the free quota of 2000 Linux minutes a
// month is shared by every repository of the owner. merge-gate reads the billing usage once a day, forecasts the month and
// writes the issue "Ngân sách Actions <YYYY-MM>"; card-report prints its forecast line. Pure functions, node: only.
export const BUDGET_RED = 1700;
export const RED_FROM_DAY = 3;
export const ARTIFACT_QUOTA_MB = 500;
export const ARTIFACT_RED_MB = 400;

const repoName = (name) => String(name ?? '').split('/').pop();
// Windows minutes bill twice, macOS ten times (GitHub billing multipliers).
const multiplier = (sku) => (/windows/i.test(sku) ? 2 : /mac/i.test(sku) ? 10 : 1);

// Billing usage items of product Actions, unit minutes, as Linux minutes per repository (short name).
export function actionsMinutes(items) {
  const used = {};
  for (const item of items ?? []) {
    if (!/^actions$/i.test(item.product ?? '') || !/minute/i.test(item.unitType ?? '')) continue;
    const repo = repoName(item.repositoryName);
    used[repo] = (used[repo] ?? 0) + item.quantity * multiplier(item.sku ?? '');
  }
  return used;
}

// Forecast of the month in Linux minutes per repository and in total: used / days elapsed x days in month. In the month CI moves
// to the PC the old rate inflates it; batched staging deploys are on in that window anyway (scripts/tooling/pc-ci/README.md).
export function forecast({ now, used = {} }) {
  const day = now.getUTCDate();
  const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  // Days elapsed, not the calendar day: the 07:00 Vietnam round is 00:00 UTC, when only day - 1 days are billed.
  const elapsed = Math.max(1 / 24, (now.getTime() - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) / 86400e3);
  const perRepo = Object.fromEntries(Object.entries(used).map(([repo, minutes]) => [repo, (minutes / elapsed) * daysInMonth]));
  const total = Object.values(perRepo).reduce((a, b) => a + b, 0);
  return { day, daysInMonth, perRepo, total, red: day >= RED_FROM_DAY && total > BUDGET_RED };
}

export const budgetTitle = (now) => `Ngân sách Actions ${now.toISOString().slice(0, 7)}`;
// One lookup of the month's issue for merge-gate and card-report, whatever the number of other issues.
export const budgetSearch = (repo, title) => `/search/issues?q=${encodeURIComponent(`repo:${repo} is:issue in:title "${title}"`)}&per_page=5`;

// Body of the monthly budget issue; card-report reads the line that starts with "Dự báo:".
export function budgetBody({ now, used, result }) {
  const rows = Object.keys(result.perRepo).sort().map((repo) => `| ${repo} | ${Math.round(used[repo] ?? 0)} | ${Math.round(result.perRepo[repo])} |`);
  return [
    `Cập nhật bởi merge-gate lúc ${now.toISOString()} (scripts/tooling/pc-ci/README.md, mục Ngân sách).`,
    '',
    '| Repo | Đã dùng (phút Linux) | Dự báo cả tháng |',
    '| --- | --- | --- |',
    ...rows,
    '',
    `Dự báo: ${Math.round(result.total)} phút (${result.red ? 'đỏ' : 'xanh'}, ngưỡng ${BUDGET_RED} từ ngày ${RED_FROM_DAY})`,
    '',
  ].join('\n');
}

// One summary line for card-report from the month's budget issue; stale over 48 hours means the PC was off.
export function budgetLine(issue, now) {
  if (!issue) return 'Ngân sách Actions: không có issue tháng này (merge-gate chưa chạy hoặc PC tắt).';
  const line = issue.body?.match(/^Dự báo: .+$/m)?.[0] ?? 'không có dòng Dự báo';
  const stale = now.getTime() - Date.parse(issue.updated_at) > 48 * 3600e3;
  return `Ngân sách Actions: ${line}${stale ? ' - cảnh báo: issue cũ hơn 48 giờ (PC tắt?)' : ''} - ${issue.html_url}`;
}

// Storage of artifacts not yet expired against the 500 MB of the Free plan.
export function artifactLine(artifacts) {
  const mb = Math.round((artifacts ?? []).filter((a) => !a.expired).reduce((sum, a) => sum + a.size_in_bytes, 0) / (1024 * 1024));
  const red = mb > ARTIFACT_RED_MB;
  return { red, text: `Dung lượng artifact: ${mb} MB / ${ARTIFACT_QUOTA_MB} MB${red ? ` (đỏ, trên ${ARTIFACT_RED_MB} MB)` : ''}` };
}
