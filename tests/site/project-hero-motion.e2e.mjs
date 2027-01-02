// Project page hero and body motion (projects R3, owner 2026-11-14), measured on espaciohomedesign.com/en/projects/* at 1440 and 390:
// the shared section.hero with the project name as kicker above a 1-3 line tagline, a CTA 32px under the title that scrolls to the Zalo block,
// the hero photo zooming 1.2 to 1, words fading in, kicker sliding in, CTA fading in last; facts rise in one by one, the strip slides in from the right.
// The browser samples every frame from the first paint, so the test checks the whole motion, not only the last state.
// Hard gate: the project name is the h1, kicker and CTA end visible, the page keeps the screen width, the CTA brings the Zalo block
// on screen, no page error. Geometry, type size and motion samples are owner-approved baselines in the soft gate (card #1672).
import assert from "node:assert/strict";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { pageHref } from "../../scripts/site/block-pages.mjs";
import { loadBlockContent } from "../../scripts/site/content-files.mjs";
import { SOFT } from "./harness.mjs";

process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const { chromium } = await import("playwright");
const origin = process.env.BASE_URL || "http://127.0.0.1:8787";
const { projects } = loadBlockContent(fileURLToPath(new URL("../../src/site/", import.meta.url)));
const project = projects[0];
const href = pageHref("projects", "vi", project);
const near = (actual, expected, at, tolerance = 4) => assert.ok(Math.abs(actual - expected) <= tolerance, `${at}: ${actual} not within ${tolerance}px of ${expected}`);

