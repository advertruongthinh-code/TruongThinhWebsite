// Hosted Actions minutes of the whole account (docs/operations/pc-ci.md "Ngân sách"): the free quota of 2000 Linux minutes a
// month is shared by every repository of the owner. merge-gate reads the billing usage once a day, forecasts the month and
// writes the issue "Ngân sách Actions <YYYY-MM>"; card-report prints its forecast line. Pure functions, node: only.
const DAY = 86400e3;
export const BUDGET_RED = 1700;
export const RED_FROM_DAY = 3;
// PrintWork after its Linux jobs move to the PC: about 332 hosted minutes a month (design ops#63, measured 2026-12-07).
export const PRINTWORK_AFTER_MOVE = 332;
export const WEBSITE = 'TruongThinhWebsite';
export const PRINTWORK = 'PrintWork';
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

// Billed minutes of finished hosted jobs: each job rounds up to a whole minute; jobs on the PC are free.
export const hostedJobMinutes = (jobs) => (jobs ?? [])
  .filter((job) => job.labels?.includes('ubuntu-latest') && job.started_at && job.completed_at)
  .reduce((sum, job) => sum + Math.ceil((Date.parse(job.completed_at) - Date.parse(job.started_at)) / 60e3), 0);

const monthStart = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
const monthEnd = (date) => Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);

// Forecast of the month in Linux minutes per repository and in total. A mark ({ at, used }) from this month splits a
// repository into the part before it (taken as it is) and the part after it, projected at the rate since the mark:
//   switchedAt (website, repo turned private): one-time minutes (hosted Docs and Dependabot runs until the cards move)
//     leave the rate and are added back once;
//   printworkMovedAt (PrintWork Linux jobs on the PC): under 3 days at the new rate, 332 a month for the days left.
export function forecast({ now, used = {}, marks = {}, oneTime = 0 }) {
  const day = now.getUTCDate();
  const end = monthEnd(now);
  const daysInMonth = (end - monthStart(now)) / DAY;
  const inMonth = (mark) => mark && Date.parse(mark.at) >= monthStart(now) && Date.parse(mark.at) <= now.getTime();
  const perRepo = {};
  for (const [repo, minutes] of Object.entries(used)) {
    const mark = repo === WEBSITE ? marks.switchedAt : repo === PRINTWORK ? marks.printworkMovedAt : undefined;
    if (!inMonth(mark)) {
      perRepo[repo] = (minutes / day) * daysInMonth;
      continue;
    }
    const before = mark.used?.[repo] ?? 0;
    const since = minutes - before;
    const markAt = Date.parse(mark.at);
    const daysSince = Math.max(1, (now.getTime() - markAt) / DAY);
    if (repo === WEBSITE) {
      perRepo[repo] = before + ((since - oneTime) / daysSince) * ((end - markAt) / DAY) + oneTime;
    } else {
      const rate = daysSince >= 3 ? since / daysSince : PRINTWORK_AFTER_MOVE / daysInMonth;
      perRepo[repo] = minutes + rate * ((end - now.getTime()) / DAY);
    }
  }
  const total = Object.values(perRepo).reduce((a, b) => a + b, 0);
  return { day, daysInMonth, perRepo, total, red: day >= RED_FROM_DAY && total > BUDGET_RED };
}

export const budgetTitle = (now) => `Ngân sách Actions ${now.toISOString().slice(0, 7)}`;

// Body of the monthly budget issue; card-report reads the line that starts with "Dự báo:".
export function budgetBody({ now, used, result, oneTime }) {
  const rows = Object.keys(result.perRepo).sort().map((repo) => `| ${repo} | ${Math.round(used[repo] ?? 0)} | ${Math.round(result.perRepo[repo])} |`);
  return [
    `Cập nhật bởi merge-gate lúc ${now.toISOString()} (docs/operations/pc-ci.md, mục Ngân sách).`,
    '',
    '| Repo | Đã dùng (phút Linux) | Dự báo cả tháng |',
    '| --- | --- | --- |',
    ...rows,
    '',
    `Phần một lần của tháng chuyển: ${Math.round(oneTime)} phút.`,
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
