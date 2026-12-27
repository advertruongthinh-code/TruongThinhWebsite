// Page invariants (ci-test-suites R18): checks that hold whatever the design is. Every page type of the public site, read
// from the build output, opens on every device of DEVICES (phones upright and sideways, touch tablets both ways, PCs) in VI and
// EN, and must load, throw no script error, stick out past no screen edge, not scroll sideways, break no word in the middle and
// clip no text (Vietnamese marks included). A
// phone page is also turned sideways and back. The page list is the built sitemaps (every public, indexable page), so new
// pages and page types join by themselves; redirect stubs and noindex pages are not in them.
//   node tests/site/page-invariants.e2e.mjs                 every page type x every device
//   PAGE_SWEEP_SHARD=3/7 node tests/site/...               every sitemap page, phones upright and sideways, shard 3 of 7
//   PAGE_SWEEP_SHARD=auto                                    the shard of the current weekday (UTC), so a week covers all pages
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { BASE_URL, DEVICES, frames, launchBrowser, openPage } from "./harness.mjs";

const OUTPUT = path.resolve(".site-output");
const CONCURRENCY = Number(process.env.PAGE_CONCURRENCY) || 3;

// Public pages: every <loc> of the built sitemaps, as a route, with the h1 text of its built HTML for picking edge cases.
const pages = readdirSync(OUTPUT).filter((file) => /^sitemap-.+\.xml$/.test(file))
  .flatMap((file) => [...readFileSync(path.join(OUTPUT, file), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)])
  .map(([, loc]) => new URL(loc).pathname)
  .map((route) => {
    let html = "";
    try { html = readFileSync(path.join(OUTPUT, route, "index.html"), "utf8"); } catch { /* served by the runtime only */ }
    const h1 = (html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "")
      .replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    return { route, title: h1 };
  });
if (!pages.length) throw new Error(`no sitemap page under ${OUTPUT}; build the site first (pnpm prepare:site)`);

// Page type: the route with its slugs replaced, so /projects/a/ and /projects/b/ share "projects/*". A segment of one or two
// letters is a route marker, not a slug (/advertising-products/p/<photo>/ is the photo detail, not a product page).
const pageType = (route) => {
  const parts = route.split("/").filter(Boolean);
  const locale = parts[0] === "en" ? parts.shift() : "vi";
  const [section, ...rest] = parts;
  if (!section) return `${locale}:home`;
  if (!rest.length) return `${locale}:${section}`;
  if (section === "news" && /^\d{4}$/.test(rest[0])) return `${locale}:news/year`;
  return `${locale}:${section}/${rest.map((part) => (part.length <= 2 ? part : "*")).join("/")}`;
};

// Per type: the page with the shortest title, the one with the longest, and the first built; one page for a type of one.
const sample = () => [...Map.groupBy(pages, (page) => pageType(page.route)).values()].flatMap((group) => {
  const sorted = [...group].sort((a, b) => a.title.length - b.title.length || a.route.localeCompare(b.route));
  return [...new Set([sorted[0], sorted.at(-1), group[0]])];
});

const sweep = process.env.PAGE_SWEEP_SHARD;
const shard = (list) => {
  const [k, n] = sweep === "auto" ? [new Date().getUTCDay() + 1, 7] : sweep.split("/").map(Number);
  return list.filter((_, index) => index % n === k - 1);
};

const sweepAll = Boolean(sweep);
const routes = sweepAll ? shard([...pages].sort((a, b) => a.route.localeCompare(b.route))) : sample();
// The 404 page is served for any unknown path.
if (!sweepAll) routes.push({ route: "/khong-co-trang-nay/", title: "404", status: 404 });
const devices = sweepAll ? [DEVICES.phoneNarrow, DEVICES.phoneUpright, DEVICES.phoneSideways] : Object.values(DEVICES);

