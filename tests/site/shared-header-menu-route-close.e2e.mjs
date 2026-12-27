// Tapping a link in the full menu on phone: the menu closes as soon as the veil fully covers and the menu text finishes reversing, without waiting for the shutter
// and page scale (docs/designs/site/site-shell.md R4). Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/shared-header-menu-route-close.e2e.mjs
import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { SOFT } from "./harness.mjs";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium, devices } = await import("playwright");
const origin = process.env.BASE_URL || "http://127.0.0.1:8787";
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });

try {
  const context = await browser.newContext(devices["Pixel 7"]);
  const page = await context.newPage();
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => window.barba?.history && !document.documentElement.classList.contains("route-enter"));
  await page.tap("[data-menu-open]");
  // Wait for the open timeline to finish (focus returns to the close button).
  await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
  await page.evaluate(() => {
    const dialog = document.querySelector("#site-menu");
    const veil = document.querySelector(".route-veil");
    // setTimeout instead of rAF: headless does not run rAF when nothing repaints.
    const watch = () => {
      if (!dialog.open) {
        window.__menuClosed = { ms: performance.now() - window.__tapAt, veil: Number(getComputedStyle(veil).opacity) };
        return;
      }
      setTimeout(watch, 8);
    };
    dialog.addEventListener("click", () => {
      window.__tapAt = performance.now();
      watch();
    }, { capture: true, once: true });
  });
  await page.tap('#site-menu .menu-group__title[href="/residential/"]');
  await page.waitForFunction(() => window.__menuClosed, null, { timeout: 5_000 });
  const closed = await page.evaluate(() => window.__menuClosed);
  if (SOFT) {
    // Before the fix the menu closed after page scale, about 1.6s; after the fix about 0.75-0.9s.
    assert.ok(closed.ms < 1_300, `menu closed ${Math.round(closed.ms)}ms after tap`);
    assert.ok(closed.veil >= 0.999, `menu closed before the veil covered (opacity ${closed.veil})`);
  }
  await page.waitForURL(`${origin}/residential/`);
  assert.equal(await page.locator("#site-menu").evaluate((dialog) => /** @type {HTMLDialogElement} */ (dialog).open), false, "menu stays closed after the route lands");
  if (SOFT) await reopenHidden(page);
  await closeFreesPage(await context.newPage());
  await Promise.all(["Pixel 7", "Desktop Chrome"].map(backClosesMenu));
  if (SOFT) console.log(`[shared-header-menu-route-close] closed ${Math.round(closed.ms)}ms after tap, veil ${closed.veil}; reopen hidden`);
  else console.log("[shared-header-menu-route-close] menu closed after tap and the route landed");
} finally {
  await browser.close();
}

// Owner 2026-12-24 (site-shell R4): closing the menu gives the page back at once, and the button reopens a menu that is still closing.
async function closeFreesPage(page) {
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => window.barba?.history && !document.documentElement.classList.contains("route-enter"));
  await page.tap("[data-menu-open]");
  await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
  const state = () => page.evaluate(() => {
    const dialog = /** @type {HTMLDialogElement} */ (document.querySelector("#site-menu"));
    return { open: dialog.open, modal: dialog.matches(":modal"), locked: document.body.classList.contains("menu-open"),
      pageHit: !document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("#site-menu"),
      focus: document.activeElement?.matches("[data-menu-open]") };
  });
  await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector("[data-menu-close]")).click());
  assert.deepEqual(await state(), { open: true, modal: false, locked: false, pageHit: true, focus: true }, "the page is usable while the menu closes");
  await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector("[data-menu-open]")).click());
  await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
  assert.deepEqual(await state(), { open: true, modal: true, locked: true, pageHit: false, focus: false }, "the menu reopens mid-close");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !(/** @type {HTMLDialogElement} */ (document.querySelector("#site-menu")).open));
  assert.equal((await state()).focus, true, "focus stays on the menu button after the close ends");
  // Closed and reopened within one frame (a slow device): the menu is still open, modal and holds focus.
  await page.tap("[data-menu-open]");
  await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
  await page.evaluate(() => ["[data-menu-close]", "[data-menu-open]"].forEach((button) => /** @type {HTMLElement} */ (document.querySelector(button)).click()));
  await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"), null, { timeout: 5_000 });
  assert.deepEqual(await state(), { open: true, modal: true, locked: true, pageHit: false, focus: false }, "the menu reopens within one frame");
}

