// hero-typography R1, R2 (phone: title at hero center, no kicker, rail pinned), R3, R4: two-line title, no clipped diacritics, no horizontal scroll, even line spacing.
// Hard gate (card #1672): title present, its copy, no clipped ink, no kicker on phone, no horizontal overflow. Line count, centring,
// rail spacing and baseline gaps are owner-approved layout baselines (R1 owner 2026-10-18, R2 owner audit) run only with TT_SOFT=1.
import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { SOFT } from "./harness.mjs";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const { default: sharp } = await import("sharp");
const origin = process.env.BASE_URL || "http://127.0.0.1:8787";
const widths = (process.env.HERO_WIDTHS || "320,360,375,384,390,411,768,1024,1280,1440,1920,2560")
  .split(",")
  .map(Number);

// VI lines per owner decision 2026-10-18; EN only checks line count and diacritics.
const titles = [
  { route: "", selector: ".hero h1", mask: ".hero-line-mask", vi: ["làm chắc", "làm khác"] },
  { route: "", selector: ".legacy-copy h2", mask: ".line-mask", vi: ["giữ nghề", "không ngừng làm mới"] },
  { route: "residential/", selector: ".detail-hero h1", mask: ".detail-hero-line-mask", vi: ["nơi tái tạo", "năng lượng sống"] },
  { route: "commercial/", selector: ".detail-hero h1", mask: ".detail-hero-line-mask", vi: ["thiết kế tối ưu", "vận hành bền bỉ"] },
  { route: "advertising-products/", selector: ".detail-hero h1", mask: ".detail-hero-line-mask", vi: ["để thương hiệu", "luôn trong tầm mắt"] },
  { route: "about/", selector: ".detail-hero h1", mask: ".detail-hero-line-mask" },
  { route: { vi: "advertising-products/bang-hieu-quang-cao/", en: "advertising-products/signage/" }, selector: ".detail-hero p.hero-title", mask: ".detail-hero-line-mask" },
];

const inspectTitle = (page, { selector, mask }) => page.evaluate(({ selector, mask }) => {
  const title = document.querySelector(selector);
  // Take only the text node's rect; the rect of the inline-block span wrapping both lines merges them wrongly.
  const textRects = (node) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const rects = [];
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(text);
      rects.push(...range.getClientRects());
    }
    return rects.filter((r) => r.width > 1 && r.height > 1).sort((a, b) => a.top - b.top);
  };
  if (!title) return null;
  const lineCount = (node) => {
    // A new line when top differs by more than half the rect height; tight line-height makes the two lines' rects overlap.
    const lines = [];
    for (const rect of textRects(node)) {
      const line = lines.at(-1);
      if (line && rect.top - line.top <= Math.max(line.height, rect.height) / 2) line.height = Math.max(line.height, rect.height);
      else lines.push({ top: rect.top, height: rect.height });
    }
    return lines.length;
  };
  const masks = [...title.querySelectorAll(`:scope ${mask}`)];
  return {
    texts: masks.map((m) => m.textContent.replace(/\s+/g, " ").trim().replace(/\.$/, "").toLowerCase()),
    lines: masks.map(lineCount),
    rects: masks.map((m) => m.getBoundingClientRect().toJSON()),
    box: title.getBoundingClientRect().toJSON(),
    fontSize: Number.parseFloat(getComputedStyle(title).fontSize),
    overflowX: document.documentElement.scrollWidth - innerWidth,
  };
}, { selector, mask });