const sampler = () => {
  window.__heroSamples = { zoom: 1, word: 1, kicker: 1, kickerX: 0, cta: 1, fact: 0, strip: 0 };
  const matrix = (element) => new DOMMatrixReadOnly(getComputedStyle(element).transform);
  const tick = () => {
    const samples = window.__heroSamples;
    const media = document.querySelector(".project-hero [data-motion-hero-media]");
    const word = document.querySelector(".project-hero .hero-title .motion-word");
    const kicker = document.querySelector(".project-hero .hero-kicker");
    const cta = document.querySelector(".project-hero .hero-cta");
    const fact = document.querySelector(".blk-facts__item");
    const strip = document.querySelector(".blk-projects");
    if (media) samples.zoom = Math.max(samples.zoom, matrix(media).a);
    if (word) samples.word = Math.min(samples.word, Number(getComputedStyle(word).opacity));
    if (kicker) {
      samples.kicker = Math.min(samples.kicker, Number(getComputedStyle(kicker).opacity));
      samples.kickerX = Math.min(samples.kickerX, matrix(kicker).e);
    }
    if (cta) samples.cta = Math.min(samples.cta, Number(getComputedStyle(cta).opacity));
    if (fact) samples.fact = Math.max(samples.fact, matrix(fact).f);
    if (strip) samples.strip = Math.max(samples.strip, matrix(strip).e);
    if (performance.now() < 12000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

// The opening motion has ended: the tagline words are split (unless motion is reduced), kicker, CTA and words are no longer
// fully transparent, no GSAP tween on the hero is still to run and no finite CSS or Web animation inside it (the photo zoom) is running.
const heroSettled = (reduce) => {
  const hero = document.querySelector(".project-hero");
  const words = hero ? [...hero.querySelectorAll(".hero-title .motion-word")] : [];
  if (!hero || (!reduce && !words.length)) return false;
  if (![...hero.querySelectorAll(".hero-kicker, .hero-cta"), ...words].every((node) => node.checkVisibility({ opacityProperty: true }))) return false;
  const tweens = /** @type {any} */ (window).gsap?.getTweensOf([hero, ...hero.querySelectorAll("*")]) ?? [];
  return !tweens.some((tween) => tween.progress() < 1) && !hero.getAnimations({ subtree: true })
    .some((run) => run.playState === "running" && run.effect?.getComputedTiming().iterations !== Infinity);
};

const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const failures = [];
try {
  for (const reducedMotion of ["no-preference", "reduce"]) for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const phone = viewport.width < 600;
    const at = `${href} ${viewport.width}px ${reducedMotion}`;
    const context = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone, reducedMotion });
    if (SOFT) {
    await context.addInitScript(sampler);
    }
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      await page.goto(`${origin}${href}`, { waitUntil: "load" });
      await page.waitForFunction(heroSettled, reducedMotion === "reduce", { timeout: 10_000 });
      const hero = await page.evaluate(() => {
        const rect = (element) => element.getBoundingClientRect();
        const kicker = document.querySelector(".project-hero .hero-kicker");
        const title = document.querySelector(".project-hero .hero-title");
        const cta = document.querySelector(".project-hero .hero-cta");
        const ink = document.createRange();
        ink.selectNodeContents(title.firstElementChild);
        const style = getComputedStyle(kicker);
        return {
          kickerTag: kicker.tagName, kickerText: kicker.textContent.replaceAll("\u00a0", " ").trim(), kickerSize: style.fontSize, kickerCase: style.textTransform,
          kickerVisible: rect(kicker).width > 10 && style.opacity === "1",
          kickerAboveTitle: rect(kicker).bottom <= rect(title).top + 2,
          ctaGap: Math.round(rect(cta).top - rect(title).bottom),
          ctaCenter: Math.round(rect(cta).left + rect(cta).width / 2 - document.documentElement.clientWidth / 2),
          viewportWidth: document.documentElement.clientWidth,
          ctaSize: getComputedStyle(cta).fontSize,
          titleLeftInk: Math.round(ink.getBoundingClientRect().left),
          zoomEnd: new DOMMatrixReadOnly(getComputedStyle(document.querySelector(".project-hero [data-motion-hero-media]")).transform).a,
          ctaEnd: Number(getComputedStyle(cta).opacity),
          samples: window.__heroSamples,
        };
      });
      assert.equal(hero.kickerTag, "H1", `${at}: project name is the h1`);
      assert.equal(hero.kickerText, project.title.vi, `${at}: kicker is the project name`);
      assert.ok(hero.kickerVisible && hero.kickerAboveTitle, `${at}: kicker shows above the tagline, also on phone`);
      assert.equal(hero.viewportWidth, viewport.width, `${at}: page does not grow wider than the screen`);
      assert.equal(hero.ctaEnd, 1, `${at}: CTA ends visible`);
      if (SOFT) {
      assert.equal(hero.kickerSize, "16px", `${at}: kicker 16px`);
      assert.equal(hero.kickerCase, "uppercase", `${at}: kicker capitals`);
      near(hero.ctaGap, 32, `${at}: CTA under the title`, 6);
      near(hero.ctaCenter, 0, `${at}: CTA centred (page ${hero.viewportWidth}px)`, 2);
      assert.equal(hero.ctaSize, "16px", `${at}: CTA 16px`);
      assert.ok(Math.abs(hero.zoomEnd - 1.005) < 0.01, `${at}: photo settles near scale 1, got ${hero.zoomEnd}`);
      if (reducedMotion === "no-preference") {
        const samples = hero.samples;
        assert.ok(samples.zoom > 1.19, `${at}: photo starts at 1.2 ${JSON.stringify(samples)}`);
        assert.ok(samples.word < 0.05, `${at}: tagline words fade in ${JSON.stringify(samples)}`);
        assert.ok(samples.kicker < 0.05 && samples.kickerX < -50, `${at}: kicker slides in from the left ${JSON.stringify(samples)}`);
        assert.ok(samples.cta < 0.05, `${at}: CTA fades in ${JSON.stringify(samples)}`);
      } else {
        assert.ok(hero.samples.word === 1 && hero.samples.cta === 1, `${at}: reduced motion shows the final state at once ${JSON.stringify(hero.samples)}`);
      }
      }

      // The CTA scrolls to the Zalo block.
      await page.click(".project-hero .hero-cta");
      // Wait for the scroll to bring the block on screen; on timeout the assertion below reports where it stopped.
      await page.waitForFunction((height) => {
        const { top, bottom } = document.getElementById("lien-he").getBoundingClientRect();
        return top >= -2 && bottom <= height;
      }, viewport.height, { timeout: 8_000 }).catch(() => {});
      // The CTA block closes the page above the footer (owner 2026-11-22), so the Zalo block may sit at the page end
      // and cannot reach the top; it must be fully on screen.
      const contact = await page.evaluate(() => {
        const { top, bottom } = document.getElementById("lien-he").getBoundingClientRect();
        return { top: Math.round(top), bottom: Math.round(bottom) };
      });
      assert.ok(contact.top >= -2 && contact.bottom <= viewport.height, `${at}: CTA brings the Zalo block on screen ${JSON.stringify(contact)}`);

      if (SOFT) {
      if (reducedMotion === "no-preference") {
        // Body motion: scroll through the page so the facts and the strip enter the viewport.
        await page.mouse.move(viewport.width / 2, viewport.height / 2);
        await page.evaluate(() => window.scrollTo(0, 0));
        for (let index = 0; index < 30; index += 1) {
          await page.mouse.wheel(0, 600);
          await page.waitForTimeout(150);
        }
        await page.waitForTimeout(1500);
        const body = await page.evaluate(() => ({
          samples: window.__heroSamples,
          factEnd: Math.max(...[...document.querySelectorAll(".blk-facts__item")].map((item) => new DOMMatrixReadOnly(getComputedStyle(item).transform).f)),
          stripVisible: document.querySelector(".blk-projects").classList.contains("is-motion-inview"),
        }));
        assert.ok(body.samples.fact > 50, `${at}: facts rise 60px ${JSON.stringify(body.samples)}`);
        assert.ok(body.samples.strip > 50, `${at}: strip slides in from 60px right ${JSON.stringify(body.samples)}`);
        assert.ok(body.factEnd < 1 && body.stripVisible, `${at}: facts and strip end in place`);
      }
      }
      assert.deepEqual(errors, [], `${at}: no page errors`);
    } catch (error) {
      failures.push(error.message);
    } finally {
      await context.close();
    }
  }
  // A photo set to pan (projects R3): on a phone it ends 8% of the frame height past the edge it left, and no side of the frame is ever bare.
  const swap = (way) => async (route) => {
    const body = await (await route.fetch()).text();
    assert.ok(body.includes('<figure class="hero-photo">'), "the page has a hero photo");
    return route.fulfill({ contentType: "text/html", body: body.replace('<figure class="hero-photo">', `<figure class="hero-photo" data-hero-pan-dir="${way}">`) });
  };
  await Promise.all(["left", "right", "up", "down", "right still"].map(async (name) => {
    const [way, still] = name.split(" ");
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: still ? "reduce" : "no-preference" });
    try {
      const page = await context.newPage();
      await page.route(`${origin}${href}`, swap(way));
      await page.goto(`${origin}${href}`, { waitUntil: "load" });
      await page.waitForFunction(heroSettled, Boolean(still), { timeout: 15_000 });
      const past = await page.evaluate(() => {
        const [frame, photo] = [".hero-photo", ".hero-photo img"].map((at) => document.querySelector(at).getBoundingClientRect());
        return { left: frame.left - photo.left, right: photo.right - frame.right, up: frame.top - photo.top, down: photo.bottom - frame.bottom, pan: frame.height * 0.08 };
      });
      for (const side of ["left", "right", "up", "down"]) assert.ok(past[side] > -1, `pan ${name}: the ${side} edge is covered ${JSON.stringify(past)}`);
      const hidden = { left: "right", right: "left", up: "down", down: "up" }[way];
      if (!still) near(past[hidden] - past[way], past.pan, `pan ${name}`, 2);
      else near(past.left - past.right, 0, `pan ${name}: no motion, the photo stays in the middle`, 2);
    } catch (error) {
      failures.push(error.message);
    } finally {
      await context.close();
    }
  }));
  // page-home R3: a homepage with one hero photo, which the CMS allows, opens as the slideshow does: the photo comes in after the title.
  try {
    const page = await browser.newPage();
    await page.route(`${origin}/`, async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      const one = html.replace(/(<figure class="hero-slide[ "][\s\S]*?<\/figure>)(?:\s*<figure class="hero-slide[ "][\s\S]*?<\/figure>)+/, "$1").replace(/preloadHero\(.*?\);/, "");
      assert.notEqual(one, html);
      await route.fulfill({ response, body: one });
    });
    await page.goto(`${origin}/`, { waitUntil: "load" });
    const photo = page.locator(".hero-slide img");
    assert.equal(await photo.count(), 1);
    await page.waitForFunction(() => document.querySelector(".hero-slide").checkVisibility({ opacityProperty: true, visibilityProperty: true }), null, { timeout: 15_000 });
    await page.close();
  } catch (error) {
    failures.push(`a homepage with one hero photo: ${error.message}`);
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("project-hero-motion e2e PASS: hero geometry, CTA scroll, opening and body motion, 2 viewports, motion and reduced motion");
