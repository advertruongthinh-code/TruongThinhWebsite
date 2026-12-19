// Hosted minute budget of the account (scripts/tooling/pc-ci/README.md "Ngân sách"): merge-gate converts the billing usage to Linux
// minutes, forecasts the month and writes the issue that card-report prints; card-report also sums artifact storage.
import assert from "node:assert/strict";
import { test } from "node:test";
import { actionsMinutes, artifactLine, budgetLine, budgetTitle, forecast } from "../../scripts/ci/budget.mjs";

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

test("a normal month projects used / days elapsed x days in month (07:00 Vietnam is 00:00 UTC)", () => {
  const result = forecast({ now: at("2026-12-11T00:00:00Z"), used: { TruongThinhWebsite: 400, PrintWork: 100 } });
  assert.equal(result.perRepo.TruongThinhWebsite, 1240);
  assert.equal(result.perRepo.PrintWork, 310);
  assert.equal(result.total, 1550);
  assert.equal(result.red, false);
});

// The month CI moves to the PC projects at the old rate too (a possible false red; batched deploys are on then anyway).
test("day 2 is never red; from day 3 a forecast over 1700 is red", () => {
  assert.equal(forecast({ now: at("2026-12-02T12:00:00Z"), used: { TruongThinhWebsite: 500 } }).red, false);
  // 120 minutes billed in the 2 full days before the day-3 round: 1860 projected.
  assert.equal(forecast({ now: at("2026-12-03T00:00:00Z"), used: { TruongThinhWebsite: 120 } }).red, true);
  assert.equal(forecast({ now: at("2026-12-03T00:00:00Z"), used: { TruongThinhWebsite: 100 } }).red, false);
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