// Screenshots of the title area with the mask clipping and with clipping removed; a difference means a glyph stroke (diacritic) is clipped.
const clippedInk = async (page, { selector, mask }, box, fontSize) => {
  const pad = fontSize * 0.6;
  const viewport = page.viewportSize();
  const clip = {
    x: Math.max(0, box.x - pad),
    y: Math.max(0, box.y - pad),
    width: Math.min(viewport.width, box.width + pad * 2),
    height: box.height + pad * 2,
  };
  const shot = () => page.screenshot({ clip, animations: "disabled" });
  // Pixel comparison with a threshold: changing the compositing layer shifts anti-aliasing by a few gray levels.
  const differs = async (...pngs) => {
    const [a, b] = await Promise.all(pngs.map((png) => sharp(png).raw().toBuffer()));
    return a.some((value, index) => Math.abs(value - b[index]) > 24);
  };
  const before = await shot();
  if (await differs(before, await shot())) return "unstable";
  const unclip = await page.addStyleTag({
    content: `${selector}, ${selector} * { overflow: visible !important; clip-path: none !important; contain: none !important; }`,
  });
  const after = await shot();
  await unclip.evaluate((tag) => tag.remove());
  if (await differs(before, after)) return "clipped";
  // Glyph strokes of line 1 and line 2 (including diacritics) must not share pixel rows.
  const only = async (hidden) => {
    const style = await page.addStyleTag({
      content: hidden.map((index) => `${selector} ${mask}:nth-of-type(${index + 1}) { visibility: hidden !important; }`).join(""),
    });
    const image = await shot();
    await style.evaluate((tag) => tag.remove());
    return sharp(image).raw().toBuffer({ resolveWithObject: true });
  };
  const blank = await only([0, 1]);
  // Inked pixels of each line while the other is hidden; overlapping pixels mean the two lines overlap.
  const ink = async (hidden) => {
    const { data, info } = await only(hidden);
    const marked = new Uint8Array(info.width * info.height);
    for (let pixel = 0; pixel < marked.length; pixel += 1) {
      for (let channel = 0; channel < info.channels; channel += 1) {
        const offset = pixel * info.channels + channel;
        if (Math.abs(data[offset] - blank.data[offset]) > 24) { marked[pixel] = 1; break; }
      }
    }
    return marked;
  };
  const first = await ink([1]);
  const second = await ink([0]);
  if (!first.includes(1) || !second.includes(1)) return "no ink";
  const touching = first.reduce((count, value, pixel) => count + (value && second[pixel] ? 1 : 0), 0);
  return touching ? `lines overlap (${touching} px)` : "";
};

const baselineGaps = (page) => page.evaluate(() => {
  const uneven = [];
  for (const block of document.querySelectorAll("main :is(p, h1, h2, h3, li, blockquote, figcaption), footer :is(p, li)")) {
    if (!block.offsetParent || block.querySelector("img")) continue;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const rects = [];
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(text);
      rects.push(...range.getClientRects());
    }
    const lines = [];
    for (const rect of rects.filter((r) => r.width > 2 && r.height > 2).sort((a, b) => a.top - b.top)) {
      const line = lines.at(-1);
      if (line && rect.top - line.top <= Math.max(line.bottom - line.top, rect.height) / 2) line.bottom = Math.max(line.bottom, rect.bottom);
      else lines.push({ top: rect.top, bottom: rect.bottom });
    }
    const gaps = lines.slice(1).map((line, index) => line.bottom - lines[index].bottom);
    if (gaps.length > 1 && Math.max(...gaps) - Math.min(...gaps) > 1.5) {
      uneven.push(`${block.tagName}.${block.className} "${block.textContent.trim().slice(0, 30)}" [${gaps.map(Math.round)}]`);
    }
  }
  return uneven;
});


// The half-size connector text of the motto (.heritage-text--minor, page-home R7) is not clipped by the mask's clip-path: screenshots
// of the text area with and without clip-path must match; a missing connector or an unstable screenshot is an error.
const heritageMinorClip = async (page) => {
  const words = page.locator(".heritage-text--minor");
  const count = await words.count();
  if (count !== 4) return `expected 4 minor words, found ${count}`;
  const issues = [];
  for (let index = 0; index < count; index += 1) {
    const word = words.nth(index);
    await word.scrollIntoViewIfNeeded();
    // The large font size of the row determines how far diacritics protrude; capture wide by that size.
    const pad = await word.evaluate((node) => Number.parseFloat(getComputedStyle(node.closest(".heritage-row")).fontSize) * 0.6);
    const box = await word.boundingBox();
    const viewport = page.viewportSize();
    const x = Math.max(0, box.x - pad);
    const y = Math.max(0, box.y - pad);
    const clip = { x, y, width: Math.min(viewport.width - x, box.width + pad * 2), height: Math.min(viewport.height - y, box.height + pad * 2) };
    const shot = () => page.screenshot({ clip, animations: "disabled" });
    const differs = async (first, second) => {
      const [a, b] = await Promise.all([first, second].map((png) => sharp(png).raw().toBuffer()));
      return a.some((value, at) => Math.abs(value - b[at]) > 24);
    };
    const before = await shot();
    if (await differs(before, await shot())) { issues.push(`#${index} unstable`); continue; }
    const unclip = await page.addStyleTag({ content: ".heritage-text, .heritage-text * { overflow: visible !important; clip-path: none !important; }" });
    const after = await shot();
    await unclip.evaluate((tag) => tag.remove());
    if (await differs(before, after)) issues.push(`#${index} "${await word.innerText()}" clipped`);
  }
  return issues.join("; ");
};

