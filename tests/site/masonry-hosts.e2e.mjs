// Shared matrix for every place that has masonry (masonry-reuse step 2, owner approved 2026-11-09): the same scenario runs on the Advertising
// masonry, the Projects masonry and related at detail. A fix in one place that the others do not get turns the matrix red there.
// Run: pnpm dev, then BASE_URL=http://127.0.0.1:8787 node tests/site/masonry-hosts.e2e.mjs
// MASONRY_HOSTS=advertising,related and MASONRY_VIEWPORTS=1920x940 run a subset; MASONRY_PARITY=only runs only the motion parity cases.
import assert from "node:assert/strict";
// Swipe coverage levels and the "a seed proved every parity case" check are owner baselines: soft gate only (card #1672). MOTION
// stays: the CTA reveal on first entering view and the layout slide parity are motion behaviour.
import { BASE_URL, SOFT, VIEWPORTS as DEVICES, launchBrowser, openPage, pinBrowseSeed, quietFor, MOTION } from "./harness.mjs";
const VARIANT = /-(?:240|480|960|1600|2048)\.(?:jxl|webp)$/;

const detailReady = (page) => page.waitForFunction(() => document.querySelector("[data-detail-view]")?.dataset.masonryDetailReady === "true"
  && !document.documentElement.classList.contains("route-enter") && !document.body.classList.contains("is-transitioning"), null, { timeout: 20000 });
const gridReady = (page) => page.waitForFunction(() => document.documentElement.classList.contains("motion-ready")
  && document.querySelector("[data-masonry-cta-skeleton]")?.dataset.masonryCtaReady === "true", null, { timeout: 20000 });

// Per host: how to open it, grid root; every masonry item carries the shared data-masonry-item marker (masonry-reuse step 3).
const HOSTS = {
  advertising: { root: "[data-project-grid]", card: "[data-masonry-item]",
    open: async (page) => { await page.goto(`${BASE_URL}/advertising-products/`, { waitUntil: "domcontentloaded" }); await gridReady(page); } },
  projects: { root: "[data-project-grid]", card: "[data-masonry-item]",
    open: async (page) => { await page.goto(`${BASE_URL}/projects/`, { waitUntil: "domcontentloaded" }); await gridReady(page); } },
  // As the owner uses it: click a card on the masonry (soft route, CTA switches to detail). Step 5 reloads the page, i.e. a direct entry.
  related: { root: "[data-detail-related-grid]", card: "[data-masonry-item]",
    open: async (page) => {
      await page.goto(`${BASE_URL}/advertising-products/`, { waitUntil: "domcontentloaded" });
      await gridReady(page);
      await page.waitForTimeout(800);
      await page.locator("[data-masonry-card]:not([hidden]) > a").first().click();
      await detailReady(page);
    } },
};
// 1920x940: the owner's PC screen, where a portrait card taller than 60% of the viewport (threshold for upgrading to the original) occurs.
const VIEWPORTS = { "1920x940": { width: 1920, height: 940 }, "384x724": DEVICES.a04s };
const pick = (env, all) => {
  const ids = process.env[env] ? process.env[env].split(",") : Object.keys(all);
  ids.forEach((id) => assert.ok(all[id], `${env}: missing ${id}`));
  return ids;
};

