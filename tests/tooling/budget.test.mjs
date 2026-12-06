// Hosted minute budget of the account (docs/operations/pc-ci.md "Ngân sách"): merge-gate converts the billing usage to Linux
// minutes, forecasts the month and writes the issue that card-report prints; card-report also sums artifact storage.
import assert from "node:assert/strict";
import { test } from "node:test";
import { actionsMinutes, artifactLine, budgetLine, budgetTitle, forecast, hostedJobMinutes } from "../../scripts/ci/budget.mjs";

const at = (iso) => new Date(iso);

test("usage items become Linux minutes per repository: Windows counts twice, macOS ten times, other products are ignored", () => {
  const items = [
    { product: "actions", sku: "actions_linux", quantity: 100, unitType: "minutes", repositoryName: "TruongThinhWebsite" },
    { product: "Actions", sku: "actions_windows", quantity: 10, unitType: "minutes", repositoryName: "advertruongthinh-code/PrintWork" },
    { product: "actions", sku: "actions_macos", quantity: 1, unitType: "minutes", repositoryName: "PrintWork" },
    { product: "actions", sku: "actions_storage", quantity: 5, unitType: "GigabyteHours", repositoryName: "PrintWork" },
    { product: "packages", sku: "x", quantity: 99, unitType: "minutes", repositoryName: "PrintWork" },
  ];
  assert.deepEqual(actionsMinutes(items), { TruongThinhWebsite: 100, PrintWork: 30 });
});

test("a normal month projects used / day x days in month", () => {
  const result = forecast({ now: at("2026-12-10T12:00:00Z"), used: { TruongThinhWebsite: 400, PrintWork: 100 } });
  assert.equal(result.perRepo.TruongThinhWebsite, 1240);
  assert.equal(result.perRepo.PrintWork, 310);
  assert.equal(result.total, 1550);
  assert.equal(result.red, false);
});

test("day 2 is never red; from day 3 a forecast over 1700 is red", () => {
  assert.equal(forecast({ now: at("2026-12-02T12:00:00Z"), used: { TruongThinhWebsite: 500 } }).red, false);
  assert.equal(forecast({ now: at("2026-12-03T12:00:00Z"), used: { TruongThinhWebsite: 200 } }).red, true);
  assert.equal(forecast({ now: at("2026-12-03T12:00:00Z"), used: { TruongThinhWebsite: 150 } }).red, false);
});

test("transition month: the website part after switchedAt drops the one-time minutes before projecting, then adds them back", () => {
  const marks = { switchedAt: { at: "2026-12-11T00:00:00Z", used: { TruongThinhWebsite: 300 } } };
  // 10 days since the mark, 140 used since, 100 of them one-time: rate 4 per day over the 21 days from the mark.
  const result = forecast({ now: at("2026-12-21T00:00:00Z"), used: { TruongThinhWebsite: 440 }, marks, oneTime: 100 });
  assert.equal(result.perRepo.TruongThinhWebsite, 300 + 4 * 21 + 100);
});

test("PrintWork after the move: under 3 days at the new rate uses 332 a month for the days left", () => {
  const marks = { printworkMovedAt: { at: "2026-12-20T00:00:00Z", used: { PrintWork: 600 } } };
  const result = forecast({ now: at("2026-12-21T00:00:00Z"), used: { PrintWork: 610 }, marks });
  assert.equal(Math.round(result.perRepo.PrintWork), Math.round(610 + (332 / 31) * 11));
  const later = forecast({ now: at("2026-12-25T00:00:00Z"), used: { PrintWork: 650 }, marks });
  assert.equal(later.perRepo.PrintWork, 650 + (50 / 5) * 7);
});

test("a mark from an earlier month is ignored", () => {
  const marks = { switchedAt: { at: "2026-11-20T00:00:00Z", used: { TruongThinhWebsite: 10 } } };
  assert.equal(forecast({ now: at("2026-12-10T12:00:00Z"), used: { TruongThinhWebsite: 400 }, marks, oneTime: 50 }).perRepo.TruongThinhWebsite, 1240);
});

test("hosted job minutes round up per job and count only ubuntu-latest jobs", () => {
  const jobs = [
    { labels: ["ubuntu-latest"], started_at: "2026-12-08T00:00:00Z", completed_at: "2026-12-08T00:01:01Z" },
    { labels: ["ubuntu-latest"], started_at: "2026-12-08T00:00:00Z", completed_at: "2026-12-08T00:00:20Z" },
    { labels: ["self-hosted", "tt-pc"], started_at: "2026-12-08T00:00:00Z", completed_at: "2026-12-08T00:09:00Z" },
    { labels: ["ubuntu-latest"], started_at: "2026-12-08T00:00:00Z", completed_at: null },
  ];
  assert.equal(hostedJobMinutes(jobs), 3);
});

test("the budget issue title names the month", () => {
  assert.equal(budgetTitle(at("2026-12-07T00:00:00Z")), "Ngân sách Actions 2026-12");
});

test("card-report prints the forecast line and warns when the issue is older than 48 hours", () => {
  const issue = { body: "x\n\nDự báo: 1550 phút (xanh)\n", updated_at: "2026-12-08T00:00:00Z", html_url: "https://example.test/1" };
  assert.match(budgetLine(issue, at("2026-12-09T00:00:00Z")), /^Ngân sách Actions: Dự báo: 1550 phút \(xanh\)/);
  assert.match(budgetLine(issue, at("2026-12-10T01:00:00Z")), /cũ hơn 48 giờ/);
  assert.match(budgetLine(null, at("2026-12-10T01:00:00Z")), /không có issue/);
});

test("artifact storage: total of unexpired artifacts against 500 MB, red over 400 MB", () => {
  const mb = 1024 * 1024;
  const ok = artifactLine([{ size_in_bytes: 300 * mb, expired: false }, { size_in_bytes: 900 * mb, expired: true }]);
  assert.equal(ok.red, false);
  assert.match(ok.text, /300 MB/);
  assert.equal(artifactLine([{ size_in_bytes: 401 * mb, expired: false }]).red, true);
});
