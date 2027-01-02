import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { SLOTS } from "../../src/cms/slots.generated.ts";
import { startLocalWorker } from "./local-worker.mjs";

// Editor frame, dock and Content panel (cms-editor R1, R2, cms-layout R1 to R11, R13 to R15, CMS plan E12) on the local admin Worker with a
// D1 seeded from the repo (local-worker.mjs): run after `pnpm cms:build`.
// The first argument names the part to run, `content` or `layout`: CI runs the two next to each other (tests/ci-suites.json).
// The local Worker signs everyone in as owner (CMS_LOCAL_ADMIN_EMAIL), so the staff case answers whoami as staff in the page.
/* global window */
const [PART] = process.argv.slice(2);
assert.ok(["content", "layout"].includes(PART), "node tests/admin/editor.e2e.mjs content|layout");
const shots = process.env.SHOTS; // optional folder for 1440px screenshots
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");

// The browser first: when it cannot start, no Worker is left running.
const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const localWorker = await startLocalWorker("editor.e2e");
const { baseUrl } = localWorker;
const errors = [];
const failed = []; // the names of the cases that failed
const FREE = { mine: false, free: true, at: null };
const WHOAMI = await (await fetch(`${baseUrl}/api/admin/whoami`)).json();

// Drafts are on the server by account (cms-account R5), so a new browser starts with the ones of the case before unless they go first.
async function dropDrafts() {
  for (const { type, id } of await (await fetch(`${baseUrl}/api/admin/draft-list`)).json()) {
    await fetch(`${baseUrl}/api/admin/draft-delete`, { method: "POST", headers: { "Content-Type": "application/json", Origin: baseUrl }, body: JSON.stringify({ type, id }) });
  }
}
const DRAFTS = `tt-cms-draft:${WHOAMI.accountKey}:`;
const draftHere = (page, id) => page.evaluate((key) => localStorage.getItem(key), `${DRAFTS}news:${id}`);

// An account starts with the left edge on its strip (cms-layout R5). Most cases work in its panels, so their account has it open, where a
// window has the room for both edges.
// The branches of Nội dung all start closed; the lists that most cases work in are open too.
const FIRST = { workspace: { v: 1, dockview: "8.11", layout: {}, canvas: {}, edges: {}, tree: ["projects", "projects:residential", "projects:commercial", "news", "site", "cards:signage", "cards:displays-booths"] } };
const LEFT_OPEN = { workspace: { ...FIRST.workspace, edges: { left: { state: "open", closed: "strip" } } } };
/** Drags a row of a list by its handle to where another row or point is; `look` runs before the release. */
async function dragRow(page, row, to, look, handle = row.locator(".drag-handle").first()) {
  await row.scrollIntoViewIfNeeded();
  await row.hover();
  const [from, own] = [await handle.boundingBox(), await row.boundingBox()];
  const goal = to.boundingBox ? await to.boundingBox().then(({ y }) => ({ x: from.x, y: from.y + from.height / 2 + y - own.y })) : to;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(goal.x, (from.y + goal.y) / 2, { steps: 4 });
  await page.mouse.move(goal.x, goal.y, { steps: 4 });
  await look?.();
  await page.mouse.up();
}
let firstSave; // whether the account of the page opened last got its first layout save through
async function open({ width = 1440, height = 900, screen = { width, height }, touch = false, mobile = touch, routes = {}, colorScheme = "light", keepDrafts = false, prefs = width < 1024 ? FIRST : LEFT_OPEN, chrome = browser } = {}) {
  if (!keepDrafts) await dropDrafts();
  const context = await chrome.newContext({ viewport: { width, height }, screen, colorScheme, hasTouch: touch, isMobile: mobile });
  const page = await context.newPage();
  // E2E_DELAY=<ms> answers every admin API call after a random wait up to that long, to reproduce slow-CI races locally.
  if (process.env.E2E_DELAY) await context.route("**/api/admin/**", async (route) => { await new Promise((r) => setTimeout(r, Math.random() * Number(process.env.E2E_DELAY))); return route.fallback(); });
  page.on("pageerror", (error) => errors.push(String(error)));
  // Every page of this run is the one account: the first answer says that no other place has it and that it saved nothing yet (cms-account
  // R3, R4); a reload meets the server.
  await page.route("**/api/admin/whoami", (route) => route.fulfill({ json: { ...WHOAMI, active: FREE, prefs, firstUse: [null, FIRST, LEFT_OPEN].includes(prefs) } }), { times: 1 });
  // The local Worker has no GitHub token, so after a save it warns that no build could be sent: a strip (cms-editor-ops R7) that moves the
  // dock down under the drags below, which aim at fixed places. The case of the strip gives its own answer.
  await page.route("**/api/admin/build-status", async (route) => {
    const answer = await route.fetch().then((response) => response.json()).catch(() => null); // null: the page closed meanwhile
    if (answer) await route.fulfill({ json: { ...answer, dispatchError: null } }).catch(() => {});
  });
  for (const [command, answer] of Object.entries(routes)) await page.route(`**/api/admin/${command}*`, answer);
  firstSave = page.waitForResponse("**/api/admin/prefs-set").then(() => true, () => false);
  await page.goto(`${baseUrl}/`);
  return page;
}
const shot = (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
// The dock as "<area>: <tabs>", area = ws (workspace) or the edge, "[dải]" on its strip, "[tắt]" when off, "*" after a pinned tab. The right
// edge has no strip: off is what has no room.
const layoutOf = (page) => page.evaluate(() => [...globalThis.document.querySelectorAll(".dock .dv-groupview")].filter((group) => !group.querySelector(".dock-centre") && group.querySelector(".dv-tab"))
  .filter((group) => group.querySelector(".dv-tab").dataset.tabPanelId !== "workspace")
  .map((group) => `${group.dataset.edge || "ws"}${{ strip: "[dải]", off: "[tắt]" }[group.dataset.edge === "left" ? globalThis.document.querySelector(".dock").dataset.left : group.offsetWidth && group.offsetHeight ? "" : "off"] ?? ""}: `
    + [...group.querySelectorAll(".dv-tab")].map((tab) => tab.ariaLabel + (tab.querySelector("[data-pinned]") ? "*" : "")).join(","))
  .sort());
const LEFT = "Nội dung,Thư viện media,Chưa lưu,Tình trạng site,Nhật ký,Thùng rác";
const RIGHT = "Thuộc tính,Chỗ cần sửa";
const DEFAULT_EDGES = [`left: ${LEFT}`, "right: Asset", `right: ${RIGHT}`]; // Asset over the others (R14)
const FIRST_EDGES = [`left[dải]: ${LEFT}`, ...DEFAULT_EDGES.slice(1)]; // of an account without a saved layout, and of Mặc định (R5)
const RIGHT_OFF = ["right[tắt]: Asset", `right[tắt]: ${RIGHT}`];
const NO_RECORD = [`left: ${LEFT}`, ...RIGHT_OFF]; // the right edge is about the record on screen (cms-layout R5)
const edgesOf = async (page) => (await layoutOf(page)).filter((line) => !line.startsWith("ws"));
const boxOf = (page, edge, index = 0) => page.locator(`.dv-groupview[data-edge="${edge}"]`).nth(index).evaluate((node) => {
  const { left, top, right, bottom, width, height } = node.getBoundingClientRect();
  return { left, top, right, bottom, width: Math.round(width), height: Math.round(height) };
});
const edgeSize = async (page, edge) => (await boxOf(page, edge)).width;
const inWorkspace = (page) => page.locator(".dock-inner").evaluate((node) => Math.round(node.getBoundingClientRect().width));
// A panel of the left edge: its row, or its icon on the strip. One of the right edge: its tab.
// Drags a photo of the library onto a place of the page in a viewport.
// `taken`: the page may still be scrolling to the place, or drawing itself again after the last change, so wait until that very place takes it.
const dropPhoto = async (page, photo, place, taken = true) => {
  await place.scrollIntoViewIfNeeded();
  await photo.hover();
  await page.mouse.down();
  await place.hover({ force: true });
  await place.hover({ force: true }); // the page hears of the drag from the second move on
  await page.locator(".is-dragging-photo").waitFor();
  const takes = () => place.evaluate((node) => node.matches(".tt-drop"));
  for (const until = Date.now() + 15_000; taken && !await takes(); await place.hover({ force: true })) assert.ok(Date.now() < until, "the page takes no photo there");
  await page.mouse.up();
  await page.locator(".is-dragging-photo").waitFor({ state: "detached" });
};
const edgeTab = (page, name) => page.locator(`:is(.dock-tabs [role="tab"], .dv-groupview[data-edge="right"]:not([inert]) .dv-tab)[aria-label="${name}"]:visible`).first();
// Panel Asset: a group of it, by its title, and the photos of it.
const assetGroup = (page, title) => page.locator(".panel--asset .fold", { has: page.locator("summary h3", { hasText: title }) });
const assetsOf = (page, title) => assetGroup(page, title).locator(".asset__tile");
// A closed part of Thuộc tính opens by its title.
const openFold = async (page, title) => {
  const fold = page.locator(".panel--props details", { has: page.locator("summary h3", { hasText: title }) });
  if (!await fold.evaluate((node) => node.open)) await fold.locator("summary").click();
};
const tabOf = (page, id) => page.locator(`.dv-tab[data-tab-panel-id="${id}"]`);
// At rest: for `ms` nothing in the page changed and nothing with an end was in motion, so a slow machine gets the time it needs. A page that
// never rests is let through 5 seconds later. Also for "nothing happens": it is never shorter than `ms`. The map of the page does not count: it
// follows the page in the preview, which goes on loading for seconds after the editor is there.
let turns = 0;
const settled = (page, ms = 400) => page.waitForFunction(([rest, turn]) => {
  const { document, MutationObserver, performance } = globalThis;
  const now = performance.now();
  if (!globalThis.__rest) {
    const seen = globalThis.__rest = { last: now, starts: {} };
    new MutationObserver((changes) => {
      if (changes.some(({ target }) => !(target.closest ? target : target.parentElement)?.closest(".page-map"))) seen.last = performance.now();
    }).observe(document, { attributes: true, characterData: true, childList: true, subtree: true });
  }
  const seen = globalThis.__rest;
  const start = seen.starts[turn] ??= now;
  if (document.getAnimations().some((motion) => motion.playState === "running" && motion.effect?.getComputedTiming().iterations !== Infinity)) seen.last = now;
  return now - Math.max(seen.last, start) >= rest || now - start >= rest + 5000;
}, [ms, turns += 1], { polling: 50 });
// The main viewport of the preview canvas: the only one that takes the mouse (cms-viewports R10).
const MAIN = ".viewport[data-main] iframe";
const viewport = (page, name) => page.frameLocator(`iframe[title="Xem trước ${name}"]`);
const viewLabel = (page, name) => page.locator(".viewport__label", { hasText: name });
// The sash beside an edge, at rest; `drag` leaves the button down.
async function sash(page, edge, to) {
  const box = await boxOf(page, edge);
  await page.mouse.move(edge === "left" ? box.right : box.left, 450);
  await page.mouse.down();
  for (const x of to) {
    await page.mouse.move(x, 450, { steps: 6 });
    await settled(page, 60);
  }
}
const hiding = (page) => page.locator(".dock-pill.is-hiding").count();
// The open record's tab has its name, and in its description the status and "Chưa lưu n thay đổi" (cms-dock R5).
const NAME = '.dv-tab[data-tab-panel-id="record:open"] .dock-tab__name';
const nameIs = (page, name) => page.waitForFunction((text) => [...globalThis.document.querySelectorAll('.dock-inner .dv-tab[aria-selected="true"] .dock-tab__name')].some((node) => node.textContent === text), name); // a record that was edited keeps its tab, and the next one gets its own
// A record that was edited keeps its tab, so the next one would get a second tab.
const closeRecord = async (page) => {
  await tabOf(page, "record:open").focus();
  await page.keyboard.press("Delete");
  await tabOf(page, "record:open").waitFor({ state: "detached" });
};
const recordSays = (page) => tabOf(page, "record:open").getAttribute("aria-description");
const unsaved = (page, text = "Chưa lưu") => page.locator(`.dv-tab[data-tab-panel-id="record:open"][aria-description*="${text}"]`);
// The name of a page is pressed on the page, then typed in Thuộc tính.
const titleOf = async (page) => {
  const input = page.locator('.panel--props [data-field="title"] input').first();
  await page.waitForFunction((main) => {
    const { document } = globalThis;
    const name = document.querySelector('.dock-inner .dv-tab[aria-selected="true"] .dock-tab__name')?.textContent;
    return document.querySelector('.panel--props [data-field="title"] input')
      || [...document.querySelectorAll(main)].some(({ contentWindow: win }) => win?.TTOverlay && win.document.querySelector("h1")?.textContent.replace(/\s+/g, " ").trim() === name?.replace(/\s+/g, " ").trim());
  }, MAIN);
  if (!await input.count()) {
    await page.frameLocator(MAIN).first().locator("body").evaluate(() => globalThis.TTOverlay.scrollTo(0)); // the page may be at its end
    await page.frameLocator(MAIN).first().locator("h1").first().click();
  }
  await input.waitFor();
  return input;
};
// The page that Thuộc tính is about.
const inHand = (page, name, yes = true) => page.waitForFunction(([want, is]) => {
  const now = globalThis.document.querySelector(".panel--props .props__page")?.textContent;
  return now && (now === want) === is;
}, [name, yes]);
// Drags with the mouse from a locator to a point; `look` runs there, before the release.
async function drag(page, from, to, look) {
  const box = await from.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + 30, { steps: 5 });
  await settled(page, 100);
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await settled(page, 150);
  if (look) await look();
  await page.mouse.up();
  await settled(page, 600);
}
const rowNames = (page, type) => page.locator(`.row[data-type="${type}"] .row__name`).allTextContents();
const treeNames = (page) => page.getByRole("tree", { name: "Nội dung" }).getByRole("treeitem").locator(".row__name").allTextContents();
const branch = (page, key) => page.locator(`.row[data-key="${key}"]`);
// The projects are open from the start (FIRST): when their list comes during a press, the rows below move and the press opens nothing.
const projectsHere = (page) => page.locator('.row[data-type="project"]').first().waitFor();
/** "Bỏ thay đổi" asks first, wherever it is pressed (cms-editor R8). */
const confirmDrop = (page) => page.getByRole("alertdialog", { name: "Bỏ thay đổi" }).getByRole("button", { name: "Bỏ thay đổi" }).click();
const unfold = async (page, ...keys) => { for (const key of keys) if (await branch(page, key).getAttribute("aria-expanded") === "false") await branch(page, key).locator(".row__slot").click(); };
// The Worker closes a connection that was idle for 5 seconds; a call that meets that moment is reset before the Worker reads it.
const RESET = { maxRetries: 3 };
const api = async (page, command, body) => (await page.request.fetch(`${baseUrl}/api/admin/${command}`, body
  ? { ...RESET, method: "POST", data: body, headers: { Origin: baseUrl } } : RESET)).json();

parts: try {
  let page;
  // Named cases, each on a page of its own.
  const ready = async (size) => {
    page = await open(size);
    await page.locator('.row[data-type="project"]').first().waitFor();
    await nameIs(page, "Trang chủ");
    await settled(page);
  };
  // One run tells every named case that is red: a case that fails leaves the next one its own page. Five of them mean something they share
  // is down, and the run stops before the time limit of the job.
  const runCase = async (name, run, size) => {
    try {
      await ready(size);
      await run();
      assert.deepEqual(errors, []);
    } catch (error) {
      errors.length = 0;
      failed.push(name);
      console.error(`[editor.e2e] FAIL ${name}`, error);
      if (failed.length === 5) throw new Error(`five cases failed, the rest did not run: ${failed.join("; ")}`, { cause: error });
    }
    await page.context().close();
  };
  const press = async (keys) => {
    await page.keyboard.press(keys);
    await settled(page);
  };
  const edgeIs = async (edge, state, size) => {
    const now = edge === "left" ? await page.locator(".dock").getAttribute("data-left") : await edgeSize(page, edge) ? "open" : "off";
    assert.equal(now, state);
    if (size) assert.equal(await edgeSize(page, edge), size);
    assert.equal(await page.locator(".dock :is(.is-short, .is-dragged, .is-hiding)").count(), 0, "nothing stays faded, cut or armed");
  };
  const focusAt = () => page.evaluate(() => globalThis.document.activeElement.dataset.tabPanelId ?? globalThis.document.activeElement.closest(".dock-watermark")?.className ?? globalThis.document.activeElement.tagName);
  // The site opens a page behind its veil, and takes a wheel once that is gone.
  // The editor puts it back where it was as soon as it can scroll, and a frame later: a press before that lands where the page no longer is.
  const pageReady = async (frame = MAIN) => {
    await page.waitForFunction((selector) => {
      const win = globalThis.document.querySelector(selector)?.contentWindow;
      const motion = win?.TTOverlay && !win.document.documentElement.classList.contains("route-enter") && win.TruongThinhMotion;
      return motion && motion.setLogicalScroll(motion.getLogicalScroll());
    }, frame);
    await page.evaluate(() => new Promise((done) => { globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(() => done(null))); }));
  };
    const openRow = async (type, text = "") => {
    const row = page.locator(`.row[data-type="${type}"]`, { hasText: text }).first();
    await row.click();
    await row.and(page.locator('[aria-current="true"]')).waitFor();
    await pageReady();
  };
  const review = {
    // R15: a sash drag and its way back end before anything else changes the layout.
    "a key during a sash drag puts the edge back first": async () => {
      await sash(page, "left", [110]);
      await press("Control+b");
      await page.mouse.up();
      await edgeIs("left", "strip");
      await press("Control+b");
      await edgeIs("left", "open", 280);
    },
    // R15: the red and its word never lie where the area is not, on the way in, back out, or after the release.
    "the red keeps to the area": async () => {
      for (const [edge, to, back] of [["right", 1360, 1010]]) {
        await sash(page, edge, []);
        await page.evaluate((name) => {
          const { document, requestAnimationFrame, getComputedStyle } = globalThis;
          let area = document.querySelector(`.dv-groupview[data-edge="${name}"]`).closest(".dv-view"); // the whole edge, also when it has two groups
          for (let up = area; up && [...up.querySelectorAll(".dv-groupview")].every(({ dataset }) => dataset.edge === name); up = up.parentElement.closest(".dv-view")) area = up;
          globalThis.redSeen = 0;
          globalThis.redAway = [];
          const look = () => {
            const at = area.getBoundingClientRect();
            for (const node of document.querySelectorAll(".dock-red, .dock-pill")) {
              if (getComputedStyle(node).opacity === "0") continue;
              const box = node.getBoundingClientRect();
              const off = node.matches(".dock-red") ? ["left", "top", "right", "bottom"].some((side) => Math.abs(box[side] - at[side]) > 1) : box.top < at.top - 24 || box.left < at.left - 48;
              globalThis.redSeen += 1;
              if (off || !area.isConnected) globalThis.redAway.push([node.className, box.left, box.top, at.left, at.top]);
            }
            globalThis.redFrame = requestAnimationFrame(look);
          };
          look();
        }, edge);
        const move = (at) => page.mouse.move(at, 450, { steps: 20 });
        await move(to);
        await move(back);
        await move(to);
        await page.mouse.up();
        await settled(page);
        const { seen, away } = await page.evaluate(() => {
          globalThis.cancelAnimationFrame(globalThis.redFrame);
          return { seen: globalThis.redSeen, away: globalThis.redAway };
        });
        assert.ok(seen > 0, `${edge}: the red was there`);
        assert.deepEqual(away, [], edge);
      }
    },
    // R1: the workspace and the panel in it fill their place in every drawn frame of a fast drag (owner 2026-12-26). A size observer runs
    // after the frame's callbacks and its layout, so it sees what is drawn.
    "no gap beside the workspace while an edge is resized": async () => {
      await page.evaluate(() => {
        const { document } = globalThis;
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        globalThis.gaps = [];
        globalThis.frames = 0;
        new globalThis.ResizeObserver(() => {
          const [group, place, panel, right] = [".dock-inner .dv-groupview", ".dock-inner .dv-content-container", ".dock-inner .dv-render-overlay", '.dv-groupview[data-edge="right"]'].map(box);
          const gap = [right.left - group.right, place.left - panel.left, place.right - panel.right, place.bottom - panel.bottom].map(Math.round);
          globalThis.frames += 1;
          if (gap.some(Boolean)) globalThis.gaps.push(gap);
        }).observe(document.querySelector(".dock-inner .dv-content-container"));
      });
      for (const [edge, points] of [["left", [500, 120, 480, 330]], ["right", [900, 1300, 950, 1110]]]) {
        await sash(page, edge, []);
        for (const at of points) await page.mouse.move(at, 450, { steps: 3 });
        await page.mouse.up();
        await settled(page);
      }
      const { frames, gaps } = await page.evaluate(() => ({ frames: globalThis.frames, gaps: globalThis.gaps }));
      assert.ok(frames > 10, `${frames} frames`);
      assert.deepEqual(gaps, []);
    },
    "a key during the spring back": async () => {
      await sash(page, "right", [1440 - 180]);
      await page.mouse.up();
      await press("Control+Alt+b");
      await edgeIs("right", "off");
      await press("Control+Alt+b");
      await edgeIs("right", "open", 280);
    },
    "a layout undo during a sash drag": async () => {
      await press("Control+Alt+b");
      await sash(page, "left", [110]);
      await press("Control+Alt+z");
      await page.mouse.up();
      await settled(page);
      await edgeIs("right", "open", 320);
      await edgeIs("left", "open", 280);
      assert.deepEqual(errors, []);
    },
    "a right click or a cancelled pointer gives a sash drag up": async () => {
      for (const [edge, to, size] of [["left", 110, 280], ["right", 1330, 320]]) {
        await sash(page, edge, [to]);
        await page.mouse.down({ button: "right" });
        await page.mouse.up({ button: "right" });
        await page.mouse.up();
        await settled(page);
        await edgeIs(edge, "open", size);
        await sash(page, edge, [to]);
        assert.equal(await hiding(page), edge === "left" ? 0 : 1);
        await page.evaluate(() => globalThis.document.dispatchEvent(new globalThis.PointerEvent("pointercancel", { bubbles: true })));
        await page.mouse.up();
        await settled(page);
        await edgeIs(edge, "open", size);
      }
    },
    "a second press during the spring back takes the sash": async () => {
      await sash(page, "right", [1440 - 180]);
      await page.mouse.up();
      await page.evaluate(() => {
        const node = globalThis.document.querySelector('.dv-sash[aria-orientation="vertical"][aria-label$="Thuộc tính"]');
        const send = (target, type, clientX) => target.dispatchEvent(new globalThis.PointerEvent(type, { bubbles: true, clientX, clientY: 450 }));
        send(node, "pointerdown", 100);
        send(globalThis.document, "pointermove", 0);
        send(globalThis.document, "pointerup", 0);
      });
      await settled(page);
      await edgeIs("right", "open", 380);
    },
    "a window resize during a sash drag": async () => {
      await sash(page, "left", [110]);
      await page.setViewportSize({ width: 1300, height: 900 });
      await settled(page);
      await page.mouse.up();
      await settled(page);
      await edgeIs("left", "open", 280);
    },
    // R1, R14: a split workspace gets the room its groups need from the edges.
    "a split at 1200px is not cut off": async () => {
      await page.setViewportSize({ width: 1200, height: 900 });
      await settled(page);
      await press("Control+,");
      await tabOf(page, "settings").click({ button: "right" });
      await page.getByRole("menuitem", { name: "Chuyển tới" }).click();
      await page.getByRole("menuitem", { name: "Phải", exact: true }).click();
      await settled(page);
      const ends = await page.evaluate(() => [...globalThis.document.querySelectorAll(".dock-inner .dv-groupview"), globalThis.document.querySelector(".dock-inner")].map((node) => Math.round(node.getBoundingClientRect().right)));
      assert.equal(ends.length, 3);
      assert.ok(Math.max(...ends) <= ends.at(-1), `the groups end at ${ends.slice(0, 2)}, the workspace at ${ends[2]}`);
      await edgeIs("left", "open", 280);
      await edgeIs("right", "off");
    },
    // R5: the right edge is about the record on screen. It goes and comes with it, which is no step and not the user's choice.
    "the right edge goes with the record and comes back as it was": async () => {
      const at = (await inWorkspace(page));
      await tabOf(page, "checks").click();
      await tabOf(page, "checks").focus();
      await page.evaluate(() => globalThis.document.dispatchEvent(new globalThis.KeyboardEvent("keydown", { key: ",", ctrlKey: true, bubbles: true, cancelable: true })));
      await settled(page);
      await edgeIs("right", "off");
      assert.equal(await inWorkspace(page), at + 320);
      assert.equal(await focusAt(), "settings", "the focus goes to the tab in front");
      const button = page.locator('.topbar [aria-label="Mở mép phải"]');
      assert.deepEqual(await button.evaluate((node) => [node.ariaDisabled, node.dataset.tip]), ["true", "Mở một trang để dùng mép phải"]);
      await button.click({ force: true });
      await press("Control+Alt+b");
      await edgeIs("right", "off");
      await tabOf(page, "record:open").click();
      await settled(page);
      await edgeIs("right", "open", 320);
      assert.equal(await page.locator(".panel--checks").isVisible(), true);
      await press("Control+Alt+z");
      assert.equal(await tabOf(page, "settings").count(), 0, "the one step is the tab");
      await edgeIs("right", "open", 320);
    },
    "a right edge the user hid stays hidden with the next record": async () => {
      await page.getByRole("button", { name: "Ẩn mép phải" }).click();
      const row = page.locator('.row[data-type="news"]').first();
      const name = await row.locator(".row__name").textContent();
      await press("Control+,");
      await row.click();
      await nameIs(page, name);
      await settled(page);
      await edgeIs("right", "off");
      await page.getByRole("button", { name: "Mở mép phải" }).click();
      await settled(page);
      await edgeIs("right", "open", 320);
    },
    "a record beside another tab keeps the right edge, a maximized other tab does not": async () => {
      await press("Control+,");
      await tabOf(page, "settings").click({ button: "right" });
      await page.getByRole("menuitem", { name: "Chuyển tới" }).click();
      await page.getByRole("menuitem", { name: "Phải", exact: true }).click();
      await settled(page);
      await tabOf(page, "settings").click();
      await settled(page);
      await edgeIs("right", "open", 320);
      await press("Control+Alt+m");
      await edgeIs("right", "off");
      await press("Control+Alt+m");
      await edgeIs("right", "open", 320);
    },
    // R8
    "a maximized group tells how many groups are behind it, and gives its place to the chosen one": async () => {
      const groups = () => page.locator(".dock-inner .dv-groupview:visible").count();
      const names = () => page.getByRole("menuitem").allTextContents();
      const behind = page.getByRole("button", { name: "+2 group đang ẩn" });
      await press("Control+,");
      for (const [id, way] of [["settings", "Phải"], ["record:open", "Chia dưới"]]) {
        await tabOf(page, id).click({ button: "right" });
        await page.getByRole("menuitem", { name: "Chuyển tới" }).click();
        await page.getByRole("menuitem", { name: way, exact: true }).click();
        await settled(page);
      }
      assert.deepEqual([await groups(), await behind.count()], [3, 0]);
      await tabOf(page, "settings").click();
      await press("Control+Alt+m");
      assert.equal(await groups(), 1);
      await shot(page, "group-an");
      await behind.click();
      assert.deepEqual(await names(), ["Trang chủ (1)", "Trang chủ (2)"]);
      await page.getByRole("menuitem").first().click();
      await settled(page);
      await edgeIs("right", "open", 320); // the group in its place shows a record
      assert.deepEqual([await groups(), await tabOf(page, "record:open").isVisible()], [1, true]);
      // With the keyboard: the tab that comes has the focus, and Esc brings the layout back from there.
      await behind.focus();
      await page.keyboard.press("Enter");
      assert.deepEqual((await names()).sort(), ["Cài đặt", "Trang chủ"]);
      await page.keyboard.press("End");
      if (await page.evaluate(() => globalThis.document.activeElement.textContent) !== "Cài đặt") await page.keyboard.press("Home");
      await press("Enter");
      assert.deepEqual([await groups(), await focusAt()], [1, "settings"]);
      await press("Escape");
      assert.deepEqual([await groups(), await behind.count()], [3, 0]);
    },
    // R5
    "one key hides both edges and gives each one back what it was, also after a reload": async () => {
      await press("Control+b"); // on its strip, which is no hidden edge
      const wide = await inWorkspace(page);
      await press("Control+\\");
      await edgeIs("left", "off");
      await edgeIs("right", "off");
      assert.equal(await inWorkspace(page), wide + 52 + 320);
      await page.reload();
      await nameIs(page, "Trang chủ");
      await settled(page);
      await press("Control+\\");
      await edgeIs("left", "strip");
      await edgeIs("right", "open", 320);
      // One edge is enough to hide, and the other one was closed before: it stays so.
      await press("Control+Alt+b");
      await press("Control+\\");
      await edgeIs("left", "off");
      await press("Control+Alt+z"); // one step
      await edgeIs("left", "strip");
      await press("Control+Alt+y");
      await press("Control+\\");
      await edgeIs("left", "strip");
      await edgeIs("right", "off");
    },
    "without room for it the right edge waits": async () => {
      await page.setViewportSize({ width: 900, height: 900 });
      await settled(page, 600);
      await edgeIs("left", "open", 280);
      await edgeIs("right", "off");
      await press("Control+b");
      await edgeIs("right", "open", 320);
      await press("Control+Alt+z");
      await edgeIs("left", "open", 280);
      await edgeIs("right", "off");
      await press("Control+Alt+b"); // asked for, it opens and the left one makes way
      await edgeIs("right", "open", 320);
      await edgeIs("left", "strip");
    },
    "a refused save shows what is missing, from another tab and with the right edge hidden": async () => {
      const row = page.locator('.row[data-type="news"]', { hasNot: page.locator(".row__draft") }).first();
      const name = await row.locator(".row__name").textContent();
      await row.click();
      await nameIs(page, name);
      await (await titleOf(page)).fill("");
      await press("Control+Alt+b");
      await press("Control+,");
      await press("Control+s");
      await page.getByText(/Chưa lưu được: còn thiếu/).waitFor();
      await settled(page);
      await edgeIs("right", "open", 320);
      assert.equal(await page.locator(MAIN).isVisible(), true, "the record is in front again");
      assert.equal(await page.locator(".panel--checks").isVisible(), true);
      await press("Control+z"); // leaves no draft for the next case
      await nameIs(page, name);
    },
    // cms-ui-system R11: every stop of the Tab key can be seen, and the focus never falls out of the dock.
    "Tab stops at nothing invisible": async () => {
      await page.getByRole("radio", { name: "Theo hệ thống" }).focus(); // the last stop of the top bar
      for (let step = 0; step < 30; step += 1) {
        await page.keyboard.press("Tab");
        const [name, width, height] = await page.evaluate(() => {
          const node = globalThis.document.activeElement;
          const box = node.getBoundingClientRect();
          return [node.className || node.tagName, box.width, box.height];
        });
        assert.ok(width > 0 && height > 0, `Tab ${step + 1} stops at ${name}, ${width} x ${height}`);
      }
    },
    // cms-keymap R3
    "Ctrl+/ opens the table of shortcuts; keys that are recorded filter it and run nothing": async () => {
      await tabOf(page, "record:open").focus();
      await press("Control+/");
      const dialog = page.getByRole("dialog", { name: "Bảng phím tắt" });
      const lines = dialog.locator("tbody tr");
      await lines.nth(40).waitFor();
      await shot(page, "keys");
      await page.keyboard.type("luu"); // the field has the focus, and marks do not matter
      await dialog.getByText("Lưu", { exact: true }).waitFor();
      assert.ok(await lines.count() < 5);
      for (const [keys, name] of [["Control+b", "Thu hoặc mở mép trái"], ["Escape", "Bỏ chọn"]]) {
        await dialog.getByRole("button", { name: "Ghi phím" }).click();
        await press(keys);
        await dialog.getByText(name, { exact: true }).waitFor();
        assert.equal(await dialog.getByText("Lưu", { exact: true }).count(), 0);
      }
      await edgeIs("left", "open", 280);
      await press("Control+/");
      await dialog.waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => globalThis.document.activeElement.dataset.tabPanelId), "record:open");
    },
    // cms-keymap R1, R2
    "F6 goes round the areas, also from the page inside; the arrows go from row to row, and one Tab leaves the list": async () => {
      const area = () => page.evaluate(() => [".topbar", ".props, .dock-outer [data-edge=right]", ".dock-outer [data-edge=left]", ".dock-strip"].find((area) => globalThis.document.activeElement.closest(area)) ?? "workspace");
      await page.frameLocator(MAIN).locator("body").click();
      const round = [];
      for (let turn = 0; turn < 4; turn += 1) {
        await press("F6");
        round.push(await area());
      }
      assert.deepEqual(round, [".props, .dock-outer [data-edge=right]", ".topbar", ".dock-outer [data-edge=left]", "workspace"]);
      await press("Shift+F6");
      assert.equal(await area(), ".dock-outer [data-edge=left]");

      await press("Control+Shift+E");
      await page.keyboard.type("nha");
      await page.getByText("Đang tải", { exact: true }).waitFor({ state: "detached" }); // every list is searched
      const names = await treeNames(page);
      const at = () => page.evaluate(() => globalThis.document.activeElement.querySelector(".row__name")?.textContent);
      await page.locator(".tree .row").first().focus();
      await press("ArrowDown");
      assert.equal(await at(), names[1]);
      await press("ArrowUp");
      assert.equal(await at(), names[0]);
      await press("Tab");
      assert.equal(await page.evaluate(() => globalThis.document.activeElement.closest(".tree")), null, "one stop of Tab for the whole tree");
    },
    "the focus stays when the edge of the focused field closes": async () => {
      await page.getByLabel("Tìm theo tên").focus();
      await press("Control+b");
      assert.equal(await focusAt(), "content");
    },
    "the focus stays when an edge that is off opens": async () => {
      await sash(page, "left", [10]);
      await page.mouse.up();
      await settled(page);
      await page.locator(".dock-zone").focus();
      await press("Enter");
      await edgeIs("left", "open", 280);
      assert.equal(await focusAt(), "content");
    },
    "the focus stays when the last tab closes": async () => {
      await tabOf(page, "record:open").focus();
      await press("Delete");
      assert.match(await focusAt(), /dock-watermark/);
    },
    "a row keeps the focus while its record opens": async () => {
      const second = page.locator('.row[data-type="news"]').nth(1);
      const name = await second.locator(".row__name").textContent();
      await second.focus();
      await page.keyboard.press("Enter");
      await nameIs(page, name);
      await settled(page);
      assert.equal(await page.evaluate(() => globalThis.document.activeElement.querySelector(".row__name")?.textContent), name);
    },
    // cms-editor R2
    "the arrows open and close the branches of the tree, Enter opens a page": async () => {
      const at = () => page.evaluate(() => globalThis.document.activeElement.dataset.key);
      const steps = async (...pressed) => { const went = []; for (const key of pressed) { await press(key); went.push(await at()); } return went; };
      await branch(page, "news").focus();
      const [post] = await page.locator('.row[data-type="news"]').evaluateAll((rows) => rows.map((row) => row.dataset.key));
      assert.deepEqual(await steps("ArrowRight", "ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowRight"), [post, "news", "news", "news", post]);
      assert.deepEqual(await steps("Home", "ArrowRight", "ArrowDown"), ["page-copy:home", "page-copy:home", "page-copy:residential"], "a page is a leaf");
      await press("Enter");
      await nameIs(page, "Nhà ở");
      assert.equal(await at(), "page-copy:residential");
      // Into an empty branch: its note, and no further.
      const empty = page.getByRole("treeitem", { name: "Chưa có mục nào" });
      const inNote = () => empty.evaluateAll((notes) => notes.includes(globalThis.document.activeElement));
      await page.route("**/api/admin/list?type=advertising-card*", (route) => route.fulfill({ json: { items: [], next: null } }));
      await branch(page, "cards").focus();
      assert.deepEqual(await steps("ArrowRight", "ArrowRight"), ["cards", "cards:signage"]);
      const inside = await steps("ArrowRight");
      await branch(page, inside[0]).focus();
      await press("ArrowRight");
      await empty.first().waitFor();
      await press("ArrowRight");
      assert.equal(await inNote(), true);
      await press("ArrowRight");
      assert.equal(await inNote(), true);
      const last = await page.locator(".tree .row").last().getAttribute("data-key");
      assert.deepEqual(await steps("Home", "End"), ["page-copy:home", last]);
      await branch(page, inside[0]).focus();
      await press("Space");
      assert.equal(await branch(page, inside[0]).getAttribute("aria-expanded"), "false");
    },
    "a search opens the branches of what it finds, and leaves them as they were": async () => {
      const before = await treeNames(page);
      await page.getByLabel("Tìm theo tên").fill("quay go trung bay");
      await page.locator('.row[data-type="advertising-card"]').first().waitFor();
      const found = await treeNames(page);
      assert.equal(found[0], "Sản phẩm quảng cáo");
      assert.equal(found.includes("News"), false);
      await page.getByLabel("Tìm theo tên").fill("không có bài này");
      await page.getByText("Không có mục nào khớp.").waitFor();
      await page.getByLabel("Tìm theo tên").fill("khong co gi nhu vay");
      await page.getByRole("status").getByText("Không có mục nào khớp.").waitFor();
      await page.getByLabel("Tìm theo tên").fill("");
      assert.deepEqual(await treeNames(page), before);
    },
    "a project moves among those of its sector, from the menu too; the open branches come back after a reload": async () => {
      const inSector = async (sector) => (await api(page, "list?type=project")).items.filter((item) => item.sector === sector).map(({ id }) => id);
      const [homes, shops] = [await inSector("residential"), await inSector("commercial")];
      const saved = page.waitForResponse("**/api/admin/reorder");
      await branch(page, `project:${homes[0]}`).click({ button: "right" });
      await page.getByRole("menuitem").first().waitFor();
      assert.deepEqual((await page.getByRole("menuitem").allTextContents()).filter((name) => name.startsWith("Đưa")), ["Đưa xuống", "Đưa vào thùng rác"]);
      await page.getByRole("menuitem", { name: "Đưa xuống" }).click();
      assert.equal((await saved).status(), 200);
      await page.getByRole("status").getByText(`vị trí 2 trên ${homes.length}`).waitFor();
      assert.deepEqual([await inSector("residential"), await inSector("commercial")], [[homes[1], homes[0], ...homes.slice(2)], shops]);
      await Promise.all([page.waitForResponse("**/api/admin/prefs-set"), branch(page, "projects:commercial").click()]);
      await page.reload();
      await page.locator('.row[data-type="project"]').first().waitFor();
      assert.deepEqual([await branch(page, "projects:residential").getAttribute("aria-expanded"), await branch(page, "projects:commercial").getAttribute("aria-expanded")], ["true", "false"]);
    },
    // advertising-taxonomy R2
    "a cluster and a product are renamed, moved, added and moved to another cluster from their rows": async () => {
      const row = (id) => branch(page, `cards:${id}`);
      const dialog = page.locator("dialog.dialog");
      const choose = async (id, entry) => {
        await row(id).click({ button: "right" });
        await page.getByRole("menuitem", { name: entry }).click();
      };
      const send = async (button) => (await Promise.all([page.waitForResponse("**/api/admin/taxonomy"), dialog.getByRole("button", { name: button, exact: true }).click()]))[0].status();
      const focused = (id) => page.waitForFunction((key) => globalThis.document.activeElement.dataset.key === key, `cards:${id}`);
      await unfold(page, "cards", "cards:signage");

      await choose("signage", "Đổi tên");
      await dialog.getByLabel("Tên (VI)").fill("");
      await dialog.getByText("Nhập tên (VI).").waitFor();
      assert.equal(await dialog.getByRole("button", { name: "Lưu" }).isDisabled(), true);
      await dialog.getByLabel("Tên (VI)").fill("Bảng hiệu đổi tên");
      assert.equal(await send("Lưu"), 200);
      await row("signage").getByText("Bảng hiệu đổi tên").waitFor();
      await focused("signage");

      // The last one of its cluster has no way down, and another person's change is not written over.
      await choose("signage/raised-letters", "Đưa lên");
      await page.getByRole("status").getByText(/Chữ nổi, vị trí 1 trên/).waitFor();
      await focused("signage/raised-letters");
      await page.keyboard.press("Alt+ArrowDown");
      await page.getByRole("status").getByText(/Chữ nổi, vị trí 2 trên/).waitFor();
      await choose("signage/raised-letters", "Đổi tên");
      const { version } = (await api(page, "context")).taxonomy;
      assert.equal((await api(page, "taxonomy", { version, change: { op: "move", id: "signage", step: 1 } })).version, version + 1);
      await dialog.getByLabel("Tên (VI)").fill("Chữ nổi và logo");
      assert.equal(await send("Lưu"), 409);
      await dialog.getByRole("alert").getByText("vừa được người khác sửa").waitFor();
      assert.equal(await dialog.getByLabel("Tên (VI)").inputValue(), "Chữ nổi và logo");
      assert.equal(await send("Lưu"), 200);
      await row("signage/raised-letters").getByText("Chữ nổi và logo").waitFor();

      await choose("signage", "Thêm sản phẩm");
      for (const [label, words] of [["Tên (VI)", "Chữ nổi"], ["Tên (EN)", "Foam letters"], ["Câu giới thiệu (VI)", "Chữ xốp cho sự kiện."], ["Câu giới thiệu (EN)", "Foam letters for events."]]) await dialog.getByLabel(label).fill(words);
      assert.equal(await send("Thêm"), 409);
      await dialog.getByText("Link này đã có cụm hoặc sản phẩm khác dùng.").waitFor();
      await dialog.getByLabel("Link (VI)").fill("chu-xop");
      assert.equal(await send("Thêm"), 200);
      await row("signage/foam-letters").getByText("còn thiếu 5 card").waitFor();
      await focused("signage/foam-letters");

      await choose("signage/raised-letters", "Chuyển cụm");
      await dialog.getByLabel("Cụm mới").selectOption("office-signs");
      await dialog.getByText("/advertising-products/bien-van-phong/chu-noi/").waitFor();
      assert.equal(await send("Chuyển"), 200);
      await focused("signage/raised-letters");
      await choose("mobile-retail", "Đổi tên");
      await dialog.getByRole("button", { name: "Hủy" }).click();
      await unfold(page, "cards:mobile-retail");
      await choose("mobile-retail/carts", "Chuyển cụm");
      assert.equal(await send("Chuyển"), 409);
      await dialog.getByRole("alert").getByText("sẽ thiếu khung").waitFor();
      await dialog.getByRole("button", { name: "Hủy" }).click();
    },
    // cms-ui-system R8
    "a row follows its handle and the others make room; Esc takes it back, the rest of the row drags nothing, and the list scrolls at its end": async () => {
      const inBranch = () => page.locator('.row[data-key="projects:residential"] ~ .row').evaluateAll((rows) => rows.slice(0, rows.findIndex(({ dataset }) => dataset.type !== "project")).map(({ dataset }) => dataset.key));
      const before = await inBranch();
      const [first, second, third] = before.map((key) => branch(page, key));
      const top = async (row) => Math.round((await row.boundingBox()).y);
      const [was, room] = [await top(first), await top(second) - await top(first)];
      let sent = 0;
      page.on("request", (request) => { if (request.url().includes("/api/admin/reorder")) sent += 1; });
      await dragRow(page, third, first, async () => {
        await page.waitForFunction(([key, y]) => Math.round(globalThis.document.querySelector(`[data-key="${key}"]`).getBoundingClientRect().y) === y, [before[0], was + room]);
        assert.ok(Math.abs(await top(third) - was) <= 4, "it lies where it would go");
        await shot(page, "keo-dong");
        await page.keyboard.press("Escape");
      });
      await page.locator(".is-sorting").waitFor({ state: "detached" });
      assert.deepEqual([await inBranch(), await top(first), sent], [before, was, 0]);
      await dragRow(page, third, first, undefined, third.locator(".row__name"));
      assert.deepEqual([await inBranch(), sent], [before, 0]);
      const saved = page.waitForResponse("**/api/admin/reorder");
      await dragRow(page, third, first);
      assert.equal((await saved).status(), 200);
      assert.deepEqual(await inBranch(), [before[2], before[0], before[1], ...before.slice(3)]);
      assert.equal(await page.locator('.row[aria-current="true"]').getAttribute("data-type"), "page-copy", "a drag opens nothing");
      // A list that is higher than the panel goes on under the pointer.
      await page.setViewportSize({ width: 1440, height: 480 });
      await settled(page);
      const last = branch(page, before.at(-1));
      const list = page.locator(".content__groups");
      const box = await list.boundingBox();
      const saves = page.waitForResponse("**/api/admin/reorder");
      await dragRow(page, third, { x: box.x + 60, y: box.y + box.height - 2 }, () => page.waitForFunction((key) => {
        const panel = globalThis.document.querySelector(".content__groups").getBoundingClientRect();
        return globalThis.document.querySelector(`[data-key="${key}"]`).getBoundingClientRect().bottom < panel.bottom - 40;
      }, before.at(-1)));
      await saves;
      assert.equal((await inBranch()).at(-1), before[2]);
      await last.waitFor();
    },
    "a list in Thuộc tính is put in order by the same handle": async () => {
      await assetsOf(page, "Dải công trình").first().click();
      const rows = page.locator('.panel--props [data-field^="ids."]');
      const names = () => rows.locator(".media-row__name").allTextContents();
      await rows.first().waitFor();
      const before = await names();
      await dragRow(page, rows.last(), rows.first(), () => shot(page, "keo-dong-thuoc-tinh"));
      await page.locator(".is-sorting").waitFor({ state: "detached" });
      assert.deepEqual(await names(), [before.at(-1), ...before.slice(0, -1)]);
      await page.keyboard.press("Control+z");
      await page.waitForFunction((name) => globalThis.document.querySelector('.panel--props [data-field="ids.0"] .media-row__name').textContent === name, before[0]);
    },
    "a row moved by keyboard keeps the focus; an order the server refuses goes back": async () => {
      const before = await rowNames(page, "project");
      const focused = () => page.evaluate(() => globalThis.document.activeElement.querySelector(".row__name")?.textContent);
      await page.route("**/api/admin/reorder", (route) => route.fulfill({ status: 500, json: {} }));
      await page.locator('.row[data-type="project"]').first().focus();
      await page.keyboard.press("Alt+ArrowDown");
      await page.locator("#toast", { hasText: "Chưa xếp được thứ tự" }).waitFor();
      assert.deepEqual([await rowNames(page, "project"), await focused()], [before, before[0]]);
      // The list changed on another machine: it loads again and says so.
      await page.route("**/api/admin/reorder", (route) => route.fulfill({ status: 409, json: { error: "order" } }));
      await Promise.all([page.waitForResponse((response) => response.url().includes("list?type=project")), page.keyboard.press("Alt+ArrowDown")]);
      await page.locator("#toast", { hasText: "Danh sách vừa đổi" }).waitFor();
      await settled(page);
      assert.deepEqual([await rowNames(page, "project"), await focused()], [before, before[0]]);
    },
    "two quick moves that are both refused leave the saved order": async () => {
      const before = await rowNames(page, "project");
      const answers = [];
      await page.route("**/api/admin/reorder", (route) => { answers.push(() => route.fulfill({ status: 500, json: {} })); });
      await page.locator('.row[data-type="project"]').first().focus();
      await page.keyboard.press("Alt+ArrowDown");
      await page.keyboard.press("Alt+ArrowUp");
      await settled(page);
      assert.equal(answers.length, 2);
      for (const answer of answers) await answer();
      await page.locator("#toast", { hasText: "Chưa xếp được thứ tự" }).waitFor();
      await settled(page);
      assert.deepEqual(await rowNames(page, "project"), before);
    },
    "rows do not move while their list loads again": async () => {
      let moves = 0;
      let list;
      await page.route("**/api/admin/reorder", (route) => { moves += 1; return route.fulfill({ status: 409, json: { error: "order" } }); });
      await page.route("**/api/admin/list?type=project*", (route) => { list = route; });
      await page.locator('.row[data-type="project"]').first().focus();
      await page.keyboard.press("Alt+ArrowDown");
      await page.locator("#toast", { hasText: "Danh sách vừa đổi" }).waitFor();
      await settled(page);
      await page.keyboard.press("Alt+ArrowUp");
      await settled(page);
      assert.equal(moves, 1);
      await list.fallback();
      await page.locator('.row[data-type="project"]:has(.drag-handle)').first().waitFor();
    },
    "the search and the open branches outlive a layout change": async () => {
      await branch(page, "news").click();
      await page.getByLabel("Tìm theo tên").fill("go soi");
      await press("Control+b");
      await press("Control+b");
      await page.locator(".dock-settings:visible").click();
      await page.getByRole("button", { name: "Mặc định", exact: true }).click();
      await settled(page);
      assert.equal(await page.getByLabel("Tìm theo tên").inputValue(), "go soi");
      assert.deepEqual(await rowNames(page, "project"), ["Căn hộ gỗ sồi ấm"]);
      await press("Control+b"); // Mặc định has the left edge on its strip
      await page.getByLabel("Tìm theo tên").fill("");
      assert.deepEqual([await branch(page, "news").getAttribute("aria-expanded"), await branch(page, "projects").getAttribute("aria-expanded")], ["false", "true"]);
    },
    "a list that fails says so and loads on request": async () => {
      let down = true;
      await page.route("**/api/admin/list?type=project*", (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.fallback()));
      await page.reload();
      const retry = page.getByRole("treeitem", { name: "Chưa tải được danh sách. Thử lại" });
      await retry.waitFor();
      assert.equal(await page.locator('.row[data-type="project"]').count(), 0);
      down = false;
      await retry.focus();
      await press("Enter");
      await page.locator('.row[data-type="project"]:has(.drag-handle)').first().waitFor();
      assert.equal(await page.evaluate(() => globalThis.document.activeElement.dataset.key), "projects", "the focus of the note that is gone");
    },
    "a refused name says why at its field and lets the author go on": async () => {
      await page.locator('.row[data-key="news"] .ui-btn').click();
      const dialog = page.locator("dialog.dialog");
      const id = dialog.getByRole("textbox", { name: "Định danh" });
      const add = dialog.getByRole("button", { name: "Tạo" });
      assert.equal(await add.isDisabled(), true);
      await page.route("**/api/admin/create", (route) => route.fulfill({ status: 409, json: { error: "exists" } }));
      await dialog.getByLabel("Tên tiếng Việt").fill("Trùng tên");
      await add.click();
      await dialog.getByText("Tên định danh này đã có").waitFor();
      assert.equal(await id.evaluate((node) => globalThis.document.getElementById(node.getAttribute("aria-describedby"))?.textContent), "Tên định danh này đã có, đổi tên khác.");
      await id.fill("ten-khac");
      assert.equal(await dialog.getByText("Tên định danh này đã có").count(), 0);
      assert.equal(await add.isEnabled(), true);
      // The id typed by hand stays while the name changes; the link goes on following the name.
      await dialog.getByLabel("Tên tiếng Việt").fill("Tên mới");
      assert.deepEqual([await id.inputValue(), await dialog.getByLabel("Link tiếng Việt").inputValue()], ["ten-khac", "ten-moi"]);
    },
    // R5
    "an edge that loads closed opens at its own size and the other one makes way": async () => {
      await page.setViewportSize({ width: 900, height: 900 });
      await settled(page, 600);
      if (await page.locator('.dock[data-left="open"]').count() === 0) await press("Control+b");
      await edgeIs("right", "off");
      await page.reload();
      await page.locator('.row[data-type="news"]').first().waitFor();
      await settled(page);
      await press("Control+Alt+b");
      await edgeIs("right", "open", 320);
      await edgeIs("left", "strip");
    },
    // R11
    "a drag that a window resize ends is no step": async () => {
      await press("Control+Alt+b"); // the one step there is
      await sash(page, "left", [230]);
      await page.setViewportSize({ width: 1400, height: 900 });
      await settled(page, 800);
      await page.mouse.up();
      await press("Control+Alt+z");
      await edgeIs("right", "open", 320);
    },
    "an action right after a window resize is a step of its own": async () => {
      // 100 ms after the resize; Playwright itself comes back too late for that.
      await page.evaluate(() => globalThis.addEventListener("resize", () => setTimeout(() => {
        globalThis.document.body.dispatchEvent(new globalThis.KeyboardEvent("keydown", { key: "b", ctrlKey: true, bubbles: true, cancelable: true }));
      }, 100), { once: true }));
      await page.setViewportSize({ width: 1400, height: 900 });
      await settled(page, 800);
      await edgeIs("left", "strip");
      await press("Control+Alt+z");
      await edgeIs("left", "open", 280);
    },
    "a window resize while a sash springs back keeps the step": async () => {
      await sash(page, "right", [1440 - 180]);
      await page.evaluate(() => globalThis.addEventListener("mouseup", () => setTimeout(() => globalThis.dispatchEvent(new globalThis.Event("resize")), 50), { once: true }));
      await page.mouse.up();
      await settled(page, 800);
      await edgeIs("right", "open", 280);
      await press("Control+Alt+z");
      await edgeIs("right", "open", 320);
    },
    // R5: the card of a strip icon.
    "the card of a folded panel lists its first rows and moves nothing": async () => {
      const names = (await page.locator(".row[data-type] .row__name").allTextContents()).slice(0, 8); // the records, without the branches they are in
      await press("Control+b");
      const width = await inWorkspace(page);
      const card = page.getByRole("group", { name: "Nội dung", exact: true });
      await edgeTab(page, "Nội dung").hover();
      await card.waitFor();
      assert.deepEqual(await card.getByRole("button").allTextContents(), names);
      assert.equal(await inWorkspace(page), width);
      await shot(page, "17-the-noi");
      await card.getByRole("button").nth(1).hover();
      await settled(page);
      assert.equal(await card.count(), 1, "the pointer may go on to the card");
      await edgeTab(page, "Nội dung").hover();
      await settled(page, 500);
      assert.equal(await card.count(), 1, "and back to the icon");
      await card.getByRole("button").nth(1).click();
      await nameIs(page, names[1]);
      await settled(page);
      assert.equal(await card.count(), 0);
      await edgeIs("left", "strip");
    },
    "a card opens after a rest and closes when the pointer leaves, on Esc and on a press outside": async () => {
      await press("Control+b");
      const card = page.locator(".dock-peek");
      const icon = edgeTab(page, "Nội dung");
      const away = () => page.mouse.move(700, 450);
      await icon.hover();
      await away();
      await settled(page, 700);
      assert.equal(await card.count(), 0, "a pointer that only passes opens nothing");
      await icon.hover();
      await card.waitFor();
      await away();
      await card.waitFor({ state: "detached" });
      await icon.hover();
      await card.waitFor();
      await page.keyboard.press("Escape");
      await settled(page, 700);
      assert.equal(await card.count(), 0, "and it stays closed under the resting pointer");
      await away();
      await edgeTab(page, "Thư viện media").focus();
      await page.keyboard.press("ArrowUp");
      await card.waitFor();
      await page.locator(".topbar__brand").click();
      await card.waitFor({ state: "detached" });
    },
    "a card by keyboard: Tab goes in, Esc gives the focus back": async () => {
      await page.getByLabel("Tìm theo tên").focus();
      await press("Control+b");
      await settled(page);
      const card = page.locator(".dock-peek");
      assert.equal(await card.count(), 0, "the icon that takes the focus of a folding edge shows no card");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowUp");
      await card.waitFor();
      await page.keyboard.press("Tab");
      assert.equal(await card.getByRole("button").first().evaluate((node) => node === globalThis.document.activeElement), true);
      await page.keyboard.press("Escape");
      await settled(page, 700);
      assert.deepEqual([await card.count(), await focusAt()], [0, "content"]);
      // Tab goes in from an icon whose panel is not the shown one of its group too, and a pointer that leaves drops no focus.
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await edgeIs("left", "open", 280);
      await press("Control+b");
      await settled(page);
      await edgeTab(page, "Thư viện media").focus();
      await page.keyboard.press("ArrowUp");
      await card.waitFor();
      await card.getByRole("button").first().hover();
      await page.keyboard.press("Tab");
      assert.equal(await card.getByRole("button").first().evaluate((node) => node === globalThis.document.activeElement), true);
      await page.mouse.move(700, 450);
      await card.waitFor({ state: "detached" });
      assert.equal(await focusAt(), "content");
    },
    "a layout change under an open card leaves the page standing": async () => {
      await press("Control+b");
      const at = await edgeTab(page, "Thư viện media").boundingBox();
      await drag(page, edgeTab(page, "Nội dung"), { x: at.x + at.width / 2, y: at.y + at.height / 2 });
      assert.ok((await layoutOf(page)).includes("left[dải]: Thư viện media,Nội dung,Chưa lưu,Tình trạng site,Nhật ký,Thùng rác"));
      const card = page.locator(".dock-peek");
      await edgeTab(page, "Nội dung").hover();
      await card.waitFor();
      await press("Control+Alt+z");
      assert.ok((await layoutOf(page)).includes(`left[dải]: ${LEFT}`));
      await card.waitFor({ state: "detached" });
    },
    "a row of Chỗ cần sửa opens Thuộc tính at its field": async () => {
      const row = page.locator('.row[data-type="news"]').first();
      const name = await row.locator(".row__name").textContent();
      await row.click();
      await nameIs(page, name);
      const title = await titleOf(page);
      await title.fill("");
      await tabOf(page, "checks").click();
      await page.locator(".panel--checks").getByRole("button", { name: "VI: Tên", exact: true }).click();
      await settled(page);
      assert.equal(await title.evaluate((node) => node === globalThis.document.activeElement), true, "and the field takes the focus");
    },
    // R13
    "the empty workspace starts a new post": async () => {
      await press("Control+b");
      await tabOf(page, "record:open").focus();
      await press("Delete");
      await page.locator(".dock-watermark button", { hasText: "Tạo bài mới" }).click();
      await page.getByRole("dialog", { name: "Tạo bài News" }).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await edgeIs("left", "strip");
    },
    // cms-editor R3
    "a standard page and the menu show their page": async () => {
      const frame = page.frameLocator(MAIN);
      await frame.locator('[data-slot="hero.text-1"]').first().waitFor();
      await page.locator('.row[data-type="page-copy"]', { hasText: "Giới thiệu" }).click();
      await frame.locator('link[rel="canonical"][href$="/about/"]').waitFor({ state: "attached" });
      await page.locator('.row[data-type="menu"]').click();
      await frame.locator('link[rel="canonical"][href$="truongthinhads.vn/"]').waitFor({ state: "attached" });
      assert.ok(await frame.locator(".menu-group").count() >= 6);
      // A card opens as its own page, drawn by the site's scripts from the catalog with the open card in it.
      for (const key of ["cards", "cards:signage/light-boxes"]) await branch(page, key).click();
      const card = page.locator('.row[data-type="advertising-card"]').first();
      const name = await card.locator(".row__name").textContent();
      await card.click();
      await frame.locator("[data-masonry-card-static] h1", { hasText: name }).waitFor({ state: "attached" });
      await frame.locator("[data-detail-related-title]").waitFor(); // what only the scripts show
      assert.deepEqual(errors, []);
    },
    // cms-editor R3
    "a block at the top of the preview does not scroll the dock": async () => {
      await page.locator('.row[data-type="news"]').nth(1).click();
      await page.frameLocator(MAIN).locator("[data-block-index]").first().waitFor();
      await page.waitForFunction((main) => globalThis.document.querySelector(main)?.contentWindow?.TTOverlay, MAIN);
      const tops = () => page.evaluate(() => [".dock-tabs", ".viewport[data-main] iframe"].map((selector) => globalThis.document.querySelector(selector).getBoundingClientRect().top));
      const before = await tops();
      await page.evaluate((main) => globalThis.document.querySelector(main).contentDocument.querySelector("[data-block-index]").click(), MAIN);
      await page.frameLocator(MAIN).locator(".tt-selected").waitFor();
      assert.deepEqual(await tops(), before);
    },
    // R2
    "the record of the start does not replace the one picked meanwhile": async () => {
      let late;
      await page.route("**/api/admin/get*", (route) => {
        if (!route.request().url().includes("type=page-copy")) return route.fallback();
        late = () => route.continue();
      });
      await page.reload();
      const row = page.locator('.row[data-type="news"]').first();
      const name = await row.locator(".row__name").textContent();
      await row.click();
      await nameIs(page, name);
      await Promise.all([page.waitForResponse((response) => response.url().includes("type=page-copy")), late()]);
      await settled(page);
      assert.equal(await page.textContent(NAME), name);
    },
    // cms-account R4: layout and theme belong to the account, so a browser without data of its own shows them too.
    "the layout and the theme come back from the server": async () => {
      await press("Control+b");
      await page.click('.topbar [value="dark"]');
      const last = await layoutOf(page);
      await page.evaluate(() => globalThis.localStorage.clear());
      await page.reload();
      await nameIs(page, "Trang chủ");
      await settled(page);
      assert.deepEqual(await layoutOf(page), last);
      assert.equal(await page.evaluate(() => globalThis.document.documentElement.dataset.theme), "dark");
    },
    "opening the CMS in a narrow window saves nothing over the layout of a wide one": async () => {
      // One press: two give back the layout of the start, which a slow machine has already saved, and nothing more is sent.
      await Promise.all([page.waitForResponse("**/api/admin/prefs-set"), press("Control+b")]);
      const { prefs } = await api(page, "whoami");
      await page.setViewportSize({ width: 800, height: 900 });
      await page.route("**/api/admin/whoami", (route) => route.fulfill({ json: { ...WHOAMI, active: FREE, prefs, firstUse: false } }), { times: 1 });
      await page.reload();
      const sent = [];
      page.on("request", (request) => { if (request.url().endsWith("/prefs-set")) sent.push(request.postData()); });
      await nameIs(page, "Trang chủ");
      await settled(page, 3500); // longer than the 3 seconds of a save
      assert.deepEqual(sent, []);
    },
    "a named layout puts the edges back and closes no tab": async () => {
      await drag(page, edgeTab(page, "Chưa lưu"), { x: 26, y: 60 });
      await page.locator(".dock-settings:visible").click();
      await settled(page);
      const writing = await layoutOf(page);
      assert.ok(writing.includes("left: Chưa lưu,Nội dung,Thư viện media,Tình trạng site,Nhật ký,Thùng rác"));
      const naming = page.locator("dialog.dialog");
      const saveAs = async (name, button = "Lưu") => {
        await page.getByRole("button", { name: "Lưu thành..." }).click();
        await page.getByLabel("Tên bố cục").fill(name);
        await naming.getByRole("button", { name: button, exact: true }).click();
        await naming.waitFor({ state: "detached" });
      };
      const use = async (name) => {
        await page.getByRole("button", { name, exact: true }).click();
        await settled(page);
      };
      await saveAs("Viết bài");
      await use("Mặc định");
      assert.deepEqual(await layoutOf(page), [FIRST_EDGES[0], ...RIGHT_OFF, "ws: Trang chủ,Cài đặt"]);
      await use("Viết bài");
      assert.deepEqual(await layoutOf(page), writing);
      // The same name again replaces it; Mặc định cannot be replaced or removed.
      await press("Control+b");
      const folded = await layoutOf(page);
      await saveAs("viết BÀI", "Ghi đè");
      await page.getByRole("button", { name: "Lưu thành..." }).click();
      await page.getByLabel("Tên bố cục").fill(" mặc định ");
      await page.getByText('Tên "Mặc định" là của bố cục gốc.').waitFor();
      assert.equal(await naming.getByRole("button", { name: "Lưu", exact: true }).isDisabled(), true);
      await page.keyboard.press("Escape");
      await page.reload();
      await page.getByRole("button", { name: "viết BÀI", exact: true }).waitFor();
      await use("Mặc định");
      await use("viết BÀI");
      assert.deepEqual(await layoutOf(page), folded);
      assert.equal(await page.getByRole("button", { name: /^Xóa bố cục/ }).count(), 1);
      await page.getByRole("button", { name: "Xóa bố cục viết BÀI" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Xóa bố cục" }).click();
      await page.getByRole("button", { name: "viết BÀI", exact: true }).waitFor({ state: "detached" });
      assert.deepEqual((await api(page, "whoami")).prefs.layouts, []);
    },
    "a settings save that fails or comes late shows no gate and keeps the layout": async () => {
      for (const [status, error] of [[409, "moved"], [503, "unavailable"]]) {
        let answer;
        await page.route("**/api/admin/prefs-set", (route) => { answer = () => route.fulfill({ status, json: { error } }); });
        await press("Control+b");
        const last = await layoutOf(page);
        await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("pagehide"))); // sends at once
        await press("Control+Alt+b");
        await Promise.all([page.waitForResponse("**/api/admin/prefs-set"), answer()]);
        await settled(page);
        assert.equal(await page.locator("#gate").isVisible(), false, error);
        assert.notDeepEqual(await layoutOf(page), last, "the change after it stays too");
        await page.unroute("**/api/admin/prefs-set");
      }
      await page.locator("#toast", { hasText: "Chưa lưu được bố cục và giao diện lên server." }).waitFor();
      const kept = await layoutOf(page);
      await page.reload();
      await nameIs(page, "Trang chủ");
      await settled(page);
      assert.deepEqual(await layoutOf(page), kept, "it went up with the next save");
    },
    // cms-account R3
    "a page that lost its place does not save its layout over the new one": async () => {
      assert.ok(await firstSave);
      const other = await page.context().newPage();
      await other.goto(`${baseUrl}/`);
      await press("Control+b"); // not saved yet when the place goes
      await other.getByRole("button", { name: "Dùng ở đây" }).click();
      await page.getByText("CMS đang mở ở nơi khác", { exact: true }).waitFor();
      const sent = [];
      page.on("request", (request) => { if (request.url().endsWith("/prefs-set")) sent.push(request.postData()); });
      await nameIs(other, "Trang chủ");
      await settled(other);
      await other.keyboard.press("Control+Alt+b");
      await Promise.all([other.waitForResponse("**/api/admin/prefs-set"), settled(other)]);
      const theirs = await layoutOf(other);
      await settled(page, 3000);
      assert.deepEqual(sent, []);
      await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Dùng ở đây" }).click()]);
      assert.deepEqual(sent, [], "nor on its way out");
      await nameIs(page, "Trang chủ");
      await settled(page);
      assert.deepEqual(await layoutOf(page), theirs);
    },
    // R8
    "a save that is back after another record was opened leaves that one alone": async () => {
      const [saved, other] = [0, 1].map((nth) => page.locator('.row[data-type="news"]').nth(nth));
      const tab = page.locator(".dock-inner .dv-tab:has(.dock-tab[data-tip])"); // each of the two keeps its own
      const title = page.locator('[data-field="title"] input').first();
      let answer;
      await page.route("**/api/admin/save", (route) => { answer = () => route.fulfill({ json: { version: 99, status: "published", missing: [], pending: 0 } }); });
      for (const [row, text] of [[saved, "Bài đã gửi"], [other, "Bài đang sửa"]]) {
        const name = await row.locator(".row__name").textContent();
        await row.click();
        await tab.filter({ hasText: name }).waitFor();
        await titleOf(page);
        await title.fill(text);
        await row.getByText("Chưa lưu").waitFor();
        if (row === saved) await page.click("#save");
      }
      answer();
      await page.locator("#toast", { hasText: "Bài đã gửi: Đã lưu." }).waitFor();
      await saved.getByText("Chưa lưu").waitFor({ state: "detached" });
      await settled(page);
      assert.equal(await title.inputValue(), "Bài đang sửa");
      assert.equal(await tab.filter({ hasText: "Bài đang sửa" }).count(), 1);
      assert.equal(await other.getByText("Chưa lưu").count(), 1);
    },
    // cms-editor R4, R8
    "a removed media hands its focus on, and a taken link is told at its input": async () => {
      const [first, second] = (await api(page, "list?type=news")).items;
      const taken = (await api(page, `get?type=news&id=${second.id}`)).data.slugVi;
      await page.locator('.row[data-type="news"]', { hasText: first.name }).click();
      await nameIs(page, first.name);
      const photos = assetsOf(page, "Ảnh trong bài");
      await photos.first().waitFor();
      const count = await photos.count();
      for (const at of [0, count - 2]) { // the first one, then the last one
        await photos.nth(at).click();
        await assetGroup(page, "Ảnh trong bài").getByRole("button", { name: "Gỡ", exact: true }).press("Enter");
        await page.locator(".asset__tile:focus").waitFor();
      }
      assert.equal(await photos.count(), count - 2);
      await page.click("#undo");
      await page.click("#undo");
      assert.equal(await photos.count(), count);
      const slug = page.locator('[data-field="slugVi"]');
      await slug.locator("input").fill(taken);
      await page.click("#save");
      await slug.getByText("Link này đã có bài khác dùng.").waitFor();
      await slug.locator("input").fill(`${taken}-moi`);
      await slug.getByText("Link này đã có bài khác dùng.").waitFor({ state: "detached" });
    },
    // R2
    "a record that cannot open leaves the workspace as it is": async () => {
      await tabOf(page, "record:open").focus();
      await press("Delete");
      await page.route("**/api/admin/get*", (route) => route.fulfill({ status: 500, json: {} }));
      await page.locator('.row[data-type="news"]').first().click();
      await page.locator("#toast", { hasText: "Chưa mở được mục này" }).waitFor();
      await settled(page);
      assert.equal(await tabOf(page, "record:open").count(), 0);
    },
  };

  // Cases of a workspace with many tabs (cms-layout R4, R6, R7, R9, R10), seeded: the editor itself opens one record at a time until several
  // records open side by side.
  const NAMES = ["Trang chủ", "Bảng hiệu A", "Tủ bếp B", "Bảng giá C", "Kệ tivi D", "Quầy lễ tân E", "Căn hộ mẫu F", "Văn phòng G", "Biển hiệu H", "Bảng chỉ dẫn I", "Nhà phố ba tầng K", "Tiệm bánh ngọt L"];
  const seeded = (names, { pinned = [] } = {}) => {
    const views = names.map((_, index) => (index ? `record:${index}` : "record:open"));
    const panels = Object.fromEntries(views.map((id, index) => [id, { id, contentComponent: "record", title: names[index], renderer: "always", params: pinned.includes(index) ? { pinned: true } : {} }]));
    const root = { type: "branch", size: 800, data: [{ type: "leaf", size: 800, data: { id: "1", views, activeView: views[0] } }] };
    return { theme: "light", layouts: [], workspace: { v: 1, dockview: "8.11", canvas: {}, edges: LEFT_OPEN.workspace.edges, tree: FIRST.workspace.tree, layout: { outer: null, inner: { grid: { root, width: 800, height: 800, orientation: "HORIZONTAL" }, panels, activeGroup: "1" } } } };
  };
  const byName = (name) => page.locator(".dock-inner .dv-tab", { hasText: name });
  const shownTabs = () => page.locator(".dock-inner .dv-tab").evaluateAll((all) => all.filter((node) => node.checkVisibility()).map((node) => node.ariaLabel));
  const listed = () => page.locator('[role="option"]').allTextContents(); // by its attribute: getByRole also takes the options of a <select> in a hidden panel
  const more = () => page.locator(".dock-inner").getByRole("button", { name: "Các tab của group này" });
  const menuOf = async (locator, ...path) => {
    await locator.click({ button: "right" });
    for (const name of path) await page.getByRole("menuitem", { name }).or(page.getByRole("menuitemradio", { name })).click();
  };
  const FIVE = NAMES.slice(0, 5);
  const manyTabs = {
    "the arrow after a row that is too long lists the tabs of that group and filters them (R7)": [seeded(NAMES), async () => {
      await more().click();
      assert.deepEqual(await listed(), NAMES);
      await page.keyboard.type("bang");
      assert.deepEqual(await listed(), ["Bảng hiệu A", "Bảng giá C", "Bảng chỉ dẫn I"]);
      await page.locator('[role="option"] + button').first().click();
      assert.deepEqual(await listed(), ["Bảng giá C", "Bảng chỉ dẫn I"], "the list stays open");
      assert.equal(await byName("Bảng hiệu A").count(), 0);
      await press("ArrowDown");
      await press("Enter");
      assert.deepEqual([await focusAt(), await listed()], ["record:9", []]);
      // No name matches: a sentence, and Enter does nothing.
      await more().click();
      await page.keyboard.type("không có");
      await page.getByText("Không có tab nào khớp").waitFor();
      await press("Enter");
      await press("Escape");
      assert.equal(await page.locator('[role="option"]').count(), 0);
      assert.equal(await more().evaluate((node) => node === globalThis.document.activeElement), true);
    }],
    "a row with room for its tabs has no arrow, and closing the others takes it away (R7, R10)": [seeded(NAMES, { pinned: [1] }), async () => {
      await more().waitFor();
      await menuOf(byName("Trang chủ"), "Đóng các tab khác");
      await settled(page);
      assert.deepEqual(await shownTabs(), ["Bảng hiệu A", "Trang chủ"], "the pinned tab stays (R6)");
      assert.equal(await more().count(), 0);
    }],
    "a pinned tab of a saved layout has no close button (R6)": [seeded(FIVE, { pinned: [1] }), async () => {
      assert.equal(await page.getByLabel("Đóng Bảng hiệu A").count(), 0);
      assert.equal(await page.getByLabel("Đóng Trang chủ").count(), 1);
    }],
    "Ctrl+P reaches a panel of an edge that is off, and lists the tab used last first (R7)": [seeded(FIVE), async () => {
      await press("Control+Alt+b");
      await edgeIs("right", "off");
      await press("Control+p");
      await page.keyboard.type("cho can sua");
      await press("Enter");
      assert.equal(await focusAt(), "checks");
      await edgeIs("right", "open");
      await press("Control+p");
      assert.deepEqual((await listed()).slice(0, 2), ["Chỗ cần sửa", "Trang chủ"]);
      assert.equal((await listed()).length, FIVE.length + 9, "every tab of every group");
      await press("Escape");
      assert.deepEqual([await page.locator('[role="option"]').count(), await focusAt()], [0, "checks"]);
    }],
    "Ctrl+Shift+arrow moves the focused tab, and the menu of the first one has no Sang trái (R10, cms-keymap R2)": [seeded(FIVE), async () => {
      await byName("Bảng giá C").focus();
      await press("Control+Shift+ArrowLeft");
      assert.deepEqual([await shownTabs(), await focusAt()], [["Trang chủ", "Bảng hiệu A", "Bảng giá C", "Tủ bếp B", "Kệ tivi D"], "record:3"]);
      await press("Control+Shift+ArrowLeft");
      await press("Control+Shift+ArrowLeft");
      assert.deepEqual([(await shownTabs())[0], await focusAt()], ["Bảng giá C", "record:3"]);
      await menuOf(byName("Bảng giá C"), "Sắp lại");
      assert.deepEqual(await page.getByRole("menu").last().getByRole("menuitem").allTextContents(), ["Sang phải"]);
    }],
    "a row that is too long scrolls while a dragged tab waits at its end; Esc takes both back (R4)": [seeded(NAMES), async () => {
      const list = page.locator(".dock-inner .dv-tabs-container");
      const scrolled = () => list.evaluate((node) => Math.round(node.scrollLeft));
      const isAtEnd = () => page.waitForFunction(() => {
        const node = globalThis.document.querySelector(".dock-inner .dv-tabs-container");
        return node.scrollLeft >= node.scrollWidth - node.clientWidth - 2;
      });
      const box = await list.boundingBox();
      const end = { x: box.x + box.width - 4, y: box.y + 20 };
      await drag(page, byName("Bảng hiệu A"), end, async () => {
        await isAtEnd();
        await page.keyboard.press("Escape");
      });
      assert.deepEqual([await shownTabs(), await scrolled()], [NAMES, 0]);
      await drag(page, byName("Bảng hiệu A"), end, isAtEnd);
      assert.deepEqual((await shownTabs()).slice(-2), ["Tiệm bánh ngọt L", "Bảng hiệu A"]);
    }],
  };

  if (PART === "layout") {
    for (const [name, run] of Object.entries(review)) await runCase(name, run);
    for (const [name, [prefs, run]] of Object.entries(manyTabs)) await runCase(name, run, { prefs });
    break parts;
  }

  // (a) First open: the default layout (cms-layout R14), Trang chủ open in the workspace.
  page = await open({ prefs: null });
  await branch(page, "projects").waitFor({ state: "attached" });
  // The editor is the cms root; an old /admin/ link lands there too.
  const old = await page.request.fetch(`${baseUrl}/admin/`, { maxRedirects: 0 });
  assert.equal(old.status(), 301);
  assert.equal(new URL(old.headers().location, baseUrl).pathname, "/");
  await nameIs(page, "Trang chủ"); // the record loads after the list
  assert.deepEqual(await edgesOf(page), FIRST_EDGES);
  assert.equal(await edgeSize(page, "right"), 320);
  await edgeTab(page, "Nội dung").click();
  await settled(page);
  assert.equal(await edgeSize(page, "left"), 280);
  // The record's tab has its name, and tells its status in words (cms-dock R5, cms-ui-system R10).
  assert.deepEqual(await layoutOf(page), [...DEFAULT_EDGES, "ws: Trang chủ"]);
  assert.equal(await tabOf(page, "record:open").getAttribute("aria-description"), "Đã đăng");
  // R2: the tree of the site, closed at first. An arrow opens a branch; the name of a row without a record does the same; a page is a leaf.
  assert.deepEqual(await treeNames(page), ["Trang chủ", "Nhà ở", "Kinh doanh", "Công trình", "Sản phẩm quảng cáo", "News", "Giới thiệu", "Chung cả site"]);
  for (const key of ["projects", "projects:residential", "projects:commercial", "news"]) await branch(page, key).locator(".row__name").click();
  await page.locator('.row[data-type="project"]').first().waitFor();
  await page.locator('.row[data-type="news"]').first().waitFor();
  await nameIs(page, "Trang chủ");
  assert.equal(await page.getByRole("button", { name: "Đăng xuất" }).getAttribute("data-tip"), "Đăng xuất (admin@localhost)");
  await shot(page, "1-mac-dinh");

  // (c) R2: EN is required (owner 2026-11-29), so there is no "Thiếu EN" filter.
  assert.deepEqual(await page.locator(".content__tools .seg").allTextContents(), ["Tất cả", "Chưa đăng", "Có lỗi"]);

  // Search ignores Vietnamese marks.
  await page.getByLabel("Tìm theo tên").fill("go soi");
  assert.deepEqual(await rowNames(page, "project"), ["Căn hộ gỗ sồi ấm"]);
  await page.getByLabel("Tìm theo tên").fill("");

  // Create a News post: id and slug come from the name; it opens as Chưa đăng. The same name again is a 409 that keeps the dialog.
  const create = async (name) => {
    await page.locator('.row[data-key="news"] .ui-btn').click();
    const dialog = page.locator("dialog.dialog");
    await dialog.getByLabel("Tên tiếng Việt").fill(name);
    await dialog.getByLabel("Nhóm tin").selectOption("nha-o");
    return dialog;
  };
  let dialog = await create("Chọn màu gỗ cho phòng ngủ");
  assert.equal(await dialog.getByRole("textbox", { name: "Định danh" }).inputValue(), "chon-mau-go-cho-phong-ngu");
  assert.equal(await dialog.getByLabel("Link tiếng Việt").inputValue(), "chon-mau-go-cho-phong-ngu");
  await shot(page, "3-tao-bai");
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await nameIs(page, "Chọn màu gỗ cho phòng ngủ");
  assert.equal(await recordSays(page), "Chưa đăng");
  const created = page.locator('.row[data-type="news"][aria-current="true"]');
  assert.equal(await created.locator(".row__name").textContent(), "Chọn màu gỗ cho phòng ngủ");
  assert.equal(await created.getByRole("img", { name: "Chưa đăng" }).count(), 1);
  assert.equal(await page.locator("dialog.dialog").count(), 0);
  dialog = await create("Chọn màu gỗ cho phòng ngủ");
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await dialog.getByText("Tên định danh này đã có, đổi tên khác.").waitFor();
  assert.equal(await dialog.getByLabel("Tên tiếng Việt").inputValue(), "Chọn màu gỗ cho phòng ngủ");
  // An id typed by hand that breaks the pattern greys out Tạo and says why.
  await dialog.getByRole("textbox", { name: "Định danh" }).fill("Sai Mau");
  assert.equal(await dialog.getByRole("button", { name: "Tạo" }).isDisabled(), true);
  await dialog.getByText("Định danh chỉ gồm chữ thường không dấu").waitFor();
  await dialog.getByRole("button", { name: "Hủy" }).click();

  // A name with markup stays text (no innerHTML with server strings).
  await page.locator('.row[data-key="projects"] .ui-btn').click();
  dialog = page.locator("dialog.dialog");
  await dialog.getByLabel("Tên tiếng Việt").fill('<img src=x onerror="window.__xss=1">Bếp');
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await page.locator(NAME).filter({ hasText: /Bếp$/ }).waitFor();
  assert.ok((await rowNames(page, "project")).includes('<img src=x onerror="window.__xss=1">Bếp'));
  assert.equal(await page.evaluate(() => window.__xss), undefined);

  // Listens before the action: a fast answer comes back before a wait that starts after it.
  const reordered = () => page.waitForResponse((response) => response.url().includes("/api/admin/reorder"));
  // (d) Drag the second project above the first, move another with the keyboard, reload: the order stays.
  const before = await rowNames(page, "project");
  const rows = page.locator('.row[data-type="project"]');
  await Promise.all([reordered(), dragRow(page, rows.nth(1), rows.nth(0))]);
  const dragged = [before[1], before[0], ...before.slice(2)];
  assert.deepEqual(await rowNames(page, "project"), dragged);
  await rows.nth(2).focus();
  await Promise.all([reordered(), page.keyboard.press("Alt+ArrowDown")]);
  const moved = [...dragged.slice(0, 2), dragged[3], dragged[2], ...dragged.slice(4)];
  await page.reload();
  await page.locator('.row[data-type="project"]').first().waitFor();
  assert.deepEqual(await rowNames(page, "project"), moved);
  // The record opened last opens again. The rows render before the record does: its name reads "Đang tải" until it loads.
  await page.locator(NAME).filter({ hasText: /Bếp$/ }).waitFor();
  // A filter turns dragging off.
  await page.locator(".seg", { hasText: "Chưa đăng" }).click();
  assert.equal(await page.locator('.row[data-type="project"] .drag-handle').count(), 0);
  await page.locator(".seg", { hasText: "Tất cả" }).click();

  // Cards by cluster then product: a product opens its own cards.
  for (const key of ["cards", "cards:signage", "cards:signage/light-boxes"]) await branch(page, key).click();
  await page.locator('.row[data-type="advertising-card"]').first().waitFor();
  await shot(page, "4-card");

  // Context menu: "Mở trên staging" opens the published record on staging; a draft has no page there, and a fixed record has no trash.
  const project = page.locator('.row[data-type="project"]', { hasText: "Căn hộ gỗ sồi ấm" });
  await page.context().route("https://staging.truongthinhads.vn/**", (route) => route.fulfill({ contentType: "text/html", body: "staging" }));
  await project.click({ button: "right" });
  const onStaging = page.getByRole("menuitem", { name: "Mở trên staging" });
  await onStaging.waitFor();
  const [staging] = await Promise.all([page.waitForEvent("popup"), onStaging.click()]);
  await staging.waitForURL("https://staging.truongthinhads.vn/projects/can-ho-go-soi-am/");
  await staging.close();
  await page.locator('.row[data-type="news"]', { hasText: "Chọn màu gỗ" }).focus();
  await page.keyboard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Đưa vào thùng rác" }).waitFor();
  assert.deepEqual(await page.getByRole("menuitem").allTextContents(), ["Đưa vào thùng rác"]);
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "detached" });
  await page.locator('.row[data-type="page-copy"]').first().focus();
  await page.keyboard.press("Shift+F10");
  await onStaging.waitFor();
  assert.deepEqual(await page.getByRole("menuitem").allTextContents(), ["Mở trên staging"]);
  // Another one before the browser has said that this one is closed.
  await page.locator('.row[data-type="project"]').first().evaluate((row) => {
    globalThis.document.querySelector("[role=menu]").hidePopover();
    row.dispatchEvent(new globalThis.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
  await page.getByRole("menuitem", { name: "Đưa vào thùng rác" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "detached" });

  // (E12 carry-over) A new Advertising card opens as Chưa đăng; it needs a product, which the dialog preselects.
  await page.locator('.row[data-key="cards:signage/light-boxes"] .ui-btn').click();
  dialog = page.locator("dialog.dialog");
  assert.equal(await dialog.getByLabel("Sản phẩm chính").inputValue(), "signage/light-boxes", "+ of a product makes a card of it");
  await dialog.getByLabel("Tên tiếng Việt").fill("Biển hiệu thử E13");
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await nameIs(page, "Biển hiệu thử E13");
  assert.equal(await recordSays(page), "Chưa đăng");
  await page.locator(".preview__note", { hasText: "Card chưa có ảnh" }).waitFor(); // cms-editor R3

  // (E13) R3, R4, R8 on a seeded News post.
  const post = (await api(page, "list?type=news")).items[1];
  // Two new photos (a 1x1 PNG claimed as 1500x1000), so no other page already uses them (one photo, one page).
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const upload = async (name) => (await page.request.fetch(`${baseUrl}/api/admin/upload-media?slugBase=${name}&width=1500&height=1000&altVi=${encodeURIComponent(`Ảnh ${name}`)}&altEn=${name}`,
    { ...RESET, method: "POST", data: png, headers: { "Content-Type": "image/png", Origin: baseUrl } })).json();
  const free = [(await upload("anh-thu-mot")).id, (await upload("anh-thu-hai")).id];
  assert.ok(free.every(Boolean), "uploads gave ids");
  await page.locator('.row[data-type="news"]', { hasText: post.name }).click();
  await nameIs(page, post.name);
  const frame = page.frameLocator(MAIN);
  await frame.locator("h1").first().waitFor();
  assert.deepEqual(await page.locator(".viewport__label b").allTextContents(), ["Điện thoại", "Tablet", "Laptop"]);
  const inAsset = page.locator(".panel--asset");
  const blocks = () => frame.locator("[data-block-index]").count();
  // The site's own reveal motion finishes within a second; screenshots wait for it.
  const settle = async () => {
    await frame.locator("h1").first().waitFor();
    await settled(page, 1200);
  };

  // R2 Gherkin of cms-viewports: a title typed in the panel is on every viewport, unsaved.
  await (await titleOf(page)).fill("Tiêu đề thử E13");
  for (const name of ["Điện thoại", "Tablet", "Laptop"]) await viewport(page, name).locator("h1", { hasText: "Tiêu đề thử E13" }).waitFor();
  await shot(page, "6-nhieu-khung");
  assert.match(await recordSays(page), /, Chưa lưu 1 thay đổi$/);
  assert.match(await tabOf(page, "record:open").getAttribute("aria-description"), /Chưa lưu 1 thay đổi/);
  assert.ok(await draftHere(page, post.id));
  // A click on a block selects it on the preview and opens its text fields.
  await page.waitForFunction((main) => globalThis.document.querySelector(main)?.contentWindow?.TTOverlay, MAIN); // the overlay is attached
  await frame.locator("[data-block-index]").first().waitFor();
  await frame.locator("[data-block-index]").first().click();
  await frame.locator(".tt-selected").first().waitFor();
  assert.equal(await frame.locator(".tt-selected").count(), 1);
  await page.locator('.panel--props [data-here]').waitFor();
  await shot(page, "7-chon-khoi");
  await page.keyboard.press("Control+z");
  assert.doesNotMatch(await recordSays(page), /Chưa lưu/, "undo takes the title edit back");
  await (await titleOf(page)).fill("Tiêu đề thử E13");

  // Markup in a bare field never reaches the same-origin preview: the old HTML stays and the note says why.
  const previewBefore = await page.evaluate(() => window.TTPreview.html());
  const placeBefore = await page.locator(".viewport[data-main]").boundingBox();
  await page.locator('[data-field="slugVi"] input').fill('"><img src=x onerror=PWN>');
  await page.locator(".preview__note", { hasText: "giữ bản cũ" }).waitFor();
  assert.equal(await page.evaluate(() => window.TTPreview.html()), previewBefore);
  assert.deepEqual(await page.locator(".viewport[data-main]").boundingBox(), placeBefore, "the note does not push the canvas");
  await page.click("#undo");
  await page.locator(".preview__note", { hasText: "giữ bản cũ" }).waitFor({ state: "hidden" });

  // R4 Gherkin: with 4 media the 6 to 11 layout is dimmed with its note; adding two opens it and the chain follows.
  await openFold(page, "Layout");
  const six = page.locator(".layout", { hasText: "6 tới 11 media" });
  assert.equal(await six.isDisabled(), true);
  assert.match(await six.textContent(), /thêm 2 media để mở/);
  await shot(page, "8-layout");
  const chain = await blocks();
  await inAsset.getByRole("button", { name: "Thêm media" }).click();
  for (const id of free) {
    await page.locator(".picker .search").fill(id);
    await page.locator(".picker .picker__tile").first().waitFor();
    await page.locator(".picker .picker__tile", { hasText: id.slice(0, 11) }).first().click();
  }
  assert.equal(await inAsset.locator(".asset__tile").count(), 6);
  await inAsset.getByRole("button", { name: "Xong" }).click();
  await settle();
  await shot(page, "9-media-cua-bai");
  await six.click();
  await frame.locator("[data-block-index]").nth(chain).waitFor();
  assert.ok((await blocks()) > chain, "the 6 to 11 chain has more blocks");
  // The quote is the one block the author may add and take away.
  const quote = page.locator(".switch", { hasText: "Có trích dẫn" }).locator("input");
  const without = await blocks();
  await quote.check();
  await frame.locator("[data-block-index]").nth(without).waitFor();
  await tabOf(page, "checks").click();
  const quoteBlock = Number(await frame.locator("[data-block-index]:has(blockquote)").getAttribute("data-block-index"));
  await page.locator(".chip", { hasText: `Khối ${quoteBlock + 1}, chữ` }).first().click(); // an empty quote has no place to press
  await page.locator(".canvas-bar .switch", { hasText: "Có trích dẫn" }).locator("input").click();
  await frame.locator("[data-block-index]").nth(without).waitFor({ state: "detached" });
  await page.locator(".canvas-bar .switch").waitFor({ state: "detached" });
  await quote.check();
  await frame.locator("[data-block-index]").nth(without).waitFor();
  await quote.uncheck();
  await frame.locator("[data-block-index]").nth(without).waitFor({ state: "detached" });
  await shot(page, "5-bai-news");

  // R8: save with the new empty blocks is a 400 that keeps the draft and lists what is missing; the request carries only mediaId and crop.
  let saved;
  page.on("request", (request) => request.url().endsWith("/api/admin/save") && (saved = request.postDataJSON()));
  await page.click("#save");
  await page.getByText(/Chưa lưu được: còn thiếu/).waitFor();
  assert.ok(await draftHere(page, post.id), "the draft stays after a 400");
  const placements = JSON.stringify(saved.data).match(/"mediaId":"[^"]+"[^{}]*/g) ?? [];
  assert.ok(placements.length >= 6 && placements.every((text) => !/"src"|"width"|"altVi"/.test(text)), "placements are mediaId and crop only");
  // The Chỗ cần sửa panel opens by itself in the right edge and names its count.
  await page.locator(".panel--checks .chip").first().waitFor();
  assert.match(await tabOf(page, "checks").textContent(), /^Chỗ cần sửa \(\d+\)$/);
  await settle();
  await shot(page, "10-con-thieu");
  // cms-editor R4: each empty field is one chip naming its language and place; a VI chip and an EN chip per empty block.
  const chips = await page.locator(".panel--checks .chip").allTextContents();
  assert.ok(chips.length >= 2 && chips.every((text) => /^(VI|EN): Khối \d+, chữ$/.test(text)), chips.join(" | "));
  assert.equal(chips.filter((text) => text.startsWith("EN")).length, chips.filter((text) => text.startsWith("VI")).length);
  // Fill the empty block from its EN chip, then a version conflict: someone else saved first, so the dialog names them and the draft survives.
  const gaps = await page.locator(".chip--en").count();
  for (let index = 0; index < gaps; index += 1) {
    await tabOf(page, "checks").click();
    await page.locator(".chip--en").first().click();
    const words = page.locator('.panel--props [data-field^="blocks."] textarea');
    await words.nth(0).fill("Đoạn mới thêm.");
    await words.nth(1).fill("A new paragraph.");
  }
  assert.equal(await page.locator(".panel--checks .chip").count(), 0);
  const current = await api(page, `get?type=news&id=${post.id}`);
  await api(page, "save", { type: "news", id: post.id, version: current.version, data: { ...current.data, description: { ...current.data.description, vi: `${current.data.description.vi} (người khác sửa)` } } });
  await page.click("#save");
  const conflict = page.locator("dialog.conflict");
  await conflict.waitFor();
  await shot(page, "11-xung-dot");
  assert.match(await conflict.textContent(), /admin@localhost đã lưu bản mới lúc/);
  assert.ok(await draftHere(page, post.id));
  await conflict.getByRole("button", { name: "Giữ bản của tôi" }).click();
  await page.getByText(/^Đã lưu/).waitFor();
  assert.doesNotMatch(await recordSays(page), /Chưa lưu/);
  assert.equal(await draftHere(page, post.id), null, "a saved draft is gone");
  assert.equal((await api(page, `get?type=news&id=${post.id}`)).data.title.vi, "Tiêu đề thử E13");

  // No network: the save fails, says so and keeps the draft; the draft is listed in Chưa lưu and survives a reload.
  await (await titleOf(page)).fill("Tiêu đề lần hai");
  await page.route("**/api/admin/save", (route) => route.abort());
  await page.click("#save");
  await page.getByText("Chưa lưu được, nháp vẫn ở máy này. Thử lại sau.").waitFor();
  await page.unroute("**/api/admin/save");
  await page.reload();
  await unsaved(page, "Chưa lưu 1 thay đổi").waitFor();
  await edgeTab(page, "Chưa lưu").click();
  await page.locator(".drafts__row").first().waitFor();
  assert.equal(await page.locator(".drafts__row").count(), 1);
  await page.locator(".drafts__row button", { hasText: "Bỏ thay đổi" }).click();
  await confirmDrop(page);
  await page.getByText("Không có gì chưa lưu").waitFor();
  assert.doesNotMatch(await recordSays(page), /Chưa lưu/);
  await edgeTab(page, "Nội dung").click();

  // A project opens the same tabs with its own fields (sector, type, SEO title) and its sector's frame.
  await closeRecord(page);
  await page.locator('.row[data-type="project"]', { hasText: "Căn hộ gỗ sồi ấm" }).click();
  await nameIs(page, "Căn hộ gỗ sồi ấm");
  await edgeTab(page, "Thuộc tính").click();
  await page.locator('[data-field="sector"] select').waitFor();
  assert.deepEqual(await page.locator('[data-field="type"] option').allTextContents(), ["Chọn loại", "Nhà phố", "Căn hộ", "Homestay"]);
  await settle();
  await shot(page, "12-cong-trinh");

  // The dock. Back to the default edges; the workspace keeps its tab (cms-layout R14, cms-account R4). Cài đặt needs no right edge.
  const defaults = async () => {
    await page.locator(".dock-settings:visible").click();
    await page.getByRole("button", { name: "Mặc định", exact: true }).click();
    await settled(page);
    assert.deepEqual(await edgesOf(page), [FIRST_EDGES[0], ...RIGHT_OFF]);
    await edgeTab(page, "Nội dung").click();
    await tabOf(page, "record:open").click();
    await settled(page);
    assert.deepEqual(await edgesOf(page), DEFAULT_EDGES);
  };
  await defaults();

  // R2, R6: Cài đặt is one tab; a pinned tab leads its group, has no close button and survives Delete; an edge tab never closes.
  await page.keyboard.press("Control+,");
  await page.locator(".panel--settings").waitFor();
  await page.locator(".dock-settings:visible").click();
  assert.equal(await tabOf(page, "settings").count(), 1);
  await tabOf(page, "settings").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Ghim tab" }).click();
  await settled(page);
  assert.ok((await layoutOf(page)).includes("ws: Cài đặt*,Căn hộ gỗ sồi ấm"), "the pinned tab leads the workspace group");
  await tabOf(page, "settings").focus();
  await page.keyboard.press("Delete");
  assert.equal(await tabOf(page, "settings").count(), 1, "Delete leaves a pinned tab");
  await page.keyboard.press("Control+Shift+Enter");
  await settled(page);

  // R3, R10, R15: a row of the left edge has no menu; a tab of the right one moves into its upper or lower half, and back to the other tab.
  await tabOf(page, "record:open").click();
  await settled(page);
  await edgeTab(page, "Chưa lưu").click({ button: "right" });
  await settled(page);
  assert.equal(await page.getByRole("menuitem").count(), 0);
  const rights = async () => (await edgesOf(page)).filter((line) => line.startsWith("right"));
  const moveTo = async (tab, names, name) => {
    await edgeTab(page, tab).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Chuyển tới" }).click();
    assert.deepEqual(await page.getByRole("menuitem").allTextContents(), ["Chuyển tới", ...names]);
    await page.getByRole("menuitem", { name }).click();
    await settled(page);
  };
  const ONE = "Group của Thuộc tính";
  await moveTo("Asset", [ONE], ONE);
  assert.deepEqual(await rights(), [`right: ${RIGHT},Asset`]);
  await moveTo("Chỗ cần sửa", ["Trên", "Dưới"], "Dưới");
  assert.deepEqual(await rights(), ["right: Chỗ cần sửa", "right: Thuộc tính,Asset"]);
  await moveTo("Chỗ cần sửa", ["Group của Asset"], "Group của Asset");
  assert.deepEqual(await rights(), ["right: Thuộc tính,Asset,Chỗ cần sửa"]);
  await defaults();

  // R4: only the place that will take the tab lights up; a drop anywhere else leaves the panel where it was.
  const workspace = await page.locator(".dock-inner").boundingBox();
  const middle = { x: workspace.x + workspace.width / 2, y: workspace.y + workspace.height / 2 };
  const lit = async (places) => assert.equal(await page.locator('.dock-drop, .dock-card:is([data-in="tabs"], [data-in="rows"])').count(), places);
  const refused = async (name, to) => {
    const before = await layoutOf(page);
    await drag(page, name === "record" ? tabOf(page, "record:open") : edgeTab(page, name), to, () => lit(0));
    assert.deepEqual(await layoutOf(page), before, `${name} stays where it was`);
  };
  await refused("Chưa lưu", { x: 1280, y: 500 });
  await refused("Chỗ cần sửa", { x: 190, y: 500 });
  await refused("Thư viện media", middle);
  await refused("record", { x: 1280, y: 500 });
  await refused("record", { x: 190, y: 500 });
  // Shift-drag would make a floating group over the workspace; floating groups are off.
  await page.keyboard.down("Shift");
  await refused("Thư viện media", middle);
  await page.keyboard.up("Shift");
  assert.equal(await page.locator(".dv-resize-container").count(), 0, "no floating group");
  await drag(page, edgeTab(page, "Chưa lưu"), { x: 26, y: 60 }, () => lit(1));
  assert.ok((await layoutOf(page)).includes("left: Chưa lưu,Nội dung,Thư viện media,Tình trạng site,Nhật ký,Thùng rác"), "a drop above the first row puts it first");
  await drag(page, edgeTab(page, "Chưa lưu"), { x: 26, y: 110 });
  assert.ok((await layoutOf(page)).includes("left: Nội dung,Chưa lưu,Thư viện media,Tình trạng site,Nhật ký,Thùng rác"), "within its edge it lands where the others made room");
  await defaults();
  // Along its row the tab moves and the layout waits for the release; Esc takes a drag back, and the release after it drops nothing.
  const still = await layoutOf(page);
  const { x: rowX, y: rowY, height: rowHeight } = await edgeTab(page, "Thuộc tính").boundingBox();
  const near = { x: rowX + 10, y: rowY + rowHeight / 2 };
  await drag(page, edgeTab(page, "Chỗ cần sửa"), near, async () => { await lit(1); assert.deepEqual(await layoutOf(page), still); await page.keyboard.press("Escape"); });
  assert.deepEqual(await layoutOf(page), still, "Esc takes a drag back");
  assert.equal(await page.locator(".dock-card").count(), 0);
  await drag(page, edgeTab(page, "Chỗ cần sửa"), near);
  assert.ok((await layoutOf(page)).includes(`right: ${RIGHT.split(",").reverse()}`), "a tab changes its place in its row");
  await defaults();

  // R15: the lower half of the right edge splits it; the left edge is one column.
  await moveTo("Asset", [ONE], ONE);
  await drag(page, edgeTab(page, "Chỗ cần sửa"), { x: 1280, y: 800 }, () => lit(1));
  assert.deepEqual(await rights(), ["right: Chỗ cần sửa", "right: Thuộc tính,Asset"]);
  await refused("Thư viện media", { x: 190, y: 800 });
  await shot(page, "13-chia-mep");
  // A closed edge comes back split.
  for (const state of ["right[tắt]", "right"]) {
    await page.keyboard.press("Control+Alt+b");
    await settled(page);
    assert.deepEqual(await rights(), [`${state}: Chỗ cần sửa`, `${state}: Thuộc tính,Asset`]);
  }
  // Between two groups: under the smallest size it fades and springs back, at half of it the group joins the other one.
  const between = async (height) => {
    const { top, bottom } = await boxOf(page, "right", 1);
    await page.mouse.move(1280, top);
    await page.mouse.down();
    await page.mouse.move(1280, bottom - height, { steps: 8 });
    await settled(page, 60);
  };
  await between(110);
  assert.equal(await hiding(page), 0, "110px of 120px is not hiding yet");
  await page.mouse.up();
  await settled(page);
  assert.equal((await boxOf(page, "right", 1)).height, 120);
  await between(50);
  assert.equal(await hiding(page), 1);
  await page.mouse.up();
  await settled(page);
  assert.deepEqual(await rights(), ["right: Thuộc tính,Asset,Chỗ cần sửa"], "the hidden group's tab joins the group above");
  await defaults();

  // R5: the sash of the left edge has three stops, and shows each of them under the pointer: as wide as the pointer is far, at least
  // 200px; under 100px the icon strip; at 20px nothing. What shows at the release stays.
  const leftAt = async (x) => {
    await page.mouse.move(x, 450, { steps: 4 });
    await settled(page, 60);
    const { left } = await page.locator(".dock").evaluate((node) => node.dataset);
    return left === "open" ? await edgeSize(page, "left") : left;
  };
  await sash(page, "left", []);
  const stops = [];
  for (const x of [330, 150, 100, 99, 21, 20, 60, 260]) stops.push(await leftAt(x));
  assert.deepEqual(stops, [330, 200, 200, "strip", "strip", "off", "strip", 260]);
  assert.equal(await hiding(page), 0, "no red on the way");
  await page.mouse.up();
  await settled(page);
  assert.equal(await edgeSize(page, "left"), 260);
  const wide = await inWorkspace(page);
  await sash(page, "left", [60]);
  await page.mouse.up();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left[dải]: ${LEFT}`));
  assert.equal(await inWorkspace(page), wide + 260 - 52);
  await shot(page, "14-dai-icon");
  await page.keyboard.press("Control+b");
  await settled(page);
  assert.equal(await edgeSize(page, "left"), 260, "it opens again at the size before the drag");
  await sash(page, "left", [20]);
  await page.mouse.up();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left[tắt]: ${LEFT}`));
  assert.equal(await inWorkspace(page), wide + 260);
  // The key goes back to the way chosen last.
  for (const state of ["left", "left[tắt]"]) {
    await page.keyboard.press("Control+b");
    await settled(page);
    assert.ok((await layoutOf(page)).includes(`${state}: ${LEFT}`), state);
  }
  // The zone at the side: a press opens at the last size, a drag at the dragged one.
  await page.mouse.click(3, 450);
  await settled(page);
  assert.equal(await edgeSize(page, "left"), 260);
  await page.keyboard.press("Control+b");
  await settled(page);
  await page.mouse.move(3, 450);
  await page.mouse.down();
  await page.mouse.move(300, 450, { steps: 10 });
  await page.mouse.up();
  await settled(page);
  assert.equal(await edgeSize(page, "left"), 300);
  // A press on the shown panel's row leaves the edge open; the button in the top bar folds it, and opens it again.
  await edgeTab(page, "Nội dung").click();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left: ${LEFT}`));
  await page.getByRole("button", { name: "Thu mép trái" }).click();
  await settled(page);
  await sash(page, "left", []); // on the strip the zone lies over the sash
  assert.equal(await leftAt(60), "strip");
  await page.mouse.up();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left[dải]: ${LEFT}`));
  await edgeTab(page, "Nội dung").focus();
  await page.keyboard.press("Enter");
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left: ${LEFT}`), "Enter on the icon opens the edge");

  // R5, R15: the right edge goes away whole. Half of the smallest size arms, one pixel more disarms, an early release
  // springs back to the smallest size.
  await sash(page, "right", [1440 - 141]);
  assert.equal(await hiding(page), 0);
  await page.mouse.move(1440 - 140, 450);
  assert.equal(await hiding(page), 1, "the right edge arms at half of 280px");
  await shot(page, "14-sap-an");
  await page.mouse.move(1440 - 141, 450);
  assert.equal(await hiding(page), 0, "disarmed past that");
  await page.mouse.up();
  await settled(page);
  assert.equal(await edgeSize(page, "right"), 280);
  await sash(page, "right", [1440 - 60]);
  await page.mouse.up();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`right[tắt]: ${RIGHT}`));
  assert.equal((await page.locator(".dock-inner").evaluate((node) => node.getBoundingClientRect())).right, 1440, "nothing of it stays");
  await page.getByRole("button", { name: "Mở mép phải" }).click();
  await settled(page);
  assert.equal(await edgeSize(page, "right"), 280);
  await page.getByRole("button", { name: "Ẩn mép phải" }).click();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`right[tắt]: ${RIGHT}`));

  // R11: every one of those is a step; R14: a reload brings the layout back, without its history, and leaves the old key alone.
  const last = await layoutOf(page);
  await page.keyboard.press("Control+Alt+z");
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`right: ${RIGHT}`));
  await page.keyboard.press("Control+Alt+y");
  await settled(page);
  assert.deepEqual(await layoutOf(page), last);
  await page.evaluate(() => localStorage.setItem("tt-cms-layout", "bố cục cũ"));
  const leftSize = await edgeSize(page, "left");
  await page.reload();
  await nameIs(page, "Căn hộ gỗ sồi ấm");
  await settled(page);
  assert.deepEqual(await layoutOf(page), last);
  assert.equal(await edgeSize(page, "left"), leftSize);
  await page.keyboard.press("Control+Alt+z");
  await settled(page);
  assert.deepEqual(await layoutOf(page), last, "nothing to undo");
  assert.equal(await page.evaluate(() => localStorage.getItem("tt-cms-layout")), "bố cục cũ");
  await defaults();

  // R4, R15 on the keyboard: a sash is a named separator; arrows stop at the smallest size, Shift+arrow hides the area on that side.
  const leftSash = page.getByRole("separator", { name: /^Đổi cỡ Nội dung và / });
  assert.deepEqual(await leftSash.evaluate((node) => [node.ariaLabel, node.ariaValueNow, node.ariaValueMin, node.ariaValueMax]), ["Đổi cỡ Nội dung và Cài đặt, Căn hộ gỗ sồi ấm", "280", "200", "560"]);
  await leftSash.focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await edgeSize(page, "left"), 296);
  for (let step = 0; step < 10; step += 1) await page.keyboard.press("ArrowLeft");
  assert.equal(await edgeSize(page, "left"), 200, "arrows do not hide");
  await page.keyboard.press("Shift+ArrowRight");
  assert.equal(await edgeSize(page, "left"), 200, "the workspace cannot be hidden");
  await page.keyboard.press("Shift+ArrowLeft");
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left[dải]: ${LEFT}`));
  assert.equal(await page.evaluate(() => globalThis.document.activeElement.dataset.tabPanelId), await page.locator(".dock-inner .dv-active-group .dv-active-tab").getAttribute("data-tab-panel-id"), "the focus goes to the workspace");

  // R4: a main panel dropped on half of a workspace group splits it.
  const half = await page.locator(".dock-inner").boundingBox();
  await drag(page, tabOf(page, "settings"), { x: half.x + half.width - 60, y: half.y + half.height / 2 });
  const [recordAt, settingsAt] = [await tabOf(page, "record:open").boundingBox(), await tabOf(page, "settings").boundingBox()];
  assert.ok(settingsAt.x > half.x + half.width / 2 - 1 && recordAt.x < half.x + half.width / 2, "the tab is in the new right half");
  await page.keyboard.press("Control+Alt+z");
  await settled(page);
  assert.equal(await page.locator(".dock-inner .dv-groupview:visible").count(), 1);

  // R1, R8: split the workspace, maximize one group, Esc closes the menu first and then brings the groups back. The left edge stays;
  // the right one goes while the maximized group shows no record (R5).
  await tabOf(page, "settings").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Chuyển tới" }).click();
  await page.getByRole("menuitem", { name: "Phải", exact: true }).click();
  await settled(page);
  const groups = () => page.locator(".dock-inner .dv-groupview:visible").count();
  assert.equal(await groups(), 2);
  await tabOf(page, "settings").focus();
  await page.keyboard.press("Control+Alt+m");
  await settled(page);
  assert.equal(await groups(), 1);
  assert.deepEqual((await edgesOf(page)).at(-1), `right[tắt]: ${RIGHT}`);
  await tabOf(page, "settings").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Hiện lại bố cục" }).waitFor();
  await page.keyboard.press("Escape");
  assert.deepEqual([await page.getByRole("menu").count(), await groups()], [0, 1], "Esc closes the menu only");
  await tabOf(page, "settings").focus();
  await page.keyboard.press("Escape");
  await settled(page);
  assert.equal(await groups(), 2);
  assert.deepEqual((await edgesOf(page)).at(-1), `right: ${RIGHT}`);
  // Closing the last tab of a group leaves the other one; closing all leaves the watermark and its rows (R13).
  await tabOf(page, "settings").hover();
  await page.getByRole("button", { name: "Đóng Cài đặt" }).click();
  await settled(page);
  assert.equal(await groups(), 1);
  await tabOf(page, "record:open").focus();
  await page.keyboard.press("Delete");
  await page.getByText("Chọn một trang ở panel Nội dung để mở").waitFor();
  await shot(page, "15-watermark");
  await page.reload();
  await page.locator('.row[data-type="project"]').first().waitFor({ state: "attached" });
  await page.getByText("Chọn một trang ở panel Nội dung để mở").waitFor();
  await page.locator(".dock-watermark button", { hasText: "Nội dung" }).click();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left: ${LEFT}`), "a row of the watermark opens its edge");
  await page.locator(".dock-watermark button", { hasText: "Cài đặt" }).click();
  await page.locator(".panel--settings").waitFor();
  // A short name too stays readable while the pointer is on its tab (owner 2026-12-26).
  const settingsTab = page.locator(".dv-tab", { hasText: "Cài đặt" });
  await settingsTab.hover();
  const [nameBox, closeBox] = await Promise.all([settingsTab.locator(".dock-tab__name").boundingBox(), settingsTab.getByLabel("Đóng Cài đặt").boundingBox()]);
  assert.ok(nameBox.x + nameBox.width <= closeBox.x, "the close button covers no part of the name");

  // In a low window the six rows still leave the list of Nội dung room to scroll (R5).
  await page.setViewportSize({ width: 1440, height: 600 });
  await settled(page, 600);
  const list = await page.locator(".content__groups").evaluate((node) => { let box = node; while (box.scrollHeight <= box.clientHeight) box = box.parentElement; return box.clientHeight; });
  assert.ok(list >= 150 && list < 600, `the list scrolls in ${list}px`);

  // R14: broken values fall back part by part, and nothing in them breaks the dock.
  const reopen = async (change) => {
    await page.goto("about:blank"); // sends what the page still had to save
    await settled(page);
    const { workspace } = (await api(page, "whoami")).prefs;
    assert.deepEqual(await api(page, "prefs-set", { workspace: change(workspace) }), { ok: true });
    await page.goto(`${baseUrl}/`);
    await page.locator(".dock-tabs [role=tab]:visible").first().waitFor();
    await settled(page);
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await settled(page);
  await reopen((saved) => {
    const { outer } = saved.layout;
    outer.panels.constructor = { id: "constructor", contentComponent: "constructor" };
    const groups = (node) => (node.type === "leaf" ? [node.data] : node.data.flatMap(groups));
    const all = groups(outer.grid.root);
    all.find(({ views }) => views.includes("content")).views = ["content", "constructor", "checks", "media-picker"];
    all.find(({ views }) => views.includes("props")).views = ["props", "drafts"];
    return saved;
  });
  assert.deepEqual(await layoutOf(page), [...NO_RECORD, "ws: Cài đặt"], "each panel is back at its own edge, the unknown one is gone");
  await reopen(() => ({ v: 1, layout: "{" }));
  assert.deepEqual(await edgesOf(page), [FIRST_EDGES[0], ...RIGHT_OFF]);
  await page.context().close();

  // R14: 1024px starts with the edges open as far as the workspace keeps 320px; under it the left one starts on
  // its strip and the right one hidden, and opening the right one sends the left one back (R5).
  page = await open({ width: 1024, height: 768 });
  await page.locator('.row[data-type="project"]').first().waitFor();
  await settled(page);
  assert.ok(await inWorkspace(page) >= 320 - 1, `the workspace has ${await inWorkspace(page)}px`);
  await shot(page, "16-1024");
  await page.context().close();
  page = await open({ width: 768, height: 1024 });
  await page.locator(".dock-tabs [role=tab]:visible").first().waitFor();
  await settled(page);
  assert.deepEqual(await edgesOf(page), [FIRST_EDGES[0], ...RIGHT_OFF]);
  await edgeTab(page, "Nội dung").click();
  await settled(page);
  await page.keyboard.press("Control+Alt+b");
  await settled(page);
  assert.deepEqual(await edgesOf(page), FIRST_EDGES, "the left edge gave way");
  const isWhole = () => page.evaluate(() => globalThis.document.querySelector(".dock-inner").getBoundingClientRect().right <= globalThis.document.querySelector(".dock-outer").getBoundingClientRect().right + 1);
  assert.ok(await isWhole(), "the workspace is not cut");
  // Shrinking the window hides the right edge first, and it comes back with its room (R5).
  await page.setViewportSize({ width: 1180, height: 820 });
  await settled(page, 600);
  await edgeTab(page, "Nội dung").click();
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left: ${LEFT}`));
  await page.setViewportSize({ width: 768, height: 1024 });
  await settled(page, 600);
  assert.ok(await isWhole(), "the workspace fits after the window shrinks");
  assert.ok((await layoutOf(page)).includes(`right[tắt]: ${RIGHT}`), "the right edge gave way first");
  await page.setViewportSize({ width: 1180, height: 820 });
  await settled(page, 600);
  assert.deepEqual(await edgesOf(page), DEFAULT_EDGES);
  await page.context().close();

  // Reduced motion: an early release is back at the smallest size at once (R15).
  page = await open();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('.row[data-type="project"]').first().waitFor();
  await sash(page, "right", [1440 - 180]);
  await page.mouse.up();
  assert.equal(await edgeSize(page, "right"), 280);
  await page.context().close();

  // The preview canvas (cms-viewports).
  const mainName = () => page.locator(".viewport__label[data-main] b").textContent();
  const pickedSays = () => page.locator(".canvas-bar button").first().getAttribute("aria-label");
  const boxesNow = () => page.locator(".viewport").evaluateAll((nodes) => nodes.map((node) => { const { x, y, width, height } = node.getBoundingClientRect(); return Object.fromEntries(Object.entries({ x, y, width, height }).map(([key, value]) => [key, Math.round(value * 10) / 10])); }));
  const zoomNow = async () => parseInt(await page.locator(".canvas__zoom").textContent(), 10);
  const level = (a, b, text) => assert.ok(Math.abs(a - b) < 1.2, `${text}: ${a} and ${b}`);
  const dragTo = async (from, to, look) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    if (look) await look();
    await page.mouse.up();
  };
  /** The tabs of the page that is open, with the viewports that get a tab of their own. */
  const pageTabs = async () => {
    await pageReady();
    const home = page.locator('.dv-tab[aria-label="Trang chủ"]'); // pinned it has no words
    const viewport = (name) => page.locator(".dv-tab", { hasText: `Viewport: ${name}` });
    const open = async (...names) => {
      for (const name of names) {
        await home.click();
        await viewLabel(page, name).click();
        await page.getByRole("button", { name: "Mở thành panel" }).click();
        await viewport(name).waitFor();
      }
      await settled(page);
    };
    return { home, viewport, open, fold: home.getByRole("button", { name: /^Nhóm tab/ }) };
  };
  const canvasCases = {
    // R10: the main viewport is a page, the others are things on the canvas.
    "a click takes another viewport, and the wheel scrolls the main page only": async () => {
      await pageReady();
      const [phone, , laptop] = await boxesNow();
      const at = ({ x, y, width, height }) => [x + width / 2, y + height / 2];
      const scrolled = (name) => viewport(page, name).locator("body").evaluate(() => globalThis.TruongThinhMotion.getLogicalScroll());
      await page.mouse.move(...at(laptop));
      await page.mouse.wheel(0, 400);
      await page.waitForFunction((main) => globalThis.document.querySelector(main).contentWindow.TruongThinhMotion.getLogicalScroll() > 0, MAIN);
      level((await boxesNow())[2].y, laptop.y, "the canvas stays");
      const before = page.url();
      await page.mouse.click(...at(phone));
      assert.deepEqual([await mainName(), await pickedSays(), page.url()], ["Điện thoại", "Điện thoại", before]);
      // A drag in the page is one of the page: only the label moves the viewport.
      const [still] = await boxesNow();
      await dragTo({ x: still.x + 20, y: still.y + 60 }, { x: still.x + 80, y: still.y + 120 });
      assert.deepEqual((await boxesNow())[0], still);
      await page.mouse.move(...at(laptop));
      await page.mouse.wheel(0, 60);
      await page.waitForFunction((top) => globalThis.document.querySelectorAll(".viewport")[2].getBoundingClientRect().y < top - 50, laptop.y);
      assert.equal(await scrolled("Điện thoại"), 0);
      // Ctrl and the wheel zoom, also over the page of the main viewport.
      const zoom = await zoomNow();
      const [now] = await boxesNow();
      await page.keyboard.down("Control");
      await page.mouse.move(...at(now));
      await page.mouse.wheel(0, -200);
      await page.keyboard.up("Control");
      await page.waitForFunction((was) => parseInt(globalThis.document.querySelector(".canvas__zoom").textContent, 10) > was, zoom);
      assert.equal(await scrolled("Điện thoại"), 0, "the page did not scroll");
    },
    // R4, R10: nothing selected, nothing takes the mouse.
    "a click on the ground lets go of the viewport, and its page no longer takes the wheel": async () => {
      await pageReady();
      const [, tablet, laptop] = await boxesNow();
      const body = viewport(page, "Laptop").locator("body");
      await page.mouse.click(tablet.x + tablet.width / 2, tablet.y + tablet.height + 40);
      assert.deepEqual([await pickedSays(), await page.locator(".viewport[data-main]").count()], ["Chưa chọn viewport", 0]);
      assert.deepEqual([await page.locator(".canvas:focus").count(), await page.locator(".canvas:focus-visible").count()], [1, 0], "it takes the keys, and shows no focus ring after a click");
      await page.mouse.move(laptop.x + laptop.width / 2, laptop.y + laptop.height / 2);
      await page.mouse.wheel(0, 60);
      await page.waitForFunction((top) => globalThis.document.querySelectorAll(".viewport")[2].getBoundingClientRect().y < top - 50, laptop.y);
      assert.equal(await body.evaluate(() => globalThis.TruongThinhMotion.getLogicalScroll()), 0);
    },
    // R3, R10
    "the middle button drags the view from the page of the main viewport, which does nothing itself": async () => {
      await pageReady();
      const site = viewport(page, "Laptop");
      // From the middle of the page, then from a link: that one would open a tab.
      for (const place of [site.locator("body"), site.locator("a[href]:visible").first()]) {
        const [, , laptop] = await boxesNow();
        const { x, y, width, height } = await place.boundingBox();
        const from = { x: x + width / 2, y: y + Math.min(height, laptop.height) / 2 };
        await page.mouse.move(from.x, from.y);
        await page.mouse.down({ button: "middle" });
        await page.mouse.move(from.x + 40, from.y + 30, { steps: 6 });
        await page.mouse.wheel(0, 300);
        await settled(page); // time for a smooth scroll, or below a new tab, that must not come
        await page.mouse.up({ button: "middle" });
        const [, , now] = await boxesNow();
        level(now.x, laptop.x + 40, "to the side");
        level(now.y, laptop.y + 30, "down");
        assert.equal(await site.locator("body").evaluate(() => globalThis.TruongThinhMotion.getLogicalScroll()), 0, "the page did not scroll");
      }
      await settled(page);
      assert.equal(page.context().pages().length, 1, "no link opened");
    },
    // R3
    "a dragged viewport snaps to another one, not with Alt": async () => {
      const [phone, tablet] = await boxesNow();
      const from = { x: phone.x + 20, y: phone.y - 14 };
      await dragTo(from, { x: from.x, y: from.y + 60 });
      level((await boxesNow())[0].y, phone.y + 60, "it goes with the pointer");
      await dragTo({ x: from.x, y: from.y + 60 }, { x: from.x, y: from.y + 3 }, async () => assert.equal(await page.locator(".canvas__guide").count() > 0, true));
      level((await boxesNow())[0].y, tablet.y, "the tops are level");
      assert.equal(await page.locator(".canvas__guide").count(), 0);
      await page.keyboard.down("Alt");
      await dragTo(from, { x: from.x, y: from.y + 8 }, async () => assert.equal(await page.locator(".canvas__guide").count(), 0));
      await page.keyboard.up("Alt");
      level((await boxesNow())[0].y, tablet.y + 8, "Alt leaves it there");
      await viewLabel(page, "Laptop").click();
      await viewLabel(page, "Tablet").click({ modifiers: ["Shift"] });
      const before = await boxesNow();
      await dragTo({ x: tablet.x + 20, y: tablet.y - 14 }, { x: tablet.x + 20, y: tablet.y + 126 });
      const after = await boxesNow();
      assert.deepEqual(after.map(({ y }, index) => Math.round((y - before[index].y) / 10)), [0, 14, 14], "the whole selection moves");
    },
    // R4
    "a frame drawn to the right takes what is inside, to the left also what it touches": async () => {
      const [phone, tablet] = await boxesNow();
      const [low, high] = [{ x: phone.x - 10, y: phone.y - 34 }, { x: tablet.x + tablet.width / 2, y: tablet.y + tablet.height + 20 }];
      await dragTo(low, high);
      assert.equal(await pickedSays(), "Điện thoại");
      await dragTo(high, low, async () => assert.equal(await page.locator(".canvas__drawn").isVisible(), true));
      assert.equal(await pickedSays(), "2 viewport");
      await page.mouse.click(high.x, high.y + 40);
      assert.equal(await pickedSays(), "Chưa chọn viewport");
      await page.keyboard.press("l");
      await page.mouse.move(high.x, high.y);
      await page.mouse.down();
      for (const [x, y] of [[low.x, high.y], [low.x, low.y], [high.x, low.y], [high.x, high.y - 5]]) await page.mouse.move(x, y, { steps: 8 }); // clockwise
      await page.mouse.up();
      assert.equal(await pickedSays(), "Điện thoại");
    },
    // R8
    "the owner's screen profiles: added, refused past four open, saved, and gone again": async () => {
      await pageReady();
      await page.locator(".dock-settings:visible").click();
      const table = page.locator(".profiles");
      const names = () => table.locator("tbody th").allTextContents();
      const save = table.getByRole("button", { name: "Lưu danh sách" });
      const saved = () => Promise.all([page.waitForResponse("**/api/admin/viewport-profiles-set"), save.click()]);
      assert.deepEqual(await names(), ["Điện thoại", "Tablet", "Laptop", "Màn hình lớn"]);
      await table.getByRole("button", { name: "Tên", exact: true }).click();
      assert.deepEqual(await names(), ["Điện thoại", "Laptop", "Màn hình lớn", "Tablet"]);
      await table.getByRole("button", { name: "Rộng", exact: true }).click();
      await table.getByRole("button", { name: "Thêm cỡ màn hình" }).click();
      await table.getByText("Có cỡ màn hình chưa có tên.").waitFor();
      await page.keyboard.type("Máy gập");
      await table.getByRole("spinbutton", { name: "Rộng" }).fill("100");
      await table.getByText("Rộng và cao từ 240 tới 3840 px.").waitFor();
      await table.getByRole("spinbutton", { name: "Rộng" }).fill("717");
      await table.getByLabel("Mở sẵn Màn hình lớn").check();
      await table.getByRole("row", { name: /Xong/ }).getByRole("checkbox").check();
      await table.getByText("Tối đa 4 cỡ mở sẵn", { exact: true }).waitFor();
      assert.equal(await save.getAttribute("aria-disabled"), "true");
      await table.getByRole("row", { name: /Xong/ }).getByRole("checkbox").uncheck();
      await table.getByRole("button", { name: "Xong" }).click();
      assert.deepEqual(await names(), ["Điện thoại", "Máy gập", "Tablet", "Laptop", "Màn hình lớn"], "a finished row goes to its place");
      await table.getByRole("button", { name: "Sửa Tablet" }).click();
      await table.getByRole("spinbutton", { name: "Cao" }).fill("1000");
      await saved();
      await table.getByLabel("Tìm cỡ màn hình").fill("may gap");
      assert.deepEqual(await names(), ["Máy gập"]);
      await table.getByLabel("Tìm cỡ màn hình").fill("");
      await table.getByLabel("Lọc theo nhóm").selectOption("tablet");
      assert.deepEqual(await names(), ["Tablet"]);
      await table.getByLabel("Lọc theo nhóm").selectOption("");
      // The open record has the new size at once, and its menu the new profile; a profile taken out leaves its viewport as it is.
      await tabOf(page, "record:open").click();
      await viewLabel(page, "Tablet").click();
      assert.equal(await page.locator(".canvas-bar__size").textContent(), "768 x 1000");
      await page.locator(".canvas-bar").getByRole("button", { name: "Tablet" }).click();
      await page.getByRole("menuitem", { name: "Điện thoại" }).click();
      await page.getByRole("menuitemradio", { name: "Máy gập 717 x 844" }).click();
      assert.equal(await page.locator(".canvas-bar__size").textContent(), "717 x 844");
      await page.locator(".dock-settings:visible").click();
      await table.getByRole("button", { name: "Xóa Máy gập" }).click();
      await saved();
      await tabOf(page, "record:open").click();
      await viewLabel(page, "Tùy chỉnh").waitFor();
      assert.equal(await page.locator(".canvas-bar__size").textContent(), "717 x 844");
      assert.equal((await api(page, "whoami")).profiles.length, 4);
    },
    // R5, R7, cms-keymap R1
    "the keys of the canvas, its limits and the minimap": async () => {
      await pageReady();
      await page.locator(".search:visible").focus();
      await page.keyboard.type("r");
      await page.locator(".search:visible").fill("");
      await viewLabel(page, "Laptop").click();
      await page.keyboard.press("r");
      assert.equal(await page.locator(".canvas-bar__size").textContent(), "900 x 1440");
      await page.keyboard.press("r");
      await page.keyboard.press("n");
      assert.deepEqual([await page.locator(".viewport").count(), await mainName()], [4, "Màn hình lớn"]);
      await page.keyboard.press("n");
      assert.equal(await page.locator(".viewport").count(), 4);
      await page.getByRole("button", { name: "Tối đa 4 viewport" }).waitFor();
      await page.keyboard.press("Delete");
      assert.equal(await page.locator(".viewport").count(), 3);
      await page.keyboard.press("Control+a");
      assert.equal(await pickedSays(), "3 viewport");
      await page.keyboard.press("Delete");
      assert.equal(await page.locator(".viewport").count(), 3, "one viewport always stays");
      // A press inside the page of the main one takes it alone, as a press inside another does (R3).
      await viewport(page, await mainName()).locator("body").click({ position: { x: 4, y: 4 } });
      assert.notEqual(await pickedSays(), "3 viewport");
      await page.locator(".canvas").focus();
      await page.keyboard.press("Escape");
      assert.equal(await pickedSays(), "Chưa chọn viewport");
      // A key of one letter works from the page, a row of the tree and a button too, not from a field; Delete only on the canvas.
      await viewLabel(page, "Điện thoại").click();
      const turned = async (size) => {
        await page.keyboard.press("r");
        assert.equal(await page.locator(".canvas-bar__size").textContent(), size);
      };
      const phone = viewport(page, "Điện thoại").locator("body");
      await phone.evaluate((body) => { body.tabIndex = -1; body.focus(); });
      await turned("844 x 390");
      await phone.evaluate((body) => {
        body.append(Object.assign(globalThis.document.createElement("input"), { id: "typed" }));
        globalThis.document.getElementById("typed").focus({ preventScroll: true });
      });
      await turned("844 x 390");
      await phone.evaluate(() => globalThis.document.getElementById("typed").remove());
      await page.locator(".tree .row").first().focus();
      await turned("390 x 844");
      await page.keyboard.press("Delete");
      assert.equal(await page.locator(".viewport").count(), 3);
      await page.getByRole("button", { name: "Tự xếp" }).focus();
      await turned("844 x 390");
      await viewport(page, "Điện thoại").locator("h1").first().click();
      await page.locator('.panel--props [data-field] :is(input, textarea):visible').first().focus();
      await turned("844 x 390");
      // Nor behind a dialog, nor with no canvas on screen.
      await page.keyboard.press("Control+/");
      await page.locator(".keys-dialog").getByRole("button", { name: "Đóng" }).focus();
      await turned("844 x 390");
      await page.keyboard.press("Escape");
      await page.locator(".dock-settings:visible").click();
      await page.getByRole("radio", { name: "Theo hệ thống" }).first().focus();
      await page.keyboard.press("r");
      await tabOf(page, "record:open").click();
      assert.equal(await page.locator(".canvas-bar__size").textContent(), "844 x 390");
      await page.locator(".canvas").focus();
      // The help of the tools shows without the pointer.
      await page.mouse.move(5, 5);
      await page.waitForFunction(() => globalThis.document.querySelector(".canvas__tools .ui-help").checkVisibility({ opacityProperty: true }));
      // The minimap: a press brings that place to the middle, and it does not change with the camera.
      await page.keyboard.press("Shift+Digit0");
      assert.equal(await zoomNow(), 100);
      const marks = () => page.locator(".canvas__map > i:not(.canvas__seen)").evaluateAll((nodes) => nodes.map(({ style }) => style.cssText));
      const before = await marks();
      const markOf = (index) => page.locator(".canvas__map > i").nth(index).boundingBox();
      const mark = await markOf(1);
      await page.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2);
      assert.equal(await mainName(), "Tablet", "a press on a viewport picks it");
      const last = await markOf(2);
      await page.mouse.move(mark.x + mark.width / 2, mark.y + mark.height / 2);
      await page.mouse.down();
      await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 5 });
      await page.mouse.up();
      assert.equal(await mainName(), "Tablet", "a drag only moves the canvas");
      const [[, , laptop], stage] = [await boxesNow(), await page.locator(".canvas").boundingBox()];
      assert.ok(Math.abs(laptop.x + laptop.width / 2 - stage.x - stage.width / 2) < 20, "the laptop is in the middle");
      assert.deepEqual(await marks(), before);
      // Out of sight: no picture, but the same page when it is back.
      await page.waitForFunction(() => globalThis.document.querySelectorAll(".viewport iframe")[0].hidden);
      await viewport(page, "Điện thoại").locator("body").evaluate((body) => { body.dataset.same = "1"; });
      await page.locator(".canvas").focus();
      await page.keyboard.press("Shift+Digit1");
      await page.waitForFunction(() => !globalThis.document.querySelectorAll(".viewport iframe")[0].hidden);
      assert.equal(await viewport(page, "Điện thoại").locator("body[data-same]").count(), 1);
      // With all of it in sight the minimap is gone by itself; M turns what is there, and that stays.
      const small = page.locator(".canvas__map");
      await small.waitFor({ state: "detached" });
      await page.keyboard.press("m");
      await small.waitFor();
      await page.getByRole("button", { name: "Minimap", pressed: true }).click();
      await small.waitFor({ state: "detached" });
      await page.keyboard.press("Shift+Digit0");
      assert.equal(await small.count(), 0);
      await page.keyboard.press("m");
      // A canvas made narrow, as a browser zoom does too, loses the maps and keeps the tools: one could be stuck in "Kéo canvas".
      const bar = page.getByRole("toolbar", { name: "Công cụ của canvas" });
      const map = page.getByRole("scrollbar", { name: "Cuộn trang" });
      await map.waitFor();
      await page.setViewportSize({ width: 1100, height: 900 });
      await map.waitFor({ state: "hidden" });
      for (const name of ["Chọn bằng khung", "Kéo canvas", "Phóng to"]) await bar.getByRole("button", { name }).click({ trial: true });
      assert.equal(await bar.getByRole("button", { name: "Minimap" }).count(), 0);
      await page.setViewportSize({ width: 1440, height: 900 });
      await map.waitFor();
    },
    // R7, R9
    "a viewport opens as a panel of its own; its place on the canvas stays, moves the same and takes it back": async () => {
      await pageReady();
      const tab = page.locator(".dv-tab", { hasText: "Viewport: Laptop" });
      const own = page.locator(".viewport-stage");
      const bar = page.locator(".panel--viewport .canvas-bar");
      const record = page.locator(".dv-tab", { hasText: "Trang chủ" });
      const place = page.locator(".canvas .viewport", { hasText: "Đang mở ở panel riêng" });
      const pages = (count) => page.waitForFunction((want) => globalThis.document.querySelectorAll(".canvas .viewport iframe").length === want, count);
      const before = await boxesNow();
      await viewport(page, "Laptop").locator("body").evaluate(() => globalThis.TTOverlay.scrollTo(600));
      await page.getByRole("button", { name: "Mở thành panel" }).click();
      await tab.waitFor();
      const site = own.frameLocator("iframe");
      await site.locator('html:has(link[href="/admin/overlay.css"]) body').waitFor();
      await page.waitForFunction(() => globalThis.document.querySelector(".viewport-stage iframe").contentWindow.TruongThinhMotion?.getLogicalScroll() > 500);
      const [frame, room] = [await own.locator(".viewport").boundingBox(), await own.boundingBox()];
      assert.ok(Math.abs(frame.width / frame.height - 1440 / 900) < 0.01, "it keeps its shape");
      assert.ok(frame.x >= room.x && frame.y >= room.y && frame.x + frame.width <= room.x + room.width && frame.y + frame.height <= room.y + room.height, "all of it is in sight");
      await shot(page, "viewport-panel");
      // Side by side with the canvas, which keeps the place of it; an edit reaches both.
      await tab.click({ button: "right" });
      await page.getByRole("menuitem", { name: "Chuyển tới" }).click();
      await page.getByRole("menuitem", { name: "Phải", exact: true }).click();
      await pages(2);
      assert.deepEqual([await page.locator(".canvas .viewport__label b").allTextContents(), await place.count()], [["Điện thoại", "Tablet", "Laptop"], 1]);
      await shot(page, "viewport-beside");
      await bar.getByRole("button", { name: "Xoay ngang hoặc dọc" }).click();
      assert.deepEqual([await bar.locator(".canvas-bar__size").textContent(), await page.locator(".canvas .viewport__label").getByText(/^\d+ x \d+$/).allTextContents()], ["900 x 1440", ["390 x 844", "768 x 1024", "900 x 1440"]], "the place turns with it");
      await bar.getByRole("button", { name: "Xoay ngang hoặc dọc" }).click();
      await bar.getByRole("button", { name: "English" }).click();
      await site.locator('html[lang="en"]').waitFor({ state: "attached" });
      await viewport(page, "Tablet").locator('html[lang="en"]').waitFor({ state: "attached" });
      // It counts: four viewports of a record at most.
      await page.locator(".canvas").focus();
      await page.keyboard.press("n");
      await page.getByRole("button", { name: "Tối đa 4 viewport" }).waitFor();
      await page.keyboard.press("Delete");
      // Closed, undone, brought back by its button.
      await tab.getByRole("button", { name: "Đóng Viewport: Laptop" }).click({ force: true });
      await tab.waitFor({ state: "detached" });
      await pages(3);
      assert.equal(await mainName(), "Laptop");
      await settled(page); // changes close to each other are one step of the layout (cms-layout R11)
      await page.keyboard.press("Control+Alt+z");
      await tab.waitFor();
      await bar.getByRole("button", { name: "Đưa về canvas" }).click();
      await tab.waitFor({ state: "detached" });
      await settled(page); // the canvas takes the room of the panel a frame later
      await page.locator(".canvas").focus();
      await page.keyboard.press("Shift+Digit1");
      const after = await boxesNow();
      assert.deepEqual(after.map(({ x }) => Math.round(x - after[0].x)).toSorted((a, b) => a - b), before.map(({ x }) => Math.round(x - before[0].x)), "each at its place");
      // With the key. Its place leads to the panel, can be dragged, and takes the viewport back there.
      await page.keyboard.press("Enter");
      await tab.waitFor();
      await record.click();
      await place.dblclick({ position: { x: 8, y: 8 } });
      await own.waitFor();
      await record.click();
      const from = await place.boundingBox();
      await dragTo({ x: from.x + 8, y: from.y + 8 }, { x: from.x + 8, y: from.y + 68 });
      const to = await place.boundingBox();
      assert.ok(to.y > from.y + 30, "dragged");
      await place.getByRole("button", { name: "Đưa về đây: Laptop" }).click();
      await tab.waitFor({ state: "detached" });
      level((await page.locator(".viewport[data-main]").boundingBox()).y, to.y, "back where its place was dragged to");
      // The button is gone and the canvas has the focus; the arrows move the view, as the wheel does.
      await page.locator(".canvas:focus").waitFor();
      const mainBox = () => page.locator(".viewport[data-main]").boundingBox();
      const still = await mainBox();
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowDown");
      await settled(page);
      const moved = await mainBox();
      assert.ok(moved.x < still.x && moved.y < still.y, `the arrows move the view: ${JSON.stringify([still, moved])}`);
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowUp");
      // The last one too; all of them go with the tab of the record.
      for (const [index, name] of ["Điện thoại", "Tablet", "Laptop"].entries()) {
        await viewLabel(page, name).click();
        await page.getByRole("button", { name: "Mở thành panel" }).click();
        await page.locator(".dv-tab", { hasText: `Viewport: ${name}` }).waitFor();
        await record.click();
        assert.equal(await place.count(), index + 1);
      }
      await shot(page, "viewport-places");
      await page.locator('.row[data-type="page-copy"]').nth(1).click();
      await page.locator(".dv-tab", { hasText: "Viewport:" }).first().waitFor({ state: "detached" });
      assert.equal(await page.locator(".dv-tab", { hasText: "Viewport:" }).count(), 0, "they belong to the record before");
    },
    // cms-layout R9
    "a page and its viewports are one tab group: folded by the arrow, back in place after a split, in the order the user drags (R9, R11)": async () => {
      const at = await pageTabs();
      await at.open("Laptop", "Tablet", "Điện thoại");
      const all = ["Trang chủ", "Viewport: Laptop", "Viewport: Tablet", "Viewport: Điện thoại"];
      assert.deepEqual(await shownTabs(), all);
      await shot(page, "viewport-tab-group");
      assert.match(await at.viewport("Laptop").getAttribute("aria-description"), /Trang chủ/, "two pages may each have a Laptop");
      // Folded while the arrow keys are on a tab behind it: the page's own tab has the focus and the row's stop of Tab.
      await at.home.click();
      await press("ArrowRight");
      await at.fold.click();
      await settled(page);
      assert.deepEqual(await at.home.evaluate((node) => [node === node.ownerDocument.activeElement, node.tabIndex, node.ariaExpanded]), [true, 0, "false"]);
      await at.fold.click();
      await at.viewport("Điện thoại").click();
      // Folded while one of them is open: the page's own tab opens, and the arrow keys know no other.
      await at.fold.click();
      await settled(page);
      assert.deepEqual([await shownTabs(), await at.fold.getAttribute("aria-expanded")], [["Trang chủ"], "false"]);
      assert.equal(await at.home.getAttribute("aria-selected"), "true");
      assert.match(await at.home.getAttribute("aria-description"), /3 tab Viewport/);
      await shot(page, "viewport-tab-group-folded");
      await press("Control+p");
      await page.keyboard.type("laptop");
      await press("Enter");
      assert.deepEqual([await shownTabs(), await at.viewport("Laptop").getAttribute("aria-selected")], [all, "true"], "going to one opens the group");
      // Split off and back, wherever it comes down: its old place.
      await menuOf(at.viewport("Laptop"), "Chuyển tới", "Phải");
      await settled(page);
      await menuOf(at.viewport("Laptop"), "Chuyển tới", /^Group của/);
      await settled(page);
      assert.deepEqual(await shownTabs(), all);
      // A drag inside the group is a new place, and a step that goes back.
      const last = await at.viewport("Điện thoại").boundingBox();
      await drag(page, at.viewport("Laptop"), { x: last.x + last.width - 10, y: last.y + 16 });
      const dragged = ["Trang chủ", "Viewport: Tablet", "Viewport: Điện thoại", "Viewport: Laptop"];
      assert.deepEqual(await shownTabs(), dragged);
      const first = await at.home.boundingBox();
      await drag(page, at.viewport("Laptop"), { x: first.x + 5, y: first.y + 16 });
      assert.deepEqual(await shownTabs(), dragged, "nothing stays before the page's own tab");
      await press("Control+Alt+z");
      assert.deepEqual(await shownTabs(), all);
      // The pages' own tab closes them all, in another group too.
      await menuOf(at.viewport("Tablet"), "Chuyển tới", "Phải");
      await at.home.getByRole("button", { name: "Đóng Trang chủ" }).click();
      await page.locator(".dv-tab", { hasText: "Viewport:" }).first().waitFor({ state: "detached" });
      assert.equal(await page.locator(".dv-tab", { hasText: "Viewport:" }).count(), 0);
    },
    "a folded page takes its viewports to another group, an open one goes alone; pinned it is folded and its viewports stay closable (R6, R9)": async () => {
      const at = await pageTabs();
      await at.open("Laptop", "Tablet");
      await press("Control+,");
      await menuOf(tabOf(page, "settings"), "Chuyển tới", "Phải");
      await settled(page);
      const rows = () => page.locator(".dock-inner .dv-tabs-container").evaluateAll((all) => all.map((row) => [...row.querySelectorAll(".dv-tab")].filter((node) => node.checkVisibility()).map((node) => node.ariaLabel)));
      const views = ["Viewport: Laptop", "Viewport: Tablet"];
      assert.deepEqual(await rows(), [["Trang chủ", ...views], ["Cài đặt"]]);
      const there = async () => {
        const box = await tabOf(page, "settings").boundingBox();
        return { x: box.x + box.width + 60, y: box.y + 16 };
      };
      await drag(page, at.home, await there());
      assert.deepEqual(await rows(), [views, ["Cài đặt", "Trang chủ"]], "open: alone, and the viewports are still a group");
      await menuOf(at.home, "Chuyển tới", /^Group của/);
      await settled(page);
      assert.deepEqual(await rows(), [["Trang chủ", ...views], ["Cài đặt"]]);
      await at.fold.click();
      await settled(page);
      await drag(page, at.home, await there());
      assert.deepEqual(await rows(), [["Cài đặt", "Trang chủ"]], "folded: all of them");
      await at.fold.click();
      await settled(page);
      assert.deepEqual(await rows(), [["Cài đặt", "Trang chủ", ...views]]);
      await menuOf(at.home, "Ghim tab");
      await settled(page);
      assert.deepEqual(await rows(), [["Trang chủ", "Cài đặt"]]);
      await at.fold.click();
      await settled(page);
      assert.deepEqual(await rows(), [["Trang chủ", ...views, "Cài đặt"]]);
      await menuOf(at.viewport("Laptop"), "Đóng các tab khác");
      await settled(page);
      assert.deepEqual(await rows(), [["Trang chủ", ...views]], "a pinned page keeps its viewports");
      await at.viewport("Tablet").getByRole("button").click();
      await settled(page);
      assert.deepEqual(await rows(), [["Trang chủ", "Viewport: Laptop"]]);
      await at.viewport("Laptop").click({ button: "right" });
      assert.equal(await page.getByRole("menuitem", { name: /^Ghim|^Màu/ }).count(), 0, "a viewport has no pin and no colour of its own");
      await press("Escape");
      // The colour is one choice for the page.
      await menuOf(at.home, "Màu", "Đỏ");
      await settled(page);
      await at.home.click({ button: "right" });
      await page.getByRole("menuitem", { name: "Màu" }).click();
      assert.deepEqual(await page.getByRole("menuitemradio", { checked: true }).evaluateAll((all) => all.map((node) => node.ariaLabel)), ["Đỏ"]);
    },
    // R7, R10
    "the panel of a viewport zooms around the pointer and moves on its own; Vừa khung shows all of it again": async () => {
      await pageReady();
      await page.getByRole("button", { name: "Mở thành panel" }).click();
      const own = page.locator(".viewport-stage");
      const frame = () => own.locator(".viewport").boundingBox();
      await own.frameLocator("iframe").locator('html:has(link[href="/admin/overlay.css"]):not(.route-enter) body').waitFor();
      const fitted = await frame();
      const at = { x: fitted.x + fitted.width / 4, y: fitted.y + fitted.height / 4 };
      await page.mouse.move(at.x, at.y);
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -100);
      await page.keyboard.up("Control");
      await page.waitForFunction((width) => globalThis.document.querySelector(".viewport-stage .viewport").getBoundingClientRect().width > width + 50, fitted.width);
      const near = await frame();
      level((at.x - near.x) / near.width * 100, 25, "what was under the pointer stays there, across");
      level((at.y - near.y) / near.height * 100, 25, "and down");
      await page.mouse.wheel(0, 400);
      await page.waitForFunction(() => globalThis.document.querySelector(".viewport-stage iframe").contentWindow.TruongThinhMotion.getLogicalScroll() > 10);
      assert.deepEqual(await frame(), near, "a plain wheel scrolls the page");
      const drag = async (button, dx, dy) => {
        await page.mouse.move(at.x, at.y);
        await page.mouse.down({ button });
        await page.mouse.move(at.x + dx, at.y + dy, { steps: 6 });
        await page.mouse.up({ button });
      };
      await drag("middle", 60, 40);
      await own.focus();
      await page.keyboard.down("Space");
      await drag("left", 30, 20);
      await page.keyboard.up("Space");
      const moved = await frame();
      level(moved.x, near.x + 90, "both drags move it to the side");
      level(moved.y, near.y + 60, "and down");
      await own.getByRole("button", { name: "Phóng to" }).click();
      assert.ok((await frame()).width > near.width);
      await own.getByRole("button", { name: "Vừa khung" }).click();
      assert.deepEqual(await frame(), fitted);
      // The canvas has a view of its own.
      await page.locator(".dv-tab", { hasText: "Trang chủ" }).click();
      await page.locator(".canvas").focus();
      await page.keyboard.press("Shift+Digit0");
      assert.equal(await zoomNow(), 100);
      await page.locator(".dv-tab", { hasText: "Viewport: Laptop" }).click();
      await own.waitFor();
      assert.deepEqual(await frame(), fitted);
    },
    // R9
    "a record starts from the last canvas of its type, also when it was open before": async () => {
      const news = page.locator('.row[data-type="news"]');
      const name = async (index) => nameIs(page, await news.nth(index).locator(".row__name").textContent());
      const sent = [];
      page.on("request", (request) => { if (request.url().endsWith("/prefs-set")) sent.push(request.postDataJSON().workspace?.canvas); });
      await news.nth(0).click();
      await name(0);
      await viewLabel(page, "Tablet").click();
      await page.keyboard.press("Delete");
      await page.keyboard.press("Shift+V");
      const first = await boxesNow();
      await settled(page); // the layout of a type is written a moment after the last change
      await news.nth(1).click();
      await name(1);
      assert.deepEqual(await boxesNow(), first);
      await viewLabel(page, "Laptop").click();
      await page.keyboard.press("Delete");
      assert.equal(await page.locator(".viewport").count(), 1);
      await news.nth(0).click();
      await name(0);
      assert.equal(await page.locator(".viewport").count(), 1, "its tab was gone, so it starts again");
      await page.locator('.row[data-type="page-copy"]').first().click();
      await nameIs(page, "Trang chủ");
      assert.equal(await page.locator(".viewport").count(), 3, "another type has its own");
      while (!sent.at(-1)?.news) await page.waitForRequest((request) => request.url().endsWith("/prefs-set"));
      assert.equal(sent.at(-1).news.views.length, 1);
    },
  };
  // The crop frame (cms-editor-media R4). `pairPage`: a page with two photos side by side.
  const pairPage = async () => {
    for (const type of ["project", "news"]) {
      for (const { id, name } of (await api(page, `list?type=${type}`)).items) {
        const { data } = await api(page, `get?type=${type}&id=${id}`);
        const at = data.blocks.findIndex(({ type: block, layout, images }) => block === "media-pair" && layout === "equal" && images.every((image) => image.mediaId && !image.legacySrc));
        if (at >= 0) return { type, id, name, at };
      }
    }
    throw new Error("no page with an equal pair");
  };
  const cropCases = {
    "Chỉ ô ảnh keeps to the page: nothing of a photo lies outside its viewport": async () => {
      const { type, name, at } = await pairPage();
      await page.locator(`.row[data-type="${type === "news" ? type : "project"}"]`, { hasText: name }).first().click();
      await nameIs(page, name);
      await pageReady();
      // Half of the photo is under the lower edge of the viewport, and the veil of the page that comes in no longer takes the press.
      const photo = page.frameLocator(MAIN).locator(`[data-block-index="${at}"] img`).first();
      await photo.evaluate(async (node) => {
        const { TTOverlay, TruongThinhMotion, document, innerHeight, requestAnimationFrame } = globalThis;
        const off = () => node.getBoundingClientRect().top + node.getBoundingClientRect().height / 2 - innerHeight;
        const top = () => document.elementFromPoint(node.getBoundingClientRect().left + 40, innerHeight - 40);
        TTOverlay.scrollTo(TruongThinhMotion.getLogicalScroll() + off());
        while (Math.abs(off()) > 2 || top() !== node) await new Promise(requestAnimationFrame);
      });
      const { x, y, width } = await photo.boundingBox();
      await page.mouse.click(x + width / 2, y + 20);
      await settled(page);
      await page.locator(".crop__frame").waitFor();
      const beside = () => page.evaluate(() => {
        const { document } = globalThis;
        const [frame, view] = [".crop__frame", ".viewport[data-main]"].map((one) => document.querySelector(one).getBoundingClientRect());
        const at = (py) => document.elementFromPoint(frame.left + frame.width / 2, py)?.closest(".crop__frame") !== null;
        return [frame.bottom > view.bottom + 8, at(view.bottom - 4), at(view.bottom + 4)];
      });
      assert.deepEqual(await beside(), [true, true, true]);
      await page.getByRole("button", { name: "Chỉ ô ảnh" }).click();
      assert.deepEqual(await beside(), [true, true, false]);
      await shot(page, "crop-plain-cut");
    },
    "Chỉ ô ảnh on a standard page draws only what the cell of the photo shows": async () => {
      await openRow("page-copy", "Trang chủ");
      await pageReady();
      await assetsOf(page, "Ba lĩnh vực chính").first().click();
      await page.locator(".panel--props").getByRole("button", { name: /^Cắt ảnh/ }).click();
      await page.locator(".crop__frame:focus").waitFor();
      // Chỉ ô ảnh: of the whole frame, only what the page shows is drawn.
      const beside = () => page.evaluate(() => {
        const { document } = globalThis;
        const [whole, cell] = [".crop__frame", ".crop__seen"].map((one) => document.querySelector(one).getBoundingClientRect());
        const [x, y] = [(cell.left + cell.right) / 2, (cell.top + cell.bottom) / 2];
        const points = [[cell.left - 4, y], [cell.right + 4, y], [x, cell.top - 4], [x, cell.bottom + 4]].filter(([px, py]) => px > whole.left && px < whole.right && py > whole.top && py < whole.bottom);
        const at = (px, py) => document.elementsFromPoint(px, py).some((node) => node.closest(".crop__frame"));
        return [points.length > 0, at(x, y), points.some(([px, py]) => at(px, py))];
      });
      assert.deepEqual(await beside(), [true, true, true]);
      const plain = page.getByRole("button", { name: "Chỉ ô ảnh" });
      await plain.click();
      assert.deepEqual(await beside(), [true, true, false]);
      await shot(page, "crop-slot-plain");
      await plain.click();
    },
    "a click on a photo opens its crop frame, and Enter writes the crop of the pair": async () => {
      const { type, id, name, at } = await pairPage();
      await page.locator(`.row[data-type="${type === "news" ? type : "project"}"]`, { hasText: name }).first().click();
      await nameIs(page, name);
      await pageReady();
      const photo = page.frameLocator(MAIN).locator(`[data-block-index="${at}"] img`).first();
      const cropNow = () => page.evaluate((key) => JSON.parse(globalThis.localStorage.getItem(key) ?? "null"), `tt-cms-draft:${WHOAMI.accountKey}:${type}:${id}`).then((draft) => draft?.data.blocks[at].images.map(({ crop }) => crop));
      const frame = page.locator(".crop__frame");
      await photo.click();
      await frame.waitFor();
      await shot(page, "crop-1");
      await page.getByRole("button", { name: "3:4", exact: true }).click();
      const { width, height } = await frame.boundingBox();
      assert.ok(Math.abs(width / height - 3 / 4) < 0.01, "the frame has the ratio");
      // Only the frame, without the rest of the photo; the next crop frame opens the same way.
      const plain = page.getByRole("button", { name: "Chỉ ô ảnh" });
      assert.equal(await page.locator(".crop img").count(), 2);
      await plain.click();
      assert.equal(await page.locator(".crop img").count(), 1);
      await shot(page, "crop-plain");
      await frame.focus();
      for (let step = 0; step < 5; step += 1) await page.keyboard.press("+");
      await page.keyboard.press("Shift+ArrowRight");
      await shot(page, "crop-2");
      await page.keyboard.press("Enter");
      await frame.waitFor({ state: "detached" });
      await settled(page);
      const [crop, other] = await cropNow();
      assert.deepEqual([crop[2] / crop[3], other[2] / other[3]], [3 / 4, 3 / 4], "both photos of the pair");
      const shows = (text) => page.waitForFunction(([main, block, wanted]) => globalThis.document.querySelector(main).contentDocument?.querySelector(`[data-block-index="${block}"] img`)?.src.includes(wanted), [MAIN, at, text]);
      await shows(crop.join(","));
      await pageReady();
      await shot(page, "crop-3");
      // The photo is its original by now, so the next crop is written into the live page.
      const loads = () => page.locator(".viewport__frame").evaluateAll((nodes) => nodes.map(({ src }) => src));
      const loaded = await loads();
      await photo.click();
      await frame.waitFor();
      assert.equal(await page.locator(".crop img").count(), 1);
      await plain.click();
      await frame.hover();
      await page.mouse.wheel(0, -200);
      await page.getByRole("button", { name: "Xong", exact: true }).click();
      await shows((await cropNow())[0].join(","));
      assert.notDeepEqual((await cropNow())[0], crop, "the wheel zooms the photo");
      assert.deepEqual(await loads(), loaded, "no viewport loads again");
      await page.click("#undo");
      await shows(crop.join(","));
      await photo.click();
      await frame.waitFor();
      await frame.focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Escape");
      await frame.waitFor({ state: "detached" });
      await settled(page);
      assert.deepEqual(await cropNow(), [crop, other], "Esc writes nothing");
    },
    // cms-viewports R10, R7: one press reaches the page of any viewport. cms-editor-media R4: a photo of a standard page.
    "a photo of a standard page is cropped with one press, in a viewport that was not the main one, and the bar replaces it": async () => {
      await page.locator('.row[data-type="page-copy"]', { hasText: "Nhà ở" }).first().click();
      await nameIs(page, "Nhà ở");
      await pageReady();
      const SLOT = "media.image-1";
      const phone = viewport(page, "Điện thoại");
      const photo = phone.locator(`[data-slot="${SLOT}"]`);
      const frame = page.locator(".crop__frame");
      const now = () => page.evaluate((key) => JSON.parse(globalThis.localStorage.getItem(key) ?? "null"), `${DRAFTS}page-copy:residential`).then((draft) => draft?.data.slots[SLOT]);
      await pageReady('iframe[title="Xem trước Điện thoại"]');
      assert.equal(await mainName(), "Laptop");
      const old = await photo.getAttribute("src");
      await photo.click();
      await frame.waitFor();
      assert.equal(await mainName(), "Điện thoại");
      const [seen, box] = [await photo.boundingBox(), await page.locator(".crop__seen").boundingBox()];
      assert.ok(["x", "y", "width", "height"].every((side) => Math.abs(seen[side] - box[side]) < 3), `what the page shows is marked on the photo: ${JSON.stringify([box, seen])}`);
      await shot(page, "crop-slot");
      await page.locator(".crop__frame:focus").waitFor(); // the panel shows the slot too, and leaves the keys to the frame
      // A look as a visitor drops a crop that was not taken over, and the library that a photo waits for.
      const before = await now();
      const mode = (name) => page.getByRole("button", { name: `Chế độ ${name}` }).click();
      await frame.focus();
      await page.keyboard.press("+");
      await mode("xem");
      await frame.waitFor({ state: "detached" });
      assert.deepEqual(await now(), before);
      assert.equal(await page.locator(".canvas-bar").getByRole("button", { name: "Cắt ảnh", exact: true }).count(), 0);
      await mode("sửa");
      await photo.click();
      await frame.waitFor();
      await page.locator(".canvas-bar").getByRole("button", { name: "Đổi media", exact: true }).click();
      await page.locator(".panel--props .picker").waitFor();
      await mode("xem");
      await page.locator(".panel--props .picker").waitFor({ state: "detached" });
      await mode("sửa");
      await photo.click();
      await page.locator(".crop__frame:focus").waitFor();
      for (let press = 0; press < 3; press += 1) await page.keyboard.press("+");
      await page.keyboard.press("Enter");
      await frame.waitFor({ state: "detached" });
      await settled(page);
      await page.locator(".canvas:focus").waitFor(); // the frame is gone, and it opened from the page
      const { mediaId, crop } = await now();
      assert.ok(Math.abs(crop[2] / crop[3] - 3 / 2) < 0.01, `the crop has the shape of the slot: ${crop}`);
      await page.waitForFunction(([title, slot, src]) => globalThis.document.querySelector(`iframe[title="Xem trước ${title}"]`).contentDocument.querySelector(`[data-slot="${slot}"]:not([src="${src}"])`), ["Laptop", SLOT, old]);

      const tool = (label) => page.locator(".canvas-bar").getByRole("button", { name: label, exact: true });
      await tool("Đổi media").click();
      await page.locator(".panel--props .picker .search:focus").waitFor();
      await page.locator(".picker button.picker__tile").filter({ hasNotText: "anh-thu" }).first().click();
      await page.locator(".picker").waitFor({ state: "detached" });
      await settled(page);
      assert.notEqual((await now()).mediaId, mediaId);
      // With the keyboard alone: from the photo that was chosen to its crop, and back to the button.
      const row = page.locator(`.panel--props [data-field="${SLOT}"]`);
      await row.getByRole("button", { name: "Đổi ảnh" }).and(page.locator(":focus")).waitFor();
      await phone.locator(`[data-slot="${SLOT}"][src*="${encodeURIComponent((await now()).mediaId)}"]`).waitFor();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.locator(".crop__frame:focus").waitFor();
      await page.keyboard.press("Escape");
      await row.getByRole("button", { name: /^Cắt / }).and(page.locator(":focus")).waitFor();
      await photo.click();
      await frame.waitFor();
      await page.keyboard.press("Escape");
      await tool("Gỡ khỏi khung").click();
      await tool("Gỡ khỏi khung").waitFor({ state: "detached" });
      await page.locator(".canvas:focus").waitFor();
      await settled(page);
      assert.deepEqual(await now(), {});
    },
    // cms-viewports R7, R10: a viewport in a panel of its own is a page like the main one.
    "a crop that is asked for while the page loads again opens once it is there, unless the author went on": async () => {
      await page.locator('.row[data-type="page-copy"]', { hasText: "Nhà ở" }).first().click();
      await nameIs(page, "Nhà ở");
      await pageReady();
      const frame = page.locator(".crop__frame");
      const photo = viewport(page, "Laptop").locator('[data-slot="media.image-1"]');
      await photo.click();
      await frame.waitFor();
      await page.keyboard.press("Escape");
      const crop = page.locator('.panel--props [data-field="media.image-1"]').getByRole("button", { name: /^Cắt / });
      /** The pages load again, and have no overlay to ask until `run` is through. */
      const whileLoading = async (run) => {
        let release;
        const held = new Promise((resolve) => { release = resolve; });
        await page.route("**/admin/overlay.js", (route) => held.then(() => route.continue()));
        const asked = page.waitForRequest("**/admin/overlay.js");
        await tabOf(page, "record:open").click({ button: "right" });
        await page.getByRole("menuitem", { name: "Làm mới" }).click();
        await asked;
        await run();
        assert.equal(await frame.count(), 0, "there is no page to crop on yet");
        release();
        await pageReady();
        await page.unroute("**/admin/overlay.js");
      };
      await whileLoading(() => crop.click());
      await page.locator(".crop__frame:focus").waitFor();
      const [seen, box] = [await photo.boundingBox(), await page.locator(".crop__seen").boundingBox()];
      assert.ok(["x", "y", "width", "height"].every((side) => Math.abs(seen[side] - box[side]) < 3), `it lies on the photo: ${JSON.stringify([box, seen])}`);
      await page.keyboard.press("Escape");
      await frame.waitFor({ state: "detached" });
      await whileLoading(async () => {
        await crop.click();
        await page.getByLabel("Tìm theo tên").focus();
      });
      await settled(page);
      assert.equal(await frame.count(), 0, "it does not come over what the author does now");
    },
    "a photo in a viewport of its own panel is cropped there; that panel closes with the tab of its record": async () => {
      const { type, name, at } = await pairPage();
      await page.locator(`.row[data-type="${type === "news" ? type : "project"}"]`, { hasText: name }).first().click();
      await nameIs(page, name);
      await pageReady();
      await page.getByRole("button", { name: "Mở thành panel" }).click();
      const own = page.locator(".viewport-stage");
      await page.locator(".dv-tab", { hasText: "Viewport: Laptop" }).click({ button: "right" });
      await page.getByRole("menuitem", { name: "Chuyển tới" }).click();
      await page.getByRole("menuitem", { name: "Phải", exact: true }).click();
      await page.locator(".canvas .viewport", { hasText: "Đang mở ở panel riêng" }).waitFor();
      const photo = own.frameLocator("iframe").locator(`[data-block-index="${at}"] img`).first();
      await own.frameLocator("iframe").locator('html:has(link[href="/admin/overlay.css"]):not(.route-enter) body').waitFor();
      await photo.click();
      await own.locator(".crop__frame").waitFor();
      const [frame, seen] = [await own.locator(".crop__frame").boundingBox(), await photo.boundingBox()];
      assert.ok(Math.abs(frame.x - seen.x) < 3 && Math.abs(frame.y - seen.y) < 3, "the frame lies on the photo");
      assert.equal(await page.locator(".crop__frame").count(), 1, "not on its place on the canvas too");
      const [bar, room] = [await own.locator(".crop__bar").boundingBox(), await own.boundingBox()];
      assert.ok(bar.x >= room.x && bar.x + bar.width <= room.x + room.width && bar.y + bar.height <= room.y + room.height, "every button of the frame can be reached");
      await shot(page, "viewport-crop");
      await page.locator(".panel--viewport .canvas-bar").getByRole("button", { name: "Cắt ảnh" }).waitFor();
      await page.keyboard.press("Escape");
      await own.locator(".crop__frame").waitFor({ state: "detached" });
      // The focus stays in this panel, where the arrows move the page.
      await page.locator(".viewport-stage:focus").waitFor();
      const from = await photo.boundingBox();
      await page.keyboard.press("ArrowDown");
      await settled(page);
      assert.ok((await photo.boundingBox()).y < from.y, "the page moves with the arrows");
      const out = page.locator(".panel--viewport .canvas-bar").getByRole("button", { name: "Gỡ khỏi khung" });
      await out.click();
      await out.waitFor({ state: "detached" });
      await page.locator(".viewport-stage:focus").waitFor();
      await page.keyboard.press("Control+z");
      await page.locator(".dv-tab", { hasText: name }).getByRole("button", { name: `Đóng ${name}` }).click({ force: true });
      await own.waitFor({ state: "detached" });
    },
    // cms-viewports R7
    "a photo of the page that is picked can be cropped again, replaced and taken out from the bar; the bar does not move": async () => {
      const { type, id, name, at } = await pairPage();
      await page.locator(`.row[data-type="${type === "news" ? type : "project"}"]`, { hasText: name }).first().click();
      await nameIs(page, name);
      await pageReady();
      const main = page.frameLocator(MAIN);
      const bar = page.locator(".canvas-bar");
      const tool = (label) => bar.getByRole("button", { name: label, exact: true });
      const frame = page.locator(".crop__frame");
      const pair = () => page.evaluate((key) => JSON.parse(globalThis.localStorage.getItem(key) ?? "null"), `tt-cms-draft:${WHOAMI.accountKey}:${type}:${id}`).then((draft) => draft.data.blocks[at].images);
      const before = await bar.boundingBox();
      assert.equal(await tool("Cắt ảnh").count(), 0);
      const old = (await api(page, `get?type=${type}&id=${id}`)).data.blocks[at].images.map(({ mediaId }) => mediaId);
      // A photo of the library dropped on the first one takes its place (cms-editor-media R1).
      await edgeTab(page, "Thư viện media").click();
      await dropPhoto(page, page.locator(".panel--media [draggable=true]").filter({ hasNotText: "anh-thu" }).nth(3), main.locator(`[data-block-index="${at}"] img`).first());
      await settled(page);
      const now = await pair();
      assert.notEqual(now[0].mediaId, old[0]);
      assert.equal(now[1].mediaId, old[1]);
      old[0] = now[0].mediaId;
      await main.locator(`[data-block-index="${at}"] img`).nth(1).click();
      await frame.waitFor();
      await page.keyboard.press("Escape");
      await frame.waitFor({ state: "detached" });
      await shot(page, "bar-photo");
      assert.deepEqual(await bar.boundingBox(), before);
      // Out of sight, the photo comes back into sight first.
      await page.evaluate((selector) => globalThis.document.querySelector(selector).contentWindow.TTOverlay.scrollTo(0), MAIN);
      await tool("Cắt ảnh").click();
      await frame.waitFor();
      const [stage, shown] = [await page.locator(".canvas").boundingBox(), await frame.boundingBox()];
      assert.ok(shown.y >= stage.y && shown.y < stage.y + stage.height, "the crop frame is on screen");
      await tool("Cắt ảnh").click();
      await frame.waitFor({ state: "detached" });

      await tool("Đổi media").click();
      await page.locator(".picker .search:focus").waitFor();
      // Not the two photos uploaded above: a post has one of them by now, and a photo is for one page.
      const tile = page.locator(".picker button.picker__tile").filter({ hasNotText: "anh-thu" }).first();
      await tile.waitFor();
      await shot(page, "bar-swap");
      await tile.click();
      await page.locator(".picker").waitFor({ state: "detached" });
      await settled(page);
      const [first, second] = await pair();
      assert.equal(first.mediaId, old[0]);
      assert.notEqual(second.mediaId, old[1]);
      await page.locator('.panel--props [data-field^="media."] button:focus').waitFor();
      await page.waitForFunction(([selector, block, wanted]) => [...globalThis.document.querySelector(selector).contentDocument.querySelectorAll(`[data-block-index="${block}"] img`)].some(({ src }) => src.includes(wanted)), [MAIN, at, encodeURIComponent(second.mediaId)]);

      const photos = page.locator(".panel--asset .asset__tile");
      const count = await photos.count();
      await tool("Gỡ khỏi khung").click();
      await tool("Gỡ khỏi khung").waitFor({ state: "detached" });
      await photos.nth(count - 1).waitFor({ state: "detached" });
      assert.equal(await photos.count(), count - 1);
    },
    // cms-dock R5
    "several records open at once: a temporary tab, kept ones, and two records side by side": async () => {
      const rows = page.locator('.row[data-type="project"]');
      const tabs = page.locator('.dock-inner .dv-tab:has(.dock-tab[data-tip])');
      const tabNames = () => tabs.locator(".dock-tab__name").allTextContents();
      const [one, two] = await Promise.all([0, 1].map((index) => rows.nth(index).locator(".row__name").textContent()));
      const temporary = (name) => page.locator('.dock-inner [data-temporary] .dock-tab__name', { hasText: name });
      // One click after another goes through one tab; a double click keeps it.
      await rows.nth(0).click();
      await temporary(one).waitFor();
      assert.deepEqual(await tabNames(), [one]);
      await rows.nth(0).dblclick();
      await temporary(one).waitFor({ state: "detached" });
      await rows.nth(1).click();
      await temporary(two).waitFor();
      assert.deepEqual(await tabNames(), [one, two]);
      // The first change keeps the tab too, and stays with its record.
      const title = page.locator('[data-field="title"] input').first();
      await titleOf(page);
      const says = (name, text) => page.locator(`.dv-tab[aria-description*="${text}"]`, { hasText: name }).waitFor();
      await title.fill(`${two} sửa`);
      await says(`${two} sửa`, "Chưa lưu 1 thay đổi");
      await temporary(two).waitFor({ state: "detached" });
      // A row of a record with a tab goes to that tab, and its undo steps are still there after a while on another one.
      await rows.nth(0).click();
      await inHand(page, one);
      assert.equal(await page.locator("#undo").isDisabled(), true);
      await tabs.nth(1).click();
      await page.click("#undo");
      await says(two, "Đã đăng");
      assert.equal(await title.inputValue(), two);
      assert.equal(await page.locator(".panel--record iframe").count(), 3, "a tab behind another one holds no page (cms-viewports R1)");
      await title.fill(`${two} sửa`);
      // Side by side both pages live, and a press in one hands it the right edge.
      await tabs.nth(1).click({ button: "right" });
      await page.getByRole("menuitem", { name: "Chuyển tới" }).hover();
      await page.getByRole("menuitem", { name: "Phải", exact: true }).click();
      await settled(page);
      await says(`${two} sửa`, "Chưa lưu 1 thay đổi"); // also on the element that the move made
      const pages = page.locator(".panel--record:visible");
      assert.equal(await pages.count(), 2);
      await page.waitForFunction((names) => {
        const heads = [...globalThis.document.querySelectorAll(".panel--record .viewport[data-main] iframe")]
          .map(({ contentDocument }) => contentDocument?.querySelector("h1")?.textContent.replace(/\s/g, " ") ?? "");
        return names.every((name) => heads.some((head) => head.includes(name)));
      }, [one, `${two} sửa`]);
      await shot(page, "two-records");
      await page.locator(".panel--record:visible .viewport[data-main] iframe").first().contentFrame().locator("h1").click();
      await inHand(page, one);
      // A reload brings both back, the draft with its record; a closed tab asks nothing and its draft stays.
      await settled(page);
      await page.reload();
      await says(`${two} sửa`, "Chưa lưu");
      assert.deepEqual((await tabNames()).sort(), [one, `${two} sửa`].sort());
      await page.locator(".dv-tab", { hasText: `${two} sửa` }).getByRole("button", { name: /^Đóng / }).click({ force: true });
      await rows.nth(1).click();
      await says(`${two} sửa`, "Chưa lưu");
      // "Bỏ thay đổi" of a record behind the one in hand takes its text away too, not only its row.
      await rows.nth(0).click();
      await inHand(page, one);
      await edgeTab(page, "Chưa lưu").click();
      await page.locator(".drafts__row", { hasText: two }).getByRole("button", { name: "Bỏ thay đổi" }).click();
      await confirmDrop(page);
      await says(two, "Đã đăng");
      await inHand(page, one);
      await tabs.filter({ hasText: two }).click();
      await inHand(page, two);
    },
    // cms-layout R10, cms-viewports R9
    "Chia phải shows one record twice: the same draft and viewports, a camera of its own; Làm mới loads the pages of its tab": async () => {
      const tabs = page.locator(".dock-inner .dv-tab:has(.dock-tab[data-tip])");
      const menu = async (nth, ...names) => {
        await tabs.nth(nth).click({ button: "right" });
        for (const name of names) await page.getByRole("menuitem", { name, exact: true }).click();
      };
      const canvases = page.locator(".canvas:visible");
      const zooms = () => canvases.locator(".canvas__world").evaluateAll((all) => all.map((world) => new globalThis.DOMMatrix(world.style.transform).a));
      const pages = canvases.locator(".viewport[data-main] iframe");
      await page.locator('.row[data-type="project"]').first().click();
      await titleOf(page);
      await menu(0, "Chuyển tới", "Chia phải");
      await page.waitForFunction(() => [...globalThis.document.querySelectorAll(".canvas .viewport[data-main] iframe")].filter(({ contentWindow }) => contentWindow.TTOverlay).length === 2);
      await settled(page);
      assert.equal(await tabs.count(), 2);
      const before = await zooms();
      await canvases.nth(1).hover({ position: { x: 20, y: 300 } });
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -200);
      await page.keyboard.up("Control");
      await page.waitForFunction((zoom) => new globalThis.DOMMatrix([...globalThis.document.querySelectorAll(".canvas__world")].at(-1).style.transform).a > zoom, before[1]);
      assert.equal((await zooms())[0], before[0]);
      // What is picked in one is picked in the other, and a text goes to both.
      await canvases.nth(0).locator(".viewport__label b").first().click();
      await page.waitForFunction(() => [...globalThis.document.querySelectorAll(".canvas")].every((canvas) => canvas.querySelector(".viewport").matches("[data-main]")));
      await (await titleOf(page)).fill("Bài hai tab");
      await page.waitForFunction(() => [...globalThis.document.querySelectorAll(".canvas .viewport[data-main] iframe")].every(({ contentDocument }) => /Bài\shai\stab/.test(contentDocument?.querySelector("h1")?.textContent)));
      await shot(page, "split");
      const mark = (nth) => pages.nth(nth).evaluate((frame) => { frame.contentWindow.mark = true; });
      const marked = (nth) => pages.nth(nth).evaluate((frame) => frame.contentWindow.mark === true);
      await mark(0);
      await mark(1);
      await menu(1, "Làm mới");
      await page.waitForFunction(() => { const { contentWindow } = [...globalThis.document.querySelectorAll(".canvas .viewport[data-main] iframe")].at(-1); return !contentWindow.mark && contentWindow.TTOverlay; });
      assert.equal(await marked(0), true);
      // Either of the two may close; the record stays with the other.
      await menu(0, "Đóng tab");
      await page.waitForFunction(() => globalThis.document.querySelectorAll(".canvas").length === 1);
      assert.equal(await (await titleOf(page)).inputValue(), "Bài hai tab");
    },
    // cms-layout R15: the same signs as at an edge, where the group is.
    "a group of the workspace that is about to hide is red, with the word in it": async () => {
      await page.locator(".dock-inner .dv-tab").first().click({ button: "right" });
      for (const name of ["Chuyển tới", "Chia phải"]) await page.getByRole("menuitem", { name, exact: true }).click();
      await page.waitForFunction(() => globalThis.document.querySelectorAll(".canvas").length === 2);
      await settled(page);
      const { x, width } = await page.locator(".dock-inner").boundingBox();
      await page.mouse.move(x + width / 2, 450);
      await page.mouse.down();
      await page.mouse.move(x + width - 80, 450, { steps: 10 });
      const red = await page.locator(".dock-red.is-hiding").boundingBox();
      level(red.x, x + width - 80, "it starts at the sash");
      level(red.x + red.width, x + width, "and ends with the workspace");
      const word = await page.locator(".dock-pill.is-hiding").boundingBox();
      assert.ok(word.x > red.x && word.x + word.width < red.x + red.width, "the word is in it");
      await page.mouse.up();
      await page.waitForFunction(() => globalThis.document.querySelectorAll(".canvas:not([hidden])").length && globalThis.document.querySelectorAll(".dock-inner .dv-groupview").length === 1);
    },
    "Mở thành cửa sổ riêng takes a panel to its own window; closing it, F5 there, its button and a reload of the CMS put the tab back (cms-layout R12)": async () => {
      const tabs = page.locator(".dock-inner .dv-tab:has(.dock-tab[data-tip])");
      const names = () => tabs.evaluateAll((all) => all.map((tab) => tab.ariaLabel));
      const pop = async (tab = tabs.first()) => {
        await tab.click({ button: "right" });
        const [win] = await Promise.all([page.waitForEvent("popup"), page.getByRole("menuitem", { name: "Mở thành cửa sổ riêng", exact: true }).click()]);
        await win.locator("h1").waitFor();
        assert.equal(await win.evaluate(() => [...globalThis.document.styleSheets].every(({ cssRules }) => cssRules.length)), true); // its stylesheets are there
        return win;
      };
      const back = (count) => page.waitForFunction((all) => globalThis.document.querySelectorAll(".dock-inner .dv-tab:has(.dock-tab[data-tip])").length === all, count);
      const shows = (win, text) => win.waitForFunction((title) => globalThis.document.querySelector(".viewport[data-main] iframe")?.contentDocument?.querySelector("h1")?.textContent.replaceAll("\u00a0", " ") === title, text);
      const title = page.locator('[data-field="title"] input').first();
      await page.locator('.row[data-type="project"]').first().click();
      await titleOf(page);
      const old = await title.inputValue();
      // The only panel of the workspace: the group goes and comes back with it.
      let win = await pop();
      assert.equal(await tabs.count(), 0);
      await shows(win, old);
      // It is no temporary tab now: the next record opens in the CMS, and the one in whose window the person works is in hand.
      await page.locator('.row[data-type="project"]').nth(1).click();
      await back(1);
      await inHand(page, old, false);
      await win.locator(".viewport__label b").first().click();
      await inHand(page, old);
      await shows(win, old);
      // A click, or Enter, on the open tab of the CMS takes the work back.
      for (const take of [() => tabs.first().click(), () => tabs.first().press("Enter")]) {
        await take();
        await inHand(page, old, false);
        await win.locator(".viewport__label b").first().click();
        await inHand(page, old);
      }
      await tabs.first().click({ button: "right" });
      await page.getByRole("menuitem", { name: "Đóng tab", exact: true }).click();
      await back(0);
      await title.fill("Bài ở cửa sổ riêng"); // the right edge still has the record
      await shows(win, "Bài ở cửa sổ riêng");
      await win.waitForFunction((name) => globalThis.document.querySelector("h1").textContent === name && globalThis.document.title === name, "Bài ở cửa sổ riêng");
      if (process.env.SHOTS) await win.screenshot({ path: `${process.env.SHOTS}/popout.png` });
      await win.locator(".viewport__label b").first().click(); // the canvas takes the keys of this window
      await win.keyboard.press("Control+z");
      await shows(win, old);
      // A menu opens there, not in the CMS, and Ctrl with the wheel zooms.
      await win.getByRole("button", { name: "Tự xếp" }).click();
      await win.getByRole("menu").waitFor();
      assert.equal(await page.getByRole("menu").count(), 0);
      await win.keyboard.press("Escape");
      const zoom = () => win.locator(".canvas__world").evaluate((world) => new globalThis.DOMMatrix(world.style.transform).a);
      const before = await zoom();
      await win.locator(".canvas").hover({ position: { x: 20, y: 300 } });
      await win.keyboard.down("Control");
      await win.mouse.wheel(0, -200);
      await win.keyboard.up("Control");
      await win.waitForFunction((old) => new globalThis.DOMMatrix(globalThis.document.querySelector(".canvas__world").style.transform).a > old, before);
      await win.close();
      await back(1);
      await page.waitForFunction((name) => globalThis.document.querySelector(".dock-inner .viewport[data-main] iframe")?.contentDocument?.querySelector("h1")?.textContent.replaceAll("\u00a0", " ") === name, old);
      // F5 in the window is a close. A pinned tab that went out is pinned no more when it comes back (R6).
      await tabs.first().click({ button: "right" });
      await page.getByRole("menuitem", { name: "Ghim tab" }).click();
      await tabs.first().and(page.locator(":has([data-pinned])")).waitFor();
      win = await pop();
      const closed = win.waitForEvent("close");
      await win.evaluate(() => globalThis.location.reload()).catch(() => {});
      await back(1);
      await closed;
      assert.equal(await tabs.first().locator("[data-pinned]").count(), 0);
      // The first of two tabs goes back before the second.
      await page.locator('.row[data-type="project"]').nth(1).click();
      await back(2);
      const both = await names();
      win = await pop();
      await back(1);
      await win.getByRole("button", { name: "Đưa về cửa sổ chính" }).click();
      await back(2);
      assert.deepEqual(await names(), both);
      // No step of the layout: the undo closes the window and takes away the second tab, the last thing done before.
      win = await pop();
      await Promise.all([win.waitForEvent("close"), page.keyboard.press("Control+Alt+z")]);
      assert.deepEqual(await names(), both.slice(0, 1));
      await page.keyboard.press("Control+Alt+y");
      await back(2);
      assert.deepEqual(await names(), both);
      win = await pop();
      await back(1);
      await page.reload();
      await back(2);
      assert.deepEqual(await names(), both);
      assert.equal(win.isClosed(), true);
      // A viewport of its own goes too: it draws the page there, and its button there puts it back on the canvas and closes the window.
      await tabs.first().click();
      await page.getByRole("button", { name: "Mở thành panel" }).click();
      const apart = tabs.filter({ hasText: "Viewport:" });
      await apart.waitFor();
      win = await pop(apart);
      await win.frameLocator(".viewport iframe").locator('html:has(link[href="/admin/overlay.css"]) body').waitFor();
      await Promise.all([win.waitForEvent("close"), win.getByRole("button", { name: "Đưa về canvas" }).click()]);
      await page.waitForFunction(() => globalThis.document.querySelectorAll(".canvas .viewport iframe").length === 3);
      assert.deepEqual(await names(), both);
      await back(2);
      await page.evaluate(() => {
        globalThis.realOpen = globalThis.open;
        globalThis.open = () => null;
      });
      await tabs.first().click({ button: "right" });
      await page.getByRole("menuitem", { name: "Mở thành cửa sổ riêng", exact: true }).click();
      await page.locator("#toast", { hasText: "Trình duyệt chặn cửa sổ mới" }).waitFor();
      assert.equal(await tabs.count(), 2);
      await page.evaluate(() => { globalThis.open = globalThis.realOpen; });
      win = await pop();
      // The CMS is in use at another place: nothing of it can be edited in the window either.
      await page.evaluate(() => globalThis.dispatchEvent(new CustomEvent("tt-cms-session", { detail: "moved" })));
      await win.getByRole("alert").waitFor();
      assert.equal(await win.locator(".canvas").isVisible(), false);
      assert.deepEqual(errors, []); // the panels beside it let go of a page whose window is gone
    },
  };
  // cms-editor R11: the page and Thuộc tính lead to each other, and a link of the CMS leads to the very place.
  const field = (name) => page.locator(`.panel--props [data-here][data-field="${name}"]`);
  const fieldInSight = async (name) => {
    await field(name).waitFor();
    await page.waitForFunction((want) => {
      const panel = globalThis.document.querySelector(".panel--props").getBoundingClientRect();
      const { top } = globalThis.document.querySelector(`.panel--props [data-field="${want}"]`).getBoundingClientRect();
      return panel.height > 0 && top > panel.top - 1 && top < panel.bottom; // what is taller than its zone starts at the top of it
    }, name);
  };
  const goesTo = (names, place) => Promise.all(names.map((name) => page.waitForFunction(([title, css]) => {
    const win = globalThis.document.querySelector(`iframe[title="Xem trước ${title}"]`).contentWindow;
    const node = win.document.querySelector(`${css}.tt-selected`);
    if (!node) return false;
    const { top, bottom } = node.getBoundingClientRect();
    return top + bottom > 0 && top + bottom < 2 * win.innerHeight;
  }, [name, place])));
  const ALL = ["Điện thoại", "Tablet", "Laptop"];
  const marksIt = (names, place) => Promise.all(names.map((name) => viewport(page, name).locator(`${place}.tt-selected`).first().waitFor({ state: "attached" })));
  const scrollOf = (name) => viewport(page, name).locator("body").evaluate(() => Math.round(globalThis.TruongThinhMotion.getLogicalScroll()));
  const placeCases = {
    // cms-editor R1, R8: also after a reload, when nothing is left to undo step by step.
    "Bỏ thay đổi beside Lưu asks, then shows the record as it was saved": async () => {
      const drop = page.locator("#drop");
      assert.equal(await drop.isDisabled(), true);
      await openRow("news");
      const title = await titleOf(page);
      const saved = await title.inputValue();
      const sent = page.waitForResponse("**/api/admin/draft-put*");
      await title.fill(`${saved} sửa`);
      await sent;
      await page.reload();
      await unsaved(page).waitFor();
      assert.equal(await page.locator("#undo").isDisabled(), true);
      await titleOf(page);
      const ask = page.getByRole("alertdialog", { name: "Bỏ thay đổi" });
      await drop.click();
      await shot(page, "bo-thay-doi");
      await ask.getByRole("button", { name: "Giữ lại" }).click();
      assert.equal(await title.inputValue(), `${saved} sửa`);
      await drop.click();
      await Promise.all([page.waitForResponse("**/api/admin/get?*"), ask.getByRole("button", { name: "Bỏ thay đổi" }).click()]);
      await page.getByText("Bấm một chữ hoặc ảnh trên trang để sửa.").waitFor(); // read again from the server, with nothing selected
      assert.equal(await (await titleOf(page)).inputValue(), saved);
      assert.equal(await unsaved(page).count(), 0);
      assert.equal(await drop.isDisabled(), true);
      assert.equal((await api(page, "draft-list")).length, 0);
    },
    "a press on a text leads Thuộc tính to its field, a field leads the selected viewport to its text, and the other viewports stay": async () => {
      await openRow("page-copy", "Nhà ở");
      const text = viewport(page, "Laptop").locator('[data-slot="note-2.body"]');
      // A photo of a standard page in Asset: the groups are in the order of the slots, after the hero photos.
      const places = Object.keys(SLOTS.residential).filter((slot) => SLOTS.residential[slot].kind === "media");
      const lead = async (slot) => {
        const heroes = assetsOf(page, "Ảnh hero");
        await heroes.first().waitFor();
        await page.locator(".panel--asset .asset__tile").nth(await heroes.count() + places.indexOf(slot)).click();
      };
      const leads = async (name, slot) => {
        await goesTo([name], `[data-slot="${slot}"]`);
        await fieldInSight(slot);
      };
      await text.scrollIntoViewIfNeeded();
      const before = await scrollOf("Laptop");
      const scrolls = () => Promise.all(ALL.map(scrollOf));
      await text.click();
      await fieldInSight("note-2.body");
      assert.equal(await page.evaluate(() => globalThis.document.activeElement.nodeName), "IFRAME");
      await marksIt(ALL, '[data-slot="note-2.body"]');
      assert.deepEqual(await scrolls(), [0, 0, before], "no page moves");
      await shot(page, "place-pressed");

      // The other way: a photo in Asset leads the selected viewport to its place, one that was selected by its label or a key too.
      await lead("tu-van.image-1");
      await leads("Laptop", "tu-van.image-1");
      assert.deepEqual((await scrolls()).slice(0, 2), [0, 0]);
      const top = await scrollOf("Laptop");
      await viewLabel(page, "Điện thoại").click();
      await lead("loai-hinh.image-1");
      await leads("Điện thoại", "loai-hinh.image-1");
      const [phone, ...others] = await scrolls();
      assert.deepEqual([phone > 0, ...others], [true, 0, top]);
      await page.locator(".canvas").focus();
      await page.keyboard.press("]");
      await lead("hang-muc.image-1");
      await leads("Tablet", "hang-muc.image-1");
      assert.deepEqual([await scrollOf("Điện thoại"), await scrollOf("Laptop")], [phone, top]);
      await page.getByRole("button", { name: "English", exact: true }).click();
      await leads("Tablet", "hang-muc.image-1");
      await page.getByRole("button", { name: "Tiếng Việt", exact: true }).click();
      await leads("Tablet", "hang-muc.image-1");
      await viewLabel(page, "Laptop").click();

      // Hidden stays hidden, and shows the field once it is open again.
      await page.locator(".canvas").focus();
      await press("Control+Alt+b");
      await edgeIs("right", "off");
      await viewport(page, "Laptop").locator("body").evaluate((_, y) => globalThis.TTOverlay.scrollTo(y), before); // the page is at its end by now
      await text.click();
      await marksIt(ALL, '[data-slot="note-2.body"]');
      await edgeIs("right", "off");
      await press("Control+Alt+b");
      await fieldInSight("note-2.body");
    },
    "a photo of a post is shown in Thuộc tính, one in Asset leads to its place, and words on the photo of a hero to the texts": async () => {
      await openRow("project", "Căn hộ gỗ sồi ấm");
      const { blocks } = (await api(page, "get?type=project&id=can-ho-go-soi")).data;
      const at = blocks.findIndex(({ image, type }) => image && type === "media-single");
      const row = blocks.slice(0, at).flatMap(({ image, video, images = [] }) => [image, video, ...images]).filter(Boolean).length;
      const photo = viewport(page, "Laptop").locator(`[data-block-index="${at}"] img`);
      await photo.scrollIntoViewIfNeeded();
      await photo.click();
      await fieldInSight(`media.${row}`);
      await marksIt(ALL, `[data-block-index="${at}"] img`);
      await page.keyboard.press("Escape");
      await page.locator('.panel--asset .asset__tile[aria-pressed="true"]').waitFor();
      await assetsOf(page, "Ảnh đầu trang").first().click();
      await goesTo(["Laptop"], '[data-block-index="0"] img');
      await fieldInSight("blocks.0.image");
      await viewport(page, "Laptop").locator('[data-block-index="0"] .hero-title').click();
      await fieldInSight("blocks.0.tagline.0");
    },
    "the records of every page lead both ways too": async () => {
      await openRow("contact");
      await page.locator('[data-field="cta.home-2"] select').focus();
      await goesTo(["Laptop"], '[data-cta="home-2"]');
      await viewport(page, "Laptop").locator('footer [data-channel="facebook"]').click();
      await fieldInSight("channels.facebook");
      await openRow("page-copy", "Trang chủ");
      // The records that the homepage holds, pressed on the page and picked in Asset. The contact record shows the homepage too, without them.
      await viewport(page, "Laptop").locator("[data-part]").first().waitFor({ state: "attached" });
      await pageReady();
      await viewport(page, "Laptop").locator(".hero-slide.is-active").click({ position: { x: 20, y: 100 }, force: true }); // beside the words
      await fieldInSight("focal");
      await marksIt(ALL, ".hero-slide");
      await pageReady();
      const third = viewport(page, "Laptop").locator(".project-card").nth(2);
      await third.click(); // it scrolls there, also when the page draws its cards again meanwhile
      await fieldInSight("ids.2");
      await marksIt(ALL, ".project-card:nth-of-type(3)");
      await assetsOf(page, "Logo khách hàng").nth(1).click();
      await fieldInSight("logo");
      await goesTo(["Laptop"], '[data-part^="client-logo:"]');
    },
    // cms-editor R7: the photo in hand stands in front, and the slideshow is back with the next thing that is picked.
    "a hero photo that is picked in Asset shows in every viewport, and the slideshow goes on afterwards": async () => {
      await openRow("page-copy", "Trang chủ");
      await pageReady();
      const shows = (name, check, arg) => viewport(page, name).locator(".hero-slides").evaluate((node, [source, value]) => new Promise((done, fail) => {
        const test = new Function("drawn", "value", `return ${source}`);
        const late = setTimeout(() => fail(new Error(`never: ${source}`)), 20_000);
        const look = () => {
          const drawn = [...node.querySelectorAll(".hero-slide")].filter((slide) => slide.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((slide) => slide.dataset.slide);
          if (!test(drawn, value)) return globalThis.requestAnimationFrame(look);
          clearTimeout(late);
          done(drawn);
        };
        look();
      }), [check, arg]);
      for (const nth of [3, 0]) {
        await assetsOf(page, "Ảnh hero").nth(nth).click();
        await fieldInSight("focal");
        await Promise.all(ALL.map((name) => shows(name, "drawn.length === 1 && drawn[0] === value", String(nth))));
      }
      await viewport(page, "Laptop").locator("[data-slot]:visible").first().click();
      await Promise.all(ALL.map((name) => shows(name, "drawn.length > 0 && !drawn.includes(value)", "0")));
    },
    // cms-editor R3: looking as a visitor never leaves the page, and the browser's history stays that of the CMS.
    "no link opens another page in a viewport while looking at it, also from the keyboard": async () => {
      await openRow("page-copy", "Trang chủ");
      await pageReady();
      await page.getByRole("button", { name: "Chế độ xem" }).click();
      const body = viewport(page, "Laptop").locator("body");
      const at = () => body.evaluate(() => globalThis.location.pathname);
      assert.equal(await at(), "/");
      await viewport(page, "Laptop").locator("#dich-vu a[href]").first().click();
      await page.getByText("bị chặn").first().waitFor();
      await viewport(page, "Laptop").locator("header a[href]:visible").nth(1).press("Enter");
      await settled(page);
      await viewport(page, "Laptop").locator("[data-menu-open]:visible").first().click();
      await viewport(page, "Laptop").locator('[data-language-option="en"]:visible').click();
      await settled(page);
      assert.equal(await at(), "/");
      assert.equal(await body.evaluate(() => Boolean(globalThis.TTOverlay)), true, "the page of the CMS is still there");
      const steps = await page.evaluate(() => globalThis.history.length); // the menu of the site has a step of its own
      await page.getByRole("button", { name: "Chế độ sửa" }).click();
      await page.getByRole("button", { name: "English" }).first().click();
      await viewport(page, "Laptop").locator('html[lang="en"]').waitFor({ state: "attached" });
      await pageReady();
      await page.getByRole("button", { name: "Tiếng Việt" }).first().click();
      await viewport(page, "Laptop").locator('html[lang="vi"]').waitFor({ state: "attached" });
      assert.equal(await page.evaluate(() => globalThis.history.length), steps);
    },
    // cms-editor R5: the letters slide into their box.
    "a press on a text that is still coming in over a photo is about the text, not the photo": async () => {
      await openRow("page-copy", "Trang chủ");
      const text = viewport(page, "Laptop").locator('[data-slot="dich-vu.text-2"]').first();
      await text.scrollIntoViewIfNeeded();
      await pageReady();
      await text.click({ trial: true }); // at rest: until then its box moves too
      // As in the middle of its motion: the box is in its place, its letters are not.
      const aim = await text.evaluate((node) => {
        node.style.clipPath = "inset(100%)";
        const { left, top, width, height } = node.getBoundingClientRect();
        const { innerWidth, innerHeight } = node.ownerDocument.defaultView;
        return { x: (left + width / 2) / innerWidth, y: (top + height / 2) / innerHeight, under: node.ownerDocument.elementFromPoint(left + width / 2, top + height / 2).contains(node) };
      });
      assert.ok(aim.under, "the press lands on what holds the text");
      const frame = await page.locator('iframe[title="Xem trước Laptop"]').boundingBox();
      await page.mouse.click(frame.x + aim.x * frame.width, frame.y + aim.y * frame.height);
      await fieldInSight("dich-vu.text-2");
    },
    // cms-editor R4: one page, one Lưu.
    "a hero photo and a text of one page are saved by one Lưu, each as its own record": async () => {
      await openRow("page-copy", "Trang chủ");
      const now = async (type, id) => api(page, `get?type=${type}&id=${id}`);
      const { items } = await api(page, "list?type=hero-slide");
      const nth = 1;
      const slide = items.filter((item) => item.page === "home")[nth];
      await assetsOf(page, "Ảnh hero").nth(nth).click();
      await fieldInSight("focal");
      await page.locator(".panel--props").getByLabel(/^Ngang/).first().fill("35");
      await unsaved(page, "Chưa lưu 1 thay đổi").waitFor();
      await viewport(page, "Laptop").locator('.hero-slide[style*="--hero-focal-x: 35%"]').first().waitFor({ state: "attached" });
      await pageReady();
      const TEXT = "dich-vu.text-2";
      await viewport(page, "Laptop").locator(`[data-slot="${TEXT}"]`).first().click();
      await fieldInSight(TEXT);
      const words = page.locator(`.panel--props [data-field="${TEXT}"] :is(input, textarea)`);
      await words.fill("Nhà ở thử");
      await unsaved(page, "Chưa lưu 2 thay đổi").waitFor();
      assert.equal(await page.locator(".dock-inner .dv-tab:has(.dock-tab[data-tip])").count(), 1, "one tab for the page and what it holds");
      await shot(page, "mot-trang-mot-luu");
      const sent = [];
      page.on("request", (request) => request.url().endsWith("/api/admin/save") && sent.push(request.postDataJSON()));
      await page.keyboard.press("Control+s");
      await page.getByText(/^Đã lưu/).first().waitFor();
      await unsaved(page).waitFor({ state: "detached" });
      assert.deepEqual(sent.map(({ type, id }) => `${type}:${id}`).sort(), [`hero-slide:${slide.id}`, "page-copy:home"]);
      assert.equal((await now("hero-slide", slide.id)).data.focal.x, 35);
      assert.equal((await now("page-copy", "home")).data.slots[TEXT].vi, "Nhà ở thử");
      assert.deepEqual(await api(page, "draft-list"), []);
    },
    "the map of the page shows where a viewport is and leads there, with marks for what is not saved": async () => {
      await openRow("page-copy", "Nhà ở");
      const map = page.getByRole("scrollbar", { name: "Cuộn trang" });
      const at = async () => Number(await map.getAttribute("aria-valuenow"));
      const passed = (want) => page.waitForFunction((value) => Math.abs(globalThis.document.querySelector(".page-map__strip").ariaValueNow - value) <= 1, want);
      const press = async (part, to) => {
        const { x, y, width } = await map.boundingBox();
        const sheet = await map.locator("canvas").boundingBox();
        await page.mouse.move(x + width / 2, sheet.y + sheet.height * part);
        await page.mouse.down();
        if (to !== undefined) await page.mouse.move(x + width / 2, y + to, { steps: 5 });
        await page.mouse.up();
      };
      await map.locator("canvas").waitFor();
      await page.waitForFunction(() => globalThis.document.querySelector(".page-map canvas").getBoundingClientRect().height > 200);
      assert.equal(await at(), 0);

      // The last viewport that was pressed: a press on the map scrolls that one and picks nothing.
      await viewport(page, "Laptop").locator("h1").first().click();
      await page.waitForFunction(() => {
        const { innerWidth, document } = globalThis.document.querySelector('iframe[title="Xem trước Laptop"]').contentWindow;
        const { width, height } = globalThis.document.querySelector(".page-map canvas").getBoundingClientRect();
        return Math.abs(height / width - document.documentElement.scrollHeight / innerWidth) < 0.1;
      }); // it is the map of that one now
      const picked = () => viewport(page, "Laptop").locator(".tt-selected").evaluateAll((nodes) => nodes.map(({ dataset }) => dataset.slot));
      const before = await picked();
      await press(0.5);
      const there = await scrollOf("Laptop");
      assert.ok(there > 0, "the page went there");
      assert.ok(Math.abs(await at() - 50) < 15, "the middle of the page");
      assert.deepEqual(await picked(), before);
      await page.locator(".page-map__name", { hasText: "Laptop" }).waitFor();
      await shot(page, "ban-do-trang");
      await press(0.5, 0);
      assert.equal(await at(), 0, "dragged to the top");
      await map.press("End");
      assert.equal(await at(), 100);
      await viewport(page, "Laptop").locator("body").evaluate(() => globalThis.TTOverlay.scrollTo(0));
      await passed(0);

      const mark = map.getByTitle("chưa lưu");
      assert.equal(await mark.count(), 0);
      const [slot] = Object.keys((await api(page, "get?type=page-copy&id=residential")).data.slots).filter((id) => id.startsWith("hero."));
      await viewport(page, "Laptop").locator(`[data-slot="${slot}"]`).first().click();
      await page.locator(".panel--props [data-here] :is(textarea, input)").first().fill("Chữ mới");
      await mark.waitFor();
      assert.match(await map.getAttribute("aria-description"), /: chưa lưu/); // a mark is a picture: its words are here
      await page.keyboard.press("Control+z");
      await mark.waitFor({ state: "detached" });
      assert.equal(await map.getAttribute("aria-description"), null);

      // The one button takes the map away, and the choice holds for the next page; a card and the menu have neither.
      const flip = page.getByRole("button", { name: "Bản đồ trang" });
      await flip.click();
      await map.waitFor({ state: "detached" });
      await openRow("page-copy", "Kinh doanh");
      assert.deepEqual([await flip.getAttribute("aria-pressed"), await map.count()], ["false", 0]);
      await flip.click();
      await map.waitFor();
      await openRow("menu");
      await page.locator(".canvas__tools").waitFor();
      assert.deepEqual([await flip.count(), await map.count()], [0, 0]);
      await openRow("page-copy", "Nhà ở");
      await viewLabel(page, "Laptop").click();

      // While the page loads again the inputs stay where they are: one that moves under the pointer misses its click.
      const inputs = page.locator(".panel--props .split__part").first();
      const { width } = await inputs.boundingBox();
      let arrive;
      const held = new Promise((done) => { arrive = done; });
      await page.route("**/admin/preview.html*", (route) => held.then(() => route.continue()));
      const asked = page.waitForRequest("**/admin/preview.html*");
      await page.getByRole("button", { name: "English", exact: true }).click();
      await asked;
      const typed = inputs.locator("textarea, input").first();
      await typed.fill("Chữ khác");
      assert.equal((await inputs.boundingBox()).width, width);
      arrive();
      await map.locator("canvas").waitFor();
      // The browser loads the page of a frame again without asking the editor.
      await page.locator('iframe[title="Xem trước Laptop"]').evaluate((frame) => new Promise((done) => {
        frame.addEventListener("load", done, { once: true });
        frame.contentWindow.location.reload();
      }));
      // Then the frame has the page as visitors get it, until the editor gives it one of its own: the map leaves that page alone.
      await viewLabel(page, "Laptop").click();
      await settled(page); // longer than the map takes to draw
      assert.deepEqual(errors, []);
      await typed.fill("Chữ nữa");
      await mark.first().waitFor();
      assert.equal(await page.locator(".panel--props [role=alert]").count(), 0);
      await dropDrafts();
    },
    "another photo takes the place of one everywhere, as drafts; one that a page keeps for itself cannot": async () => {
      const read = async (type, id) => api(page, `get?type=${type}&id=${id}`);
      const slideOf = async () => read("hero-slide", (await api(page, "list?type=hero-slide")).items.find((item) => item.page === "commercial").id);
      const { data: { slots } } = await read("page-copy", "commercial");
      const old = Object.values(slots).find(({ mediaId }) => mediaId && !mediaId.startsWith("placeholder")).mediaId;
      const slide = await slideOf();
      const save = async (data) => {
        const saved = await api(page, "save", { type: "hero-slide", id: slide.id, version: (await slideOf()).version, data });
        assert.ok(saved.version, JSON.stringify(saved));
      };
      await save({ ...slide.data, mediaId: old });
      const next = (await read("advertising-card", (await api(page, "list?type=advertising-card")).items[0].id)).data.media.mediaId;
      const taken = (await read("project", "can-ho-go-soi")).data.cover.mediaId;

      await edgeTab(page, "Thư viện media").click();
      const library = page.getByRole("group", { name: "Thư viện media", exact: true });
      const words = library.getByLabel("Tìm media");
      const only = async (id) => {
        await words.fill(id);
        await page.waitForFunction((want) => [...globalThis.document.querySelectorAll("ul.library__list img")].every((img) => img.src.includes(want)), id);
        return library.locator(`.picker__tile:has(img[src*="id=${id}&"])`);
      };
      await (await only(old)).click();
      const all = library.getByRole("button", { name: "Thay ở mọi chỗ đang dùng (2)" });
      const swap = async () => {
        await all.click();
        await library.getByText(/^Chọn media thay cho .* ở 2 bản ghi$/).waitFor();
      };
      await swap();
      assert.equal(await words.inputValue(), "", "the whole library to choose from");
      const refused = await only(taken);
      await refused.getByText("Đang dùng ở Công trình › Công trình nhà ở › Căn hộ gỗ sồi ấm").waitFor();
      await refused.press("Enter");
      await library.getByRole("button", { name: "Thôi" }).click();
      assert.equal(await words.inputValue(), old);
      assert.equal(await all.evaluate((button) => button === globalThis.document.activeElement), true);
      await swap();
      await (await only(next)).click();
      await page.locator("#toast", { hasText: "Đã thay ở 2 bản ghi, mở Chưa lưu để xem và lưu." }).waitFor();
      await shot(page, "media-thay-moi-cho");
      assert.equal(await library.locator(".media-detail__uses").getByText("Có nháp").count(), 2);
      const draft = (type, id) => page.evaluate((key) => JSON.parse(globalThis.localStorage.getItem(key)).data, `${DRAFTS}${type}:${id}`);
      assert.equal((await draft("hero-slide", slide.id)).mediaId, next);
      assert.equal(Object.values((await draft("page-copy", "commercial")).slots).filter(({ mediaId }) => mediaId === next).length, 1);
      assert.equal((await slideOf()).data.mediaId, old, "nothing is saved");

      const drop = async (...lefts) => {
        await edgeTab(page, "Chưa lưu").click();
        for (const left of lefts) {
          await page.locator(".drafts__row").first().getByRole("button", { name: "Bỏ thay đổi" }).click();
          await confirmDrop(page);
          await page.waitForFunction((count) => globalThis.document.querySelectorAll(".drafts__row").length === count, left);
        }
      };
      await drop(1, 0);
      // At one place: the other record keeps its photo.
      await edgeTab(page, "Thư viện media").click();
      await library.getByRole("button", { name: /^Thay ở chỗ này: Kinh doanh, Ảnh lớn/ }).click();
      await library.getByText(/^Chọn media thay cho .* ở Kinh doanh$/).waitFor();
      await (await only(next)).click();
      await page.locator("#toast", { hasText: "Đã thay ở 1 bản ghi" }).waitFor();
      assert.equal(await library.locator(".media-detail__uses").getByText("Có nháp").count(), 1);
      await drop(0);
      await save(slide.data);
    },
    "the library is searched by what its photos show, with words or a photo, and by words alone when the model fails": async () => {
      // A photo that is still being processed has no picture in its tile.
      const [{ id: shown, data: { altVi } }, { id: other }] = (await api(page, "media-list?filter=image")).items.filter(({ variant }) => variant?.status !== "pending");
      const asked = [];
      const model = /\/media-search$/;
      const answers = async (reply) => {
        await page.unroute(model);
        await page.route(model, (route) => { asked.push(route.request().postDataJSON()); return route.fulfill(reply); });
      };
      const urls = [];
      page.on("request", (request) => urls.push(decodeURIComponent(request.url())));
      await edgeTab(page, "Thư viện media").click();
      const library = page.getByRole("group", { name: "Thư viện media", exact: true });
      const words = library.getByLabel("Tìm media");
      const tile = (id) => library.locator(`.picker__tile:has(img[src*="id=${id}&"])`);
      const only = async (id) => {
        await library.locator(".library__list > li").nth(1).waitFor({ state: "detached" });
        await tile(id).waitFor();
      };
      await answers({ json: { ids: [other] } });
      let arrive;
      const held = new Promise((done) => { arrive = done; });
      await page.route(/media-list\?.*ids=/, (route) => held.then(() => route.continue()));
      const listed = page.waitForRequest(/media-list\?.*ids=/);
      await words.fill("con meo mun");
      await words.press("Enter");
      await listed;
      const says = library.locator(".library__says");
      await says.getByText("Đang tìm theo nghĩa.").waitFor({ state: "detached" });
      assert.equal(await says.textContent(), "", "nothing is said of a list that is still on its way");
      arrive();
      await only(other);
      await says.getByText("1 media phù hợp.").waitFor();
      await library.getByLabel("Lọc media").selectOption({ label: "Video" }); // the filters hold for what was found
      await tile(other).waitFor({ state: "detached" });
      await library.getByLabel("Lọc media").selectOption({ label: "Tất cả" });
      await tile(other).waitFor();

      await answers({ status: 503, json: { error: "search" } });
      await words.fill(altVi);
      await library.getByText("Tìm theo nghĩa đang lỗi, chỉ có kết quả theo tên, alt, tag.").waitFor();
      await tile(shown).waitFor();

      // A photo in place of the words: dropped on the box it is looked for, not uploaded.
      await answers({ json: { ids: [shown] } });
      await words.evaluate((box, bytes) => {
        const dataTransfer = new globalThis.DataTransfer();
        dataTransfer.items.add(new globalThis.File([new Uint8Array(bytes)], "bep.png", { type: "image/png" }));
        box.dispatchEvent(new globalThis.DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
      }, [...png]);
      const mine = library.getByAltText("Ảnh đang dùng để tìm");
      await mine.waitFor();
      await only(shown);
      assert.equal(await words.inputValue(), "");
      assert.equal(await library.getByRole("region", { name: "Hàng chờ tải lên" }).count(), 0);
      await shot(page, "media-tim-bang-anh");
      await library.getByLabel("Ảnh để tìm").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("x") });
      await library.getByText("Không đọc được ảnh này", { exact: false }).waitFor();
      await library.getByRole("button", { name: "Bỏ ảnh tìm" }).click();
      await mine.waitFor({ state: "detached" });
      await library.locator(".library__list > li").nth(1).waitFor();
      assert.equal(await words.evaluate((input) => input === input.ownerDocument.activeElement), true);

      assert.equal(asked[0].text, "con meo mun");
      assert.ok(asked.some(({ images }) => images?.length === 1));
      assert.ok(!urls.some((url) => url.includes("con meo mun")), "an address is logged");
      await page.unroute(model);
    },
    "a use of a photo opens its record at that photo, in a page that was not there yet": async () => {
      const { cover, blocks } = (await api(page, "get?type=project&id=can-ho-go-soi")).data;
      const at = blocks.findLastIndex(({ images }) => images?.length);
      const { mediaId } = blocks[at].images.findLast((image) => image.mediaId !== cover.mediaId);
      await edgeTab(page, "Thư viện media").click();
      const library = page.getByRole("group", { name: "Thư viện media", exact: true });
      await library.getByLabel("Tìm media").fill(mediaId);
      await library.locator(".library__list > li > button").nth(1).waitFor({ state: "detached" });
      await library.locator(`.picker__tile:has(img[src*="id=${mediaId}&"])`).click();
      await library.locator(".media-detail__uses li", { hasText: "Công trình › Công trình nhà ở › Căn hộ gỗ sồi ấm" }).getByRole("button", { name: new RegExp(`^Khối ${at + 1}:`) }).last().click();
      await nameIs(page, "Căn hộ gỗ sồi ấm");
      await goesTo(["Laptop"], `[data-block-index="${at}"] img`);
      await shot(page, "place-of-use");
      // Back at the record later, the page is where the user left it.
      await viewport(page, "Laptop").locator("body").evaluate(() => globalThis.TTOverlay.scrollTo(0));
      await edgeTab(page, "Nội dung").click();
      await page.locator('.row[data-type="project"]', { hasText: "Căn hộ gỗ sồi ấm" }).dblclick(); // its tab stays
      await openRow("page-copy", "Nhà ở");
      await openRow("project", "Căn hộ gỗ sồi ấm");
      await viewport(page, "Laptop").locator(".tt-selected").waitFor();
      assert.equal(await scrollOf("Laptop"), 0);
    },
  };
  // cms-editor R5: words typed on the page.
  const box = (name) => viewport(page, name).getByRole("textbox", { name: /^Chữ trên trang: / });
  const stay = () => Promise.all(ALL.map((name) => viewport(page, name).locator("body").evaluate(() => { globalThis.stayed = true; })));
  const samePages = async () => assert.deepEqual(await Promise.all(ALL.map((name) => viewport(page, name).locator("body").evaluate(() => globalThis.stayed === true))), [true, true, true], "no page loaded again");
  const reads = (names, place, words) => Promise.all(names.map((name) => page.waitForFunction(([title, css, want]) => {
    const nodes = [...globalThis.document.querySelector(`iframe[title="Xem trước ${title}"]`).contentDocument.querySelectorAll(css)];
    return nodes.map(({ textContent }) => textContent.replace(/\s+/g, " ").trim()).join("|") === want;
  }, [name, place, words])));
  const input = (name) => page.locator(`.panel--props [data-field="${name}"] :is(input, textarea)`);
  const words = async (locator) => (await locator.textContent()).replace(/\s+/g, " ").trim();
  const typeInto = async (name, place) => {
    const node = viewport(page, name).locator(place).first();
    await node.scrollIntoViewIfNeeded();
    await node.click();
    await box(name).waitFor();
  };
  const typeCases = {
    "the menu lies open over its page in every viewport, and its words are typed there; on another page it is there to look at": async () => {
      await openRow("menu");
      const inMenu = (name, css) => viewport(page, name).locator(`#site-menu ${css}`);
      for (const name of ALL) await inMenu(name, '[data-text="groups.0.title"]').waitFor();
      await stay();
      await typeInto("Laptop", '[data-text="groups.1.title"]');
      await fieldInSight("groups.1.title");
      await page.keyboard.press("Control+a");
      await page.keyboard.type("Buôn bán");
      await page.keyboard.press("Escape");
      await reads(ALL, '[data-text="groups.1.title"]', "Buôn bán");
      assert.equal(await input("groups.1.title").inputValue(), "Buôn bán");
      // An entry of a big one: its row opens in Thuộc tính. One that has the name of its page is not typed.
      await typeInto("Tablet", '[data-text="groups.1.items.1.label"]');
      await page.keyboard.type(" mới");
      await page.keyboard.press("Enter");
      await reads(ALL, '[data-text="groups.1.items.1.label"]', await input("groups.1.items.1.label").inputValue());
      assert.match(await input("groups.1.items.1.label").inputValue(), / mới/);
      await samePages();
      await shot(page, "menu-tren-viewport");
      const named = inMenu("Laptop", '[data-place^="groups.2.items"]:not([data-text])').first();
      const place = await named.getAttribute("data-place");
      await named.click();
      await fieldInSight(place);
      assert.equal(await viewport(page, "Laptop").locator(".tt-typing").count(), 0);
      // The other way: an input leads the selected viewport there, also down the long menu of a phone.
      await viewLabel(page, "Điện thoại").click();
      await page.locator('.panel--props [data-field="groups.5"] .media-row__name').first().click();
      await input("groups.5.title").focus();
      await goesTo(["Điện thoại"], '[data-text="groups.5.title"]');
      await shot(page, "menu-tren-dien-thoai");
      // Its entries come and go in Thuộc tính, and the menu stays open.
      const entries = inMenu("Laptop", '[data-place^="groups.5.items"]');
      const before = await entries.count();
      await page.locator('.panel--props [data-field="groups.5"]').getByRole("button", { name: "Gỡ khỏi menu" }).last().click();
      await page.waitForFunction(([main, count]) => [...globalThis.document.querySelectorAll(main)].some(({ contentDocument }) => contentDocument?.querySelectorAll('#site-menu [data-place^="groups.5.items"]').length === count && contentDocument.querySelector("#site-menu").open), [MAIN, before - 1]);
      // A visitor can close it; who edits has it back. Tab does not go to the page that it covers.
      const beneath = () => viewport(page, "Laptop").locator(":is(header, main, footer)[inert], [inert] :is(header, main, footer)").count();
      assert.ok(await beneath() > 0);
      const mode = (name) => page.getByRole("button", { name, exact: true }).first();
      await mode("Chế độ xem").click();
      await viewport(page, "Laptop").locator("[data-menu-close]").first().click();
      await viewport(page, "Laptop").locator("#site-menu:not([open])").waitFor({ state: "attached" });
      assert.equal(await beneath(), 0);
      await mode("Chế độ sửa").click();
      await inMenu("Laptop", ".menu-nav").waitFor();

      await openRow("page-copy", "Trang chủ");
      await viewport(page, "Laptop").locator("[data-menu-open]").first().click();
      const title = inMenu("Laptop", ".menu-group__title").first();
      await title.click();
      assert.equal(await viewport(page, "Laptop").locator(".tt-typing").count(), 0);
      await viewport(page, "Laptop").locator("[data-menu-close]").first().click();
      await inMenu("Laptop", ".menu-nav").waitFor({ state: "hidden" });
    },
    "a press on a text of any viewport types into it; every viewport and Thuộc tính follow, and no page loads again": async () => {
      await openRow("page-copy", "Nhà ở");
      await stay();
      const place = '[data-slot="note-2.body"]';
      const before = await words(viewport(page, "Laptop").locator(place));
      await typeInto("Tablet", place);
      await page.keyboard.press("Control+End");
      await page.keyboard.insertText(" them"); // at once: Chrome ends a step of its undo at a pause between two keys
      assert.equal(await words(box("Tablet")), `${before} them`);
      assert.equal((await input("note-2.body").inputValue()).replace(/\s+/g, " "), `${before} them`);
      assert.equal(`${await box("Tablet").getAttribute("aria-label")} (VI)`, `Chữ trên trang: ${await input("note-2.body").evaluate((node) => node.labels[0].textContent)}`);
      await reads(["Điện thoại", "Laptop"], place, `${before} them`);
      assert.equal(await box("Tablet").count(), 1, "the page that is typed in takes no build meanwhile");
      // An undo there is the one of the text.
      await page.keyboard.press("Control+z");
      await reads(["Điện thoại", "Laptop"], place, before);
      await page.keyboard.press("Control+Shift+z");
      await reads(["Điện thoại", "Laptop"], place, `${before} them`);
      await shot(page, "typing");
      await page.keyboard.press("Escape");
      await box("Tablet").waitFor({ state: "detached" });
      await reads(ALL, place, `${before} them`);
      await samePages();

      // A press outside ends it as well; the button of the bar undoes what was typed before it.
      await typeInto("Laptop", place);
      await page.keyboard.press("Control+End");
      await page.keyboard.insertText(" nua"); // at once too: keys more than 0.8 s apart are two steps of the draft
      await reads(["Tablet"], place, `${before} them nua`);
      await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
      await box("Laptop").waitFor({ state: "detached" });
      await reads(ALL, place, `${before} them`);
      // Opened and left without a key: no draft step.
      await typeInto("Laptop", place);
      await page.keyboard.press("Escape");
      await box("Laptop").waitFor({ state: "detached" });
      await reads(ALL, place, `${before} them`);
      await samePages();
    },
    "the text buttons work in Thuộc tính and on the page, each text has those of its kind (cms-editor R5)": async () => {
      await openRow("page-copy", "Nhà ở");
      const name = "note-2.body";
      const place = `[data-slot="${name}"]`;
      await typeInto("Laptop", place);
      const inBar = page.locator('.canvas-bar [aria-label="Công cụ chữ"]');
      const button = (bar, label) => bar.getByRole("button", { name: label, exact: true });
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText("Gỗ sồi cho phòng khách");
      await page.keyboard.press("Home");
      for (let step = 0; step < "Gỗ sồi".length; step += 1) await page.keyboard.press("Shift+ArrowRight");
      await button(inBar, "Gạch chân").click();
      await button(inBar, "Gạch chân").and(page.locator('[aria-pressed="true"]')).waitFor();
      await page.keyboard.press("Control+b"); // in a text it is not the key of the left edge
      assert.equal(await box("Laptop").textContent(), "**__Gỗ sồi__** cho phòng khách");
      await page.keyboard.press("Control+z");
      assert.equal(await box("Laptop").textContent(), "__Gỗ sồi__ cho phòng khách", "an undo in the text takes a button back");
      await page.keyboard.press("Escape");
      await box("Laptop").waitFor({ state: "detached" });
      await inBar.waitFor({ state: "detached" });

      // The English side in Thuộc tính, with the same button over both.
      const pair = page.locator(".panel--props .text-kind").locator("..");
      await pair.getByText("Đoạn chữ", { exact: true }).waitFor();
      const english = input(`${name}.en`);
      await english.fill("Oak for the living room");
      await english.evaluate((node) => node.setSelectionRange(0, 3));
      await button(pair, "Gạch chân").click();
      assert.equal(await english.inputValue(), "__Oak__ for the living room");
      await viewport(page, "Tablet").locator(`${place} u`, { hasText: "Gỗ sồi" }).waitFor();
      // A link is chosen from the pages of the site.
      await english.evaluate((node) => node.setSelectionRange(node.value.length - 4, node.value.length));
      await button(pair, "Link").click();
      await page.getByRole("dialog", { name: "Link của chữ đang chọn" }).getByLabel("Link tới").selectOption({ label: "Giới thiệu" });
      await page.getByRole("dialog", { name: "Link của chữ đang chọn" }).getByRole("button", { name: "Gắn link" }).click();
      assert.equal(await english.inputValue(), "__Oak__ for the living [room](page:about)");
      await shot(page, "text-tools");
      // A short text takes no list and no link.
      await typeInto("Laptop", '[data-slot="vat-lieu.label"]');
      await button(inBar, "Nghiêng").waitFor();
      assert.deepEqual([await button(inBar, "Link").count(), await button(inBar, "Danh sách chấm").count()], [0, 0]);
    },
    "the name and the description of a project take the text buttons on its page; lists keep the plain name (cms-content R8)": async () => {
      await openRow("project", "Homestay gác lửng");
      const bar = page.locator('.canvas-bar [aria-label="Công cụ chữ"]');
      const press = (label) => bar.getByRole("button", { name: label, exact: true }).click();
      await typeInto("Laptop", "h1");
      await page.keyboard.press("Control+a");
      await press("Nghiêng"); // the site draws a title bold: it has no button for that
      await page.keyboard.press("Escape");
      assert.equal(await input("title").inputValue(), "*Homestay gác lửng*");
      await viewport(page, "Tablet").locator("h1 em", { hasText: "Homestay" }).waitFor();
      await nameIs(page, "Homestay gác lửng");
      // The description opens the page: each of its lines is text, an item or indented.
      const place = '[data-place="description"]';
      await typeInto("Laptop", place);
      assert.equal(await bar.getByRole("button", { name: "Link", exact: true }).count(), 0);
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText("Mở đầu");
      await page.keyboard.press("Enter");
      await page.keyboard.insertText("Một");
      await press("Danh sách chấm");
      await press("Gạch chân");
      await page.keyboard.press("Escape");
      await fieldInSight("description");
      assert.equal(await input("description").inputValue(), "Mở đầu\n• __Một__");
      await viewport(page, "Điện thoại").locator(`${place} u`, { hasText: "Một" }).waitFor();
      await shot(page, "project-lead");
      const english = input("description.en");
      await english.fill("Start\nOne");
      await english.focus();
      await english.evaluate((node) => node.setSelectionRange(node.value.length, node.value.length));
      const pair = page.locator(".panel--props .text-kind");
      await pair.getByRole("button", { name: "Thụt đầu dòng" }).click();
      assert.equal(await english.inputValue(), "Start\n\tOne");
      await page.locator('.panel--props [data-field="description"]', { hasText: "không khớp" }).waitFor();
      await pair.getByRole("button", { name: "Danh sách chấm" }).click();
      assert.equal(await english.inputValue(), "Start\n• One");
      // By key, past VI, which Shift+Tab would go by; the name of the buttons says which text they are for.
      await english.press("Alt+F10");
      await page.keyboard.press("Enter");
      assert.equal(await english.inputValue(), "Start\n• **One**");
      await pair.locator('[role="toolbar"][aria-description*="EN"]').waitFor();
    },
    "a title that the site splits into lines keeps what was typed when its viewport gets another width": async () => {
      await openRow("page-copy", "Nhà ở");
      const place = '[data-motion-lines][data-slot], [data-motion-words][data-slot]';
      const name = await viewport(page, "Tablet").locator(place).first().getAttribute("data-slot");
      await typeInto("Tablet", `[data-slot="${name}"]`);
      await page.keyboard.press("Control+a");
      await page.keyboard.type("Nhà *gỗ* *sồi*");
      await page.keyboard.press("Escape");
      // The other side has one mark fewer: the page shows those of this one, and Chỗ cần sửa tells.
      await reads(ALL, `[data-slot="${name}"]`, "Nhà gỗ sồi");
      const uneven = page.locator(".panel--props").getByText("Dấu định dạng tiếng Việt và tiếng Anh không khớp.");
      await uneven.first().waitFor();
      await viewport(page, "Tablet").locator(`[data-slot="${name}"] em, [data-slot="${name}"] i`).first().waitFor();
      const line = await viewport(page, "Tablet").locator(`[data-slot="${name}"] .motion-line`).first().elementHandle();
      await page.getByRole("button", { name: "Xoay ngang hoặc dọc" }).click();
      await line.waitForElementState("hidden"); // the site has split the title for the new width
      await reads(ALL, `[data-slot="${name}"]`, "Nhà gỗ sồi");
      await input(`${name}.en`).fill("An *oak* *home*");
      await uneven.first().waitFor({ state: "detached" });
    },
    "the paragraphs of a block are one box, the English page takes English, and a mark that is left open stays as typed": async () => {
      await openRow("project", "Căn hộ gỗ sồi ấm");
      const { blocks, title } = (await api(page, "get?type=project&id=can-ho-go-soi")).data;
      const at = blocks.findIndex(({ type }) => type === "paragraph");
      const name = `blocks.${at}.text`;
      const place = `[data-text="${name}"]`;
      await typeInto("Laptop", place);
      await fieldInSight(name);
      await page.keyboard.press("Control+a");
      await page.keyboard.type("Một");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Hai");
      await page.keyboard.press("Escape");
      await reads(ALL, place, "Một|Hai");
      assert.equal(await input(name).inputValue(), "Một\n\nHai");
      await viewport(page, "Laptop").locator(place).nth(1).click();
      assert.equal(await words(box("Laptop")), "Một Hai");
      await page.keyboard.press("Control+End");
      await page.keyboard.type(" *ba");
      await page.keyboard.press("Escape");
      await page.getByText("Xem trước giữ bản cũ").waitFor();
      await reads(["Laptop"], place, "Một Hai *ba|Hai");
      await viewport(page, "Laptop").locator(place).first().click();
      await page.keyboard.press("Control+End");
      await page.keyboard.type("*");
      await page.keyboard.press("Escape");
      await reads(ALL, place, "Một|Hai ba");

      // One line: Enter ends it. The name of the project is on the photo of the hero.
      await page.getByRole("button", { name: "English" }).click();
      await reads(ALL, "h1", title.en);
      await typeInto("Điện thoại", "h1");
      await fieldInSight("title.en");
      await page.keyboard.press("End");
      await page.keyboard.type(" 2");
      await page.keyboard.press("Enter");
      await reads(ALL, "h1", `${title.en} 2`);
      assert.equal(await input("title.en").inputValue(), `${title.en} 2`);
      assert.equal(await input("title").inputValue(), title.vi);
    },
    "the words of a button and of a link are typed, with their spaces, and nothing is opened": async () => {
      await openRow("page-copy", "Trang chủ");
      await stay();
      const place = '[data-slot="hero.link"]';
      await typeInto("Laptop", place);
      await page.keyboard.press("Control+a");
      await page.keyboard.type("Xem thêm nhé");
      assert.equal(await input("hero.link").inputValue(), "Xem thêm nhé");
      await page.keyboard.press("Enter");
      await reads(ALL, place, "Xem thêm nhé");
      await samePages();
    },
  };
  // The page of an Advertising card is drawn by the site's scripts from the catalog. Its second photo has a description of its own.
  const openCard = async () => {
    const name = "Quầy gỗ trưng bày đặc sản dừa";
    await page.getByPlaceholder("Tìm theo tên").fill(name);
    await page.locator('.row[data-type="advertising-card"]', { hasText: name }).first().click();
    await nameIs(page, name);
    await pageReady();
    for (const one of ALL) await viewport(page, one).locator('[data-detail-view][data-masonry-active-media-id="kiosk-posm-07"]').waitFor();
  };
  const showsPhoto = (id, names = ALL) => Promise.all(names.map((one) => viewport(page, one).locator(`[data-detail-view][data-masonry-active-media-id="${id}"]`).waitFor()));
  const cardCases = {
    "the words of a card are typed on its page; the other viewports follow and no page loads again": async () => {
      await openCard();
      await stay();
      const text = '[data-place="description"]';
      const before = await words(viewport(page, "Laptop").locator(text));
      await typeInto("Laptop", text);
      await page.keyboard.press("Control+End");
      await page.keyboard.type(" them");
      await reads(["Điện thoại", "Tablet"], text, `${before} them`);
      await shot(page, "typing-card");
      await page.keyboard.press("Escape");
      await reads(ALL, text, `${before} them`);
      assert.ok((await input("description").inputValue()).endsWith(" them"));
      const both = input("description");
      await both.focus();
      await both.evaluate((node) => node.setSelectionRange(node.value.length - 4, node.value.length));
      await page.locator(".panel--props .text-kind").getByRole("button", { name: "Nghiêng" }).click();
      for (const name of ALL) await viewport(page, name).locator(`${text} em`, { hasText: "them" }).waitFor();
      await typeInto("Laptop", '[data-place="title"]');
      assert.equal(await words(box("Laptop")), "Quầy gỗ trưng bày đặc sản dừa");
      await page.keyboard.press("Control+a");
      await page.keyboard.type("Quay moi");
      await page.keyboard.press("Enter");
      await reads(ALL, '[data-place="title"]', "Bấm nút để chép và dán vào Zalo: Quay moi, ảnh 1/2.");
      assert.equal(await input("title").inputValue(), "Quay moi");
      // The first photo again after the other one: its scripts have the new words too.
      const laptop = viewport(page, "Laptop");
      await laptop.locator('[data-detail-media-select="kiosk-posm-19"]').click();
      await laptop.locator('[data-masonry-active-media-id="kiosk-posm-19"]').waitFor();
      await laptop.locator(text).click();
      await fieldInSight("description");
      assert.equal(await box("Laptop").count(), 0, "these are the words of the photo, not of the card");
      await laptop.locator('[data-detail-media-select="kiosk-posm-07"]').click();
      await reads(["Laptop"], text, `${before} them`);
      await samePages();
    },
    "a photo of a card is cut, replaced and taken out on its page, and a photo in Asset shows it on the page": async () => {
      await openCard();
      const laptop = viewport(page, "Laptop");
      const photos = assetsOf(page, "Ảnh của card");
      const shown = (nth) => page.locator(`.panel--props [data-field="mediaItems.${nth}"]`);
      await laptop.locator("[data-detail-image]").click();
      await page.locator(".crop__frame").waitFor();
      await fieldInSight("mediaItems.0");
      await page.locator(".crop__frame").focus();
      for (let step = 0; step < 5; step += 1) await page.keyboard.press("+");
      await page.keyboard.press("Enter");
      await laptop.locator('[data-detail-image][src*="#crop="]').waitFor();
      await photos.nth(1).click();
      await showsPhoto("kiosk-posm-19", ["Laptop"]);
      await shot(page, "card-photo-2");
      await laptop.locator("[data-detail-image]").click();
      await fieldInSight("mediaItems.1");
      await page.getByRole("toolbar", { name: "Khung xem trước" }).getByRole("button", { name: "Đổi media" }).click();
      const tile = page.locator(".panel--props .picker__tile:enabled").first();
      const name = await tile.getAttribute("title");
      await tile.click();
      await page.locator(".picker").waitFor({ state: "detached" });
      assert.equal(await photos.count(), 2);
      assert.ok((await photos.nth(1).getAttribute("aria-label")).includes(name.replace(/^Video: /, "")));
      await shown(1).locator("button:focus").waitFor();
      // The pages load again and go to the photo that is selected.
      const ids = await laptop.locator('[data-media-ids]:not([data-media-ids$=" kiosk-posm-19"])').getAttribute("data-media-ids");
      await showsPhoto(ids.split(" ").at(-1));
      await laptop.locator("[data-detail-image]").click();
      await fieldInSight("mediaItems.1");
      await page.getByRole("toolbar", { name: "Khung xem trước" }).getByRole("button", { name: "Gỡ khỏi khung" }).click();
      await photos.nth(1).waitFor({ state: "detached" });
      assert.notEqual(await photos.first().getAttribute("aria-label"), name);
    },
  };
  for (const [name, run] of Object.entries({ ...placeCases, ...typeCases, ...cardCases })) {
    await runCase(name, run);
  }
  for (const [name, run] of Object.entries(cropCases)) {
    await runCase(name, run);
  }
  for (const [name, run] of Object.entries(canvasCases)) {
    await runCase(name, run);
  }

  // (b) Staff: the settings panel opens without its accounts part (cms-account R4).
  page = await open({ routes: { whoami: (route) => route.fulfill({ json: { email: "staff@example.com", role: "staff", stagingOrigin: null, active: FREE, prefs: LEFT_OPEN, firstUse: true } }) } });
  await page.locator(".tree .row").first().waitFor();
  assert.deepEqual((await edgesOf(page)).flatMap((line) => line.split(": ")[1].split(",")), [LEFT, "Asset", RIGHT].flatMap((names) => names.split(",")));
  // Nor the filters of Nhật ký: staff have only their own rows (cms-editor-ops R5).
  await edgeTab(page, "Nhật ký").click();
  await page.locator(".log > li").first().waitFor();
  assert.equal(await page.locator(".panel--log select").count(), 0);
  await page.locator(".dock-settings:visible").click();
  await page.locator(".panel--settings").getByText("staff@example.com").waitFor();
  await page.locator(".panel--settings").getByText("Nhân viên", { exact: true }).waitFor();
  await settled(page);
  assert.equal(await page.locator(".panel--settings :is(.acc-add, .acc-row)").count(), 0);
  // They see the screen profiles and change none (cms-viewports R8).
  assert.equal(await page.locator(".profiles tbody tr").count(), 4);
  assert.equal(await page.locator('.profiles :is(tbody button, [type="submit"], [type="checkbox"]:enabled)').count(), 0);
  await page.context().close();

  // (E12 carry-over) A group loads its next page when the end of the list scrolls into view.
  const first = async (route) => {
    const url = new URL(route.request().url());
    const more = Boolean(url.searchParams.get("cursor"));
    url.searchParams.delete("cursor");
    const real = await (await route.fetch({ url: url.href })).json();
    if (url.searchParams.get("type") !== "news") return route.fulfill({ json: real });
    const items = Array.from({ length: more ? 5 : 100 }, (_, index) => ({ ...real.items[index % real.items.length], id: `${real.items[index % real.items.length].id}-${more ? "b" : "a"}${index}` }));
    return route.fulfill({ json: { items, next: more ? null : "2026-01-01T00:00:00.000Z|zzz" } });
  };
  page = await open({ routes: { list: first } });
  const newsRows = page.locator('.row[data-type="news"]');
  await newsRows.first().waitFor();
  assert.equal(await newsRows.count(), 100);
  // Another group's list can answer later and redraw the panel, which replaces the sentinel: scroll whichever one is current.
  await page.waitForFunction(() => {
    globalThis.document.querySelector(".rows__more")?.scrollIntoView({ block: "center" });
    return globalThis.document.querySelectorAll('.row[data-type="news"]').length === 105;
  }, null, { polling: 200 });
  await page.context().close();

  // A locked account (403) and an expired Access session (HTML instead of JSON) see one sentence and no panel.
  page = await open({ routes: { whoami: (route) => route.fulfill({ status: 403, json: { error: "Forbidden" } }) } });
  await page.getByText("Tài khoản của bạn chưa được mở trong CMS.").waitFor();
  assert.equal(await page.locator(".dock").isVisible(), false);
  await page.context().close();
  page = await open({ routes: { list: (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html>login</html>" }) } });
  await page.getByText("Phiên đăng nhập hết hạn. Tải lại trang.").waitFor();
  await page.context().close();

  // (e) Only a PC opens the editor: a touch-first device (phone or tablet, any orientation, keyboard or not) or a window under
  // 600px gets the note; a low-resolution PC screen stays allowed.
  const note = "CMS chỉ dùng trên máy tính. Hãy mở lại bằng PC.";
  for (const [label, size, blocked] of [
    ["phone portrait", { width: 390, height: 844, touch: true }, true],
    ["phone landscape", { width: 844, height: 390, touch: true }, true],
    ["tablet portrait", { width: 768, height: 1024, touch: true, mobile: false }, true],
    ["tablet landscape", { width: 1366, height: 1024, touch: true, mobile: false }, true],
    ["PC window 599px", { width: 599, height: 900, screen: { width: 1920, height: 1080 } }, true],
    ["PC window 600px", { width: 600, height: 900, screen: { width: 1920, height: 1080 } }, false],
    ["low-resolution PC screen", { width: 1024, height: 500, screen: { width: 1024, height: 576 } }, false],
    ["PC window 768px", { width: 768, height: 900, screen: { width: 1920, height: 1080 } }, false],
  ]) {
    // Answered here: a page may close before the Worker has answered.
    page = await open({ ...size, routes: { whoami: (route) => route.fulfill({ json: { email: "admin@localhost", role: "owner", stagingOrigin: null, active: FREE, prefs: null, firstUse: true } }) } });
    assert.equal(await page.getByText(note).isVisible(), blocked, label);
    assert.equal(await page.locator(".dock").isVisible(), !blocked, label);
    await shot(page, `${blocked ? "chan" : "pc"}-${label.replace(/\W+/g, "-")}`);
    await page.context().close();
  }

  // (f) R10 theme pill: system follows the OS, a choice survives a reload and re-colours the dock, the preview stays the public site.
  page = await open({ colorScheme: "dark" });
  await page.locator('.row[data-type="project"]').first().waitFor();
  const scheme = () => page.evaluate(() => ({
    pref: globalThis.document.documentElement.dataset.theme,
    pressed: [...globalThis.document.querySelectorAll(".topbar [type=radio]")].filter((b) => b.checked).map((b) => b.value),
    themes: [...new Set([...globalThis.document.querySelectorAll("[class*=dockview-theme]")].map((n) => n.className.match(/dockview-theme-\w+/)[0]))],
    dock: globalThis.getComputedStyle(globalThis.document.querySelector(".dock .dv-groupview")).backgroundColor,
    bg: getComputedStyle(document.body).backgroundColor,
  }));
  assert.deepEqual(await page.locator(".topbar [type=radio]").evaluateAll((all) => all.map((b) => [b.value, b.ariaLabel, b.parentElement.textContent.trim()])),
    [["light", "Giao diện sáng", ""], ["dark", "Giao diện tối", ""], ["system", "Theo hệ thống", ""]]);
  let now = await scheme();
  // One theme class for both schemes (cms-ui-system R9): the dock's own colours follow the tokens.
  assert.deepEqual([now.pref, now.pressed, now.themes], ["system", ["system"], ["dockview-theme-tt"]]);
  const [darkDock, darkPage] = [now.dock, now.bg];
  await shot(page, "theme-1-he-thong-toi");
  await page.click('.topbar [value="light"]');
  now = await scheme();
  assert.deepEqual([now.pref, now.pressed, now.themes], ["light", ["light"], ["dockview-theme-tt"]]);
  assert.notEqual(now.dock, darkDock);
  assert.notEqual(now.bg, darkPage);
  await shot(page, "theme-2-sang");
  await page.reload();
  await page.locator('.row[data-type="project"]').first().waitFor();
  now = await scheme();
  assert.deepEqual([now.pref, now.pressed, now.themes], ["light", ["light"], ["dockview-theme-tt"]]);
  assert.notEqual(now.dock, darkDock);
  await page.click('.topbar [value="dark"]');
  now = await scheme();
  assert.deepEqual([now.pref, now.dock, now.bg], ["dark", darkDock, darkPage]);
  await shot(page, "theme-3-toi");
  await page.click('.topbar [value="system"]');
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction((dark) => globalThis.getComputedStyle(globalThis.document.querySelector(".dock .dv-groupview")).backgroundColor !== dark, darkDock);
  assert.equal((await scheme()).pref, "system");
  assert.equal(await page.evaluate(() => localStorage.getItem("tt-cms-theme")), "system");
  // By keyboard the group is one Tab stop, the last of the top bar; the arrows choose, round and round.
  const at = (name) => page.getByRole("radio", { name }).evaluate((node) => node === globalThis.document.activeElement);
  await page.locator('.row[data-type="news"]').first().click();
  await (await titleOf(page)).fill("Có thứ để hoàn tác"); // Lưu is a stop only while there is something to save
  const releaseButton = page.locator(".topbar").getByRole("button", { name: "Phát hành" }); // a stop also while it says why it cannot be pressed
  await page.locator("#save").focus();
  await page.keyboard.press("Tab");
  assert.equal(await releaseButton.evaluate((node) => node === globalThis.document.activeElement), true, "Phát hành comes after Lưu");
  await page.keyboard.press("Tab");
  assert.equal(await at("Theo hệ thống"), true, "Tab goes to the chosen theme");
  await page.keyboard.press("ArrowRight");
  assert.deepEqual([await at("Giao diện sáng"), (await scheme()).pref], [true, "light"]);
  await page.keyboard.press("ArrowRight");
  assert.deepEqual([await at("Giao diện tối"), (await scheme()).pref, (await scheme()).pressed], [true, "dark", ["dark"]]);
  await page.keyboard.press("Shift+Tab");
  assert.equal(await releaseButton.evaluate((node) => node === globalThis.document.activeElement), true, "Shift+Tab leaves the group");
  await page.context().close();

  // (g) The React frame (R1, R8). One News post open; `loads` counts the preview iframe loads, which may not rise.
  page = await open();
  await nameIs(page, "Trang chủ");
  await page.waitForFunction((main) => globalThis.document.querySelector(main)?.contentWindow?.TTOverlay, MAIN); // the homepage is through
  let loads = 0;
  page.on("request", (request) => { if (request.url().includes("/admin/preview.html")) loads += 1; });
  const preview = page.frameLocator(MAIN);
  const overlay = () => page.waitForFunction((main) => globalThis.document.querySelector(main)?.contentWindow?.TTOverlay, MAIN);
  const news = page.locator('.row[data-type="news"]').nth(2);
  await news.click();
  await preview.locator("[data-block-index]").first().waitFor();
  await overlay();
  assert.equal(loads, 3, `opening a record loads each of the three viewports once, not ${loads} pages`);
  const title = await titleOf(page);
  await title.focus();
  loads = 0;
  await title.evaluate((input) => {
    for (const letter of "0123456789") {
      input.value += letter;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await preview.locator("h1", { hasText: "0123456789" }).waitFor();
  assert.equal(loads, 0, `typing writes into the open pages (cms-viewports R2), not ${loads} loads`);
  loads = 0;
  await page.locator(".canvas-bar .seg", { hasText: "English" }).click();
  for (const name of ["Điện thoại", "Tablet", "Laptop"]) await viewport(page, name).locator("html[lang=en]").waitFor();
  await page.locator(".canvas-bar .seg", { hasText: "Tiếng Việt" }).click();
  await preview.locator("h1", { hasText: "0123456789" }).waitFor();
  assert.equal(loads, 6, `VI/EN loads each viewport once per switch, not ${loads} pages for two`);

  // No layout change loads the preview or builds a panel again, and typed text stays (cms-layout R5, R11).
  await page.evaluate(() => { globalThis.__panels = [...globalThis.document.querySelectorAll(".panel")]; });
  loads = 0;
  await overlay(); // it puts the scroll back once, when it is ready
  await title.evaluate((input) => input.setSelectionRange(2, 5));
  await preview.locator("body").evaluate(() => globalThis.scrollTo({ top: 300, behavior: "instant" }));
  const scroll = await preview.locator("body").evaluate(() => globalThis.scrollY);
  assert.ok(scroll > 0);
  await page.keyboard.press("Control+b");
  await settled(page);
  assert.ok((await layoutOf(page)).includes(`left[dải]: ${LEFT}`));
  await drag(page, edgeTab(page, "Chưa lưu"), { x: 26, y: 300 });
  assert.ok((await layoutOf(page)).includes("left[dải]: Nội dung,Thư viện media,Tình trạng site,Nhật ký,Thùng rác,Chưa lưu"));
  await title.focus();
  await title.evaluate((input) => {
    for (let step = 0; step < 2; step += 1) input.dispatchEvent(new globalThis.KeyboardEvent("keydown", { key: "z", code: "KeyZ", ctrlKey: true, altKey: true, bubbles: true, cancelable: true }));
  });
  await settled(page);
  assert.deepEqual(await edgesOf(page), DEFAULT_EDGES);
  assert.equal(await title.evaluate((input) => input === globalThis.document.activeElement && input.value.includes("0123456789") && input.selectionStart === 2 && input.selectionEnd === 5), true, "undo keeps the text, the focus and the selection");
  await page.keyboard.press("Control+Alt+y");
  await page.keyboard.press("Control+Alt+z");
  await settled(page);
  assert.equal(await preview.locator("body").evaluate(() => globalThis.scrollY), scroll, "undo keeps the preview's place");
  assert.equal(loads, 0, `layout changes load the preview ${loads} times`);
  assert.ok(await page.evaluate(() => globalThis.__panels.length >= 3 && globalThis.__panels.every((node) => node.isConnected && globalThis.document.querySelector(`.${node.classList[1]}`) === node)), "the panels are the same elements after a layout undo");
  // A closed record tab stays closed until the author picks a row; that shows it with one load (R2, R13).
  await tabOf(page, "record:open").focus();
  await page.keyboard.press("Delete");
  await page.locator(".dock-watermark").waitFor();
  await news.click();
  await preview.locator("h1", { hasText: "0123456789" }).waitFor();
  await overlay();
  assert.equal(await page.locator("#undo").isDisabled(), true, "a record that opens again has its draft, not its undo steps");
  assert.equal(loads, 3, `showing the record again loads each viewport once, not ${loads} pages for three`);

  // Lưu waits while a save is out, also when the author keeps typing.
  await titleOf(page);
  let answer;
  await page.route("**/api/admin/save", (route) => { answer = () => route.fulfill({ status: 503, json: {} }); });
  await page.click("#save");
  await page.locator("#save[aria-disabled]").waitFor();
  await title.fill("Gõ khi đang lưu");
  assert.equal(await page.locator("#save").isDisabled(), true, "Lưu stays disabled until the save is back");
  answer();
  await page.locator("#toast", { hasText: "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau." }).waitFor();
  await page.locator("#save:enabled:not([aria-disabled])").waitFor();
  await page.unroute("**/api/admin/save");

  // A save that succeeds while the author types leaves the field, its caret and the new letters alone.
  await page.route("**/api/admin/save", (route) => { answer = () => route.continue(); });
  await title.focus();
  await page.keyboard.press("Control+s");
  await page.locator("#save[aria-disabled]").waitFor();
  await title.evaluate((input) => { globalThis.__title = input; input.setSelectionRange(2, 2); });
  await page.keyboard.type("XY");
  answer();
  await page.locator("#toast", { hasText: /^Đã lưu/ }).waitFor();
  await page.locator("#save:enabled:not([aria-disabled])").waitFor();
  await page.keyboard.type("Z");
  assert.deepEqual(await title.evaluate((input) => [input === globalThis.__title, input.value, input.selectionStart]), [true, "GõXYZ khi đang lưu", 5]);
  await page.unroute("**/api/admin/save");
  await title.fill("Gõ khi đang lưu");

  // Ctrl+S is the Lưu button, from a field and from inside the preview; while a save is out or a dialog is open it sends nothing.
  await preview.locator("h1", { hasText: "Gõ khi đang lưu" }).waitFor();
  await overlay();
  let sent = 0;
  let release;
  let held;
  await page.route("**/api/admin/save", async (route) => {
    sent += 1;
    await held;
    return route.fulfill({ status: 503, json: {} });
  });
  // The page came back where it was, with its title under the header.
  await page.waitForFunction((main) => !globalThis.document.querySelector(main).contentDocument.documentElement.classList.contains("route-enter"), MAIN);
  await preview.locator("body").evaluate(() => globalThis.TruongThinhMotion.setLogicalScroll(0));
  for (const place of [title, preview.locator("h1").first()]) {
    held = new Promise((resolve) => { release = resolve; });
    await place.click();
    await page.keyboard.press("Control+s");
    await page.locator("#save[aria-disabled]").waitFor();
    await page.keyboard.press("Control+s");
    release();
    await page.locator("#save:enabled:not([aria-disabled])").waitFor();
  }
  assert.equal(sent, 2, "one save for each place");
  await page.locator('.row[data-key="news"] .ui-btn').click();
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Control+s");
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  assert.equal(sent, 2, "no save behind a dialog");
  await page.unroute("**/api/admin/save");

  // Someone else saved first: Esc puts the dialog away and keeps the draft, the next edit asks again, and a second conflict asks
  // once more without an empty toast.
  const theirs = { version: 99, data: {}, updatedBy: "khac@example.com", updatedAt: "2026-12-25T01:00:00.000Z" };
  await page.route("**/api/admin/save", (route) => route.fulfill({ status: 409, json: { error: "version", current: theirs } }));
  const asked = page.locator("dialog.conflict[open]");
  await page.click("#save");
  await asked.waitFor();
  await page.keyboard.press("Escape");
  await page.locator("dialog.conflict").waitFor({ state: "detached" }); // it closes first and leaves the page a moment later
  assert.equal(await title.inputValue(), "Gõ khi đang lưu");
  await title.fill("Gõ sau khi đóng");
  await asked.waitFor();
  await page.locator("#toast").waitFor({ state: "hidden" });
  await asked.locator("button", { hasText: "Giữ bản của tôi" }).click();
  await asked.locator("button", { hasText: "Lấy bản mới" }).waitFor();
  assert.equal(await page.locator("#toast").isVisible(), false, "a second conflict shows no toast");
  // The real server: version 99 is not its own, so it asks once more, then takes the text.
  await page.unroute("**/api/admin/save");
  await asked.locator("p", { hasText: "khac@example.com" }).waitFor();
  await asked.locator("button", { hasText: "Giữ bản của tôi" }).click();
  await asked.locator("p").filter({ hasNotText: "khac@example.com" }).waitFor();
  await asked.locator("button", { hasText: "Giữ bản của tôi" }).click();
  await page.locator("#save:disabled").waitFor();
  await unsaved(page).waitFor({ state: "detached" });
  await title.fill("Gõ sau khi lưu");

  // Esc and a click outside close the menu of a tab.
  for (const close of [() => page.keyboard.press("Escape"), () => page.locator(".topbar__brand").click()]) {
    await tabOf(page, "record:open").click({ button: "right" });
    await page.locator(".ui-menu:popover-open").waitFor();
    await close();
    await page.locator(".ui-menu").waitFor({ state: "detached" });
  }

  // One place at a time (cms-account R3): a second tab asks, "Không" leaves this one alone, "Dùng ở đây" moves the CMS there with its
  // draft. This tab waits instead of signing the browser out; back here it has the text of the other one, not its history.
  const second = await page.context().newPage();
  await second.goto(`${baseUrl}/`);
  await second.getByText("CMS đang mở ở nơi khác. Dùng ở đây?").waitFor();
  assert.equal(await second.locator(".dock").isVisible(), false);
  await second.getByRole("button", { name: "Không" }).click();
  await second.getByText("CMS đang mở ở nơi khác", { exact: true }).waitFor();
  assert.equal(await page.locator(".dock").isVisible(), true);
  await second.getByRole("button", { name: "Dùng ở đây" }).click();
  await unsaved(second).waitFor();
  await page.getByText("CMS đang mở ở nơi khác", { exact: true }).waitFor();
  assert.equal(await page.locator(".dock").isVisible(), false);
  await (await titleOf(second)).fill("Sửa ở tab kia");
  // The waiting page already hears of the new name, so its text does not tell that the page has started again.
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Dùng ở đây" }).click()]);
  await nameIs(page, "Sửa ở tab kia");
  await page.bringToFront(); // a page behind another one stays veiled
  await titleOf(page);
  assert.equal(await title.inputValue(), "Sửa ở tab kia");
  assert.equal(await page.locator("#undo").isDisabled(), true);
  await second.close();

  // One floating thing at a time: a dialog closes an open row menu; Esc closes what is left.
  const rowMenu = page.getByRole("menuitem", { name: "Mở trên staging" });
  const floating = () => page.evaluate((all) => all.filter((selector) => globalThis.document.querySelector(selector)), ["dialog[open]", ".ui-menu:popover-open"]);
  await news.focus();
  await page.keyboard.press("Shift+F10");
  await rowMenu.waitFor();
  await page.locator('.row[data-key="news"] .ui-btn').dispatchEvent("click");
  await page.locator("dialog[open]").waitFor();
  assert.deepEqual(await floating(), ["dialog[open]"]);
  await page.keyboard.press("Escape");
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await news.focus();
  await page.keyboard.press("Shift+F10");
  await rowMenu.waitFor();
  await page.keyboard.press("Escape");
  await rowMenu.waitFor({ state: "detached" });
  assert.deepEqual(await floating(), []);
  assert.equal(await news.evaluate((node) => node === globalThis.document.activeElement), true, "Esc gives the focus back to the row");

  // A key that belongs to the input method runs nothing; the same key afterwards does.
  await title.fill("Một thay đổi");
  const undoKey = (isComposing) => page.evaluate((composing) => globalThis.document.body.dispatchEvent(
    new globalThis.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true, isComposing: composing })), isComposing);
  await undoKey(true);
  assert.equal(await page.textContent(NAME), "Một thay đổi");
  await undoKey(false);
  assert.equal(await page.textContent(NAME), "Sửa ở tab kia");

  // A full browser storage says so and keeps the text on the page.
  await page.evaluate(() => {
    const write = globalThis.Storage.prototype.setItem;
    globalThis.Storage.prototype.setItem = function setItem(key, value) {
      if (key.startsWith("tt-cms-draft:")) throw new DOMException("full", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  await title.fill("Bộ nhớ đầy");
  await page.locator("#toast", { hasText: "Bộ nhớ trình duyệt đầy, nháp chưa ghi được. Lưu sớm." }).waitFor();
  assert.equal(await page.textContent(NAME), "Bộ nhớ đầy");
  await page.context().close();

  // (i) cms-account R1, R3, R5. Another machine takes the place: this one says so, then signs out by itself and keeps its drafts.
  const LOGOUT = `${baseUrl}/cdn-cgi/access/logout?returnTo=${encodeURIComponent(baseUrl)}`;
  const signIn = async (options) => {
    page = await open(options);
    await page.route("**/cdn-cgi/access/logout*", (route) => route.fulfill({ contentType: "text/html", body: "<title>Access</title>" }));
    await nameIs(page, "Trang chủ");
  };
  const keysLeft = () => page.evaluate(() => Object.keys({ ...globalThis.localStorage, ...globalThis.sessionStorage }).filter((key) => key.startsWith("tt-cms-")));
  const noDraftUp = () => page.route("**/api/admin/draft-put*", (route) => route.abort());
  const change = async (index = 3, text = "Nháp ở máy này") => {
    const row = page.locator('.row[data-type="news"]').nth(index);
    await row.click();
    await page.locator('.row[aria-current="true"]').and(row).waitFor();
    await (await titleOf(page)).fill(text);
    await unsaved(page).waitFor();
  };
  await signIn();
  await change();
  const previous = page;
  await signIn();
  await previous.evaluate(() => globalThis.dispatchEvent(new globalThis.Event("focus")));
  await previous.getByText("CMS đã mở ở nơi khác, máy này đăng xuất").waitFor();
  await previous.waitForURL(LOGOUT);
  assert.ok((await previous.evaluate(() => Object.keys(globalThis.localStorage))).every((key) => key.startsWith("tt-cms-draft:")));
  await previous.context().close();
  // Đăng xuất asks while a draft would go with it; then nothing of the CMS stays in the browser.
  await noDraftUp();
  await change();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.getByText("Còn 1 nháp chưa lên server. Đăng xuất bây giờ sẽ mất phần đó.").waitFor();
  await page.getByRole("button", { name: "Ở lại" }).click();
  await page.locator("dialog").waitFor({ state: "detached" });
  assert.ok((await keysLeft()).some((key) => key.startsWith("tt-cms-draft:")));
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.getByRole("button", { name: "Vẫn đăng xuất" }).click();
  await page.waitForURL(LOGOUT);
  assert.deepEqual(await keysLeft(), []);
  await page.context().close();
  // Without a draft it does not ask.
  await signIn();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.waitForURL(LOGOUT);
  await page.context().close();
  // A draft that waits goes up first, so there is nothing to ask; the next browser of the account goes on from it.
  await signIn();
  await change();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.waitForURL(LOGOUT);
  assert.deepEqual(await keysLeft(), []);
  await page.context().close();
  await signIn({ keepDrafts: true });
  await page.locator('.row[data-type="news"]').nth(3).getByText("Chưa lưu").waitFor();
  await edgeTab(page, "Chưa lưu").click();
  await page.locator(".panel--drafts").getByText("Nháp đã lên server").waitFor();
  await page.locator(".drafts__row").getByRole("button", { name: "Mở" }).click();
  await nameIs(page, "Nháp ở máy này");
  await unsaved(page, "Nháp đã lên server, Chưa lưu 1 thay đổi").waitFor();
  assert.equal(await page.locator("#save").isEnabled(), true);

  // Two drafts of one record: the server's stays until the person chooses, and that is asked while they type.
  await edgeTab(page, "Nội dung").click();
  const { id: both } = (await api(page, "draft-list"))[0];
  const { version, draft } = await api(page, `get?type=news&id=${both}`);
  const elsewhere = { ...structuredClone(draft.body), put: "another-machine", changes: 7 };
  elsewhere.data.title.vi = "Nháp ở máy khác";
  await api(page, `draft-put?type=news&id=${both}&rev=${draft.rev}&baseVersion=${version}&changes=7`, elsewhere);
  const titleHere = await titleOf(page);
  await titleHere.fill("Nháp ở máy này, thêm");
  const two = page.getByRole("dialog", { name: "Bài này có hai bản nháp" });
  await two.getByText(/7 thay đổi/).waitFor();
  await shot(page, "12-hai-ban-nhap");
  assert.equal((await api(page, `get?type=news&id=${both}`)).draft.body.data.title.vi, "Nháp ở máy khác");
  await two.getByRole("button", { name: "Lấy bản trên server" }).click();
  await nameIs(page, "Nháp ở máy khác");
  await titleOf(page);
  assert.equal(await titleHere.inputValue(), "Nháp ở máy khác");

  // "Bỏ thay đổi" gives the focus to the row that comes next, then to the panel (it was lost with the button).
  await change(4, "Bài nháp thứ hai");
  await edgeTab(page, "Chưa lưu").click();
  const dropFirst = page.locator(".drafts__row").first().getByRole("button", { name: "Bỏ thay đổi" });
  const focused = () => page.evaluate(() => globalThis.document.activeElement.textContent);
  await shot(page, "13-panel-nhap");
  await dropFirst.press("Enter");
  await confirmDrop(page);
  await page.locator(".drafts__row").nth(1).waitFor({ state: "detached" });
  assert.equal(await focused(), "Mở");
  const gone = page.waitForResponse((response) => response.url().includes("draft-delete"));
  await dropFirst.press("Enter");
  await confirmDrop(page);
  await page.getByText("Không có gì chưa lưu").waitFor();
  await gone;
  assert.match(await focused(), /^Không có gì chưa lưu/);
  await page.context().close();
  assert.deepEqual(await (await fetch(`${baseUrl}/api/admin/draft-list`)).json(), []);

  // Text typed while the last layout is on its way up counts as a draft too.
  await signIn();
  await noDraftUp();
  let received;
  await page.route("**/api/admin/prefs-set", (route) => { received = () => route.fulfill({ json: {} }); });
  await drag(page, edgeTab(page, "Nội dung"), { x: 26, y: 300 });
  await settled(page);
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await change();
  while (!received) await settled(page);
  await received();
  await page.getByText("Còn 1 nháp chưa lên server.").waitFor();
  await page.context().close();
  // R2: "Đăng xuất khỏi mọi máy" asks, ends every session of the account, then signs this browser out; a draft that is only here stays.
  await signIn();
  await noDraftUp();
  await change();
  let ended;
  await page.route("**/api/admin/account-signout", (route) => {
    ended = route.request().postDataJSON();
    return route.fulfill({ json: { accessSynced: true } });
  });
  await page.locator(".dock-settings:visible").click();
  await page.getByRole("button", { name: "Đăng xuất khỏi mọi máy" }).click();
  await page.getByRole("alertdialog").getByText(/Mọi máy, kể cả máy này, phải đăng nhập lại\..* 1 nháp chưa lên server vẫn ở máy này/).waitFor();
  assert.equal(ended, undefined);
  await page.getByRole("alertdialog").getByRole("button", { name: "Đăng xuất khỏi mọi máy" }).click();
  await page.waitForURL(LOGOUT);
  assert.deepEqual(ended, { email: "admin@localhost" });
  const stayed = await keysLeft();
  assert.ok(stayed.length === 1 && stayed[0].startsWith(DRAFTS), stayed.join());
  await page.context().close();

  // (h) The top bar stands still (cms-ui-system R11, cms-presence R3): a long name, the unsaved mark, a running save and a sentence in
  // the slot for "someone else is editing" move nothing. A narrow bar shows its buttons as icons that keep their names.
  page = await open();
  await projectsHere(page);
  await page.locator('.row[data-type="news"]').nth(2).click();
  await page.locator(NAME).filter({ hasNotText: /Trang chủ|Đang tải/ }).waitFor();
  const name = await page.textContent(NAME);
  const bar = () => page.evaluate(() => {
    const all = globalThis.document.querySelector(".topbar");
    return { fits: all.scrollWidth <= all.clientWidth, parts: ["#undo", "#drop", "#save", "#presence", ".topbar [role=radiogroup]"].map((part) => {
      const { left, right } = globalThis.document.querySelector(part).getBoundingClientRect();
      return [part, left, right];
    }) };
  });
  await page.route("**/api/admin/save", () => {}); // a save that stays out
  const label = (button) => page.locator(`${button} .ui-btn__label`).isVisible();
  for (const [width, words] of [[1440, true], [1024, false]]) {
    await page.setViewportSize({ width, height: 768 });
    const still = await bar();
    assert.equal(still.fits, true, `${width}px`);
    assert.deepEqual([await label("#undo"), await label("#drop"), await label("#save")], [words, words, words], `${width}px`);
    await (await titleOf(page)).fill("Một tên bài rất dài để thử thanh trên ".repeat(8));
    await page.evaluate(() => { globalThis.document.querySelector("#presence").textContent = "Bài này đã có bản lưu mới hơn. Đóng tab rồi mở lại. ".repeat(4); });
    assert.deepEqual(await bar(), still, `${width}px, everything at once`);
    assert.equal(await unsaved(page).isVisible(), true);
    await page.keyboard.press("Control+s");
    await page.locator("#save[aria-disabled]").waitFor();
    assert.deepEqual(await bar(), still, `${width}px, saving`);
    if (words) {
      // A theme button is no text field: Ctrl+Z on it still undoes the content.
      await page.getByRole("radio", { name: "Theo hệ thống" }).focus();
      await page.keyboard.press("Control+z");
      assert.equal(await page.textContent(NAME), name);
      await page.reload();
      await nameIs(page, name);
    }
  }
  assert.equal(await page.getByRole("button", { name: "Lưu", exact: true }).count(), 1);
  await page.locator("#save").hover();
  await page.locator("[role=tooltip]", { hasText: "LưuCtrl+S" }).waitFor();
  await page.context().close();

  // Thuộc tính of an Advertising card (cms-editor-media R6): a new card is filled in from the library, and an alt saved in the panel reaches
  // the card on the server.
  page = await open();
  const props = page.locator(".panel--props");
  const assets = page.locator(".panel--asset");
  const part = (name) => props.locator(`[data-field="${name}"]`);
  const add = async (name, label) => {
    await part(name).locator("select").selectOption({ label });
    await part(name).getByRole("button", { name: "Thêm", exact: true }).click();
  };
  const read = (id) => api(page, `get?type=advertising-card&id=${id}`);
  await projectsHere(page);
  for (const key of ["cards", "cards:signage/light-boxes"]) await branch(page, key).click();
  await branch(page, "cards:signage/light-boxes").locator(".ui-btn").click();
  // A new card: everything it lacks is told, then filled in.
  dialog = page.locator("dialog.dialog");
  await dialog.getByLabel("Tên tiếng Việt").fill("Hộp đèn thử");
  await dialog.getByLabel("Sản phẩm chính").selectOption("signage/light-boxes");
  await dialog.getByRole("button", { name: "Tạo" }).click();
  await nameIs(page, "Hộp đèn thử");
  await assets.getByText("Card chưa có media.").waitFor();
  await props.getByText("Chưa chọn tag.").waitFor();
  await props.getByRole("button", { name: "Thêm mô tả" }).click();
  await props.getByLabel("Mô tả (VI)").fill("Hộp đèn mặt tiền.\n\n• Khung sắt\n• Mặt mica");
  await props.getByLabel("Mô tả (EN)").fill("A front light box.\n\n• Steel frame\n• Acrylic face");
  await props.getByRole("button", { name: "Sửa tên" }).click(); // no photo, so no page to press on
  await props.getByLabel("Tên (EN)").fill("Trial light box");
  await add("tagIds", "Hộp đèn hắt sáng viền");
  await add("productIds", await part("productIds").locator("option").nth(2).textContent());
  assert.equal(await part("productIds").locator("li").count(), 2);
  await assets.getByRole("button", { name: "Thêm media" }).click();
  const tiles = assets.locator(".picker__tile:enabled");
  await tiles.first().click();
  await tiles.first().click();
  await assets.getByRole("button", { name: "Xong" }).click();
  const photos = assetsOf(page, "Ảnh của card");
  await photos.nth(1).waitFor();
  await assets.getByText("Card chưa có media.").waitFor({ state: "detached" });
  await part("frame").getByRole("button", { name: "1:1" }).click();
  assert.equal(await part("frame").locator('[aria-pressed="true"]').textContent(), "1:1");
  await page.frameLocator(MAIN).locator("[data-detail-related-title]").waitFor(); // the grid of the site takes the new card
  await page.frameLocator(MAIN).locator('img[data-detail-image][style*="object-view-box"]').first().waitFor(); // cut to the frame, also in what the scripts draw
  await shot(page, "15-card-moi");
  // cms-editor-media R6: the crop frame of a media of the card; the button that opened it has the focus again.
  const cropCard = async (row, name) => {
    await row.getByRole("button", { name: "Cắt ảnh" }).click();
    await page.locator(".crop__frame:focus").waitFor();
    for (let step = 0; step < 5; step += 1) await page.keyboard.press("+");
    await shot(page, name);
    await page.keyboard.press("Enter");
    await page.locator(".crop__frame").waitFor({ state: "detached" });
    await row.getByRole("button", { name: "Cắt ảnh" }).and(page.locator(":focus")).waitFor();
  };
  await photos.first().click();
  await cropCard(part("mediaItems.0"), "crop-card");

  // The cover: the second media, then taken out, so the card has none.
  await photos.nth(1).click();
  await part("mediaItems.1").getByRole("button", { name: "Đặt làm bìa" }).click();
  await assets.getByRole("button", { name: "Gỡ", exact: true }).click();
  await assets.getByText("Chưa chọn ảnh bìa.").waitFor();
  await photos.first().click();
  await part("mediaItems.0").getByRole("button", { name: "Đặt làm bìa" }).click();
  await assets.getByText("Chưa chọn ảnh bìa.").waitFor({ state: "detached" });

  await page.keyboard.press("Control+s");
  await page.getByText(/^Đã lưu/).first().waitFor();
  const stored = await read("hop-den-thu");
  const [item] = stored.data.mediaItems;
  assert.equal(stored.data.coverMediaId, item.id);
  assert.equal(item.crop[2], item.crop[3]);
  assert.equal(stored.data.media.src, item.src);
  assert.ok(item.crop[0] > 0 && item.crop[1] > 0, "zoomed in, away from every edge of the photo");
  assert.deepEqual(stored.data.media.crop, item.crop, "the cover copy has the same crop");

  // The alt is the media's: the button names the places, the card on the server takes it without a save of the card.
  await tabOf(page, "props").click(); // the save shows what the draft still lacks
  await part("mediaItems.0").getByLabel("Mô tả ảnh, alt (VI)").fill("Hộp đèn mica trước quán");
  await part("mediaItems.0").getByRole("button", { name: /^Lưu alt cho \d+ chỗ dùng$/ }).click();
  await part("mediaItems.0").getByRole("button", { name: /^Lưu alt/ }).waitFor({ state: "detached" });
  assert.equal((await read("hop-den-thu")).data.mediaItems[0].altVi, "Hộp đèn mica trước quán");
  await page.context().close();

  // Thuộc tính of the menu and the contact record (cms-editor R7): the preview is the homepage, which draws both.
  {
    page = await open();
    // The message of the save before may still be on screen, so its answer tells.
    const save = async () => {
      const [answer] = await Promise.all([page.waitForResponse((response) => response.url().endsWith("/api/admin/save")), page.keyboard.press("Control+s")]);
      assert.equal(answer.status(), 200, await answer.text());
    };
    const panel = page.locator(".panel--props");
    const site = page.frameLocator(MAIN);
    const group = (index) => panel.locator(`[data-field="groups.${index}"]`);
    // Photos of its own: the cases before put some of the library on their pages (one photo, one page).
    const [pageShot, heroShot] = [await upload("anh-trang-chu"), await upload("anh-hero-moi")];
    const tileOf = (scope, { id }) => scope.locator(".picker__tile", { has: page.locator(`img[src*="${id}"]`) });
    const choose = (scope, label) => scope.getByLabel("Link tới").selectOption({ label });
    await page.locator('.row[data-type="project"]').first().waitFor(); // the branch above opens, and moves the row
    await page.locator('.row[data-type="menu"]').dblclick();
    await panel.getByRole("button", { name: /^Nhà ở · \d+ mục con$/ }).click();
    assert.equal(await panel.getByRole("button", { name: "Gỡ khỏi menu" }).count(), await group(0).locator(".media-row__more > .media-list > li").count()); // the six groups stay
    await group(0).getByLabel("Tên đầy đủ (VI)", { exact: true }).fill("Không gian sống");
    await site.locator(".desktop-nav, .site-nav, header").getByText("Không gian sống").first().waitFor();
    await group(0).getByRole("button", { name: "Thêm mục con" }).click();
    await group(0).getByText(/^Mục lớn 1, mục con \d+: cần tên/).waitFor();
    await choose(group(0).locator("li").last(), "Căn hộ gỗ sồi ấm"); // a project names itself
    await group(0).getByText(/^Mục lớn 1, mục con/).waitFor({ state: "detached" });
    await shot(page, "16-menu");
    await group(0).getByRole("button", { name: "Xuống" }).first().click();
    assert.match(await group(1).locator(".media-row__name").first().textContent(), /^Nhà ở/);
    await save();
    const { groups } = (await api(page, "get?type=menu&id=main")).data;
    assert.deepEqual([groups[1].aria.vi, groups[1].items.at(-1)], ["Không gian sống", { link: "page:project/can-ho-go-soi" }]);

    await page.locator('.row[data-type="contact"]').dblclick();
    await panel.getByLabel("Hotline, số điện thoại").fill("0949 000 111");
    await site.getByText("0949 000 111").first().waitFor({ state: "attached" });
    await panel.getByLabel("YouTube, link").fill("youtube.com/x");
    await panel.getByText("Link phải bắt đầu bằng https://.").waitFor();
    await panel.getByLabel("YouTube, link").fill("https://youtube.com/@x");
    await panel.getByText("Link phải bắt đầu bằng https://.").waitFor({ state: "detached" });
    await shot(page, "17-lien-he");
    await save();
    assert.deepEqual((await api(page, "get?type=contact&id=main")).data.channels.hotline, { href: "tel:+84949000111", text: "0949 000 111" });

    // Thuộc tính of a standard page (cms-editor R6): a click on the preview leads to the slot, also to a photo under the link of its card.
    await page.locator('.row[data-type="page-copy"]', { hasText: "Trang chủ" }).first().dblclick();
    await assetGroup(page, "Ba lĩnh vực chính").waitFor();
    await pageReady();
    const words = site.locator('[data-slot="dich-vu.text-2"]');
    await words.scrollIntoViewIfNeeded();
    await words.evaluate((node) => new Promise((done) => { // the words rise into place after the scroll: until then the photo is under the pointer
      const { document, requestAnimationFrame } = globalThis;
      (function look() {
        const { x, y, width, height } = node.getBoundingClientRect();
        if (node.contains(document.elementFromPoint(x + width / 2, y + height / 2))) done(null);
        else requestAnimationFrame(look);
      })();
    }));
    await words.click();
    const texts = panel.getByRole("textbox", { name: "Chữ 2 (VI)" });
    await texts.waitFor();
    await panel.locator('[data-here][data-field="dich-vu.text-2"]').waitFor();
    assert.equal(await page.evaluate(() => globalThis.document.activeElement.nodeName), "IFRAME", "the caret stays on the page (cms-editor R11)");
    // The click scrolled the page in the frame only: the dock and its tab row stay where they are.
    assert.deepEqual(await page.evaluate(() => [".dock", ".canvas-stage", ".canvas"].map((box) => globalThis.document.querySelector(box).scrollTop)), [0, 0, 0]);
    await texts.fill("Nhà của bạn");
    await site.locator('[data-slot="dich-vu.text-2"]', { hasText: "Nhà của bạn" }).waitFor();
    await panel.getByLabel("Chữ 2 (EN)").fill("");
    await panel.getByText("Chưa có chữ tiếng Anh.").waitFor();
    await panel.getByLabel("Chữ 2 (EN)").fill("Your home");
    await site.locator('[data-slot="dich-vu.image-1"]').click({ force: true, position: { x: 20, y: 20 } }); // clear of the words in its middle
    const photo = panel.locator('[data-field="dich-vu.image-1"]');
    await photo.getByRole("button", { name: "Đổi ảnh" }).click();
    await tileOf(photo, pageShot).click();
    await photo.locator(".picker").waitFor({ state: "detached" });
    await assetsOf(page, "Ba lĩnh vực chính").nth(1).click();
    await panel.getByRole("button", { name: "Gỡ ảnh 2" }).click();
    await panel.getByText("1 chỗ đang hiện chữ mẫu trên site: ").waitFor();
    await site.locator('[data-slot="dich-vu.image-2"][src*="placeholder"]').waitFor({ state: "attached" });
    await shot(page, "18-trang-chuan");
    await save();
    const { slots } = (await api(page, "get?type=page-copy&id=home")).data;
    assert.deepEqual([slots["dich-vu.text-2"], slots["dich-vu.image-2"]], [{ vi: "Nhà của bạn", en: "Your home" }, {}]);
    assert.equal(Math.round((slots["dich-vu.image-1"].width / slots["dich-vu.image-1"].height) * 100), 75);

    // The strip of the homepage: always five projects; each card shows one photo of its project, cropped to the card.
    await assetsOf(page, "Dải công trình").nth(1).click();
    const onStrip = panel.locator('[data-field="ids.1"]');
    assert.equal(await panel.getByRole("button", { name: /^(Gỡ khỏi|Thêm)/ }).count(), 0);
    await onStrip.getByLabel("Công trình", { exact: true }).focus();
    await onStrip.getByLabel("Công trình", { exact: true }).selectOption({ label: "Quán cà phê sân vườn" });
    await onStrip.getByRole("button", { name: "Quán cà phê sân vườn" }).waitFor();
    assert.equal(await panel.getByLabel("Công trình", { exact: true }).evaluate((select) => select === globalThis.document.activeElement), true, "the list of projects keeps the focus");
    const photosOf = onStrip.locator(".picker__tile");
    assert.equal(await photosOf.and(page.locator('[aria-pressed="true"]')).getAttribute("title"), "Ảnh bìa");
    await photosOf.last().click();
    await photosOf.last().and(page.locator('[aria-pressed="true"]')).waitFor();
    await cropCard(onStrip, "crop-dai-cong-trinh");
    await shot(page, "19-dai-cong-trinh");
    await save();
    const five = (await api(page, "get?type=home-projects&id=main")).data;
    const [chosenPhoto, ...rest] = Object.entries(five.photos);
    assert.deepEqual([five.ids.length, rest, chosenPhoto[0]], [5, [], five.ids[1]]);
    assert.equal((chosenPhoto[1].width / chosenPhoto[1].height).toFixed(1), "0.7", "the frame of a card");
    await site.locator(`.project-card__media img[src*="${chosenPhoto[1].mediaId}"]`).waitFor({ state: "attached" });

    // Hero slides: a photo makes a slide, Lưu publishes it, and a page keeps its last one.
    const listed = (type, options) => page.locator(`.row[data-type="${type}"]`, options);
    await openRow("page-copy", "Kinh doanh");
    await page.locator(".panel--asset").getByRole("button", { name: "Thêm ảnh hero" }).click();
    const adding = page.getByRole("dialog", { name: "Thêm ảnh hero" });
    assert.equal(await adding.getByLabel("Trang").inputValue(), "commercial", "+ of a page adds to that page");
    await tileOf(adding, heroShot).click();
    await panel.getByText("Ảnh hero, Kinh doanh").waitFor();
    const swapPhoto = panel.getByRole("button", { name: "Đổi ảnh" });
    await swapPhoto.click();
    await tileOf(panel, heroShot).click();
    await panel.locator(".picker").waitFor({ state: "detached" });
    assert.equal(await swapPhoto.evaluate((button) => button === globalThis.document.activeElement), true, "the button that opened the library has the focus again");
    await panel.getByLabel("Chuyển động trên điện thoại").selectOption("right");
    await panel.getByLabel(/^Ngang/).fill("30");
    await panel.locator(".focal__point--end").waitFor();
    await site.locator('.hero-slide[data-hero-pan-dir="right"][style*="--hero-focal-x: 30%"]:visible').first().waitFor();
    assert.equal(await site.locator(".hero-slide:visible").count(), 1);
    await shot(page, "20-anh-hero");
    await save();
    const slides = (await api(page, "list?type=hero-slide")).items.filter(({ page: at }) => at === "commercial");
    const added = slides.at(-1); // a new record goes last
    assert.equal(added.status, "published");
    const picked = page.locator('.panel--asset .asset__tile[aria-pressed="true"]');
    await page.waitForFunction(() => globalThis.document.querySelector('.panel--asset .asset__tile[aria-pressed="true"]')?.ariaLabel.includes("chưa đăng") === false); // it knows that it is out
    assert.equal(await picked.count(), 1);
    assert.deepEqual((await api(page, `get?type=hero-slide&id=${added.id}`)).data.phoneMove, { kind: "pan", from: { x: 30, y: 50 }, to: { x: 50, y: 50 } });
    const remove = async () => {
      await panel.getByRole("button", { name: "Gỡ ảnh này" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Gỡ ảnh này" }).click();
    };
    for (const { id } of slides) if (id !== added.id) await api(page, "trash", { type: "hero-slide", id });
    await remove();
    await page.getByText("Trang phải còn ít nhất một ảnh hero").waitFor();

    // Client logos: named and put in order here.
    await openRow("page-copy", "Trang chủ");
    const logos = assetsOf(page, "Logo khách hàng");
    await logos.first().click();
    await panel.getByLabel("Tên (VI)").fill("");
    await panel.getByText("Chưa có tên tiếng Việt.").waitFor();
    await panel.getByLabel("Tên (VI)").fill("Tên mới");
    await shot(page, "21-logo");
    await save();
    await assetGroup(page, "Logo khách hàng").getByRole("button", { name: "Tên mới" }).waitFor();
    const count = await logos.count();
    // Alt + arrow, and the button under the photos, put it in another place; the site has the new order at once.
    const order = async () => (await api(page, "list?type=client-logo")).items.filter(({ status }) => status !== "trashed").map(({ name }) => name);
    await logos.first().press("Alt+ArrowRight");
    await page.waitForFunction(() => globalThis.document.activeElement.ariaPressed === "true" && globalThis.document.activeElement.closest("li").previousElementSibling);
    await Promise.all([page.waitForResponse("**/api/admin/reorder"), assetGroup(page, "Logo khách hàng").getByRole("button", { name: "Đưa ra sau" }).click()]);
    await settled(page);
    assert.equal((await order()).indexOf("Tên mới"), 2);
    await panel.getByRole("button", { name: "Gỡ logo này" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Gỡ logo này" }).click();
    await logos.nth(count - 1).waitFor({ state: "detached" });
    assert.equal((await order()).includes("Tên mới"), false);

    // The Card tab of a project (cms-editor-media R7): media of its own page, in one frame, the first one is the cover.
    await unfold(page, "projects", "projects:residential");
    await listed("project", { hasText: "Căn hộ gỗ sồi ấm" }).click();
    // R4: the kept point of the photo that fills the screen, dragged on the photo; of the cover, by its slider.
    await assetsOf(page, "Ảnh đầu trang").first().click();
    const kept = panel.locator('[data-field="blocks.0.image"] .focal');
    await kept.locator("img").evaluate((image) => image.decode()); // it has no height before
    await kept.scrollIntoViewIfNeeded();
    const { width, height } = await kept.boundingBox();
    // By places in the photo, not of the window: the panel above it may still be growing.
    await kept.dragTo(kept, { sourcePosition: { x: width / 2, y: height / 2 }, targetPosition: { x: width / 4, y: height * 0.75 } });
    await panel.locator('[data-field="blocks.0.image"]').getByLabel("Ngang: 25%").waitFor();
    await panel.locator('[data-field="blocks.0.image"]').getByLabel("Dọc: 75%").waitFor();
    await site.locator('.hero-photo img[style*="object-position: 25% 75%"]').waitFor();
    await shot(page, "23-diem-giu");
    // R5: what a screen of that width cuts off is dimmed.
    await panel.getByRole("button", { name: "384", exact: true }).click();
    await panel.getByText("Màn hình rộng 384 px cắt phần tô mờ.").waitFor();
    await shot(page, "23b-vung-an-toan");
    // The same motion on a phone as a hero slide has.
    await panel.locator('[data-field="blocks.0.image"]').getByLabel("Chuyển động trên điện thoại").selectOption("right");
    await site.locator('.hero-photo[data-hero-pan-dir="right"]').waitFor();
    await openFold(page, "Ảnh bìa");
    await panel.getByRole("button", { name: "Điểm giữ của ảnh bìa" }).click();
    await panel.locator(".props__focal").getByLabel(/^Ngang/).fill("30");
    await shot(page, "24-diem-giu-anh-bia");
    await openFold(page, "Card ngoài danh sách");
    await panel.getByText("Card còn ảnh cắt sẵn cho khung 16:9.").waitFor();
    await panel.getByRole("button", { name: "3:2", exact: true }).click();
    const tiles = panel.locator('[data-field="card-media"] .picker__tile');
    await tiles.first().click();
    await panel.locator('[data-field="card"]').getByText("Card công trình cần ít nhất 2 media.").waitFor();
    await tiles.nth(1).click();
    const inCard = panel.locator('[data-field="card"] .media-list > li');
    await inCard.nth(1).getByRole("button", { name: "Đặt làm bìa" }).click();
    await panel.getByText("Card công trình cần ít nhất 2 media.").waitFor({ state: "detached" });
    await shot(page, "22-card-cong-trinh");
    await cropCard(inCard.first(), "crop-card-project");
    const chosen = await inCard.locator(".media-row__name").allTextContents();
    await save();
    const { card, blocks, cover } = (await api(page, "get?type=project&id=can-ho-go-soi")).data;
    assert.deepEqual([blocks[0].image.focal, blocks[0].image.phoneMove, cover.focal], [{ x: 25, y: 75 }, { kind: "pan", from: { x: 25, y: 75 }, to: { x: 45, y: 75 } }, { x: 30, y: 50 }]);
    assert.deepEqual([card.media.map(({ altVi }) => altVi), card.width / card.height, card.media.map(({ width, height }) => width / height)], [chosen, 1.5, [1.5, 1.5]]);
    assert.ok(card.media[0].crop[0] > 0 && card.media[0].crop[1] > 0, "the first media was zoomed in");
    const gone = page.locator(".panel--asset").getByText("Card đang dùng media này");
    while (!await gone.count()) {
      await assetsOf(page, "Ảnh trong bài").first().click();
      await page.locator(".panel--asset").getByRole("button", { name: "Gỡ", exact: true }).click();
    }

    // Thùng rác (cms-editor-ops R4): the open project goes there with its draft, says where it was, and comes back.
    const project = listed("project", { hasText: "Căn hộ gỗ sồi ấm" });
    const question = page.getByRole("alertdialog");
    const trash = async (row, gone = "detached") => {
      await row.click({ button: "right" });
      await page.getByRole("menuitem", { name: "Đưa vào thùng rác" }).click();
      await question.getByText("Khôi phục được trong 30 ngày.").waitFor();
      await question.getByRole("button", { name: "Đưa vào thùng rác" }).click();
      await row.waitFor({ state: gone });
    };
    // The strip of the homepage keeps its five: a project leaves it first.
    await trash(project, "visible");
    await page.getByText("Công trình đang ở Dải công trình trang chủ.").waitFor();
    const stripNow = await api(page, "get?type=home-projects&id=main");
    const others = stripNow.data.ids.map((id) => (id === "can-ho-go-soi" ? "van-phong-20-cho" : id));
    assert.ok((await api(page, "save", { type: "home-projects", id: "main", version: stripNow.version, data: { ...stripNow.data, ids: others } })).version);
    await trash(project);
    await page.getByText(/Công trình này đang có trong: .*Menu/).waitFor();
    await nameIs(page, "Trang chủ");
    await page.locator('.row[data-key="news"] .ui-btn').click();
    await page.locator("dialog.dialog").getByLabel("Tên tiếng Việt").fill("Bài bỏ đi");
    await page.locator("dialog.dialog").getByLabel("Nhóm tin").selectOption("nha-o");
    await page.locator("dialog.dialog").getByRole("button", { name: "Tạo" }).click();
    await nameIs(page, "Bài bỏ đi");
    await trash(listed("news", { hasText: "Bài bỏ đi" }));

    await edgeTab(page, "Thùng rác").click();
    const inTrash = (name) => page.locator(".panel--trash li", { hasText: name });
    await inTrash("Căn hộ gỗ sồi ấm").getByText(/^Còn 30 ngày/).waitFor();
    await shot(page, "25-thung-rac");
    await inTrash("Căn hộ gỗ sồi ấm").getByRole("button", { name: "Khôi phục" }).click();
    await inTrash("Căn hộ gỗ sồi ấm").waitFor({ state: "detached" });
    assert.equal((await api(page, "get?type=project&id=can-ho-go-soi")).status, "published");
    // For good only after the exact name.
    await inTrash("Bài bỏ đi").getByRole("button", { name: "Xóa hẳn" }).click();
    const purge = question.getByRole("button", { name: "Xóa hẳn" });
    await question.getByRole("textbox").fill("Bài bỏ");
    assert.equal(await purge.isDisabled(), true);
    await question.getByRole("textbox").fill("Bài bỏ đi");
    await shot(page, "26-xoa-han");
    await purge.click();
    await inTrash("Bài bỏ đi").waitFor({ state: "detached" });

    // Nhật ký (cms-editor-ops R5): the newest first, by command, older rows on scroll, a name opens its record.
    // The server sends 100 rows a page; here the first page ends after three.
    const reading = Promise.withResolvers();
    await page.route(/\/audit-log\??$/, async (route) => {
      await reading.promise;
      const { items } = await (await route.fetch()).json();
      await route.fulfill({ json: { items: items.slice(0, 3), next: String(items[2].seq) } });
    });
    await edgeTab(page, "Nhật ký").click();
    // Grey shapes stand where the rows will be (cms-ui-system R11).
    const shapes = page.locator(".panel--log").getByRole("img", { name: "Đang tải" });
    await shapes.waitFor();
    await shot(page, "27-dang-tai");
    reading.resolve();
    await shapes.waitFor({ state: "detached" });
    const rows = page.locator(".log > li:not(.rows__more)");
    await rows.first().getByText("Xóa hẳn").waitFor();
    await rows.nth(1).getByText("Khôi phục: Căn hộ gỗ sồi ấm").waitFor();
    await rows.nth(3).waitFor();
    await shot(page, "27-nhat-ky");
    await page.locator(".panel--log").getByLabel("Việc").selectOption({ label: "Khôi phục" });
    await rows.first().getByText("Khôi phục: ").waitFor();
    await rows.first().getByRole("button", { name: "Căn hộ gỗ sồi ấm" }).click();
    await nameIs(page, "Căn hộ gỗ sồi ấm");
    // Each time it comes back from behind another panel it reads again: more was done meanwhile.
    await edgeTab(page, "Thùng rác").click();
    await page.locator(".trash").first().waitFor();
    await Promise.all([page.waitForRequest(/\/audit-log\?/), edgeTab(page, "Nhật ký").click()]);

    // Trạng thái (cms-editor-ops R1): what runs where, a record that waits for its media, and a rebuild that shows at once.
    const buildOf = (snapshotId, at) => ({ versionId: `${snapshotId.repeat(8)}-1111-1111-1111-111111111111`, commit: "a".repeat(40), snapshotId: snapshotId.repeat(64), snapshotAt: at, at });
    const [older, newer] = [buildOf("1", "2026-12-26T02:00:00.000Z"), buildOf("2", "2026-12-27T02:00:00.000Z")];
    const answer = {
      cmsLive: true, paused: false, dispatchError: null, stagingBehind: false, contentBuild: "idle", buildRun: null, releaseBlock: { content: "needs-code", all: null }, staging: newer, live: older, deployments: [newer, older], releases: [older], liveJob: null,
      held: [{ type: "project", id: "can-ho-go-soi", name: "Căn hộ gỗ sồi ấm", pending: 1 }],
      runs: [["CMS content build", "success"], ["feat(site): đổi ảnh đầu trang", "failure"]].map(([display_title, conclusion], id) => ({ id, status: "completed", conclusion, display_title, created_at: newer.at, html_url: "https://github.com/x/y/actions/runs/1" })),
    };
    await page.route("**/api/admin/build-status", (route) => route.fulfill({ json: answer }));
    await page.route("**/api/admin/rebuild", (route) => {
      Object.assign(answer, { contentBuild: "pending", buildRun: { status: "in_progress" } });
      return route.fulfill({ status: 202, json: {} });
    });
    await edgeTab(page, "Tình trạng site").click();
    const state = page.locator(".panel--status");
    await state.getByText(/^Đã lên lúc /).waitFor();
    await state.getByText(/staging có thay đổi chưa phát hành$/).waitFor();
    await state.getByRole("button", { name: "Căn hộ gỗ sồi ấm" }).waitFor();
    await shot(page, "28-trang-thai");

    // Phát hành (cms-editor-ops R2): what goes live is told first; staging that has moved since then asks again; then its progress.
    const release = page.getByRole("dialog", { name: "Phát hành lên site chính" });
    const go = release.getByRole("button", { name: "Phát hành lên site chính" });
    let sent = 0;
    const changed = [{ type: "project", id: "can-ho-go-soi", name: "Căn hộ gỗ sồi ấm", kind: "edit", pending: false, by: "nam", at: newer.at }];
    let items = changed;
    await page.route("**/api/admin/release-changes", (route) => route.fulfill({ json: { since: older.at, until: newer.at, truncated: false, codeChanged: true, items } }));

    // So sánh (cms-layout R2): the same changes as a table in the workspace; "Làm mới" and another build on staging read them again.
    await state.getByRole("button", { name: "So với site chính" }).click();
    const compare = page.locator(".panel--compare");
    const differing = compare.locator("tbody tr");
    await differing.filter({ hasText: "Sửa" }).getByRole("button", { name: "Căn hộ gỗ sồi ấm" }).waitFor();
    await compare.getByRole("button", { name: "Phát hành" }).and(page.locator(":not([aria-disabled])")).waitFor();
    await compare.getByRole("button", { name: "Quay staging về bản này" }).waitFor(); // the builds before stand open here
    await shot(page, "28d-so-sanh");
    items = [...changed, { type: "news", id: "da-xoa", name: "Bài đã xóa", kind: "delete", pending: false, by: "lan", at: older.at }];
    await tabOf(page, "compare").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Làm mới" }).click();
    await differing.filter({ hasText: "Xóa" }).getByRole("rowheader", { name: "Bài đã xóa" }).waitFor();
    assert.equal(await differing.filter({ hasText: "Xóa" }).getByRole("button").count(), 0, "a record that is gone has nothing to open");
    items = [];
    answer.staging = buildOf("3", newer.at);
    await page.evaluate(() => globalThis.document.dispatchEvent(new Event("visibilitychange")));
    await compare.getByText(/^Có thay đổi thứ tự/).waitFor();
    items = changed;
    answer.staging = newer;
    await page.evaluate(() => globalThis.document.dispatchEvent(new Event("visibilitychange")));
    await differing.getByRole("button", { name: "Căn hộ gỗ sồi ấm" }).click();
    await compare.waitFor({ state: "hidden" });
    await nameIs(page, "Căn hộ gỗ sồi ấm");
    await Promise.all([page.waitForRequest("**/api/admin/release-changes"), tabOf(page, "compare").click()]); // in sight again
    await page.locator(".dv-tab", { hasText: "Căn hộ gỗ sồi ấm" }).click();
    await page.route("**/api/admin/release", (route) => {
      assert.deepEqual(route.request().postDataJSON(), { scope: "all", commit: newer.commit, snapshotId: newer.snapshotId });
      sent += 1;
      if (sent === 1) return route.fulfill({ status: 409, json: { error: "staging-changed" } });
      answer.liveJob = { kind: "release", scope: "all", phase: "running", reason: null, by: "nam", at: newer.at, url: "https://github.com/x/y/actions/runs/2" };
      return route.fulfill({ status: 202, json: {} });
    });
    await page.locator(".topbar").getByRole("button", { name: "Phát hành" }).click();
    await release.getByText("Sửa: Căn hộ gỗ sồi ấm").waitFor();
    await release.getByText("Kèm code mới của site.").waitFor();
    assert.equal(await release.getByRole("radio", { name: /^Chỉ nội dung/ }).isDisabled(), true);
    await shot(page, "28b-phat-hanh");
    await go.click();
    await release.getByRole("alert").getByText(/Staging vừa có bản mới/).waitFor();
    await go.click();
    await release.getByText(/^Đang phát hành/).waitFor();
    Object.assign(answer, { live: newer, releases: [newer, older], releaseBlock: { content: "already-released", all: "already-released" } });
    answer.liveJob.phase = "done";
    await page.evaluate(() => globalThis.document.dispatchEvent(new Event("visibilitychange")));
    await release.getByText(/^Đã lên site chính lúc /).waitFor();
    await release.getByRole("button", { name: "Đóng" }).click();
    await page.locator(".topbar").getByRole("button", { name: "Phát hành" }).and(page.locator("[aria-disabled=true]")).waitFor();

    // Quay về bản trước (cms-editor-ops R3) asks first and stops the automatic build of staging until the owner lets it go on.
    await page.route("**/api/admin/rollback", (route) => {
      assert.deepEqual(route.request().postDataJSON(), { versionId: older.versionId, target: "staging" });
      Object.assign(answer, { paused: true, rollbackRuns: [{ id: 3, status: "in_progress", conclusion: null, html_url: "https://github.com/x/y/actions/runs/3" }] });
      return route.fulfill({ status: 202, json: { paused: true } });
    });
    await page.route("**/api/admin/resume-publish", (route) => { answer.paused = false; return route.fulfill({ json: { paused: false } }); });
    await state.getByText("Các bản trước của staging").click();
    await state.getByRole("button", { name: "Quay staging về bản này" }).click(); // the newest one has no button
    await page.getByRole("alertdialog").getByRole("button", { name: "Quay về bản này" }).click();
    await state.getByText(/^Tạm dừng/).waitFor();

    // Staging is at the older build now: that one runs, so it has no button either.
    answer.staging = older;
    await page.evaluate(() => globalThis.document.dispatchEvent(new Event("visibilitychange")));
    await state.getByRole("button", { name: "Quay staging về bản này" }).waitFor({ state: "detached" });
    answer.staging = newer;

    // The strip under the top bar (R7) leads to the panel that tells more, and goes when the cause does.
    answer.contentBuild = "failed";
    await page.evaluate(() => globalThis.document.dispatchEvent(new Event("visibilitychange")));
    const strip = page.getByRole("list", { name: "Cảnh báo" });
    await strip.getByText(/^Lần đưa lên staging gần nhất bị lỗi/).waitFor();
    await shot(page, "28c-tam-dung");
    await edgeTab(page, "Nhật ký").click();
    await strip.getByRole("button", { name: "Xem lý do" }).click();
    answer.contentBuild = "idle";
    await state.getByRole("button", { name: "Tiếp tục đưa lên staging" }).click();
    await strip.waitFor({ state: "detached" });

    await state.getByRole("button", { name: "Dựng lại" }).click();
    await state.getByText("Đang dựng", { exact: true }).waitFor();

    // Media (cms-editor-media R1): a photo of the library dropped on a photo field takes the place of the one there.
    // The server sends 100 a page; here the first page ends after two.
    const whole = /\/media-list\??$/;
    await page.route(whole, async (route) => {
      const { items } = await (await route.fetch()).json();
      await route.fulfill({ json: { items: items.slice(0, 2), next: `${items[1].updatedAt}|${items[1].id}` } });
    });
    await edgeTab(page, "Nội dung").click();
    await page.locator('.row[data-type="page-copy"]', { hasText: "Trang chủ" }).first().dblclick();
    await assetsOf(page, "Ba lĩnh vực chính").nth(1).click();
    await edgeTab(page, "Thư viện media").click();
    const quick = page.locator(".panel--media");
    const photos = quick.locator("[draggable=true]");
    await photos.nth(2).waitFor();
    const field = panel.locator('[data-field="dich-vu.image-2"]');
    const laptop = page.frameLocator(MAIN);
    const second = ':is(img[data-slot="dich-vu.image-2"], [data-slot="dich-vu.image-2"] img)';
    const old = await laptop.locator(second).first().getAttribute("src");
    const name = await photos.last().getAttribute("title");
    const last = quick.getByTitle(name, { exact: true }).first(); // more load below it once it is in sight
    // Only the photo is held, not the words of its tile.
    await last.locator("span").first().hover();
    await page.mouse.down();
    await field.hover();
    await field.hover();
    assert.equal(await page.locator(".is-dragging-photo").count(), 0);
    await page.mouse.up();
    // Dropped beside every field it slides back and changes nothing; on a field it slides into it.
    await page.evaluate(() => {
      globalThis.slid = 0;
      new globalThis.MutationObserver((changes) => { for (const { addedNodes } of changes) for (const node of addedNodes) if (node.className === "photo-slide") globalThis.slid += 1; }).observe(globalThis.document.body, { childList: true });
    });
    const slid = () => page.evaluate(() => globalThis.slid);
    await dropPhoto(page, last.locator("img"), quick.locator("input").first(), false);
    assert.equal(await slid(), 1);
    await page.locator(".photo-slide").waitFor({ state: "detached" }); // on a slow machine it still slid when the next one started
    assert.equal(await panel.getByTitle(name).count(), 0);
    await last.locator("img").hover();
    await page.mouse.down();
    await field.hover();
    await page.locator(".is-dragging-photo").waitFor();
    await shot(page, "29-media-keo");
    await page.mouse.up();
    await field.getByTitle(name).waitFor();
    await page.locator(".is-dragging-photo").waitFor({ state: "detached" });
    assert.equal(await slid(), 2);
    await page.locator(".photo-slide").waitFor({ state: "detached" });

    // The page is loaded again with the new photo, the editor's part last: until then it would lose a photo on its way.
    await laptop.locator(`html:has(link[href="/admin/overlay.css"]) ${second}:not([src="${old}"])`).first().waitFor();

    // Dropped on a photo of the page itself, in any viewport, it takes that photo's place too, also in the middle
    // of a card, where the words lie on it; on a text of its own it does not.
    const otherName = await photos.nth(0).getAttribute("title");
    const other = quick.getByTitle(otherName, { exact: true }).first();
    await dropPhoto(page, other, laptop.locator('[data-slot="tay-nghe.text-9"]'), false);
    assert.equal(await panel.getByTitle(otherName).count(), 0);
    // A hero photo in hand is a record of its own: the drop is about the page again, and about that place.
    await assetsOf(page, "Ảnh hero").first().click();
    await panel.locator('[data-field="focal"]').waitFor();
    await pageReady();
    await dropPhoto(page, other, laptop.locator('[data-slot="dich-vu.image-1"]'));
    await panel.locator('[data-field="dich-vu.image-1"]').getByTitle(otherName).waitFor();
    assert.equal(await slid(), 4, "one back from the text, one into the page");
    await quick.getByText(/^\d+ chỗ dùng$/).first().waitFor();
    await shot(page, "34-keo-vao-xem-truoc");

    // A file dropped beside the panel does not open in place of the CMS or of the preview.
    const dropFile = (node) => {
      const dataTransfer = new globalThis.DataTransfer();
      dataTransfer.items.add(new globalThis.File(["x"], "bep.png", { type: "image/png" }));
      return ["dragover", "drop"].map((name) => !node.dispatchEvent(new globalThis.DragEvent(name, { bubbles: true, cancelable: true, dataTransfer })));
    };
    assert.deepEqual(await page.frameLocator(MAIN).locator("body").evaluate(dropFile), [true, true]);

    // Media (cms-editor-media R1, R2, R8): a file that cannot go says why, a photo goes in and gets its other description, where one is
    // used leads to that record, and one that nothing uses goes to the trash.
    await page.unroute(whole);
    const library = page.getByRole("group", { name: "Thư viện media", exact: true });
    const shelf = library.locator(".library__list > li > button");
    await shelf.first().waitFor();
    // Originals in the tiles make the panel stutter while its size changes.
    const face = shelf.locator("img").first();
    await face.evaluate((image) => image.decode());
    assert.ok(await face.evaluate((image) => image.naturalWidth) <= 480);
    // The size of the tiles is the user's own, and only one page's photos show with "Theo trang".
    const tile = await shelf.first().boundingBox();
    await library.getByRole("slider", { name: "Cỡ ảnh nhỏ" }).press("End");
    assert.ok((await shelf.first().boundingBox()).width > tile.width);
    await library.getByRole("slider", { name: "Cỡ ảnh nhỏ" }).press("Home");
    const newest = await shelf.first().getAttribute("title"); // uploaded above, for another page
    await library.getByLabel("Theo trang").selectOption({ label: "Giới thiệu" });
    await library.getByTitle(newest, { exact: true }).waitFor({ state: "detached" });
    await shelf.filter({ hasText: "Chưa dùng" }).first().waitFor({ state: "detached" });
    await shelf.first().click();
    await library.locator(".media-detail__uses").getByText("Giới thiệu", { exact: false }).first().waitFor();
    await library.getByRole("button", { name: "Đóng", exact: true }).click();
    await library.getByLabel("Theo trang").selectOption({ label: "Mọi trang" });
    await library.getByLabel("File ảnh").setInputFiles([
      { name: "bep.png", mimeType: "image/png", buffer: png },
      { name: "IMG_1.heic", mimeType: "image/heic", buffer: png },
    ]);
    const waiting = library.getByRole("region", { name: "Hàng chờ tải lên" });
    await waiting.getByText("Chưa nhận HEIC, đổi sang JPEG.").waitFor();
    assert.equal(await waiting.getByRole("button", { name: "Tải lên", exact: true }).isDisabled(), true);
    await waiting.getByLabel("Mô tả ảnh, alt (VI)").fill("Bếp gỗ óc chó thử");
    await shot(page, "30-media-hang-cho");
    await waiting.getByRole("button", { name: "Tải lên 1 ảnh" }).click();
    const mine = shelf.filter({ hasText: "Bếp gỗ óc chó thử" });
    await mine.getByText("Đang xử lý").waitFor();
    await waiting.getByRole("button", { name: "Bỏ IMG_1.heic" }).click();
    await waiting.waitFor({ state: "detached" });

    await library.getByLabel("Lọc media").selectOption({ label: "Thiếu alt" });
    await mine.click();
    const detail = library.getByRole("region", { name: "Chi tiết Bếp gỗ óc chó thử" });
    // The places it is used at could not be read: it says so, and asks again.
    await library.getByRole("button", { name: "Đóng", exact: true }).click();
    await page.route(/\/api\/admin\/get\?type=media/, (route) => route.fulfill({ status: 500, json: { error: "unavailable" } }));
    await mine.click();
    await detail.getByText("Chưa đọc được chỗ dùng.").waitFor();
    await page.unroute(/\/api\/admin\/get\?type=media/);
    await detail.getByRole("button", { name: "Thử lại" }).click();
    await detail.getByText("Chưa chỗ nào dùng.").waitFor();
    // Words that are not saved yet stay while a search leaves the photo out, and the search keeps the keyboard.
    await detail.getByLabel("Mô tả ảnh, alt (EN)").fill("Test walnut kitchen");
    await library.getByLabel("Tìm media").fill("zzzz");
    await library.getByText("Không có media phù hợp.", { exact: false }).waitFor();
    await library.getByLabel("Tìm media").press("Control+a");
    await library.getByLabel("Tìm media").press("Delete");
    await mine.waitFor();
    assert.equal(await library.getByLabel("Tìm media").evaluate((input) => input === input.ownerDocument.activeElement), true);
    assert.equal(await detail.getByLabel("Mô tả ảnh, alt (EN)").inputValue(), "Test walnut kitchen");
    await shot(page, "31-media-chi-tiet");
    await detail.getByRole("button", { name: "Lưu alt" }).click();
    await mine.waitFor({ state: "detached" }); // nothing is missing any more
    await library.getByLabel("Lọc media").selectOption({ label: "Chưa dùng" });
    await mine.waitFor();
    const tags = detail.getByLabel("Tag, cách nhau bằng dấu phẩy");
    await tags.fill("óc chó, mẫu tường cong, óc chó,");
    // What was saved stays on screen while the list is read again.
    let letGo;
    const held = new Promise((resolve) => { letGo = resolve; });
    await page.route(whole, async (route) => {
      await held;
      await route.continue();
    });
    await detail.getByRole("button", { name: "Lưu alt" }).click();
    await detail.getByRole("button", { name: "Lưu alt" }).waitFor({ state: "detached" });
    assert.equal(await tags.inputValue(), "óc chó, mẫu tường cong");
    letGo();
    await page.unroute(whole);
    await library.getByLabel("Tìm media").fill("mau tuong cong"); // a tag finds it, with or without the marks
    await shelf.nth(1).waitFor({ state: "detached" });
    await mine.waitFor();
    await library.getByLabel("Tìm media").fill("");
    await detail.getByRole("button", { name: "Đưa vào thùng rác" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Đưa vào thùng rác" }).click();
    await mine.waitFor({ state: "detached" });
    assert.equal(await library.getByLabel("Tìm media").evaluate((input) => input === input.ownerDocument.activeElement), true);

    assert.deepEqual(await page.getByRole("button", { name: "Hoàn tác" }).evaluate(dropFile), [true, true]);

    // A video (cms-editor-media R3): the frame the user picks goes first and is its poster. clip.mp4 is red for a second, then blue.
    await library.getByLabel("File ảnh, video").setInputFiles([
      { name: "clip.mp4", mimeType: "video/mp4", buffer: await readFile(new URL("./clip.mp4", import.meta.url)) },
      { name: "hong.mp4", mimeType: "video/mp4", buffer: png },
    ]);
    await waiting.getByText("Không đọc được video này, xuất lại dạng MP4 (H.264).").waitFor();
    await waiting.getByRole("button", { name: "Bỏ hong.mp4" }).click();
    await waiting.getByLabel("Ảnh bìa: giây 0,5").fill("1.5");
    await waiting.getByLabel("Mô tả video, alt (VI)").fill("Quay thử tủ bếp");
    await shot(page, "35-media-video");
    await waiting.getByRole("button", { name: "Tải lên 1 file" }).click();
    await waiting.waitFor({ state: "detached" });
    await library.getByLabel("Lọc media").selectOption({ label: "Video" });
    const clip = shelf.filter({ hasText: "Quay thử tủ bếp" });
    await clip.getByText("Video 2 giây").waitFor();
    const [{ data: { posterId } }] = (await api(page, `media-list?q=${encodeURIComponent("Quay thử tủ bếp")}`)).items;
    const [red, , blue] = await page.evaluate(async (id) => {
      const file = await fetch(`/api/admin/media-file?id=${id}`); // the original: its small copy is not made yet
      if (!file.ok) throw new Error(`the poster answers ${file.status}`);
      const canvas = new globalThis.OffscreenCanvas(1, 1).getContext("2d");
      canvas.drawImage(await globalThis.createImageBitmap(await file.blob()), 0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data];
    }, posterId);
    assert.ok(blue > red, "the poster is the frame at 1.5 s");

    await library.getByLabel("Lọc media").selectOption({ label: "Đang dùng" });
    const known = await shelf.nth(2).getAttribute("title");
    await library.getByLabel("Tìm media").fill(known);
    await shelf.nth(2).waitFor({ state: "detached" });
    await shelf.first().click();
    const use = library.locator(".media-detail__uses > li").filter({ has: page.getByRole("button") }).first();
    await use.waitFor();
    assert.equal(await library.getByRole("button", { name: "Đưa vào thùng rác" }).isDisabled(), true);
    await shot(page, "32-media-noi-dung");
    const used = (await use.locator("p").evaluate((path) => path.firstChild.textContent)).split(" › ").at(-1);
    await use.getByRole("button").first().click();
    await nameIs(page, used);

    // In a post (cms-content R5) a video goes into the wide frame of one media: elsewhere the tab says so, and the first place takes it.
    await edgeTab(page, "Nội dung").click();
    await page.locator('.row[data-type="news"]', { hasText: "Quầy kệ cửa hàng nhỏ" }).first().dblclick();
    await nameIs(page, "Quầy kệ cửa hàng nhỏ vừa trưng bày vừa chứa hàng");
    const inAsset = page.locator(".panel--asset");
    const list = assetsOf(page, "Ảnh trong bài");
    await list.first().waitFor();
    const before = await list.count();
    await inAsset.getByRole("button", { name: "Thêm media" }).click();
    await inAsset.getByLabel("Tìm media").fill("quay thu");
    await inAsset.locator("button.picker__tile", { hasText: "Video" }).click();
    await page.getByText("Video chỉ đặt được ở khung một media rộng hết trang.", { exact: false }).first().waitFor();
    await inAsset.getByRole("button", { name: "Xong" }).click();
    const film = list.and(page.getByRole("button", { name: "Video: Quay thử tủ bếp" }));
    await film.click();
    for (let at = before; at > 0; at -= 1) await inAsset.getByRole("button", { name: "Đưa lên trước" }).click();
    const plays = async (selector) => {
      const player = page.frameLocator(MAIN).locator(selector).first();
      await player.waitFor();
      assert.equal(await player.evaluate((video) => new Promise((resolve) => {
        if (video.readyState) return resolve(video.videoWidth);
        video.addEventListener("loadedmetadata", () => resolve(video.videoWidth));
        video.addEventListener("error", () => resolve("error"));
      })), 320);
    };
    await plays(".blk-video video");
    await shot(page, "36-video-trong-bai");
    // A press on it picks it as one on a photo does, without the crop (cms-viewports R7); a photo takes its place, and it the photo's.
    const tool = (label) => page.locator(".canvas-bar").getByRole("button", { name: label, exact: true });
    const swap = async (selector, tile) => {
      await page.frameLocator(MAIN).locator(selector).first().click();
      await tool("Đổi media").click();
      await panel.locator(".picker").waitFor();
      await panel.locator("button.picker__tile").filter(tile).first().click();
      await panel.locator(".picker").waitFor({ state: "detached" });
    };
    await page.frameLocator(MAIN).locator(".blk-video video").first().click();
    await tool("Gỡ khỏi khung").waitFor();
    await shot(page, "36-video-dang-chon");
    assert.equal(await tool("Cắt ảnh").count(), 0, "a video is not cropped");
    const frame = await page.frameLocator(MAIN).locator(".blk-video").first().getAttribute("data-block-index");
    await swap(".blk-video video", { hasNotText: "Video" });
    await film.waitFor({ state: "detached" });
    await page.frameLocator(MAIN).locator(".blk-video").first().waitFor({ state: "detached" });
    await swap(`[data-block-index="${frame}"] img`, { hasText: "Video" });
    await film.waitFor();
    await plays(".blk-video video");

    // In an Advertising card (cms-editor-media R6) the video gives the card its frame, plays on the card's page and is saved with its poster.
    await edgeTab(page, "Nội dung").click();
    await unfold(page, "cards");
    await branch(page, "cards:signage/light-boxes").getByRole("button", { name: "Tạo card" }).click();
    const making = page.locator("dialog.dialog");
    await making.getByLabel("Tên tiếng Việt").fill("Kệ có video");
    await making.getByLabel("Sản phẩm chính").selectOption("signage/light-boxes");
    await making.getByRole("button", { name: "Tạo" }).click();
    await nameIs(page, "Kệ có video");
    await inAsset.getByRole("button", { name: "Thêm media" }).click();
    await inAsset.getByLabel("Tìm media").fill("quay thu");
    await inAsset.locator("button.picker__tile", { hasText: "Video" }).click();
    await inAsset.getByRole("button", { name: "Xong" }).click();
    await assetsOf(page, "Ảnh của card").and(page.getByRole("button", { name: "Video: Quay thử tủ bếp" })).click();
    await panel.locator('[data-field="mediaItems.0"]').waitFor();
    assert.equal(await panel.getByRole("button", { name: "Cắt ảnh" }).count(), 0, "a video is not cropped");
    const frames = page.locator('[data-field="frame"] button.chip');
    assert.equal(await page.locator('[data-field="frame"] [aria-pressed="true"]').textContent(), "16:9");
    assert.equal(await frames.and(page.locator(":disabled")).count(), await frames.count(), "so the card keeps its frame");
    await page.frameLocator(MAIN).locator("[data-detail-related-title]").waitFor(); // the grid of the site takes the card
    await plays('video[poster*="media-file"]');
    await shot(page, "37-video-trong-card");
    const [cardSave] = await Promise.all([page.waitForResponse((response) => response.url().endsWith("/api/admin/save")), page.keyboard.press("Control+s")]);
    assert.equal(cardSave.status(), 200, await cardSave.text());
    const cardNow = (await api(page, "get?type=advertising-card&id=ke-co-video")).data;
    assert.match(cardNow.mediaItems[0].hlsSrc, /^\/v\/[0-9a-f]{32}\/master\.m3u8$/);
    assert.deepEqual([cardNow.media.src, cardNow.media.altVi], [cardNow.mediaItems[0].posterSrc, cardNow.mediaItems[0].altVi], "its poster is the picture of the card");
    await tabOf(page, "props").click(); // the save shows what the card still lacks

    // A new client logo is an SVG file and its two names; Lưu puts it on the page (cms-editor R7).
    await edgeTab(page, "Nội dung").click();
    await openRow("page-copy", "Trang chủ");
    await page.locator("#drop").click(); // the photos dropped on this page above: one is in a post too, so Lưu would stop at the page
    await confirmDrop(page);
    await page.locator("#drop[aria-disabled]").waitFor();
    await inAsset.getByRole("button", { name: "Thêm logo khách hàng" }).click();
    const naming = page.getByRole("dialog", { name: "Thêm logo khách hàng" });
    const drawing = (inside) => ({ name: "acme.svg", mimeType: "image/svg+xml", buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40">${inside}<path fill="#888" d="M0 0h120v40H0z"/></svg>`) });
    await naming.getByLabel("File logo", { exact: true }).setInputFiles({ name: "acme.png", mimeType: "image/png", buffer: png });
    await naming.getByText("Chỉ nhận file SVG.").waitFor();
    await naming.getByLabel("File logo", { exact: true }).setInputFiles(drawing("<script>1</script>"));
    await naming.getByLabel("Tên (VI)").fill("Khách thử");
    await naming.getByRole("textbox", { name: "Tên (EN)" }).fill("Test client");
    await naming.getByRole("button", { name: "Thêm logo" }).click();
    await naming.getByText("File SVG có phần không nhận được", { exact: false }).waitFor();
    await naming.getByLabel("File logo", { exact: true }).setInputFiles(drawing(""));
    await shot(page, "33-them-logo");
    await naming.getByRole("button", { name: "Thêm logo" }).click();
    await naming.waitFor({ state: "detached" });
    await page.locator('.props__head:has-text("Logo khách hàng")').waitFor();
    await page.frameLocator(MAIN).locator('img.client-logo-image[alt="Khách thử"]').first().waitFor({ state: "attached" });
    const [stored] = await Promise.all([page.waitForResponse((response) => response.url().endsWith("/api/admin/save") && response.request().postDataJSON().type === "client-logo"), page.keyboard.press("Control+s")]);
    assert.equal(stored.status(), 200, await stored.text());
    const logo = (await api(page, "list?type=client-logo")).items.at(-1);
    assert.deepEqual([logo.name, logo.status], ["Khách thử", "published"]);
    assert.match((await api(page, `get?type=client-logo&id=${logo.id}`)).data.src, /^\/v\/[0-9a-f]{32}\/logo-khach-thu-01\.svg$/);
    // Another drawing of the same client; and a strip of six keeps them all.
    const ofLogo = page.locator(".panel--props");
    await ofLogo.getByLabel("File logo", { exact: true }).setInputFiles({ name: "acme.png", mimeType: "image/png", buffer: png });
    await ofLogo.getByText("Chỉ nhận file SVG.").waitFor();
    await ofLogo.getByLabel("File logo", { exact: true }).setInputFiles(drawing('<path d="M0 0h9v9H0z"/>'));
    await page.locator('.panel--props .logo-thumb[src*="logo-khach-thu-02"]').waitFor();
    const otherLogos = (await api(page, "list?type=client-logo")).items.filter(({ status, id }) => status === "published" && id !== logo.id);
    for (const { id } of otherLogos.slice(5)) await api(page, "trash", { type: "client-logo", id });
    const [redrawn] = await Promise.all([page.waitForResponse((response) => response.url().endsWith("/api/admin/save")), page.keyboard.press("Control+s")]);
    assert.equal(redrawn.status(), 200, await redrawn.text());
    await assetsOf(page, "Logo khách hàng").first().click();
    await ofLogo.getByText("Dải logo phải còn ít nhất 6 logo.", { exact: false }).waitFor();
    assert.equal(await ofLogo.getByRole("button", { name: "Gỡ logo này" }).isDisabled(), true);
    await page.context().close();

    // Staff have no choice of what goes live, so the dialog itself says why it cannot go any more (cms-editor-ops R2).
    page = await open({ routes: {
      whoami: (route) => route.fulfill({ json: { email: "staff@example.com", role: "staff", stagingOrigin: null, active: FREE, prefs: null, firstUse: true } }),
      "build-status": (route) => route.fulfill({ json: answer }),
      "release-changes": (route) => route.fulfill({ json: { since: older.at, until: newer.at, truncated: false, codeChanged: false, items: [] } }),
    } });
    Object.assign(answer, { contentBuild: "idle", releaseBlock: { content: null, all: null } });
    await page.locator(".topbar").getByRole("button", { name: "Phát hành" }).click();
    const staffGo = page.getByRole("dialog").getByRole("button", { name: "Phát hành lên site chính" });
    await staffGo.and(page.locator(":enabled")).waitFor();
    answer.releaseBlock.content = "staging-behind"; // someone else saves
    await page.evaluate(() => globalThis.document.dispatchEvent(new Event("visibilitychange")));
    await page.getByRole("dialog").getByText("Chờ staging cập nhật xong.").waitFor();
    assert.equal(await staffGo.isDisabled(), true);
    await page.context().close();
  }

  // Chrome on a PC draws its scrollbars beside the page; Playwright hides them. The page keeps the width of its viewport (cms-viewports R1).
  const chrome = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH, ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    page = await open({ chrome });
    for (const [name, wide] of [["Điện thoại", 390], ["Tablet", 768], ["Laptop", 1440]]) {
      const html = viewport(page, name).locator('html:has(link[href="/admin/overlay.css"])');
      await html.locator("body").waitFor();
      assert.equal(await html.evaluate((node) => node.clientWidth), wide, name);
    }
  } finally {
    await chrome.close();
  }

  // The browser itself zoomed: the view still keeps to a pointer that drags it from inside a page (cms-viewports R3, R10).
  const profile = await mkdtemp(path.join(os.tmpdir(), "zoomed-"));
  await mkdir(path.join(profile, "Default"));
  await writeFile(path.join(profile, "Default/Preferences"), JSON.stringify({ partition: { default_zoom_level: { x: Math.log(0.8) / Math.log(1.2) } } }));
  const zoomed = await chromium.launchPersistentContext(profile, { channel: "chromium", executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH, viewport: null, args: ["--window-size=1440,900"] });
  try {
    page = await open({ chrome: { newContext: async () => zoomed } });
    await pageReady();
    assert.ok(Math.abs(await page.evaluate(() => globalThis.outerWidth / globalThis.innerWidth) - 0.8) < 0.02, "the browser is zoomed");
    const [, , laptop] = await boxesNow();
    const from = { x: laptop.x + laptop.width / 2, y: laptop.y + laptop.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(from.x - 100, from.y + 60, { steps: 8 });
    await settled(page);
    await page.mouse.up({ button: "middle" });
    const [, , now] = await boxesNow();
    level(now.x, laptop.x - 100, "to the side");
    level(now.y, laptop.y + 60, "down");
  } finally {
    await zoomed.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
} finally {
  localWorker.stop();
  await browser.close();
}
assert.deepEqual(errors, []);
assert.deepEqual(failed, []);
console.log(`[editor.e2e] PASS ${PART}`);