// Owner 2026-12-27 (site-shell R4): Back with the menu open closes the menu and the page stays; however the menu closes, one more Back
// is the page before, at its own scroll position.
async function backClosesMenu(device) {
  const context = await browser.newContext(devices[device]);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const settled = (/** @type {string} */ route) => page.waitForFunction((expected) => location.pathname === expected && window.barba?.history?.current
    && !window.barba.transitions.isRunning && !document.documentElement.classList.contains("route-enter")
    && !document.body.classList.contains("is-transitioning")
    && !(/** @type {HTMLDialogElement} */ (document.querySelector("#site-menu")).open), route);
  const openMenu = async () => {
    await page.click("[data-menu-open]");
    await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
  };
  const back = () => page.evaluate(() => history.back());
  const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
  const start = async () => {
    await page.goto(`${origin}/`);
    await settled("/");
    await page.evaluate(() => window.barba.go("/privacy/"));
    await settled("/privacy/");
  };

  await start();
  // With a mouse the header leaves with the scroll; the menu button is there at the top.
  if (devices[device].hasTouch) {
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForFunction(() => window.scrollY > 290);
  }
  const y = await scrollY();
  await openMenu();
  await back();
  await settled("/privacy/");
  assert.equal(await scrollY(), y, `${device}: Back closes the menu and the page stays where it was`);
  assert.equal(await page.evaluate(() => document.activeElement?.matches("[data-menu-open]")), true, `${device}: focus returns to the menu button`);
  await back();
  await settled("/");

  // Closed with the button, with Escape, and closed then reopened at once: no press of Back is lost on a menu that is gone.
  await start();
  await openMenu();
  await page.click("[data-menu-close]");
  await settled("/privacy/");
  await openMenu();
  await page.keyboard.press("Escape");
  await settled("/privacy/");
  await openMenu();
  await page.evaluate(() => ["[data-menu-close]", "[data-menu-open]"].forEach((button) => /** @type {HTMLElement} */ (document.querySelector(button)).click()));
  await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
  await back();
  await settled("/privacy/");
  await back();
  await settled("/");

  // A menu link opened from the page: Back returns to that page, then to the one before.
  await start();
  await openMenu();
  await page.click('#site-menu .menu-group__title[href="/residential/"]');
  await settled("/residential/");
  await back();
  await settled("/privacy/");
  await back();
  await settled("/");

  // The language switch replaces the page, menu or not.
  await start();
  await openMenu();
  await page.click('#site-menu [data-language-option="en"]');
  await settled("/en/privacy/");
  await back();
  await settled("/");

  // Advertising filters in place: the menu link to the whole grid adds one entry, and Back undoes it.
  await page.goto(`${origin}/advertising-products/bien-van-phong/`);
  await settled("/advertising-products/bien-van-phong/");
  await page.waitForSelector("[data-masonry-card]");
  await openMenu();
  await page.click('#site-menu .menu-group__title[href="/advertising-products/"]');
  await settled("/advertising-products/");
  await openMenu();
  await back();
  await settled("/advertising-products/");
  await back();
  await settled("/advertising-products/bien-van-phong/");

  if (SOFT) {
    // The keyboard ring stays away from a menu opened by touch or mouse, and stays for the keyboard.
    const ring = () => page.evaluate(() => {
      const style = getComputedStyle(/** @type {Element} */ (document.activeElement));
      return style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) > 0;
    });
    await page.goto(`${origin}/`);
    await settled("/");
    if (devices[device].hasTouch) await page.tap("[data-menu-open]");
    else await page.click("[data-menu-open]");
    await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
    assert.equal(await ring(), false, `${device}: no ring on the close button after a tap`);
    await back();
    await settled("/");
    assert.equal(await ring(), false, `${device}: no ring on the menu button after Back`);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.matches("[data-menu-close]"));
    assert.equal(await ring(), true, `${device}: the keyboard sees its ring`);
    await page.keyboard.press("Escape");
    await settled("/");
    assert.equal(await ring(), true, `${device}: the ring returns with the focus`);
  }
  await context.close();
}

async function reopenHidden(page) {
  // Reopen the menu after the route: menu text must stay hidden until the shutter covers. syncDocumentState once cleared the menu's GSAP style
  // so all 6 groups showed immediately on the new page (owner 2026-11-08, PC).
  await page.waitForFunction(() => !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"));
  const hiddenAtOpen = await page.evaluate(() => new Promise((resolve) => {
    document.querySelector("[data-menu-open]").click();
    requestAnimationFrame(() => resolve([...document.querySelectorAll("#site-menu .menu-group")].map((group) => Number(getComputedStyle(group).opacity))));
  }));
  assert.ok(hiddenAtOpen.every((opacity) => opacity === 0), `menu groups visible at open after route: ${hiddenAtOpen}`);
}
