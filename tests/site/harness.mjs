// Shared helper for browser tests (ci-test-suites R12). Not a test: the name has no `.e2e.` or `.test.`, so no runner collects it.
import path from "node:path";

export const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:8787";

// Soft gate (card #1672): owner-approved baselines (px geometry, type, colour, motion timing) assert only when TT_SOFT=1,
// which the nightly soft job sets, and the PR job soft-changed for a baseline the PR edits. The hard gate checks behaviour and runtime health only.
export const SOFT = process.env.TT_SOFT === "1";

export const VIEWPORTS = Object.freeze({
  desktop: Object.freeze({ width: 1440, height: 900 }),
  phone: Object.freeze({ width: 390, height: 844, isMobile: true, hasTouch: true }),
  a04s: Object.freeze({ width: 384, height: 724, deviceScaleFactor: 1.875, isMobile: true, hasTouch: true }),
});

// Width band every web UI task must check (ci-evidence-shots spec): phone, tablet, laptop, wide PC.
export const SWEEP_WIDTHS = Object.freeze([384, 768, 1024, 1280, 1440, 1920]);

// Device matrix of the page invariants (ci-test-suites R18): phones upright and sideways, touch tablets both ways, PCs.
// `name` labels a failure; `rotate` marks the phone page-invariants also turns sideways and back on the same page.
export const DEVICES = Object.freeze(Object.fromEntries(Object.entries({
  phoneNarrow: { width: 320, height: 568, isMobile: true, hasTouch: true },
  phoneSmall: { width: 360, height: 800, isMobile: true, hasTouch: true },
  phoneUpright: { width: 390, height: 844, isMobile: true, hasTouch: true, rotate: true },
  a04s: { width: 384, height: 724, deviceScaleFactor: 1.875, isMobile: true, hasTouch: true },
  phoneSideways: { width: 844, height: 390, isMobile: true, hasTouch: true },
  phoneSmallSideways: { width: 740, height: 360, isMobile: true, hasTouch: true },
  tabletUpright: { width: 768, height: 1024, isMobile: true, hasTouch: true },
  tabletSideways: { width: 1024, height: 768, isMobile: true, hasTouch: true },
  laptop: { width: 1280, height: 800 },
  desktop: { width: 1440, height: 900 },
  wide: { width: 1920, height: 1080 },
}).map(([name, device]) => [name, Object.freeze({ name, ...device })])));

// Viewport for any width: under 600px it is a touch phone (overlay scrollbar, takes no width), like a real device.
export const viewportAt = (width, height = 900) => (width < 600
  ? { width, height, isMobile: true, hasTouch: true }
  : { width, height });

// The browsers path must be set before the dynamic import: Playwright reads it once, when the module loads.
// `engine` is chromium (default), webkit or firefox; PLAYWRIGHT_EXECUTABLE_PATH replaces only the Chromium binary.
export async function launchBrowser({ engine = "chromium", ...options } = {}) {
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
  const engines = await import("playwright");
  const executablePath = engine === "chromium" ? process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined : undefined;
  return engines[engine].launch({ headless: true, executablePath, ...options });
}

// TT_CPU_THROTTLE=<rate> slows every Chromium page opened here by that factor (CDP Emulation.setCPUThrottlingRate), so a
// test can be run the way a loaded CI runner or a cheap phone runs it (ci-test-suites R15). Other engines ignore it.
export const cpuThrottle = () => Number(process.env.TT_CPU_THROTTLE) || 1;

// Viewports of the integrity checks (card #1672): phone, touch tablet, PC.
export const INTEGRITY_VIEWPORTS = Object.freeze([
  Object.freeze({ width: 390, height: 844, isMobile: true, hasTouch: true }),
  Object.freeze({ width: 768, height: 1024, isMobile: true, hasTouch: true }),
  Object.freeze({ width: 1440, height: 900 }),
]);