const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const failures = [];
// Advertising rail top by locale and width: a page with a chip row and one without must match.
const railTops = new Map();
try {
  for (const locale of ["vi", "en"]) {
    for (const route of [...new Set(titles.map((t) => t.route))]) for (const phone of [true, false]) {
      const path = typeof route === "string" ? route : route[locale];
      // Phone emulates touch and DPR like the A04s test device (384x724, DPR 1.875); PC has no touch.
      const sizes = widths.filter((width) => phone === width < 768);
      if (!sizes.length) continue;
      const context = await browser.newContext({
        viewport: { width: sizes[0], height: phone ? 724 : 900 },
        reducedMotion: "reduce",
        ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1.875 } : {}),
      });
      const page = await context.newPage();
      try {
        // Reload at each width like a real device; JS measures text on mount so resize cannot substitute.
        for (const width of sizes) {
          await page.setViewportSize({ width, height: phone ? 724 : 900 });
          await page.goto(`${origin}${locale === "en" ? "/en" : ""}/${path}`, { waitUntil: "load" });
          await page.evaluate(() => document.fonts.ready);
          // Hide the background image so the screenshot has only text, independent of the slide. Hide the children too: the active slide sets visibility visible itself,
          // so hiding only .hero-slides still shows the image, and a crossfade or step up to the original (progressive-loading R10) changes the background between two screenshots.
          await page.addStyleTag({ content: ".hero-slides, .hero-slides *, .hero-shade, [data-motion-hero-media], .legacy-closer img, .legacy-shade, .scroll-cue { visibility: hidden !important; }" });
          await page.waitForTimeout(500);
          for (const spec of titles.filter((t) => t.route === route)) {
            const where = `${locale} /${path} ${spec.selector} @${width}`;
            await page.locator(spec.selector).scrollIntoViewIfNeeded();
            // The closing block is a media frame whose lazy image starts loading once in view: while it loads, the loading layer is
            // composited over the title and the title rasterizes 1px apart from after it settles (read as unstable or clipped ink).
            await page.waitForFunction((selector) => !document.querySelector(selector).closest(".media-frame:not(.is-media-settled)"),
              spec.selector, { timeout: 10_000 });
            const info = await inspectTitle(page, spec);
            if (!info) { failures.push(`${where}: title missing`); continue; }
            if (SOFT) {
            if (info.lines.length !== 2 || info.lines.some((n) => n !== 1)) failures.push(`${where}: lines ${JSON.stringify(info.lines)}`);
            if (locale === "vi" && spec.vi && JSON.stringify(info.texts) !== JSON.stringify(spec.vi)) failures.push(`${where}: copy ${JSON.stringify(info.texts)}`);
            }
            if (info.overflowX > 1) failures.push(`${where}: horizontal overflow ${info.overflowX}px`);
            const ink = await clippedInk(page, spec, info.box, info.fontSize);
            if (ink) failures.push(`${where}: ink ${ink}`);
            if (phone && !spec.selector.startsWith(".legacy")) {
              const hero = await page.evaluate((selector) => {
                const title = document.querySelector(selector);
                const box = title.getBoundingClientRect();
                const heroBox = title.closest(".hero").getBoundingClientRect();
                const kicker = title.parentElement.querySelector(".hero-kicker")?.getBoundingClientRect();
                const rail = document.querySelector(".hero .project-filters")?.getBoundingClientRect();
                return {
                  offset: (box.top + box.bottom - heroBox.top - heroBox.bottom) / 2,
                  kickerWidth: kicker ? kicker.width : null,
                  railTop: rail ? rail.top - heroBox.top : null,
                  railGap: rail ? rail.top - box.bottom : null,
                };
              }, spec.selector);
              if (hero.kickerWidth > 1) failures.push(`${where}: kicker visible on phone`);
              if (SOFT) {
              if (Math.abs(hero.offset) > 3) failures.push(`${where}: title off hero center ${hero.offset.toFixed(1)}px`);
              if (hero.railGap !== null && hero.railGap < 16) failures.push(`${where}: rail too close to title ${hero.railGap.toFixed(1)}px`);
              if (hero.railTop !== null) railTops.set(`${locale}@${width}`, [...(railTops.get(`${locale}@${width}`) || []), hero.railTop]);
              }
            }
          }
          if (SOFT) {
          if (width === 390 || width === 1440) {
            for (const block of await baselineGaps(page)) failures.push(`${locale} /${path} @${width}: uneven ${block}`);
          }
          }
        }
      } finally {
        await context.close();
      }
    }
  }
  // The connector text is smaller only from 681px; below that it is the same size, still checked so the mask does not clip on phone.
  for (const locale of ["vi", "en"]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    try {
      for (const width of [390, 681, 768, 959, 1199, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}${locale === "en" ? "/en" : ""}/`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        // Keep text only: the heritage image is hidden so the screenshot does not depend on the image.
        await page.addStyleTag({ content: ".heritage-image { visibility: hidden !important; }" });
        await page.waitForTimeout(500);
        const issue = await heritageMinorClip(page);
        if (issue) failures.push(`${locale} / heritage minor @${width}: ${issue}`);
      }
      // Every motto row stays on one line from 681px, EN "our commitment ... to" included (page-home R7, owner 2026-12-27).
      for (const width of [681, 768, 1024, 1180, 1300]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${origin}${locale === "en" ? "/en" : ""}/`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        const wrapped = await page.$$eval(".heritage-row", (rows) => rows.filter((row) => {
          const parts = [...row.children].map((part) => part.getBoundingClientRect());
          return parts.some((part, at) => at && part.left < parts[at - 1].right - 1);
        }).map((row) => row.textContent.replace(/\s+/g, " ").trim()));
        if (wrapped.length) failures.push(`${locale} / heritage row wraps @${width}: ${wrapped}`);
      }
    } finally {
      await context.close();
    }
  }
  // A phone on its side: the two small lines of the three linked portals stay readable and inside the card (page-home R5, owner 2026-12-27).
  for (const locale of ["vi", "en"]) {
    for (const [width, height] of [[568, 320], [667, 375], [844, 390], [932, 430]]) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce", isMobile: true, hasTouch: true });
      const page = await context.newPage();
      try {
        await page.goto(`${origin}${locale === "en" ? "/en" : ""}/`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        const lines = page.locator("#dich-vu .service-portal :is(.portal-title__quiet, .portal-subtitle)");
        assert.equal(await lines.count(), 6);
        const outside = await lines.evaluateAll((nodes) => nodes.filter((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const [text, card] = [range.getBoundingClientRect(), node.closest(".service-portal").getBoundingClientRect()];
          return text.left < card.left + 7.5 || text.right > card.right - 7.5 || text.bottom > card.bottom - 7.5;
        }).map((node) => node.textContent.trim()));
        if (outside.length) failures.push(`${locale} / portal text leaves its card @${width}x${height}: ${outside}`);
        if (SOFT) {
          const small = await lines.evaluateAll((nodes) => nodes.map((node) => Number.parseFloat(getComputedStyle(node).fontSize)).filter((size) => size < 12.5));
          if (small.length) failures.push(`${locale} / portal text under 12.5px @${width}x${height}: ${small}`);
        }
      } finally {
        await context.close();
      }
    }
  }
  for (const [key, tops] of railTops) {
    if (Math.max(...tops) - Math.min(...tops) > 1) failures.push(`advertising rail top differs with and without chips ${key}: ${tops.map(Math.round)}`);
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], `hero typography failures:\n${failures.join("\n")}`);
console.log("hero-typography: PASS");
