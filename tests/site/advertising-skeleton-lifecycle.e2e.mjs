import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { SOFT } from "./harness.mjs";
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(".tooling/browsers");
const engines = await import("playwright");
const base = process.env.BASE_URL || "http://127.0.0.1:8792";
const output = ".tmp/mobile-skeleton-correction/lifecycle-" + (process.env.LIFECYCLE_TAG || "candidate");
await fs.mkdir(output, { recursive: true });
const results = [];
for (const engine of (process.env.LIFECYCLE_ENGINES || "chromium,firefox,webkit").split(",")) {
  const browser = await engines[engine].launch({ headless: true });
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await context.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      const records = [], canvases = new WeakMap();
      const weakRecord = (canvasRef, contextRef) => {
        const record = { generation: 1, phase: null };
        Object.defineProperties(record, {
          canvas: { get: () => canvasRef.deref() },
          gl: { get: () => contextRef.deref() },
        });
        return record;
      };
      window.__flowLedger = { records, peak: 0, allocations: 0, losses: 0, restores: 0, nativeDisposals: 0 };
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        const gl = getContext.call(this, type, ...args);
        if (!gl || !/^(webgl|experimental-webgl)$/.test(type) || canvases.has(this)) return gl;
        const record = weakRecord(new WeakRef(this), new WeakRef(gl));
        canvases.set(this, record); records.push(record);
        window.__flowLedger.allocations++;
        const getExtension = gl.getExtension.bind(gl);
        const extensions = new WeakMap();
        gl.getExtension = name => {
          const extension = getExtension(name);
          if (name !== "WEBGL_lose_context" || !extension) return extension;
          if (!extensions.has(extension)) extensions.set(extension, {
            loseContext() { window.__flowLedger.nativeDisposals++; window.__flowLedger.onDispose?.(); return extension.loseContext(); },
            restoreContext() { return extension.restoreContext(); },
          });
          return extensions.get(extension);
        };
        const location = gl.getUniformLocation.bind(gl), timeLocations = new Set();
        gl.getUniformLocation = (program, name) => {
          const result = location(program, name); if(name === "uTime") timeLocations.add(result); return result;
        };
        const uniform = gl.uniform1f.bind(gl);
        gl.uniform1f = (target, value) => { if(timeLocations.has(target)) record.phase = value; return uniform(target, value); };
        this.addEventListener("webglcontextlost", () => window.__flowLedger.losses++);
        this.addEventListener("webglcontextrestored", () => { record.generation++; window.__flowLedger.restores++; });
        window.__flowLedger.peak = Math.max(window.__flowLedger.peak, records.filter(entry => entry.gl && !entry.gl.isContextLost()).length);
        return gl;
      };
      window.__observeFlowNativeEvents = () => {
      for (const kind of ["pagehide", "pageshow"]) window.addEventListener(kind, event => {
        const persisted = event.persisted;
        queueMicrotask(() => {
          const observation = {
          kind, persisted, timeOrigin: performance.timeOrigin,
          allocations: window.__flowLedger.allocations,
          nativeDisposals: window.__flowLedger.nativeDisposals,
          running: document.querySelectorAll('[data-masonry-flow-state="running"]').length,
          phases: records.map(record => record.phase),
          };
          const key = "qa-flow-native-observations";
          const saved = JSON.parse(sessionStorage.getItem(key) || "[]");
          saved.push(observation); sessionStorage.setItem(key, JSON.stringify(saved.slice(-20)));
          console.debug("FLOW_NATIVE_EVENT " + JSON.stringify(observation));
          // The runtime pagehide listener may register after the observer; a later disposal is still recorded in the observation.
          if (kind === "pagehide") window.__flowLedger.onDispose = () => {
            observation.nativeDisposals = window.__flowLedger.nativeDisposals;
            sessionStorage.setItem(key, JSON.stringify(saved.slice(-20)));
          };
        });
      });
      };
    });

  const page = await context.newPage();
  const nativeEvents = [];
  page.on("console", msg => {
    if (msg.text().startsWith("FLOW_NATIVE_EVENT ")) nativeEvents.push(JSON.parse(msg.text().slice(18)));
  });
  page.on("console", msg => { if (msg.type() === "error" || /too many.*webgl|INVALID_OPERATION/i.test(msg.text())) errors.push(msg.text()); });
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(base + "/advertising-products/", { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.querySelector("[data-masonry-cta-skeleton]")?.dataset.masonryCtaReady === "true");
    await page.locator("[data-masonry-cta-frame]").first().evaluate(node => {
      const target = window.scrollY + node.getBoundingClientRect().top - 120;
      if (!window.TruongThinhMotion?.setLogicalScroll?.(target)) window.scrollTo(0, target);
    });
    await page.waitForFunction(() => {
      const visible = [...document.querySelectorAll("[data-masonry-cta-frame]")].filter(node => {
        const rect = node.getBoundingClientRect(); return rect.top >= 0 && rect.bottom < innerHeight - 60;
      });
      return visible.length && visible.every(node => getComputedStyle(node).opacity === "1");
    });
    // Wait for the runtime to rebuild the batch for the new viewport (the signature changes) then two more frames; a busy CPU makes long frames,
    // so a fixed wait could read a half-finished state.
    const resizeTo = async (size) => {
      const signature = () => document.querySelector("[data-masonry-cta-skeleton]").dataset.masonryCtaSignature;
      const before = await page.evaluate(signature);
      await page.setViewportSize(size);
      await page.waitForFunction(old => document.querySelector("[data-masonry-cta-skeleton]").dataset.masonryCtaSignature !== old, before);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const heightState = () => page.evaluate(() => {
      const skeleton = document.querySelector("[data-masonry-cta-skeleton]");
      const frames = [...document.querySelectorAll("[data-masonry-cta-frame]")];
      const samples = frames.map(node => {
        const rect = node.getBoundingClientRect(), canvas = node.querySelector("canvas");
        return { slot: node.dataset.masonryCtaSlot, top: Number.parseFloat(node.style.top),
          column: node.dataset.masonryCtaColumn, depth: Number(node.dataset.masonryCtaDepth),
          visible: rect.bottom > 0 && rect.top < innerHeight, opacity: getComputedStyle(node).opacity,
          same: window.__lifecycleFrames?.get(node.dataset.masonryCtaSlot) === node,
          assignment: [node.dataset.masonryCtaRatioBand, canvas?.dataset.masonryFlowPreset,
            canvas?.dataset.masonryFlowAnchorPermutation, canvas?.dataset.masonryFlowPhase,
            canvas?.dataset.masonryFlowDirection, canvas?.dataset.masonryFlowSpeedScale] };
      });
      window.__lifecycleFrames = new Map(frames.map(node => [node.dataset.masonryCtaSlot, node]));
      return { width: document.documentElement.clientWidth, height: innerHeight,
        coordinateHash: skeleton.dataset.masonryCtaSignature.split(":")[0], signature: skeleton.dataset.masonryCtaSignature,
        boundary: Number.parseFloat(skeleton.style.height),
        samples };
    });
    let previousHeight = await heightState();
    const changed = [];
    for (const height of [788, 844, 788, 844, 788]) {
      await resizeTo({ width: 390, height }); await page.waitForTimeout(120);
      const current = await heightState();
      const common = current.samples.filter(sample => previousHeight.samples.some(old => old.slot === sample.slot));
      const removed = previousHeight.samples.filter(old => !current.samples.some(sample => old.slot === sample.slot));
      changed.push({ before: previousHeight, after: current, common, removed });
      await fs.writeFile(output + "/" + engine + "-height.json", JSON.stringify(changed, null, 2));
      assert.equal(current.width, previousHeight.width, "height-only probe retains layout width");
      assert.equal(current.coordinateHash, previousHeight.coordinateHash, "height-only probe retains real grid geometry");
      // A tail shorter than a quarter of a card merges into the frame above (skeleton spec).
      const mergedAbove = sample => current.samples.some(other => other.column === sample.column && other.depth === sample.depth - 1);
      assert.ok(removed.every(sample => sample.top >= current.boundary || mergedAbove(sample)),
        "removed tail slots must lie beyond the new boundary or merge into the frame above");
      assert.ok(common.length && common.every(sample => sample.same), "every common-needed slot keeps its node");
      const visiblePairs = common.filter(sample => sample.visible
        && previousHeight.samples.find(old => old.slot === sample.slot).visible);
      assert.ok(visiblePairs.length, "height-only probe has common visible pairs");
      for (const sample of common) {
        const old = previousHeight.samples.find(entry => entry.slot === sample.slot);
        // The frame draws on first entry; once drawn, the draw is kept.
        if (old.assignment[1]) assert.deepEqual(sample.assignment, old.assignment, "common slot assignment remains stable");
        // A slot already fully shown (opacity 1) must not rerun its entry; a slot not yet entered (bottom of the screen) must enter.
        // Owner-approved entry behaviour (advertising-skeleton R4, owner 2026-11-12) read from opacity: soft gate only (card #1672).
        if (SOFT) if (sample.visible && old.visible && old.opacity === "1") assert.equal(sample.opacity, "1", "common visible slot must not replay entry");
      }
      previousHeight = current;
    }
    const ledger = () => page.evaluate(() => ({
      allocations: window.__flowLedger.allocations, peak: window.__flowLedger.peak,
      losses: window.__flowLedger.losses, restores: window.__flowLedger.restores,
      live: window.__flowLedger.records.filter(entry => entry.gl && !entry.gl.isContextLost()).length,
      running: document.querySelectorAll('[data-masonry-flow-state="running"]').length,
      phase: window.__flowLedger.records.filter(entry => entry.gl && !entry.gl.isContextLost()).map(entry => entry.phase),
    }));
    const portraitLedger = await ledger();
    assert.ok(portraitLedger.live <= 12 && portraitLedger.peak <= 12, "phone budget applies during allocation transitions");
    await page.evaluate(() => window.__observeFlowNativeEvents());
    // Changing width/orientation keeps the shared slots; surplus slots still follow geometry.
    await page.evaluate(() => {
      const skeleton = document.querySelector("[data-masonry-cta-skeleton]");
      window.__rotationSignatures = [];
      new MutationObserver(() => window.__rotationSignatures.push(skeleton.dataset.masonryCtaSignature))
        .observe(skeleton, { attributes: true, attributeFilter: ["data-masonry-cta-signature"] });
    });
    await resizeTo({ width: 838, height: 390 });
    // The re-layout has run (resizeTo waits for the new signature); wait until every shared slot holds its node again, or report below.
    await page.waitForFunction(() => {
      const kept = /** @type {any} */ (window).__lifecycleFrames;
      return [.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-masonry-cta-frame]"))]
        .every((node) => !kept.has(node.dataset.masonryCtaSlot) || kept.get(node.dataset.masonryCtaSlot) === node);
    }, null, { timeout: 5_000 }).catch(() => {});
    const orientation = await page.evaluate(() => [...document.querySelectorAll("[data-masonry-cta-frame]")].map(node => ({
      slot: node.dataset.masonryCtaSlot, common: window.__lifecycleFrames.has(node.dataset.masonryCtaSlot),
      same: window.__lifecycleFrames.get(node.dataset.masonryCtaSlot) === node,
    })));
    // A batch built on the old width's grid drops slots the new grid needs, and the next build recreates them (#1844).
    const portraitGrid = previousHeight.signature.split(":")[1];
    const rotationGrids = await page.evaluate(() => window.__rotationSignatures.map(signature => signature.split(":")[1]));
    assert.ok(rotationGrids.length && !rotationGrids.includes(portraitGrid), "rotation never rebuilds the batch on the old width's grid");
    assert.ok(orientation.filter(frame => frame.common).every(frame => frame.same), "orientation preserves common outer slots");
    assert.ok((await ledger()).peak <= 12, "838px phone landscape stays within the 12-context budget");
    await resizeTo({ width: 390, height: 844 }); await page.waitForTimeout(500);
    // html has scroll-behavior smooth: a default scroll still glides when the next scroll command runs, and Chromium finishes the old glide.
    await page.locator("[data-masonry-cta-frame]").first().evaluate(node => window.scrollTo({ top: window.scrollY + node.getBoundingClientRect().top - 120, behavior: "instant" }));
    await page.waitForTimeout(700);
    // The batch draws on one shared canvas (R5): on context loss the static frame under the frame shows, on restore drawing resumes.
    assert.equal(await page.evaluate(() => window.__flowLedger.records.filter(entry => entry.gl && !entry.gl.isContextLost()
      && entry.canvas?.closest("[data-masonry-cta-skeleton]")).length), 1, "batch uses one shared WebGL context");
    await page.evaluate(() => {
      const canvas = document.querySelector(".masonry-grid__cta-skeleton > .masonry-grid__cta-shared-flow");
      const record = window.__flowLedger.records.find(entry => entry.canvas === canvas);
      window.__lossRecord = record;
      window.__lossOuter = document.querySelector("[data-masonry-cta-frame].is-entry-ready");
      window.__lossSlot = window.__lossOuter.dataset.masonryCtaSlot;
      const extension = record.gl.getExtension("WEBGL_lose_context");
      if (!extension) throw Error("WEBGL_lose_context unavailable");
      window.__lossExtension = extension; extension.loseContext();
    });
    await page.waitForFunction(() => window.__lossRecord.gl.isContextLost());
    const lostState = await page.evaluate(() => ({
      still: Boolean(window.__lossOuter.querySelector("canvas")),
      same: window.__lossOuter === document.querySelector('[data-masonry-cta-slot="' + window.__lossSlot + '"]'),
      opacity: Number(getComputedStyle(window.__lossOuter).opacity),
    }));
    await fs.writeFile(output + "/" + engine + "-loss.json", JSON.stringify(lostState, null, 2));
    assert.ok(lostState.still && lostState.same && lostState.opacity >= 0.999, "loss keeps the still frame and revealed outer frame");
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__lossExtension.restoreContext());
    await page.waitForFunction(() => !window.__lossRecord.gl.isContextLost());
    const restoredPhase = await page.evaluate(() => window.__lossRecord.phase);
    await page.waitForFunction(phase => window.__lossRecord.phase !== phase, restoredPhase);
    assert.equal(await page.evaluate(() => window.__lossOuter === document.querySelector('[data-masonry-cta-slot="' + window.__lossSlot + '"]')), true);
    assert.ok(await page.evaluate(() => window.__lossRecord.generation >= 2), "restored resource generation is new");
    // Leave fully then re-enter: the frame already shown stays (R4).
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(250);
    assert.ok(await page.evaluate(() => document.querySelectorAll("[data-masonry-cta-frame].is-entry-ready").length) > 0, "revealed frames stay revealed off screen");
    await page.locator("[data-masonry-cta-frame]").first().evaluate(node => window.scrollTo({ top: window.scrollY + node.getBoundingClientRect().top - 120, behavior: "instant" }));
    await page.waitForTimeout(50);
    await page.waitForTimeout(750);
    await page.emulateMedia({ reducedMotion: "reduce" }); await page.waitForTimeout(250);
    assert.equal((await ledger()).running, 0, "reduced motion has zero running Flow");
    await page.emulateMedia({ reducedMotion: "no-preference" }); await page.waitForTimeout(800);
    await page.locator("[data-menu-open]").evaluate(node => node.focus({preventScroll:true}));
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.body.classList.contains("menu-open"));
    // Runtime parks Flow in the frame after the body class changes (skeletonPauseObserver, decision phone-frame-budget);
    // when the class is set inside a frame, that is the next frame, so read the ledger after it.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const parkedMenu = await ledger();
    assert.equal(parkedMenu.running, 0, "menu overlay parks all loops");
    await page.waitForTimeout(350);
    assert.deepEqual((await ledger()).phase, parkedMenu.phase, "parked menu phases do not advance");
    await page.locator("[data-menu-close]").click();
    await page.waitForFunction(() => !document.body.classList.contains("menu-open"));
    await page.waitForTimeout(500);
    const settled = await ledger();
    await page.evaluate(() => {
      delete window.__lifecycleFrames; delete window.__lifecycleInitial;
      delete window.__lossRecord; delete window.__lossOuter; delete window.__lossExtension;
      delete window.__idleLossRecord; delete window.__idleLossExtension;
    });
    const cycles = [];
    for (let cycle = 0; cycle < 20; cycle++) {
      // Real route/filter input plus viewport geometry changes; no override remounts the controller.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForFunction(() => window.scrollY === 0);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const category = cycle % 2 ? "all" : "displays-booths";
      await page.locator('[data-masonry-filter="' + category + '"]').click();
      await page.waitForTimeout(550);
      await page.setViewportSize({ width: 390, height: cycle % 2 ? 844 : 788 });
      await page.locator("[data-masonry-cta-frame]").first().evaluate(node => window.scrollTo({ top: window.scrollY + node.getBoundingClientRect().top - 120, behavior: "instant" }));
      await page.waitForTimeout(750);
      const sample = await ledger();
      const appliedCategory = await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().category);
      cycles.push({ cycle, category, appliedCategory, ...sample });
      assert.equal(appliedCategory, category, "each stress cycle must apply the requested filter");
      assert.ok(sample.live <= 12 && sample.peak <= 12, "twenty filter/resize cycles never increase phone context budget");
    }
    const finalLedger = await ledger();
    // The media card lease may be granted late in the first ten rounds; the second half must not grow.
    assert.ok(finalLedger.live <= Math.max(...cycles.slice(0, 10).map(cycle => cycle.live)), "settled live contexts do not accumulate");
    assert.ok(finalLedger.allocations <= 12, "phone native allocations plateau within the 12-context budget");
    // Barba route exit releases the lease, while the document-owned cache remains.
    const softEntry = await page.evaluate(() => ({seed:window.TruongThinhMasonry.getBrowseState().seed,timeOrigin:performance.timeOrigin}));
    await page.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
    await page.waitForFunction(() => scrollY === 0 && document.querySelector('#header-logo').getBoundingClientRect().top >= 0);
    await page.locator('#header-logo').click();
    await page.waitForFunction(() => document.querySelector('[data-barba="container"]')?.dataset.barbaNamespace === "home"
      && location.pathname === "/" && !window.barba.transitions.isRunning);
    assert.equal((await ledger()).running, 0, "non-catalog route has no running Flow");
    await page.goBack({waitUntil:"domcontentloaded"});
    await page.waitForFunction(() => window.TruongThinhMasonry?.getAdapter?.()
      && document.querySelector('[data-masonry-cta-skeleton]')?.dataset.masonryCtaReady === "true");
    assert.equal(await page.evaluate(() => performance.timeOrigin), softEntry.timeOrigin, "Barba return uses the same document cache");
    assert.equal(await page.evaluate(() => window.TruongThinhMasonry.getBrowseState().seed), softEntry.seed);
    // Each mount disposes its shared layers (skeleton R5, review #875): the return never leaves more than one batch context live.
    const sharedLive = await page.evaluate(() => window.__flowLedger.records.filter(entry => entry.canvas?.classList.contains("masonry-grid__cta-shared-flow"))
      .map(entry => ({ lost: !entry.gl || entry.gl.isContextLost(), connected: Boolean(entry.canvas?.isConnected), batch: Boolean(entry.canvas?.closest("[data-masonry-cta-skeleton]")) })));
    assert.ok(sharedLive.filter(({ lost }) => !lost).length <= 1, `controller remount leaves at most one live shared batch context ${JSON.stringify(sharedLive)}`);
    await fs.writeFile(output + "/" + engine + "-ledger.json", JSON.stringify({ portraitLedger, orientation, settled, cycles, finalLedger }, null, 2));


    await page.screenshot({ path: output + "/" + engine + ".png" });
    results.push({ engine, version: browser.version(), heightOnly: changed, errors });
    assert.deepEqual(errors, [], "no renderer/runtime error");
    const entryLive = (await ledger()).live;
    const entry = await page.evaluate(() => ({seed:window.TruongThinhMasonry.getBrowseState().seed, timeOrigin:performance.timeOrigin,nativeDisposals:window.__flowLedger.nativeDisposals}));
    await page.goto(base + "/", {waitUntil:"networkidle"});
    await page.goBack({waitUntil:"domcontentloaded"});
    await page.waitForFunction(() => window.TruongThinhMasonry?.getAdapter?.()
      && document.querySelector('[data-masonry-cta-skeleton]')?.dataset.masonryCtaReady === "true");
    const returned = await page.evaluate(() => ({seed:window.TruongThinhMasonry.getBrowseState().seed, timeOrigin:performance.timeOrigin}));
    nativeEvents.push(...await page.evaluate(() => JSON.parse(sessionStorage.getItem("qa-flow-native-observations") || "[]")));
    await fs.writeFile(output + "/" + engine + "-native-events.json", JSON.stringify({entry,returned,nativeEvents},null,2));
    assert.equal(returned.seed, entry.seed, "native route exit and Back preserve the random entry");
    const hide = nativeEvents.findLast(event => event.kind === "pagehide" && event.timeOrigin === entry.timeOrigin);
    assert.ok(hide, "native pagehide event was observed");
    if (hide.persisted) {
      assert.equal(hide.running, 0, "BFCache parks all renderer loops");
      assert.equal(hide.nativeDisposals, entry.nativeDisposals, "BFCache retains native contexts");
      const shown = nativeEvents.find(event => event.kind === "pageshow" && event.persisted && event.timeOrigin === entry.timeOrigin);
      assert.ok(shown, "BFCache resumes the same document through a native pageshow");
      assert.deepEqual(shown.phases, hide.phases, "BFCache retains the parked phase before the next paint");
      assert.equal(returned.timeOrigin, entry.timeOrigin);
    } else {
      assert.equal(hide.nativeDisposals - entry.nativeDisposals, entryLive, "uncached document exit disposes every native context once");
      assert.notEqual(returned.timeOrigin, entry.timeOrigin, "uncached Back reconstructs the document");
    }
    await fs.writeFile(output + "/" + engine + "-native-events.json", JSON.stringify({entry,returned,nativeEvents},null,2));
    assert.deepEqual(errors, [], "native lifecycle introduces no runtime errors");
  } finally {
    await fs.writeFile(output + "/results.json", JSON.stringify(results.concat([{ engine, errors }]), null, 2));
    await browser.close();
  }
}
// Owner 2026-12-25: on a phone the batch's Flow runs while the finger still drags the page, not only once it lets go.
{
  const browser = await engines.chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await page.goto(`${base}/advertising-products/`, { waitUntil: "load" });
    // The batch's drawing layer is made at idle after load.
    await page.waitForSelector("[data-masonry-cta-skeleton] .masonry-grid__cta-shared-flow", { state: "attached", timeout: 20000 });
    const visible = () => page.evaluate(() => [...document.querySelectorAll("[data-masonry-cta-frame]")].filter((frame) => {
      const box = frame.getBoundingClientRect();
      return box.bottom > 0 && box.top < innerHeight;
    }).map((frame) => frame.classList.contains("is-looping")));
    // Stand just above the batch, then drag it into view without letting go.
    await page.waitForFunction(() => {
      const top = Math.min(...[...document.querySelectorAll("[data-masonry-cta-frame]")].map((frame) => frame.getBoundingClientRect().top));
      if (Math.abs(top - innerHeight - 60) < 4) return true;
      scrollBy({ top: Number.isFinite(top) ? top - innerHeight - 60 : 1e6, behavior: "instant" });
      return false;
    }, null, { polling: 400, timeout: 20000 });
    assert.equal((await visible()).length, 0, "the batch starts out of sight");
    const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 200, y }] });
    let looping = [];
    await touch("touchStart", 790);
    for (let step = 1; step <= 90 && !looping.some(Boolean); step += 1) {
      await touch("touchMove", 790 - step * 8);
      looping = await visible();
    }
    await touch("touchEnd");
    assert(looping.some(Boolean), `Flow runs under the finger: ${JSON.stringify(looping)}`);
    await context.close();
  } finally {
    await browser.close();
  }
}
console.log("PASS skeleton lifecycle " + results.length + " engines");