// Pages open with reduced motion (card #1672): animation timing never decides a hard result. A test whose subject is motion
// passes MOTION (or { ...MOTION, ... }) as the context options.
export const MOTION = Object.freeze({ reducedMotion: "no-preference" });

// A viewport entry carries the size plus the device options (isMobile, hasTouch, deviceScaleFactor) for the context.
// `health` collects page errors, console errors and same-origin responses >= 400 from the first request on; assertHealthy reads it.
export async function openPage(browser, viewport, contextOptions) {
  const { width, height, ...device } = viewport;
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", ...device, ...contextOptions });
  const chromium = browser.browserType().name() === "chromium";
  if (cpuThrottle() > 1 && chromium) context.on("page", (page) => throttle(page).catch(() => {}));
  const page = await context.newPage();
  if (cpuThrottle() > 1 && chromium) await throttle(page);
  return { context, page, health: watchHealth(page) };
}

export function watchHealth(page) {
  const health = { errors: [], badResponses: [] };
  page.on("pageerror", (error) => health.errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => { if (message.type() === "error") health.errors.push(`console.error: ${message.text()}`); });
  page.on("response", (response) => {
    const url = response.url();
    if (response.status() >= 400 && new URL(url).origin === new URL(BASE_URL).origin) health.badResponses.push(`${response.status()} ${url}`);
  });
  return health;
}

// Runtime integrity: no page error, no console.error, no same-origin response >= 400, every loaded <img> decoded (naturalWidth > 0).
// `ignore` drops messages a test provokes on purpose (a mocked 500, say). Chromium logs a failed resource load as a console
// error too, so an ignored bad response usually needs its console line ignored as well.
export async function assertHealthy(page, health, { ignore = null } = {}) {
  const keep = (line) => !ignore || !ignore.test(line);
  const broken = await page.evaluate(() => [...document.images]
    .filter((img) => img.complete && img.currentSrc && img.naturalWidth === 0)
    .map((img) => `broken image: ${img.currentSrc}`));
  const faults = [...health.errors, ...health.badResponses, ...broken].filter(keep);
  if (faults.length) throw new Error(`runtime faults on ${page.url()}:\n${faults.join("\n")}`);
}

// Sideways scroll in px, with scrollbars hidden so a classic Windows scrollbar and a Linux overlay one measure the same. The
// style is removed again, so later checks on the page see it as it was.
export async function horizontalOverflow(page) {
  const style = await page.addStyleTag({ content: "html{scrollbar-width:none}html::-webkit-scrollbar{display:none}" });
  const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
  await style.evaluate((node) => node.remove());
  return overflow;
}