// In-page check: content past the left or right screen edge, and text cut by a box that hides its overflow.
function inspect() {
  const edge = document.documentElement.clientWidth;
  const page = new Set([document.documentElement, document.body, document.querySelector("main")]);
  const name = (element) => `${element.tagName.toLowerCase()}${typeof element.className === "string" && element.className.trim()
    ? `.${element.className.trim().split(/\s+/)[0]}` : ""}`;
  const visible = (style) => style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0;
  // A component that clips its own overflow (track, carousel, marquee) or a fixed layer (menu, overlay) owns its edges.
  const ownsEdges = (element) => {
    for (let node = element.parentElement; node && !page.has(node); node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.position === "fixed" || style.overflowX !== "visible") return true;
    }
    return false;
  };
  const sideways = [];
  for (const element of document.body.querySelectorAll("*")) {
    const style = getComputedStyle(element);
    if (style.position === "fixed" || !visible(style)) continue;
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || (box.left >= -1 && box.right <= edge + 1) || ownsEdges(element)) continue;
    sideways.push(`${name(element)} [${Math.round(box.left)}, ${Math.round(box.right)}]`);
    if (sideways.length === 5) break;
  }
  // Clipped glyphs: a text line mostly inside the nearest ancestor that hides vertical overflow pokes out of it by more than
  // 1px (past its overflow-clip-margin) but less than 40% of the line, the way a Vietnamese mark or a descender gets cut. A
  // line further out is content the box scrolls or fades on purpose (a long description panel), not a clipped glyph. Line
  // clamps, scroll containers, fading masks, screen reader only text (boxes of 2px or less) and hidden elements do not count.
  const clipped = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node && clipped.length < 5; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const host = node.parentElement;
    const hostStyle = getComputedStyle(host);
    if (!visible(hostStyle) || hostStyle.position === "fixed") continue;
    let clip = null;
    for (let parent = host; parent && parent !== document.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      // A scroll container or a fading mask (description panel, thumbnail strip) shows its overflow on purpose.
      if (style.webkitLineClamp !== "none" || !visible(style) || style.position === "fixed"
        || ["auto", "scroll"].includes(style.overflowY) || style.maskImage !== "none") { clip = null; break; }
      if (["hidden", "clip"].includes(style.overflowY)) { clip = parent; break; }
    }
    if (!clip) continue;
    const rect = clip.getBoundingClientRect();
    if (rect.width <= 2 || rect.height <= 2) continue;
    const margin = getComputedStyle(clip).overflowY === "clip" ? Number.parseFloat(getComputedStyle(clip).overflowClipMargin) || 0 : 0;
    const box = { left: rect.left, right: rect.right, top: rect.top - margin, bottom: rect.bottom + margin };
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const line of range.getClientRects()) {
      // Only a line inside the box horizontally can be cut vertically; carousels move whole lines out sideways.
      if (!line.width || line.right <= box.left || line.left >= box.right) continue;
      const out = Math.max(box.top - line.top, line.bottom - box.bottom);
      if (out > 1 && out < line.height * 0.4) {
        clipped.push(`${name(host)} in ${name(clip)}: "${node.textContent.trim().slice(0, 30)}" [${Math.round(line.top)}, ${Math.round(line.bottom)}] in [${Math.round(box.top)}, ${Math.round(box.bottom)}]`);
        break;
      }
    }
  }
  // A line of text wider than its own box widens the page without moving any element box (card #1882).
  const scrolls = document.documentElement.scrollWidth - edge;
  // A word split over two lines without a hyphen: the column is narrower than the word (or than the tied words) at this type size.
  const broken = [];
  const words = document.createTreeWalker(document.querySelector("main") ?? document.body, NodeFilter.SHOW_TEXT);
  const part = document.createRange();
  for (let node = words.nextNode(); node && broken.length < 5; node = words.nextNode()) {
    if (!node.textContent.trim() || !node.parentElement.checkVisibility()) continue;
    for (const { 0: word, index } of node.textContent.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      part.setStart(node, index);
      part.setEnd(node, index + word.length);
      const tops = [...part.getClientRects()].filter((rect) => rect.width).map((rect) => rect.top);
      if (tops.length && Math.max(...tops) - Math.min(...tops) > 4) broken.push(`${name(node.parentElement)}: "${word}"`);
    }
  }
  return { sideways, clipped, scrolls, broken };
}

const settle = async (page) => {
  await page.evaluate(() => document.fonts.ready);
  await frames(page, 3);
};

// After a resize the site relayouts on its own schedule (debounced resize handlers, Worker packs): read the page until two
// readings 10 frames apart agree, at most 3 seconds, and report the last one. A layout that stays broken is still reported.
const steadyInspect = async (page) => {
  let last = await page.evaluate(inspect);
  for (let started = Date.now(); Date.now() - started < 3_000;) {
    await frames(page, 10);
    const next = await page.evaluate(inspect);
    if (JSON.stringify(next) === JSON.stringify(last)) return next;
    last = next;
  }
  return last;
};

async function check(browser, device, item) {
  const viewport = Object.fromEntries(Object.entries(device).filter(([key]) => key !== "name" && key !== "rotate"));
  const { context, page } = await openPage(browser, viewport, { reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const label = `${device.name} ${device.width}x${device.height} ${item.route}`;
  const failures = [];
  try {
    const response = await page.goto(`${BASE_URL}${item.route}`, { waitUntil: "load" });
    const status = response?.status();
    if (status !== (item.status ?? 200)) failures.push(`${label}: HTTP ${status}`);
    await settle(page);
    const report = (when, { sideways, clipped, scrolls, broken }) => {
      if (sideways.length) failures.push(`${label}${when}: past the screen edge: ${sideways.join(", ")}`);
      if (clipped.length) failures.push(`${label}${when}: clipped text: ${clipped.join("; ")}`);
      if (scrolls > 1) failures.push(`${label}${when}: the page scrolls sideways by ${scrolls}px`);
      if (broken.length) failures.push(`${label}${when}: word broken in the middle: ${broken.join("; ")}`);
    };
    report("", await page.evaluate(inspect));
    // A phone turned sideways and back keeps the page whole (rotation without reload).
    if (device.rotate) {
      await page.setViewportSize({ width: device.height, height: device.width });
      await settle(page);
      report(" turned sideways", await steadyInspect(page));
      await page.setViewportSize({ width: device.width, height: device.height });
      await settle(page);
      report(" turned back", await steadyInspect(page));
    }
    if (errors.length) failures.push(`${label}: script error: ${errors.slice(0, 2).join(" | ")}`);
  } catch (error) {
    failures.push(`${label}: ${String(error.message).split("\n")[0]}`);
  } finally {
    await context.close();
  }
  return failures;
}

const browser = await launchBrowser();
const failures = [];
try {
  const jobs = devices.flatMap((device) => routes.map((item) => [device, item]));
  for (let index = 0; index < jobs.length; index += CONCURRENCY) {
    const batch = await Promise.all(jobs.slice(index, index + CONCURRENCY).map(([device, item]) => check(browser, device, item)));
    failures.push(...batch.flat());
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`page-invariants e2e PASS: ${routes.length} pages x ${devices.length} devices${sweepAll ? ` (sweep shard ${sweep})` : ""}`);
