import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { startLocalWorker } from "./local-worker.mjs";

// Accounts panel (cms-editor-ops R6) on the local admin Worker (local-worker.mjs) after `pnpm cms:build`, with the account commands
// answered by an in-page fake: add, lock through the dialog, sign out, delete, last owner 409, Access 502, accessSynced false; staff see Cài đặt without accounts.
const shot = process.env.SHOT; // optional path for a 1440px screenshot of the panel
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
// The browser first: when it cannot start, no Worker is left running.
const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const localWorker = await startLocalWorker("accounts.e2e");
const { baseUrl } = localWorker;

async function open(role, fake) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  // The local Worker signs everyone in as owner; the staff case answers whoami as staff in the page.
  if (role !== "owner") await page.route("**/api/admin/whoami", (route) => route.fulfill({ json: { email: "staff@example.com", role, stagingOrigin: null, active: { mine: false, free: true, at: null }, prefs: null, firstUse: true } }));
  await page.route("**/api/admin/account-*", async (route) => {
    const command = new URL(route.request().url()).pathname.split("/").pop();
    if (role !== "owner") return route.fulfill({ status: 403, json: { error: "Forbidden" } });
    const [status, json] = fake(command, route.request().postDataJSON());
    return route.fulfill({ status, json });
  });
  // The page of a first visit answers when the case says so.
  const loaded = Promise.withResolvers();
  if (role !== "owner") await page.route("**/api/admin/get?*", async (route) => { await loaded.promise; await route.continue(); });
  await page.goto(`${baseUrl}/`);
  await page.waitForSelector(".dock-tabs [role=tab]:visible");
  return { page, errors, load: loaded.resolve };
}

const accounts = [
  { email: "owner@example.com", role: "owner", status: "active", drafts: 1, updated_at: "2026-11-23T10:00:00.000Z" },
  { email: "staff@example.com", role: "staff", status: "active", drafts: 2, updated_at: "2026-11-23T11:00:00.000Z" },
  { email: "old@example.com", role: "staff", status: "locked", drafts: 0, revokePending: true, updated_at: "2026-11-20T09:00:00.000Z" },
];
let accessDown = false;
let drift = null;
const signedOut = [];
function fake(command, body) {
  const now = new Date().toISOString();
  if (command === "account-list") return [200, { items: [...accounts].sort((a, b) => a.email.localeCompare(b.email)), me: "owner@example.com", accessDrift: drift }];
  if (command === "account-add") {
    if (accessDown) return [502, { error: "access" }];
    accounts.push({ email: body.email.trim().toLowerCase(), role: body.role, status: "active", updated_at: now });
    return [201, { email: body.email, role: body.role, status: "active" }];
  }
  const row = accounts.find((item) => item.email === body.email);
  if (command === "account-signout") {
    signedOut.push(body.email);
    return [200, { accessSynced: true }];
  }
  if (command === "account-delete") {
    if (accessDown) return [502, { error: "access" }];
    accounts.splice(accounts.indexOf(row), 1);
    return [200, { email: body.email, accessSynced: true }];
  }
  const next = { ...row, ...body };
  const owners = accounts.filter((item) => item !== row && item.role === "owner" && item.status === "active").length;
  if ((next.role !== "owner" || next.status !== "active") && owners === 0) return [409, { error: "last-owner" }];
  Object.assign(row, next, { updated_at: now });
  return [200, { ...next, accessSynced: !(next.status === "locked" && accessDown) }];
}