// Measured in-page from the first load: the CTA showing before entering view.
const firstEntryProbe = () => {
  window.__masonry = { ctaEarly: false, frames: [], running: false };
  const state = window.__masonry;
  const tick = () => {
    const cta = document.querySelector("[data-masonry-grid-cta]");
    // Measure the button itself: the top of the CTA cluster is the batch tail, which sits in the viewport well before the button.
    // Only consider the moment the button just received the reveal class; scrolling elsewhere afterwards, a button already revealed is correct.
    const link = cta?.querySelector("[data-motion-fade]");
    const shown = Boolean(link?.classList.contains("is-motion-inview"));
    // The hidden cluster waiting for the detail batch mount may receive the reveal class and be reset after the mount (R9), so do not check while hidden;
    // bug #755 is caught by ctaShownNow at the moment before the CTA enters view.
    if (shown && !state.shown && link.getBoundingClientRect().top > innerHeight) {
      state.ctaEarly = `${Math.round(link.getBoundingClientRect().top - innerHeight)}px (${state.phase || "load"})`;
    }
    state.shown = shown;
    if (state.running) {
      // Fraction of the card area in the viewport (from the grid root top to the CTA cluster top) covered by real cards, temp cards, primary or the batch
      // frame (16px sample grid). The batch frame fills the staggered grid bottom: random card order sometimes leaves one column 600px longer than
      // the others. A fully empty frame counts as 0, not skipped.
      const root = document.querySelector(state.root)?.getBoundingClientRect();
      const rects = [...document.querySelectorAll(`${state.root} :is(${state.card}), ${state.root} .masonry-ghost, [data-detail-primary], [data-masonry-cta-frame]`)]
        .map((node) => node.getBoundingClientRect()).filter((rect) => rect.bottom > 0 && rect.top < innerHeight && rect.height > 0);
      const zoneBottom = state.zoneBottom - (window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY);
      const bottom = Math.min(innerHeight, root.bottom, zoneBottom);
      let covered = 0;
      let total = 0;
      for (let y = Math.max(0, root.top) + 8; y < bottom; y += 16) {
        for (let x = root.left + 8; x < root.right; x += 16) {
          total += 1;
          if (rects.some((rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) covered += 1;
        }
      }
      if (total > 0) state.frames.push(covered / total);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const scrollTo = (page, top) => page.evaluate((y) => window.TruongThinhMotion?.setLogicalScroll?.(y) || window.scrollTo(0, y), top);
// Whether the CTA button has received the reveal class. Before the CTA first enters view it must not be revealed, even when the CTA cluster was temporarily in
// the viewport while waiting for the batch mount (bug #755 at detail: motion ran while the cluster was still hidden at the canvas top).
const ctaShownNow = (page) => page.evaluate(() => Boolean(document.querySelector("[data-masonry-grid-cta] [data-motion-fade]")?.classList.contains("is-motion-inview")));
const coverage = async (page, ms = 300) => {
  await page.evaluate(() => { window.__masonry.frames = []; window.__masonry.running = true; });
  await page.waitForTimeout(ms);
  return page.evaluate(() => { window.__masonry.running = false; return window.__masonry.frames; });
};

// Motion parity (masonry R7, host.mjs): the same layout motion cases on the main masonry and on related. Each went red on related
// while the two grids kept their own copy (it cut slides, reordered with insertBefore, let Tab into a hidden card); Tab also went red
// on the main masonry, whose DOM order stayed stale for the whole slide and whose cards kept in the release zone kept the old layout's
// aria-posinset.
// `seed` pins the visit seed, so the cards and suggestion tags are the same every run; the one picked per host made each case red on
// the old code (a shown card changing DOM place, the Tab walk reaching a card hidden in the motion).
// `change(page, step)`: step 0 narrows the card set, step 1 widens it back; both run a layout motion.
const PARITY = {
  // Narrowing to a category slides only the cards of it already on screen: take the first category with a card in view.
  advertising: { root: "[data-project-grid]", seed: "masonry-host-parity",
    open: (page) => HOSTS.advertising.open(page),
    change: async (page, step) => {
      if (step) return page.locator("[data-masonry-filter='all']").click();
      const slug = await page.evaluate(() => {
        const shown = [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-project-grid] [data-masonry-card]:not([hidden])"))]
          .filter((node) => node.getBoundingClientRect().top < innerHeight).map((node) => node.dataset.masonryCard);
        return [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-masonry-filter]"))].map((link) => link.dataset.masonryFilter)
          .find((filter) => filter !== "all" && shown.some((id) => id.startsWith(`${filter}-`)));
      });
      assert.ok(slug, "no category matches a card in view");
      return page.locator(`[data-masonry-filter='${slug}']`).click();
    } },
  // The same suggestion tag twice: on, then off.
  related: { root: "[data-detail-related-grid]", seed: "p1",
    open: (page) => HOSTS.related.open(page),
    change: (page) => page.locator("[data-detail-related-grid] [data-masonry-suggestion-tag]").first().click() },
};
// Animations run 20x slower (CDP timeline rate), so a 0.4 s slide lasts 8 s of wall time; timers keep real time.
const SLOW = 0.05;
const LAYOUT_MOTION = ["masonry-slide", "masonry-size", "related-detour"];
// Runs in the page: whether the grid's running layout animations named `names` are `some` (true) or none (false).
const hasMotion = ([selector, names, some]) => some === document.getAnimations().some((animation) => names.includes(animation.id)
  && animation.playState === "running" && document.querySelector(selector)?.contains(/** @type {KeyframeEffect} */ (animation.effect)?.target));
const motionCount = (page, root, ids = LAYOUT_MOTION) => page.evaluate(([selector, names]) => document.getAnimations()
  .filter((animation) => names.includes(animation.id) && animation.playState === "running"
    && document.querySelector(selector)?.contains(/** @type {KeyframeEffect} */ (animation.effect)?.target)).length, [root, ids]);
// Whether the change started a slide within 15 s.
const startMotion = async (page, host, step) => {
  await host.change(page, step);
  return page.waitForFunction(hasMotion, [host.root, ["masonry-slide"], true], { timeout: 15000 }).then(() => true, () => false);
};
const settleMotion = async (page, root) => {
  await page.waitForFunction(hasMotion, [root, LAYOUT_MOTION, false], { timeout: 30000 });
  // The settle timer fires right after the last slide ends and puts the cards back in layout order.
  await quietFor(page, 500);
};
// Every shown card gets a child running a long CSS animation. A card the DOM pass detaches (insertBefore) restarts it; one moved
// with moveBefore keeps the same animation, as it keeps its reveal fade.
const armProbes = (page, root) => page.evaluate((selector) => {
  const grid = document.querySelector(selector);
  if (!document.querySelector("#tt-probe-style")) {
    document.head.insertAdjacentHTML("beforeend", "<style id='tt-probe-style'>.tt-probe{position:absolute;width:0;height:0;pointer-events:none;"
      + "animation:tt-probe 600s linear}@keyframes tt-probe{to{opacity:.5}}</style>");
  }
  const state = { probes: new Map(), touched: new Set(), moved: new Set() };
  for (const card of grid.querySelectorAll("[data-masonry-item]")) {
    if (card.hidden) continue;
    const probe = card.querySelector(".tt-probe") || card.appendChild(Object.assign(document.createElement("i"), { className: "tt-probe" }));
    state.probes.set(card, probe.getAnimations()[0]);
  }
  // A card hidden or shown on the way (motion cohort) restarts its animations through display: none; those are left out.
  state.observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") state.touched.add(record.target);
      else for (const node of record.removedNodes) if (state.probes.has(node)) state.moved.add(node);
    }
  });
  state.observer.observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  Reflect.set(window, "__probe", state);
}, root);
const readProbes = (page) => page.evaluate(() => {
  const { probes, touched, moved, observer } = Reflect.get(window, "__probe");
  observer.disconnect();
  let kept = 0;
  const restarted = [];
  for (const card of moved) {
    if (!card.isConnected || card.hidden || touched.has(card)) continue;
    if (card.querySelector(".tt-probe")?.getAnimations()[0] === probes.get(card)) kept += 1;
    else restarted.push(card.dataset.masonryItem);
  }
  return { kept, restarted };
});
// Where focus is: its card's layout position (aria-posinset) and a mark set on the focused element, to tell a press that moved nothing.
const focusState = (page, root) => page.evaluate((selector) => {
  const grid = document.querySelector(selector);
  const position = (node) => Number(node?.closest("[data-masonry-item]")?.getAttribute("aria-posinset"));
  const active = /** @type {HTMLElement | null} */ (document.activeElement);
  const fresh = !active?.dataset.ttTabbed;
  if (active?.dataset) active.dataset.ttTabbed = "true";
  const card = /** @type {HTMLElement | null} */ (active?.closest("[data-masonry-item]"));
  // DOM order as aria-posinset (h: hidden, *: focused), for the failure message.
  const order = [.../** @type {NodeListOf<HTMLElement>} */ (grid.querySelectorAll("[data-masonry-item]"))].map((node) => `${node.getAttribute("aria-posinset")}${node.hidden ? "h" : ""}${node === card ? "*" : ""}`).join(" ");
  return { order, fresh, inside: Boolean(card && grid.contains(card)), shown: Boolean(card && !card.hidden && card.getClientRects().length),
    at: position(active), where: active?.outerHTML.slice(0, 120), suggestion: position(grid.querySelector("[data-masonry-suggestion-tag]")) };
}, root);
// Tab from the first card while the motion runs: each press moves focus to a new element, in the same card (a card with several
// media has its media buttons) or the next card in layout order (related skips its pinned suggestion); never a hidden card or
// outside the grid.
const tabWalk = async (page, root, presses) => {
  await page.evaluate((selector) => {
    const position = (node) => Number(node.closest("[data-masonry-item]").getAttribute("aria-posinset"));
    [...document.querySelector(selector).querySelectorAll("[data-masonry-item]:not([hidden]) > a")]
      .sort((a, b) => position(a) - position(b))[0].focus({ preventScroll: true });
  }, root);
  const start = await focusState(page, root);
  let before = start.at;
  for (let index = 0; index < presses; index += 1) {
    const expected = before + 1 === start.suggestion ? before + 2 : before + 1;
    await page.keyboard.press("Tab");
    const now = await focusState(page, root);
    if (!now.inside) return { ok: false, why: `Tab ${index} left the grid from card ${before} to ${now.where}` };
    if (!now.shown) return { ok: false, why: `Tab ${index} focused hidden card ${now.at}` };
    if (!now.fresh) return { ok: false, why: `Tab ${index} from card ${before} moved focus to an element already visited` };
    if (now.at !== expected && now.at !== before) return { ok: false, why: `Tab ${index} from card ${before} went to ${now.at}, expected ${expected}; DOM ${now.order}` };
    before = now.at;
  }
  return before - start.at >= presses / 4 ? { ok: true, at: before } : { ok: false, why: `${presses} presses only reached card ${before}` };
};
// One run of the three cases on one seed. `failures` are real defects; `unproven` lists cases whose situation did not occur.
const parityOnce = async (browser, host, seed) => {
  const failures = [];
  const { context, page } = await openPage(browser, VIEWPORTS["1920x940"], MOTION);
  try {
    await pinBrowseSeed(context, seed);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await host.open(page);
    await settleMotion(page, host.root);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Animation.enable");
    // 1. Settle: a slide is not cut while it still runs (host.settle waits out the remaining time).
    await armProbes(page, host.root);
    await cdp.send("Animation.setPlaybackRate", { playbackRate: SLOW });
    if (!await startMotion(page, host, 0)) return { failures, unproven: ["the first change started no slide"] };
    // Nothing may cut the slides in this window: the old related settle cut them at 0.4 s of real time.
    await quietFor(page, 1200);
    const running = await motionCount(page, host.root, ["masonry-slide"]);
    if (!running) failures.push("slides were cut before they finished (none running 1.2 s into an 8 s slide)");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
    await settleMotion(page, host.root);
    // 2. Reorder: putting cards back in layout order does not restart their animations (reveal fade).
    const probes = await readProbes(page);
    if (probes.restarted.length) failures.push(`DOM reorder restarted the animations of ${probes.restarted.length} cards (${probes.restarted.slice(0, 5).join(", ")})`);
    // 3. Tab while the motion runs.
    await cdp.send("Animation.setPlaybackRate", { playbackRate: SLOW });
    if (!await startMotion(page, host, 1)) return { failures, unproven: ["the second change started no slide"] };
    const walk = await tabWalk(page, host.root, 40);
    await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
    if (!walk.ok) failures.push(walk.why);
    if (errors.length) failures.push(`runtime errors ${JSON.stringify(errors)}`);
    const unproven = probes.kept + probes.restarted.length ? [] : ["no shown card changed DOM place"];
    console.log(`${host.label} seed ${seed}: ${running} slides at 1.2 s, ${probes.kept} moved cards kept their animation, `
      + `Tab ${walk.ok ? `reached card ${walk.at}` : "red"}`);
    return { failures, unproven };
  } finally {
    await context.close();
  }
};
// A seed fixes the cards and suggestion tags. The first seeds were picked so each case meets its situation; a catalog change may
// shift that, so the next seed is tried until one does. A defect on any seed fails at once.
const PARITY_SEEDS = (process.env.MASONRY_PARITY_SEED || "masonry-host-parity,p1,p2,p3,p4").split(",");
const runParity = async (browser, check) => {
  for (const id of pick("MASONRY_HOSTS", HOSTS).filter((name) => PARITY[name])) {
    const host = { ...PARITY[id], label: `${id} parity` };
    const seeds = [host.seed, ...PARITY_SEEDS.filter((seed) => seed !== host.seed)];
    let unproven = [];
    for (const seed of seeds) {
      const result = await parityOnce(browser, host, seed);
      result.failures.forEach((failure) => check(host.label, false, `seed ${seed}: ${failure}`));
      unproven = result.unproven;
      if (result.failures.length || !unproven.length) break;
    }
    if (SOFT) check(host.label, !unproven.length, `no seed of ${seeds.join(", ")} proved every case: ${unproven.join("; ")}`);
  }
};

const browser = await launchBrowser();
const failures = [];
const check = (label, ok, detail) => { if (!ok) failures.push(`${label}: ${detail}`); };
try {
  for (const viewportId of process.env.MASONRY_PARITY === "only" ? [] : pick("MASONRY_VIEWPORTS", VIEWPORTS)) {
    for (const hostId of pick("MASONRY_HOSTS", HOSTS)) {
      const host = HOSTS[hostId];
      const label = `${hostId} ${viewportId}`;
      const { context, page } = await openPage(browser, VIEWPORTS[viewportId], MOTION);
      await context.addInitScript(firstEntryProbe);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await host.open(page);
      const sel = { root: host.root, card: host.card };
      await page.evaluate((value) => Object.assign(window.__masonry, value), sel);
      await page.waitForTimeout(1500);
      // The bottom of the card area is the CTA cluster top: swipe and rest only within the card area, so the CTA first enters view at step 5.
      const { rootTop, rootBottom, viewport } = await page.evaluate((root) => {
        const rect = document.querySelector(root).getBoundingClientRect();
        const y = window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
        const cta = document.querySelector("[data-masonry-grid-cta]")?.getBoundingClientRect();
        return { rootTop: rect.top + y, rootBottom: Math.min(rect.bottom, cta?.top ?? Infinity) + y, viewport: innerHeight };
      }, host.root);

      await page.evaluate((zoneBottom) => { window.__masonry.zoneBottom = zoneBottom; }, rootBottom);
      const phase = (name) => page.evaluate((value) => { window.__masonry.phase = value; }, name);
      await phase("settled");
      // 1. Coverage at rest at a few grid positions: the baseline for the swipe.
      const span = Math.max(0, rootBottom - rootTop - viewport);
      const settled = [];
      for (const share of [0, 0.5, 1]) {
        await scrollTo(page, rootTop + span * share);
        await page.waitForTimeout(2000);
        settled.push(Math.min(...await coverage(page)));
      }
      const floor = Math.min(...settled) - 0.08;
      // The baseline drops on its own when the grid has gaps at rest: guard with a minimum level (staggered grid bottom leaves about 0.6).
      if (SOFT) check(label, Math.min(...settled) >= 0.5, `gaps already at rest, coverage ${settled.map((value) => value.toFixed(2)).join("/")}`);
      // Hard: half the viewport or more left blank at rest means cards failed to show.
      check(label, Math.min(...settled) >= 0.5, `blank gaps at rest, coverage ${settled.map((value) => value.toFixed(2)).join("/")}`);

      await phase("fling");
      // 2. A very fast swipe across the whole grid (20 viewports/s, CPU throttled 4x): every frame keeps the coverage level of rest.
      await scrollTo(page, rootTop);
      await page.waitForTimeout(1500);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.evaluate(() => { window.__masonry.frames = []; window.__masonry.running = true; });
      await page.evaluate(([from, distance, perSecond]) => new Promise((resolve) => {
        const begin = performance.now();
        const frame = (now) => {
          const progress = Math.min(1, (now - begin) / Math.max(1000, 1000 * distance / perSecond));
          window.TruongThinhMotion?.setLogicalScroll?.(from + distance * progress) || window.scrollTo(0, from + distance * progress);
          if (progress < 1) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      }), [rootTop, span, 20 * viewport]);
      const fling = await page.evaluate(() => { window.__masonry.running = false; return window.__masonry.frames; });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      // A grid shorter than two viewports has nothing to swipe: say so in the log, do not skip silently.
      const flingRan = span > viewport;
      if (flingRan) {
        if (SOFT) check(label, fling.length > 5, `fast swipe measured only ${fling.length} frames`);
        // Second-worst frame: a lone dropped frame on a busy runner is not a real gap.
        const worstTwo = [...fling].sort((a, b) => a - b)[1] ?? 0;
        if (SOFT) check(label, worstTwo >= floor, `fast swipe exposed a gap, second-worst ${worstTwo.toFixed(3)} below ${floor.toFixed(3)}`);
      }

      // 3. Stop: no card may be retained beyond two viewports (the scroll window retention zone).
      await page.waitForTimeout(3000);
      const farthest = await page.evaluate(({ root, card }) => Math.max(0, ...[...document.querySelectorAll(`${root} :is(${card})`)]
        .filter((node) => !node.hidden && node.getClientRects().length)
        .map((node) => { const rect = node.getBoundingClientRect(); return Math.max(-rect.bottom, rect.top - innerHeight); })), sel);
      check(label, farthest <= 2 * viewport + 1, `card still attached ${Math.round(farthest)}px from the viewport`);

      // 4. Cards are small frames: at rest they keep the frame-fitting variant, not the large original (progressive-loading R10).
      await page.waitForTimeout(3000);
      const upgraded = await page.evaluate(({ root, card, variant }) => [...document.querySelectorAll(`${root} :is(${card}) img`)]
        .filter((image) => image.currentSrc && image.clientWidth > 0 && !new RegExp(variant).test(new URL(image.currentSrc).pathname)
          && image.naturalWidth > 1.5 * image.clientWidth * devicePixelRatio)
        .map((image) => new URL(image.currentSrc).pathname), { ...sel, variant: VARIANT.source });
      check(label, !upgraded.length, `card upgraded to original ${JSON.stringify(upgraded)}`);

      // 5. Reload (F5) then drag from top to bottom: the batch frame enters view for the first time before the arc (bug #757 shows only on this
      // path), the CTA does not show before entering view.
      check(label, !await ctaShownNow(page), "CTA shown before entering view");
      // The very first open path (soft route with related) must also be clean: the F5 below reinitializes the measurement.
      const opened = await page.evaluate(() => ({ ctaEarly: window.__masonry.ctaEarly }));
      check(label, !opened.ctaEarly, `CTA shown early before F5: ${opened.ctaEarly}`);
      check(label, !errors.length, `runtime errors ${JSON.stringify(errors)}`);
      errors.length = 0;
      await page.reload({ waitUntil: "domcontentloaded" });
      await (host.root === "[data-project-grid]" ? gridReady(page) : detailReady(page));
      await page.evaluate((value) => Object.assign(window.__masonry, value, { phase: "end" }), sel);
      await page.waitForTimeout(1500);
      check(label, !await ctaShownNow(page), "after F5: CTA shown before entering view");
      await page.evaluate(async () => {
        const end = () => document.documentElement.scrollHeight - innerHeight;
        let y = 0;
        if (!window.TruongThinhMotion?.setLogicalScroll?.(0)) window.scrollTo(0, 0);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        // The bottom is recomputed each step: batch and related can lengthen the page while scrolling.
        while (y < end()) {
          y = Math.min(end(), y + innerHeight / 2);
          if (!window.TruongThinhMotion?.setLogicalScroll?.(y)) window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
      });
      await page.waitForTimeout(2000);
      const end = await page.evaluate(() => ({ ctaEarly: window.__masonry.ctaEarly,
        ctaShown: Boolean(document.querySelector("[data-masonry-grid-cta] [data-motion-fade]")?.classList.contains("is-motion-inview")) }));
      // 6. No holes (masonry R5): at the grid tail, each card and batch frame sits exactly one gap below the nearest item
      // above it in the same column; tail holes already have filler frames.
      const holes = await page.evaluate(({ root, card }) => {
        const gap = innerWidth <= 960 ? 15 : innerWidth <= 1200 ? 25 : 35;
        const scrollTop = window.TruongThinhMotion?.getLogicalScroll?.() ?? scrollY;
        const items = [...document.querySelectorAll(`${root} :is(${card}), [data-masonry-cta-frame]`)]
          .filter((node) => !node.hidden && node.getClientRects().length)
          .map((node) => {
            // Layout position (offset), not rect: the skeleton batch has its own parallax translate.
            let left = 0, top = 0;
            for (let at = node; at; at = at.offsetParent) { left += at.offsetLeft; top += at.offsetTop; }
            const rect = { left, top, right: left + node.offsetWidth, bottom: top + node.offsetHeight };
            return { node, frame: node.matches("[data-masonry-cta-frame]"), rect };
          })
          // Only the zone surely mounted (the virtual window adds one viewport each side), so no card between two measured items is missing.
          .filter(({ rect }) => rect.top >= scrollTop - innerHeight / 2 && rect.bottom <= scrollTop + 1.5 * innerHeight);
        const found = [];
        for (const below of items) {
          const above = items.filter((item) => item !== below && item.rect.bottom <= below.rect.top + 1
            && Math.min(item.rect.right, below.rect.right) - Math.max(item.rect.left, below.rect.left) > 1)
            .sort((a, b) => b.rect.bottom - a.rect.bottom)[0];
          if (!above) continue;
          const expected = gap;
          const actual = below.rect.top - above.rect.bottom;
          if (Math.abs(actual - expected) > 1.5) found.push(`${above.node.dataset.masonryItem || above.node.dataset.masonryCtaSlot}>${below.node.dataset.masonryItem || below.node.dataset.masonryCtaSlot}:${actual.toFixed(1)}`);
        }
        return found;
      }, sel);
      check(label, !holes.length, `holes between items at the grid tail ${JSON.stringify(holes.slice(0, 5))}`);
      check(label, !end.ctaEarly, `CTA shown while the button is still below the viewport ${end.ctaEarly}`);
      check(label, end.ctaShown, "CTA not shown on entering view");
      check(label, !errors.length, `runtime errors after F5 ${JSON.stringify(errors)}`);
      console.log(`${label}: coverage at rest ${settled.map((value) => value.toFixed(2)).join("/")}, swipe ${flingRan ? `worst ${Math.min(...fling).toFixed(2)} (${fling.length} frames)` : `skipped, grid only ${((span + viewport) / viewport).toFixed(1)} viewport`}, farthest ${Math.round(farthest)}px`);
      await context.close();
    }
  }
  await runParity(browser, check);
  assert.deepEqual(failures, [], `masonry matrix red:\n${failures.join("\n")}`);
  console.log("PASS masonry hosts");
} finally {
  await browser.close();
}