// True when the element has a box inside the viewport, is not hidden or fully transparent (itself or an ancestor), is the
// topmost thing at the centre of its visible part (or contains it), so a click lands on it, and some text or media inside it
// (an element, or a background image) is on screen, not clipped away by an ancestor that hides overflow and not transparent,
// so a person sees it: an entrance that never ran leaves only transparent content or text still below its line mask, while a
// hover-only label over visible content still counts. One piece of visible content is enough: a section whose heading shows
// while its cards never faded in reads as shown. A block with no text or media counts as its own content. Says nothing about
// how it looks. An element with pointer-events: none at the centre is skipped by elementFromPoint, so such an element reads as
// not shown. SHOWN is the same check as an init script (window.__isShown) for a test that polls it inside the page.
const shownInPage = (element) => {
  const seen = (node) => node.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // Wider than 1px: a visually hidden label (1px, clipped) is not something a person sees.
  const onScreen = (rect) => rect.width > 1 && rect.height > 1 && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  // Styles read once per call: the walk below visits each ancestor once per content node.
  const styles = new Map();
  const styleOf = (node) => styles.get(node) ?? styles.set(node, getComputedStyle(node)).get(node);
  // The part of a node left after every ancestor that hides overflow and contains it (a carousel track, a line mask) clips
  // it. A fixed node escapes every such ancestor, an absolute one those below its positioned containing block, unless a
  // transform-like property, filter, backdrop-filter, perspective, contain, container-type or will-change makes an ancestor its
  // containing block.
  const visible = (node) => {
    let { left, top, right, bottom } = node.getBoundingClientRect();
    let position = styleOf(node).position;
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const style = styleOf(parent);
      const contains = [style.transform, style.translate, style.rotate, style.scale, style.filter, style.backdropFilter, style.perspective].some((value) => value && value !== "none")
        || /paint|layout|strict|content/.test(style.contain) || /size/.test(style.containerType) || /transform|translate|rotate|scale|filter|perspective/.test(style.willChange);
      if ((position === "fixed" || (position === "absolute" && style.position === "static")) && !contains) continue;
      position = style.position === "fixed" || style.position === "absolute" ? style.position : "static";
      if (style.display === "contents" || (style.overflowX === "visible" && style.overflowY === "visible")) continue;
      const clip = parent.getBoundingClientRect();
      if (style.overflowX !== "visible") [left, right] = [Math.max(left, clip.left), Math.min(right, clip.right)];
      if (style.overflowY !== "visible") [top, bottom] = [Math.max(top, clip.top), Math.min(bottom, clip.bottom)];
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const box = visible(element);
  if (!onScreen(box) || !seen(element)) return false;
  // Centre of the part inside the viewport: a tall block half scrolled past is still shown.
  const x = (Math.max(box.left, 0) + Math.min(box.right, innerWidth)) / 2;
  const y = (Math.max(box.top, 0) + Math.min(box.bottom, innerHeight)) / 2;
  const hit = document.elementFromPoint(x, y);
  if (!hit || !(element === hit || element.contains(hit))) return false;
  let content = false;
  for (const node of [element, ...element.querySelectorAll("*")]) {
    if (node.closest("noscript, template, script, style")) continue;
    if (!/^(img|video|canvas|svg|picture|iframe)$/i.test(node.tagName)
      && ![...node.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim())
      && !/url\(/.test(styleOf(node).backgroundImage)) continue;
    content = true;
    if (onScreen(visible(node)) && seen(node)) return true;
  }
  return !content;
};
export const isShown = (locator) => locator.evaluate(shownInPage);
export const SHOWN = `window.__isShown = ${shownInPage.toString()};`;

// Computed form of a declared value (for example a rule that reads a var() token), resolved on a throwaway element.
export const resolveDeclared = (page, property, declared) => (declared ? page.evaluate(([name, value]) => {
  const probe = document.body.appendChild(document.createElement("span"));
  probe.style.setProperty(name, value);
  const computed = getComputedStyle(probe).getPropertyValue(name);
  probe.remove();
  return computed;
}, [property, declared]) : declared);

// One CDP call per page, shared: the context "page" event and openPage both wait for the same call, so the page openPage
// returns is already slowed.
const throttling = new WeakMap();
const applied = new WeakMap();
function throttle(page) {
  if (!throttling.has(page)) {
    const rate = cpuThrottle();
    throttling.set(page, page.context().newCDPSession(page)
      .then((cdp) => cdp.send("Emulation.setCPUThrottlingRate", { rate }))
      .then(() => applied.set(page, rate)));
  }
  return throttling.get(page);
}

// The CPU slowdown applied to a page opened through openPage (1 when none): lets a test check the setting without timing.
export const throttleRate = async (page) => {
  await throttling.get(page);
  return applied.get(page) ?? 1;
};

// Waits until no finite animation or transition runs inside `selector` (whole document when omitted): CSS transitions,
// CSS animations and Web Animations alike. Infinite ones (marquee, spinners) never finish, so they do not count.
export const untilSettled = async (page, selector = null, timeout = 10_000) => {
  await frames(page, 2);
  await page.waitForFunction((sel) => {
    const root = sel ? document.querySelector(sel) : document;
    if (!root) return true;
    return !root.getAnimations({ subtree: true }).some((animation) => {
      const iterations = animation.effect?.getComputedTiming?.().iterations;
      return iterations !== Infinity && ["running", "pending"].includes(animation.playState);
    });
  }, selector, { timeout });
};

// The logical scroll position: Locomotive's when the site runs it, the window's otherwise.
const logicalScroll = (page) => page.evaluate(() => Reflect.get(window, "TruongThinhMotion")?.getLogicalScroll?.() ?? window.scrollY);

// Scrolls with real wheel input until the page has moved `dy` pixels (negative scrolls up), then waits until the smooth
// scroll stops. A fixed number of wheel turns lands somewhere else per platform: Locomotive multiplies the wheel delta by
// 1 on Windows and 0.4 elsewhere (header P1.3, #1375). Stops early at the top or the end of the page.
export async function scrollByDistance(page, dy, { step = 40, maxTurns = 400 } = {}) {
  const sign = Math.sign(dy);
  const start = await logicalScroll(page);
  let last = start;
  let stuck = 0;
  for (let turn = 0; turn < maxTurns && sign; turn += 1) {
    const now = await logicalScroll(page);
    if (sign * (now - start) >= Math.abs(dy)) break;
    stuck = Math.abs(now - last) < 0.5 ? stuck + 1 : 0;
    if (stuck > 20) break;
    last = now;
    await page.mouse.wheel(0, sign * step);
    await frames(page, 1);
  }
  // Smooth scroll settles when the position holds for 5 frames in a row.
  for (let still = 0, count = 0, previous = await logicalScroll(page); still < 5 && count < 600; count += 1) {
    await frames(page, 1);
    const now = await logicalScroll(page);
    still = Math.abs(now - previous) < 0.5 ? still + 1 : 0;
    previous = now;
  }
  return (await logicalScroll(page)) - start;
}

// The one allowed fixed wait: a test that asserts something does NOT happen during a window (no replay, no jump) watches
// for `ms`. Waiting for something that should happen uses page.waitForFunction or untilSettled instead.
export const quietFor = (page, ms) => page.waitForTimeout(ms);

// Cases that drive card media by hand hold the card slideshow (media-card R4, owner 2026-11-13), which would otherwise step a card on
// its own after 2-6s; the slideshow itself is covered by site-media-card-slideshow.e2e.mjs. The schedule skips a card without
// advertisingAdvance, so the assignment that would arm it is ignored.
export const holdCardSlideshow = (context) => context.addInitScript(() => {
  Object.defineProperty(HTMLElement.prototype, "advertisingAdvance", { configurable: true, get() { return undefined; }, set() {} });
});

export const frames = (page, count = 2) => page.evaluate(async (n) => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
}, count);

// Wait for all running CSS transitions to end instead of a fixed sleep: two frames for style recalculation to start the
// transition, then wait until no transition is running (including the delay phase).
export const settleTransitions = async (page) => {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForFunction(() => !document.getAnimations()
    .some((animation) => animation instanceof CSSTransition && animation.playState === "running"), null, { timeout: 5_000 });
};

// Pins the masonry random order (media-card R4) for every direct visit in this page or context, so a test that needs a
// given layout does not depend on the per-visit seed. It writes the same sessionStorage handoff the language switch uses
// (VISIT_SEED_HANDOFF_KEY in src/site/masonry/runtime.mjs, which cannot be imported in Node). The runtime reads it only
// on a "navigate" load, so reload still reseeds and Back still restores the history seed, as in production.
export const pinBrowseSeed = (target, seed) => target.addInitScript(([key, value]) => {
  try {
    sessionStorage.setItem(key, JSON.stringify({ version: 1, url: location.href.split("#")[0], seed: value, expiresAt: Date.now() + 30_000 }));
  } catch { /* Storage blocked: the visit keeps its random seed. */ }
}, ["tt-advertising-visit-seed-handoff-v1", seed]);

// Serves a wrapper for the masonry layout Worker that holds grid pack jobs (all, or one filter's) for `ms` before the real Worker
// runs them (masonry-live-layout R3): the way a test sees the page while a pack is still running.
export const slowPacks = (target, ms, filter = null) => target.route(/\/masonry\/layout-worker\.mjs$/, (route) => route.fulfill({
  contentType: "text/javascript",
  body: `import "./layout-worker.mjs?inner"; const real = self.onmessage; self.onmessage = (event) => {
    const job = event.data?.pack; if (job && (${JSON.stringify(filter)} === null || job.filter === ${JSON.stringify(filter)})) setTimeout(() => real(event), ${ms}); else real(event); };`,
}));

// page.route for a test that shows the same image twice. page.route turns the browser cache off (Network.setCacheDisabled), and from
// Chromium 161 that also skips the images the page already holds: a second <img> of a loaded file downloads it again, which no visitor
// sees. This holds requests with the cache left on. `urlPattern` is CDP's (`*` any characters, `?` one); the route has what callers use.
export async function routeWithCache(page, urlPattern, handler) {
  const cdp = await page.context().newCDPSession(page);
  // The page may be gone, or the request cancelled, by the time a held request is answered.
  const answer = (method, params) => cdp.send(method, params).catch(() => {});
  cdp.on("Fetch.requestPaused", ({ requestId, request }) => handler({
    request: () => ({ url: () => request.url,
      headers: () => Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name.toLowerCase(), value])) }),
    continue: () => answer("Fetch.continueRequest", { requestId }),
    fulfill: ({ status = 200, body, contentType, headers = {} }) => answer("Fetch.fulfillRequest", { requestId, responseCode: status,
      responseHeaders: Object.entries({ "content-type": contentType, "content-length": String(body.length), ...headers })
        .map(([name, value]) => ({ name, value })),
      body: body.toString("base64") }),
  }));
  await cdp.send("Fetch.enable", { patterns: [{ urlPattern }] });
}