try {
  const { page, errors } = await open("owner", fake);
  await page.locator(".dock-strip .dock-settings").click();
  const panel = page.locator(".panel--settings").getByRole("region", { name: "Tài khoản" });
  const rows = panel.locator("tbody tr");
  const row = (email) => rows.filter({ hasText: email });
  const press = (name) => page.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 3);
  assert.equal(await rows.filter({ hasText: "Đã khóa" }).count(), 1);
  await row("old@example.com").getByText("Chưa thu hồi ở Cloudflare, đang thử lại").waitFor();
  // The owner cannot be deleted, and signs out in "Cá nhân".
  assert.deepEqual(await row("owner@example.com").getByRole("button").evaluateAll((all) => all.map((button) => button.ariaLabel)), ["Khóa owner@example.com"]);

  // Add a staff member.
  await panel.getByLabel("Email Google").fill("New.Person@Example.com");
  await panel.getByRole("button", { name: "Thêm" }).click();
  await row("new.person@example.com").waitFor();

  // Access down: add answers 502, the list does not change.
  accessDown = true;
  await panel.getByLabel("Email Google").fill("late@example.com");
  await panel.getByRole("button", { name: "Thêm" }).click();
  await panel.getByText("Chưa đổi được quyền đăng nhập, thử lại sau.").waitFor();
  assert.equal(await rows.count(), 4);

  // Lock with Access down: confirm dialog, row locked, warning with "Thử lại"; retry after Access is back clears it.
  const staff = row("staff@example.com");
  await staff.getByRole("button", { name: "Khóa" }).click();
  await press("Khóa");
  await staff.getByText("Đã khóa trong CMS, chưa gỡ được khỏi đăng nhập.").waitFor();
  await staff.getByText("Đã khóa", { exact: true }).waitFor();
  // The warning comes back after a reload, from what the server knows.
  drift = { at: "2026-11-21T03:00:00.000Z", onlyAccounts: [], onlyAccess: ["staff@example.com"] };
  await page.reload();
  await page.locator(".dock-strip .dock-settings").click();
  await staff.getByText("Đã khóa trong CMS, chưa gỡ được khỏi đăng nhập.").waitFor();
  accessDown = false;
  drift = null;
  await staff.getByRole("button", { name: "Thử lại" }).click();
  await staff.getByText("Đã khóa trong CMS").waitFor({ state: "detached" });

  // Try to lock the only active owner: 409 sentence, nothing changes.
  const me = row("owner@example.com");
  await me.getByRole("button", { name: "Khóa" }).click();
  await press("Khóa");
  await panel.getByText("Phải còn ít nhất một owner đang mở.").waitFor();
  await me.getByText("Đang mở", { exact: true }).waitFor();

  // Reopen a locked person.
  await row("old@example.com").getByRole("button", { name: "Mở lại" }).click();
  await row("old@example.com").getByText("Đang mở", { exact: true }).waitFor();

  // Sign a person out everywhere (cms-account R2): the dialog first, and the account stays open.
  await row("old@example.com").getByRole("button", { name: "Đăng xuất old@example.com khỏi mọi máy" }).click();
  await press("Hủy");
  assert.deepEqual(signedOut, []);
  await row("old@example.com").getByRole("button", { name: "Đăng xuất old@example.com khỏi mọi máy" }).click();
  await press("Đăng xuất");
  await page.getByText("Đã đăng xuất old@example.com khỏi mọi máy.").waitFor();
  assert.deepEqual(signedOut, ["old@example.com"]);
  await row("old@example.com").getByText("Đang mở", { exact: true }).waitFor();

  // Delete (cms-account R7): the dialog says how many drafts go with the account; a refusal keeps the row.
  accessDown = true;
  await staff.getByRole("button", { name: "Xóa staff@example.com" }).click();
  await page.getByRole("alertdialog").getByText("Còn 2 nháp chưa lưu của người này sẽ mất.").waitFor();
  await press("Xóa");
  await panel.getByText("Chưa đổi được quyền đăng nhập, thử lại sau.").waitFor();
  assert.equal(await staff.count(), 1);
  accessDown = false;
  await staff.getByRole("button", { name: "Xóa staff@example.com" }).click();
  await press("Xóa");
  await staff.waitFor({ state: "detached" });
  assert.equal(await rows.count(), 3);

  // Emails never reach localStorage.
  assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes("example.com"));
  if (shot) {
    await panel.getByLabel("Email Google").fill("");
    await page.screenshot({ path: shot });
  }
  assert.deepEqual(errors, []);

  const staffView = await open("staff", fake);
  await staffView.page.locator(".dock-strip .dock-settings").click();
  const settings = staffView.page.locator(".panel--settings");
  await settings.getByText("Nhân viên", { exact: true }).waitFor();
  await settings.getByRole("heading", { name: "Profile màn hình" }).waitFor();
  assert.equal(await settings.getByRole("region", { name: "Tài khoản" }).count(), 0);
  // Trang chủ that is there late fills its tab behind Cài đặt, not in front of it (cms-layout R13).
  staffView.load();
  await staffView.page.locator(".dock-inner .dv-tab", { hasText: "Trang chủ" }).waitFor();
  assert.equal(await settings.getByText("Nhân viên", { exact: true }).isVisible(), true);
  console.log("accounts e2e ok");
} finally {
  localWorker.stop();
  await browser.close();
}