// Real pointer input (verification roles, role 2): goes through the browser's input pipeline like a person, unlike
// locator.click() or element.scrollLeft. Points are viewport pixels { x, y }.
export async function mouseDrag(page, from, to, steps = 12) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

// Touch swipe through CDP touch events; the context needs hasTouch (VIEWPORTS.phone, a04s or viewportAt under 600px).
export async function touchSwipe(page, from, to, steps = 12) {
  const cdp = await page.context().newCDPSession(page);
  const at = (t) => [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id: 1 }];
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (let step = 1; step <= steps; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(step / steps) });
      await frames(page, 1);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}

// Motion check (verification roles, role 3): samples the box of `selector` every animation frame for `ms` while `act` runs.
// `jump` is the largest change of x, y, width or height between two frames as a share of that value's whole range over the
// samples: a snap is 1, a morph spread over many frames stays small. Assert e.g. jump <= 0.5. Frames without the element are dropped.
export async function trackMotion(page, selector, act, ms = 1500) {
  await page.evaluate(([sel, duration]) => {
    const samples = (window.__trackMotion = []);
    const end = performance.now() + duration;
    const tick = () => {
      const box = document.querySelector(sel)?.getBoundingClientRect();
      samples.push(box ? [box.x, box.y, box.width, box.height] : null);
      if (performance.now() < end) requestAnimationFrame(tick);
      else window.__trackMotionDone = true;
    };
    window.__trackMotionDone = false;
    requestAnimationFrame(tick);
  }, [selector, ms]);
  await frames(page, 2); // the first samples are the box before `act`
  await act();
  await page.waitForFunction(() => window.__trackMotionDone, null, { timeout: ms + 5_000 });
  const samples = (await page.evaluate(() => window.__trackMotion)).filter(Boolean);
  const delta = (a, b) => Math.max(...a.map((value, i) => Math.abs(value - b[i])));
  const total = Math.max(0, ...[0, 1, 2, 3].map((i) => Math.max(...samples.map((box) => box[i])) - Math.min(...samples.map((box) => box[i]))));
  const step = Math.max(0, ...samples.slice(1).map((box, i) => delta(box, samples[i])));
  return { samples, total, jump: total ? step / total : 0 };
}
