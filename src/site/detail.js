(() => {
  // Route namespaces by what they run, one list for detail.js and motion.js (TruongThinhDetail.routes): the masonry catalog
  // (Advertising products, Projects), the pages whose text splits into lines and words, and those whose scroll cue splits.
  const catalog = ["advertising-products", "projects"];
  const routes = Object.freeze({
    catalog: new Set(catalog),
    split: new Set([...catalog, "residential", "commercial", "news", "project", "privacy"]),
    cueSplit: new Set([...catalog, "residential", "commercial", "project"]),
  });
  const directContainer = document.querySelector('[data-barba="container"]');
  const navigationType = window.performance?.getEntriesByType?.("navigation")?.[0]?.type;
  const nativeState = window.history.state;
  const currentUrl = new URL(window.location.href);
  currentUrl.hash = "";
  const historyFallback = navigationType === "navigate"
    && nativeState?.ttAdvertisingHistoryFallback === currentUrl.href;
  if (Object.prototype.hasOwnProperty.call(nativeState || {}, "ttAdvertisingHistoryFallback")) {
    const cleanedState = { ...nativeState };
    delete cleanedState.ttAdvertisingHistoryFallback;
    try { window.history.replaceState(cleanedState, "", window.location.href); } catch { /* History cleanup is optional. */ }
  }
  if (routes.catalog.has(directContainer?.dataset.barbaNamespace)
    && (navigationType === "back_forward" || historyFallback)) {
    window.__ttBrowseStartupHistory = {
      navigationType,
      historyFallback,
      state: nativeState,
    };
  }

  // Page that runs the advertising masonry runtime: Advertising products and Projects (projects R2, same hero, motion, grid).
  const isCatalogNamespace = (namespace) => routes.catalog.has(namespace);
  let activePage;
  let advertisingCarouselModulesPromise;
  let advertisingCarouselStylePromise;
  let advertisingDependenciesPromise;
  const advertisingHeroPlayed = new WeakSet();
  const ADVERTISING_DEPENDENCY_TIMEOUT = 4_000;

  const ADVERTISING_DEPENDENCIES = [
    { name: "GSAP 3.15.1", source: "/assets/vendor/gsap-3.15.1.min.js", ready: () => window.gsap?.version === "3.15.1", optional: true },
    { name: "SplitText 3.15.1", source: "/assets/vendor/SplitText-3.15.1.min.js", ready: () => typeof window.SplitText === "function", optional: true },
    { name: "LazySizes 5.3.2", source: "/assets/vendor/lazysizes-5.3.2.min.js", ready: () => Boolean(window.lazySizes?.loader) },
  ];

  const dependencyScript = (source) => {
    const script = document.createElement("script");
    script.src = source;
    script.async = false;
    script.dataset.ttAdvertisingDependency = source;
    script.dataset.ttAdvertisingStatus = "loading";
    return script;
  };

  const waitForAdvertisingDependency = ({ name, source, ready }, script, append) => new Promise((resolve, reject) => {
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      script.removeEventListener("load", loaded);
      script.removeEventListener("error", failed);
    };
    const finish = () => {
      cleanup();
      if (ready()) resolve();
      else reject(new Error(`${name} loaded without its required global`));
    };
    const loaded = () => {
      script.dataset.ttAdvertisingStatus = "loaded";
      finish();
    };
    const failed = () => {
      script.dataset.ttAdvertisingStatus = "failed";
      cleanup();
      reject(new Error(`Failed to load ${name} from ${source}`));
    };
    if (ready()) {
      finish();
      return;
    }
    script.addEventListener("load", loaded, { once: true });
    script.addEventListener("error", failed, { once: true });
    timer = setTimeout(() => {
      if (ready()) finish();
      else {
        cleanup();
        reject(new Error(`Timed out waiting for ${name} from ${source}`));
      }
    }, ADVERTISING_DEPENDENCY_TIMEOUT);
    if (append) document.head.append(script);
  });

  const loadAdvertisingDependency = (dependency) => {
    const { source, ready } = dependency;
    if (ready()) return Promise.resolve();
    const selector = `script[data-tt-advertising-dependency="${source}"], script[src="${source}"]`;
    const existing = document.querySelector(selector);
    const retry = () => waitForAdvertisingDependency(dependency, dependencyScript(source), true);
    if (!existing || ["failed", "loaded"].includes(existing.dataset.ttAdvertisingStatus)) return retry();
    return waitForAdvertisingDependency(dependency, existing, false).catch(retry);
  };

  const ensureAdvertisingDependencies = () => {
    if (advertisingDependenciesPromise) return advertisingDependenciesPromise;
    // Load in parallel; scripts with async=false still execute in declaration order.
    advertisingDependenciesPromise = Promise.all(ADVERTISING_DEPENDENCIES.map(
      (dependency) => loadAdvertisingDependency(dependency).catch((error) => {
        if (!dependency.optional) throw error;
        console.warn(`[advertising-products] optional dependency unavailable: ${dependency.name}`);
      }),
    )).catch((error) => {
      advertisingDependenciesPromise = undefined;
      console.error("[advertising-products] dependency readiness failed", error);
      throw error;
    });
    return advertisingDependenciesPromise;
  };

  // Vendor, catalog module and artifact load together. A soft route calls this the moment the link is clicked so the network runs in parallel with the veil
  // instead of queuing behind it (Shell R6). The artifact imports at the same time as the runtime: the runtime re-imports this exact URL so it shares
  // the module and nothing loads twice; if the import waited for the runtime to finish loading, the artifact would lag a network round trip.
  // The grid layout Workers (masonry-live-layout R3) start here (and on the Projects page mount below), in parallel with the runtime
  // module graph, so their modules are loaded by the time the runtime posts the first pack; the runtime adopts them.
  const startGridWorker = () => {
    try {
      // Below 720px (the 2-column band, pack.mjs LAYOUT_BANDS) the grid packs on the main thread.
      if (window.__TT_GRID_WORKERS__ || document.documentElement.clientWidth < 720) return;
      // One per live candidate order (pack.mjs LIVE_CANDIDATES); the runtime spreads candidates over however many start here.
      window.__TT_GRID_WORKERS__ = Array.from({ length: 4 }, () => {
        const worker = new Worker("/masonry/layout-worker.mjs", { type: "module" });
        // A load error before the runtime adopts the Worker would otherwise go unseen and leave the first pack waiting.
        worker.addEventListener("error", () => { worker.failed = true; }, { once: true });
        return worker;
      });
    } catch { /* The grid can pack on the main thread. */ }
  };
  const loadAdvertisingCatalog = () => (startGridWorker(), Promise.all([
    ensureAdvertisingDependencies(),
    import("/masonry/runtime.mjs").then((runtime) => {
      runtime.preloadMasonry();
      return runtime;
    }),
    import("/advertising-products/catalog-artifact.mjs").catch(() => {}),
    // Landing directly on a photo URL needs the detail (description, related) immediately: load it with the artifact; the runtime shares the module.
    location.pathname.includes("/p/") ? import("/advertising-products/catalog-detail.mjs").catch(() => {}) : null,
  ]).then(([, runtime]) => runtime));

  const ensureAdvertisingCarouselStyle = () => {
    if (advertisingCarouselStylePromise) return advertisingCarouselStylePromise;
    advertisingCarouselStylePromise = new Promise((resolve, reject) => {
      const source = "/assets/vendor/swiper-14.4.0/swiper.css";
      let timer;
      let link = document.querySelector(`link[data-tt-advertising-carousel-style="${source}"]`);
      if (link?.sheet) {
        resolve();
        return;
      }
      if (link?.dataset.ttAdvertisingStatus === "failed") {
        link.remove();
        link = undefined;
      }
      const loaded = () => {
        cleanup();
        link.dataset.ttAdvertisingStatus = "loaded";
        resolve();
      };
      const failed = () => {
        cleanup();
        link.dataset.ttAdvertisingStatus = "failed";
        advertisingCarouselStylePromise = undefined;
        reject(new Error("Failed to load Advertising carousel styles"));
      };
      const cleanup = () => {
        window.clearTimeout(timer);
        link.removeEventListener("load", loaded);
        link.removeEventListener("error", failed);
      };
      if (!link) {
        link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = source;
        link.dataset.ttAdvertisingCarouselStyle = source;
        link.dataset.ttAdvertisingStatus = "loading";
      }
      link.addEventListener("load", loaded, { once: true });
      link.addEventListener("error", failed, { once: true });
      timer = window.setTimeout(failed, ADVERTISING_DEPENDENCY_TIMEOUT);
      if (!link.isConnected) document.head.append(link);
    });
    return advertisingCarouselStylePromise;
  };

  const ensureAdvertisingCarouselModules = () => {
    if (advertisingCarouselModulesPromise) return advertisingCarouselModulesPromise;
    advertisingCarouselModulesPromise = Promise.all([
      ensureAdvertisingCarouselStyle(),
      import("/assets/vendor/swiper-14.4.0/swiper.mjs"),
      import("/assets/vendor/swiper-14.4.0/modules/mousewheel.mjs"),
      import("/assets/vendor/swiper-14.4.0/modules/pagination.mjs"),
      import("/assets/vendor/swiper-14.4.0/modules/a11y.mjs"),
    ]).then(([, { default: Swiper }, { default: Mousewheel }, { default: Pagination }, { default: A11y }]) => ({
      A11y,
      Mousewheel,
      Pagination,
      Swiper,
    })).catch((error) => {
      advertisingCarouselModulesPromise = undefined;
      throw error;
    });
    return advertisingCarouselModulesPromise;
  };

  // What the two Swipers share (detail-pages R7). The slide gap (10px, 20px from 600px) stays with each: Swiper takes it per
  // breakpoint and the two lay their breakpoints out differently. It is not read from --gallery-gap (detail.css): CSS holds only the
  // current value, and between 599 and 600px (zoom) its max-width: 599px and Swiper's min-width: 600px disagree.
  const swiperBase = (reduceMotion, pagination) => ({
    slidesPerView: "auto",
    speed: reduceMotion ? 0 : 500,
    grabCursor: true,
    watchOverflow: true,
    // A slow swipe also moves on (owner 2026-12-27): on a phone a photo is wider than the screen, so Swiper's half a photo is out of reach.
    longSwipesRatio: 0.2,
    pagination: { el: pagination, clickable: true },
  });

  const mountAdvertisingDetailCarousels = (container, state, reduceMotion) => {
    const sections = [...container.querySelectorAll("[data-masonry-carousel]")];
    if (!sections.length) return Promise.resolve();
    const syncClientWidth = () => {
      const clientWidth = `${document.documentElement.clientWidth}px`;
      sections.forEach((section) => {
        section.style.setProperty("--masonry-carousel-client-width", clientWidth);
      });
    };
    syncClientWidth();
    window.addEventListener("resize", syncClientWidth, { signal: state.abort.signal });
    return ensureAdvertisingCarouselModules().then(({ A11y, Mousewheel, Pagination, Swiper }) => {
      if (state.abort.signal.aborted || activePage !== state) return;
      sections.forEach((section) => {
        const viewport = section.querySelector("[data-masonry-carousel-viewport]");
        const pagination = section.querySelector("[data-masonry-carousel-pagination]");
        section.querySelectorAll("img").forEach((image) => {
          image.draggable = false;
        });
        const carousel = new Swiper(viewport, {
          ...swiperBase(reduceMotion, pagination),
          modules: [Mousewheel, Pagination, A11y],
          autoHeight: true,
          spaceBetween: 10,
          breakpoints: {
            600: { spaceBetween: 20 },
          },
          mousewheel: {
            forceToAxis: true,
            releaseOnEdges: true,
          },
          a11y: {
            enabled: true,
          },
        });
        section.dataset.masonryCarouselState = "enhanced";
        state.carousels.add(carousel);
      });
    }).catch(() => {
      sections.forEach((section) => {
        section.dataset.masonryCarouselState = "native";
      });
    });
  };

  const unmount = () => {
    if (!activePage) return;
    activePage.abort.abort();
    activePage.observers.forEach((observer) => observer.disconnect());
    activePage.frames.forEach((frame) => window.cancelAnimationFrame(frame));
    activePage.revertSplitText?.();
    activePage.gsapContext?.revert();
    activePage.carousels?.forEach((carousel) => carousel.destroy(true, true));
    activePage = undefined;
  };

  /** @type {WeakMap<Element, { full: HTMLCanvasElement, lines: HTMLCanvasElement }>} */
  const journeyPlates = new WeakMap();
  // Locomotive marks its scrollbar thumb while it is held. No print layer is drawn then: rasterising the pieces (hundreds of paths
  // in one go) and, on a browser's first visit, compiling the dot screens' shaders freeze the screen for up to 200ms.
  // On a phone the line of year marks and the page under a finger are dragged the same way; mountAboutJourney says when.
  let railHeld = () => false;
  const thumbHeld = () => railHeld() || document.documentElement.classList.contains("has-scroll-dragging");
  const letGo = async () => {
    while (thumbHeld()) await new Promise((done) => { window.setTimeout(done, 100); });
  };

  // One tram for all nine drawings (owner 2026-12-14: printed on one sheet, a printer screens every picture the same): the
  // pitch in CSS px and one angle per ink come from --tram-* on .about-journey (detail.css). Each dot pattern keeps its
  // radius to pitch ratio (the tone) and is rescaled from the drawing's on-screen scale, so the dots are the same size
  // whatever the box, screen or orientation. Without JavaScript the patterns keep their authored size.
  const tramJourneyArt = (thumb) => {
    const svg = thumb.querySelector(":scope > svg");
    const href = svg?.querySelector("use")?.href.baseVal;
    const defs = href ? document.getElementById(href.slice(1))?.closest("svg") : svg;
    if (!svg || !defs) return null;
    const { width, height } = svg.viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / width, rect.height / height);
    if (!(scale > 0)) return null;
    const look = getComputedStyle(thumb);
    const grow = parseFloat(look.getPropertyValue("--tram-scale")) || 1;
    // Each drawing's ink share (owner 2026-12-15: even out how dark the nine drawings print): --art-tone scales every dot's
    // area, keeping the light steps inside the drawing. The 2020 thumb's screens live in its stage drawing.
    const drawing = href ? document.getElementById(href.slice(1)) : svg;
    const tone = parseFloat(drawing ? getComputedStyle(drawing).getPropertyValue("--art-tone") : "") || 1;
    const screens = [...defs.querySelectorAll("pattern")];
    if (svg === defs) screens.push(...(document.querySelector('[data-journey-art="7"]')?.querySelectorAll("pattern") ?? []));
    for (const pattern of screens) {
      const dot = pattern.querySelector("circle");
      if (!dot) continue;
      const ink = /--print-(\w)/.exec(dot.getAttribute("fill") ?? "")?.[1];
      const angle = parseFloat(look.getPropertyValue(`--tram-angle-${ink}`)) || 0;
      pattern.setAttribute("patternTransform", `rotate(${angle}) scale(${grow.toFixed(5)})`);
      dot.dataset.r ??= dot.getAttribute("r") ?? "0";
      const cell = /** @type {SVGPatternElement} */ (pattern).width.baseVal.value;
      dot.setAttribute("r", Math.min(cell / 2, Number(dot.dataset.r) * Math.sqrt(tone)).toFixed(3));
    }
    return { svg, defs, scale };
  };

  // The journey rules a drawing needs, read once: page CSS does not reach an SVG drawn as an image.
  let journeyStyle;
  const journeyRules = () => {
    if (journeyStyle) return journeyStyle;
    const rules = [];
    const keep = (list) => {
      for (const rule of list) {
        if (rule instanceof CSSMediaRule) {
          if (window.matchMedia(rule.conditionText).matches) keep(rule.cssRules);
        } else if (rule instanceof CSSStyleRule && /about-journey|journey-lines/.test(rule.selectorText)) {
          rules.push(rule.cssText);
        }
      }
    };
    for (const sheet of document.styleSheets) {
      try { keep(sheet.cssRules); } catch { /* A cross-origin sheet has no journey rules. */ }
    }
    journeyStyle = rules.join("\n").replace(/<\//g, "<\\/");
    return journeyStyle;
  };

  // The two layers of the print (owner 2026-12-14: lines and halftone apart), drawn on the device from the live vector at the
  // box size, never shipped as bitmaps: the full print, and the lines with every fill turned to paper so a front block
  // still hides the lines behind it.
  const plateJourneyArt = async (thumb) => {
    const art = tramJourneyArt(thumb);
    if (!art) return null;
    const { svg, defs, scale } = art;
    const { x, y, width, height } = svg.viewBox.baseVal;
    const density = Math.min(devicePixelRatio, 2) * scale;
    // Drawn about 2000 px on the long side, like the approved plates, then scaled down to the box: small dots blend into
    // the smooth tone steps the owner approved (owner 2026-12-14: keep the look of the baked plates).
    const fine = Math.max(density, 2000 / Math.max(width, height));
    const css = journeyRules();
    const look = getComputedStyle(thumb);
    const vars = [...new Set(css.match(/--[\w-]+/g))].map((name) => [name, look.getPropertyValue(name).trim()])
      .filter(([, value]) => value).map(([name, value]) => `${name}:${value}`).join(";").replace(/"/g, "'");
    const sheet = svg === defs ? " about-journey__sheet-svg" : "";
    // The approved 2020 plate was drawn outside the thumb, with the board's base pen (3.6), not the thumb's 7.33: keep it.
    const frame = svg === defs ? "" : `<g class="about-journey__thumb"><g data-journey-art="${defs.getAttribute("data-journey-art")}">`;
    // A whole drawing parses and rasterises as one main-thread task far over a frame budget on a phone: cut it into pieces of
    // about CHUNK characters, in paint order, and paint them one by one onto the layer with a break between. A group too big
    // for one piece is split into its children, each wrapped in a shallow copy of the group (clip, transform, class). A piece
    // carries copies of what it references (clip paths and the paths they use) in its own defs.
    const CHUNK = 12000;
    // Every piece carries all dot screens and gradients: CSS fills (the 2020 parts) reference them by id from any piece.
    const paints = "pattern, linearGradient, radialGradient";
    const shared = [...defs.children].filter((node) => node.tagName === "defs").map((node) => node.outerHTML).join("")
      + [...defs.querySelectorAll(paints)].filter((node) => !node.closest("defs")).map((node) => node.outerHTML).join("")
      // Screens that page CSS names but this svg lacks (the 2020 thumb's live in the stage drawing).
      + [...new Set([...css.matchAll(/url\("?#([\w-]+)/g)].map((match) => match[1]))]
        .filter((id) => !defs.querySelector(`[id="${id}"]`)).map((id) => document.getElementById(id)?.outerHTML ?? "").join("");
    const units = [];
    const split = (node, wrap) => {
      for (const child of node.children) {
        if (child.tagName === "defs" || child.matches(paints)) continue;
        if (child.tagName === "g" && child.outerHTML.length > CHUNK) split(child, [...wrap, child]);
        else units.push(wrap.reduceRight((html, group) => {
          const open = /** @type {Element} */ (group.cloneNode(false)).outerHTML.replace(/<\/g>$/, "");
          return `${open}${html}</g>`;
        }, child.outerHTML));
      }
    };
    split(defs, []);
    const pieces = [];
    for (const html of units) {
      if (!pieces.length || pieces.at(-1).length + html.length > CHUNK) pieces.push(html);
      else pieces[pieces.length - 1] += html;
    }
    const referenced = (html) => {
      let extra = "";
      const seen = new Set();
      for (let pending = html; pending;) {
        let next = "";
        for (const [, id] of pending.matchAll(/(?:href="#|url\(#)([^")]+)/g)) {
          if (seen.has(id) || html.includes(`id="${id}"`) || shared.includes(`id="${id}"`)) continue;
          seen.add(id);
          const node = defs.querySelector(`[id="${CSS.escape(id)}"]`);
          if (node) next += node.outerHTML;
        }
        extra += next;
        pending = next;
      }
      return extra;
    };
    // The CPU draws the pieces: on the GPU their hundreds of paths, and on a browser's first visit the shaders of the dot screens,
    // kept the screen from showing a frame for 70 to 300ms while the reader scrolled, longer on a phone. A piece goes on in bands,
    // as many per idle moment as fit in 6ms, so none holds the main thread either.
    const BANDS = 4;
    const pause = () => new Promise((done) => { journeyWindow.TruongThinhEnv.tick.idle(() => done(undefined), 50, 16); }).then(letGo);
    const draw = async (lines) => {
      const layer = document.createElement("canvas");
      layer.width = Math.round(width * fine);
      layer.height = Math.round(height * fine);
      const ctx = layer.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("No canvas");
      let began = 0;
      for (const piece of pieces) {
        // The lines layer: screened base fills turn to paper (journey-lines-only in detail.css does the rest).
        const body = (html) => (lines ? html.replace(/(--ht-[\w-]+:\s*)url\([^)]*\)/g, "$1var(--paper)") : html);
        // Ancestor classes on groups, not on the root: the page's layout rules for them must not move the image.
        const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${layer.width}" height="${layer.height}"`
          + ` viewBox="${x} ${y} ${width} ${height}" style="${vars}"><style>${css}</style>${shared}<defs>${body(referenced(piece))}</defs>`
          + `<g class="about-journey">${frame}<g class="${lines ? "journey-lines-only" : ""}${sheet}">`
          + `${body(piece)}</g>${frame ? "</g></g>" : ""}</g></svg>`;
        const image = new Image();
        image.src = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
        await image.decode().finally(() => URL.revokeObjectURL(image.src));
        for (let band = 0; band < BANDS; band += 1) {
          const [top, end] = [band, band + 1].map((n) => Math.round((layer.height * n) / BANDS));
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, top, layer.width, end - top);
          ctx.clip();
          ctx.drawImage(image, 0, 0, layer.width, layer.height);
          ctx.restore();
          // Reading a pixel makes the CPU canvas draw now, so the clock sees it.
          ctx.getImageData(0, 0, 1, 1);
          if (performance.now() - began < 6) continue;
          await pause();
          began = performance.now();
        }
      }
      const shown = document.createElement("canvas");
      shown.width = Math.round(width * density);
      shown.height = Math.round(height * density);
      const out = shown.getContext("2d");
      if (!out) throw new Error("No canvas");
      out.imageSmoothingQuality = "high";
      // Scaled down on the GPU either way: its filter gives the approved tone steps, the CPU's blurs the dots away.
      const sheetOf = document.createElement("canvas");
      sheetOf.width = layer.width;
      sheetOf.height = layer.height;
      sheetOf.getContext("2d")?.drawImage(layer, 0, 0);
      out.drawImage(sheetOf, 0, 0, shown.width, shown.height);
      layer.width = layer.height = sheetOf.width = sheetOf.height = 0;
      return shown;
    };
    return { full: await draw(false), lines: await draw(true) };
  };

  // Each drawing's lines as paths, with their pens. Reading them styles hundreds of paths at once (165ms on a Galaxy A05s, in the
  // middle of the first swipe), so it happens once, at idle: they do not change with the box.
  /** @type {WeakMap<Element, { pen: number, seamInk: string, shapes: { path: Path2D, length: number, at: number, box: { x: number, y: number,
   *   width: number, height: number }, closed: boolean, pen: number, ink: string }[] }>} */
  const shapesRead = new WeakMap();
  const journeyShapes = (thumb) => {
    const read = shapesRead.get(thumb);
    if (read) return read;
    const svg = thumb.querySelector("svg");
    const source = svg.querySelector("use")?.href.baseVal;
    const drawing = source ? document.getElementById(source.slice(1)) : svg;
    const { x, y, width, height } = svg.viewBox.baseVal;
    const pen = parseFloat(getComputedStyle(drawing).getPropertyValue("--art-k")) || 1;
    const seam = drawing.querySelector(".about-journey__ln--fk.about-journey__ln--w0");
    const seamInk = seam ? getComputedStyle(seam).fill : "";
    // The eraser follows each line's own pen (owner 2026-12-14: no halftone dots along the lines while they draw), a
    // hair wider for antialiasing; a fill-only path that shares its outline keeps the widest pen of the two.
    const seen = new Map();
    const shapes = [];
    const base = drawing.getCTM();
    for (const node of drawing.querySelectorAll(source ? ".about-journey__ln" : "g path")) {
      const d = node.getAttribute("d");
      if (!d) continue;
      const look = getComputedStyle(node);
      // Chrome reports a calc() pen as "calc(1.29px)": read the number inside.
      const stroke = look.stroke === "none" ? 0 : Number(/[\d.]+/.exec(look.strokeWidth)?.[0]) || 0;
      const known = seen.get(d);
      if (known) {
        known.pen = Math.max(known.pen, stroke);
        continue;
      }
      // A moving group (the 2006 stamp rests lifted) draws its paths away from their d: follow its offset.
      const nodeCtm = node.getCTM();
      const offset = base && nodeCtm ? base.inverse().multiply(nodeCtm) : new DOMMatrix();
      const path = new Path2D();
      path.addPath(new Path2D(d), offset);
      // Place along the light, top left to bottom right: both phases sweep the same way.
      const own = node.getBBox();
      const corner = new DOMPoint(own.x, own.y).matrixTransform(offset);
      const box = { x: corner.x, y: corner.y, width: own.width, height: own.height };
      const at = Math.max(0, Math.min(1, (box.x + box.width / 2 - x + box.y + box.height / 2 - y) / (width + height)));
      const shape = { path, length: node.getTotalLength(), at, box, closed: /[zZ]/.test(d), pen: stroke, ink: look.stroke };
      seen.set(d, shape);
      shapes.push(shape);
    }
    const all = { pen, seamInk, shapes };
    shapesRead.set(thumb, all);
    return all;
  };

  // Draw the layers two screens ahead of the section and again when a box changes size (rotation, resize). Keep the SVG as a fallback
  // and as the geometry source for the moving mask.
  const prepareJourneyPrints = (journey, state) => {
    // The on-screen scale each thumb's layers were drawn at: a resize that keeps it (within 1%) keeps the layers.
    const drawnAt = new WeakMap();
    const scaleOf = (thumb) => {
      const svg = thumb.querySelector(":scope > svg");
      const rect = svg?.getBoundingClientRect();
      return svg && rect ? Math.min(rect.width / svg.viewBox.baseVal.width, rect.height / svg.viewBox.baseVal.height) : 0;
    };
    const refresh = async (thumb) => {
      drawnAt.set(thumb, scaleOf(thumb));
      const plate = await plateJourneyArt(thumb).catch(() => null);
      if (!plate || state.abort.signal.aborted) return;
      // At rest the thumb shows the full print layer itself: painting the vector image costs far more on a phone.
      plate.full.className = "about-journey__plate";
      thumb.querySelector(":scope > .about-journey__plate")?.remove();
      thumb.prepend(plate.full);
      journeyPlates.set(thumb, plate);
    };
    let timer = 0;
    const resized = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(async () => {
        for (const thumb of journey.querySelectorAll(".about-journey__thumb")) {
          const was = drawnAt.get(thumb);
          const now = scaleOf(thumb);
          if (was === undefined || !(now > 0) || Math.abs(now / was - 1) < 0.01) continue;
          await refresh(thumb);
        }
      }, 200);
    });
    // The section, not each thumb: from 981px the thumbs sit outside their clipped items and never report an intersection.
    // One drawing at a time, each when the main thread is idle, so scrolling keeps its frames.
    const idle = () => new Promise((done) => journeyWindow.TruongThinhEnv.tick.idle(() => done(undefined), 1500, 50));
    // In page order, but a milestone about to print jumps the queue: a print that starts before its layers are drawn
    // runs on the single-layer fallback mask for its whole pass (2020: the parts' holes then showed only with the dots).
    const queue = [...journey.querySelectorAll(".about-journey__thumb")];
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      const unread = [...queue];
      while (queue.length) {
        await idle();
        await letGo();
        if (state.abort.signal.aborted) return;
        const thumb = /** @type {Element} */ (queue.shift());
        await refresh(thumb);
        resized.observe(thumb);
        // After the drawing the page comes in on, every one's lines: a swipe that comes before the layers draws from them.
        for (const next of unread.splice(0)) {
          await idle();
          await letGo();
          if (state.abort.signal.aborted) return;
          journeyShapes(next);
        }
      }
      running = false;
    };
    const plates = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      plates.disconnect();
      run();
    }, { rootMargin: "200% 0px" });
    plates.observe(journey);
    state.observers.push(plates, resized);
    // Where a scrollbar drag can bring the reader here in one move, start once the page has settled: the nine take seconds.
    const early = journeyWindow.TruongThinhEnv.desktop.matches ? window.setTimeout(run, 500) : 0;
    state.abort.signal.addEventListener("abort", () => {
      clearTimeout(timer);
      clearTimeout(early);
    });
    return {
      /** @param {Element | undefined} thumb */
      want: (thumb) => {
        const at = thumb ? queue.indexOf(thumb) : -1;
        if (at > 0) queue.unshift(...queue.splice(at, 1));
      },
    };
  };

  // Keep the mask between forward steps. Rebuild only the visible prefix when rewinding.
  // A draft (a drag there before the layers are drawn) strokes the lines itself, the vector out of the way: showing that costs
  // one frame of 80 to 240ms.
  const printJourneyArt = (thumb, box, draft) => {
    const svg = thumb.querySelector("svg");
    const source = svg.querySelector("use")?.href.baseVal;
    const drawing = source ? document.getElementById(source.slice(1)) : svg;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx || !drawing) return;
    const { x, y, width, height } = svg.viewBox.baseVal;
    const { pen, shapes, seamInk } = journeyShapes(thumb);
    // Only the temporary mask is resolution-limited. The ink stays at full resolution.
    const density = Math.min(devicePixelRatio, 2, 768 / Math.max(box.width, box.height));
    canvas.width = Math.round(box.width * density);
    canvas.height = Math.round(box.height * density);
    const scale = Math.min(canvas.width / width, canvas.height / height);
    const view = new DOMMatrix().translate((canvas.width - width * scale) / 2, (canvas.height - height * scale) / 2)
      .scale(scale, scale).translate(-x, -y);
    ctx.lineJoin = ctx.lineCap = "round";
    // Lines draw first, then the halftone fills in, the two phases overlapping (owner 2026-12-14). Progress runs linearly
    // in time; each line and each block eases in its own window, staggered along the light from top left, so no phase
    // pops. LINES ends after HALFTONE starts.
    const LINES = [0, 0.62];
    const HALFTONE = [0.5, 0.94];
    const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
    const windowed = (local, at, span) => ease((local - at * (1 - span)) / span);
    // Each block prints in through an ordered screen (owner 2026-12-14 picked it from four options): level n of 16 opens
    // n cells of a 4x4 Bayer matrix.
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    const screens = Array.from({ length: 17 }, (_, level) => {
      const tile = document.createElement("canvas");
      tile.width = tile.height = 4;
      const t = tile.getContext("2d");
      if (t) BAYER.forEach((rank, i) => { if (rank < level) t.fillRect(i % 4, Math.floor(i / 4), 1, 1); });
      return ctx.createPattern(tile, "repeat");
    });
    // Paints a block's print share t (0 to 1) onto c through the screen; with destination-out it erases the mask, with
    // source-over it marks where the print shows through.
    const erase = (shape, t, c = ctx, m = view, s = scale) => {
      const pattern = screens[Math.round(t * 16)];
      pattern?.setTransform(new DOMMatrix().scale(Math.max(1, 1.9 * pen * s)));
      c.save();
      c.resetTransform();
      c.fillStyle = pattern ?? "#000";
      c.setTransform(m);
      c.fill(shape.path, "evenodd");
      c.restore();
    };
    // Two layers when both plates are decoded (owner 2026-12-14): the lines plate shows through the strokes as they
    // draw, so no dot can appear beside a line and the plate's own paper fills hide what lies behind; the full print then
    // shows through the halftone fills. The canvas paints both over paper and leaves when the print is complete.
    const { full: plate, lines } = journeyPlates.get(thumb) ?? {};
    if (plate && lines) {
      const sharp = Math.min(devicePixelRatio, 2);
      canvas.width = Math.round(box.width * sharp);
      canvas.height = Math.round(box.height * sharp);
      const fit = Math.min(canvas.width / width, canvas.height / height);
      const frame = new DOMMatrix().translate((canvas.width - width * fit) / 2, (canvas.height - height * fit) / 2)
        .scale(fit, fit).translate(-x, -y);
      const layer = () => {
        const c = document.createElement("canvas");
        c.width = canvas.width;
        c.height = canvas.height;
        return /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
      };
      const ink = layer();
      const tone = layer();
      // The dashed seam of milestone 9 stays off the lines layer and draws last of all the lines, dash by dash from its top
      // (owner 2026-12-14), so no line shows a piece of it early.
      const seam = drawing.querySelector(".about-journey__ln--fk.about-journey__ln--w0");
      const dashes = (seam?.getAttribute("d")?.match(/M[^M]+/g) ?? []).map((part) => new Path2D(part));
      ink.lineJoin = ink.lineCap = "round";
      // The 2020 sheet is drawn 2.52x larger than the 1000-unit drawings.
      ink.lineWidth = 6 * pen * (source ? 1 : 2.52);
      thumb.append(canvas);
      const seek = (progress) => {
        const drawn = (progress - LINES[0]) / (LINES[1] - LINES[0]);
        for (const c of [ink, tone]) {
          c.resetTransform();
          c.globalCompositeOperation = "source-over";
          c.clearRect(0, 0, canvas.width, canvas.height);
          c.setTransform(frame);
        }
        if (drawn >= 1) {
          ink.drawImage(lines, x, y, width, height);
        } else {
          for (const shape of shapes) {
            const t = windowed(drawn, shape.at, 0.55);
            if (t <= 0 || !shape.pen) continue;
            ink.setLineDash([shape.length * t, shape.length]);
            ink.stroke(shape.path);
          }
          ink.setLineDash([]);
          ink.globalCompositeOperation = "source-in";
          ink.drawImage(lines, x, y, width, height);
        }
        const shown = Math.round(dashes.length * windowed(drawn, 1, 0.2));
        ink.globalCompositeOperation = "source-over";
        ink.fillStyle = seamInk;
        for (const dash of dashes.slice(0, shown)) ink.fill(dash);
        const filled = (progress - HALFTONE[0]) / (HALFTONE[1] - HALFTONE[0]);
        if (filled > 0) {
          for (const shape of shapes) {
            if (!shape.closed) continue;
            const t = windowed(filled, shape.at, 0.5);
            if (t > 0) erase(shape, t, tone, frame, fit);
          }
          tone.globalCompositeOperation = "source-in";
          tone.drawImage(plate, x, y, width, height);
        }
        ctx.resetTransform();
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(ink.canvas, 0, 0);
        ctx.drawImage(tone.canvas, 0, 0);
      };
      return { seek, layered: true, remove: () => canvas.remove() };
    }
    // The line layer once drawing ends, so the halftone phase does not redraw every line.
    let drawnLayer = null;
    thumb.append(canvas);
    // Each frame repaints from paper: lines in drawing order, each closed shape first laid in white (a temporary fill, owner
    // 2026-12-14) so a front shape hides the lines behind it while it draws; the halftone then erases those fills.
    const seek = (progress) => {
      ctx.resetTransform();
      ctx.globalCompositeOperation = "source-over";
      if (progress >= LINES[1] && drawnLayer) {
        ctx.drawImage(drawnLayer, 0, 0);
      } else {
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(view);
        const drawn = (progress - LINES[0]) / (LINES[1] - LINES[0]);
        for (const shape of shapes) {
          const t = windowed(drawn, shape.at, 0.55);
          if (t <= 0) continue;
          if (shape.closed) {
            ctx.globalCompositeOperation = "source-over";
            ctx.fill(shape.path, "evenodd");
          }
          if (!shape.pen) continue;
          if (draft) ctx.strokeStyle = shape.ink;
          else ctx.globalCompositeOperation = "destination-out";
          ctx.lineWidth = shape.pen + (draft ? 0 : 0.6 * pen);
          ctx.setLineDash([shape.length * t, shape.length]);
          ctx.stroke(shape.path);
        }
        ctx.setLineDash([]);
        if (progress >= LINES[1]) {
          drawnLayer = document.createElement("canvas");
          drawnLayer.width = canvas.width;
          drawnLayer.height = canvas.height;
          drawnLayer.getContext("2d")?.drawImage(canvas, 0, 0);
        }
      }
      if (draft) return;
      ctx.setTransform(view);
      ctx.globalCompositeOperation = "destination-out";
      const filled = (progress - HALFTONE[0]) / (HALFTONE[1] - HALFTONE[0]);
      if (filled > 0) for (const shape of shapes) {
        if (!shape.closed) continue;
        const t = windowed(filled, shape.at, 0.5);
        if (t > 0) erase(shape, t);
      }
      canvas.style.opacity = String(Math.min(1, (1 - progress) / (1 - HALFTONE[1])));
    };
    return { seek, layered: false, draft, remove: () => canvas.remove() };
  };

  const journeyWindow = /** @type {typeof window & {
   *   TruongThinhEnv: { reducedMotion: MediaQueryList, desktop: MediaQueryList, scrollBehavior(): ScrollBehavior, locale(): string,
   *     tick: { idle(run: () => void, timeout?: number, fallback?: number | null): () => void } },
   *   TruongThinhTokens: { DUR: Record<string, number>, CURVE: Record<string, number[]> },
   *   TruongThinhMotion?: { glideTo(y: number, duration: number, easing?: number[]): void, getLogicalScroll(): number,
   *     setLogicalScroll(y: number): boolean, headerBottom(): number }
   * }} */ (window);

  // About R9 journey. The list pins when every milestone fits the stage (always on phones with room for one) and the section
  // grows to a scroll track, one screen per milestone, half a screen on phones and tablets. One wheel or Page Up / Page Down
  // gesture plays one milestone in time, however long it runs (owner 2026-12-13); a year mark plays straight to its own. Dragging
  // the scrollbar, or the line of marks on a phone, scrubs it like a video (owner 2026-12-22), and so does a finger, which also
  // coasts and then rests on the nearest milestone (owner 2026-12-27). A phone too short to pin gets a swipe strip with the marks
  // above it. Otherwise each milestone rises and prints in from its position.
  const mountAboutJourney = (container, state) => {
    const journey = container.querySelector(".about-journey");
    if (!journey) return;
    const layers = "IntersectionObserver" in window ? prepareJourneyPrints(journey, state) : null;
    const desktop = journeyWindow.TruongThinhEnv.desktop;
    const landscape = window.matchMedia("(orientation: landscape)");
    const reduced = journeyWindow.TruongThinhEnv.reducedMotion;
    // Its main pointer is a finger: phones and tablets.
    const finger = journeyWindow.TruongThinhEnv.phone;
    const thumbs = [...journey.querySelectorAll(".about-journey__thumb")];
    const copies = [...journey.querySelectorAll(".about-journey__copy")];
    const items = [...journey.querySelectorAll(".about-journey__item")];
    const years = items.map((item) => item.querySelector(".about-journey__year"));
    const nodes = [...journey.querySelectorAll(".about-journey__node")];
    const rail = journey.querySelector(".about-journey__rail");
    const fill = rail.querySelector(".about-journey__rail-fill");
    const list = journey.querySelector(".about-journey__list");
    // Without smooth scroll (phones, tablets) the browser's own number: a tablet's logical one runs an event behind going back.
    const smooth = () => document.documentElement.classList.contains("has-scroll-smooth");
    const pageY = () => (smooth() ? journeyWindow.TruongThinhMotion?.getLogicalScroll?.() : undefined) ?? window.scrollY;
    const clamp = (n) => Math.max(0, Math.min(1, n));
    // Pinned track, in steps from a settled milestone: hold, the old one leaves, a short gap, the next one comes in. The two
    // parts never overlap, so no position holds two texts or two drawings.
    // STEP: screens of scroll per milestone; measure() halves it for a finger (owner 2026-12-27). The first milestone settles
    // IN_VIEW of a screen after the stage pins, the stage leaves TAIL of a screen after the last one settles.
    let STEP = 1;
    const SETTLE = 0.65;
    const IN_VIEW = 0.15;
    const TAIL = 0.35;
    const lead = () => SETTLE * STEP - IN_VIEW;
    const track = () => (items.length - 1) * STEP + IN_VIEW + TAIL + 1;
    // Px per screen of the track: under a finger 100svh, which stays as the browser's bars slide away and back.
    const screenHeight = () => (finger.matches && journeyWindow.TruongThinhMotion?.getViewportMetrics().layoutHeight) || window.innerHeight;
    let unit = 0;
    // The change sits late, next to the mark ahead: the new milestone is whole as the bar touches its mark, and going back the
    // old one returns soon after the bar leaves it, so the lit mark and the milestone shown part for a third of a step at most.
    const HOLD = 0.1;
    // Nearer than this to a settled point the page is at rest on it.
    const REST = 0.02;
    const OUT = 0.4;
    const OUT_END = 0.62;
    const SWAP = 0.635;
    const IN = 0.65;
    const TEXT_IN = 0.2;
    const DONE = 0.93;
    // A gesture plays the same change in time: [ms, step position]. The bar reaches the mark as the milestones swap
    // (owner 2026-12-22: the bar ran behind the milestone), the year has rolled by ROLL and the drawing takes the longest.
    const PLAY = [[0, OUT], [270, OUT_END], [300, SWAP], [310, IN], [860, IN + TEXT_IN], [1800, DONE]];
    const SWAP_MS = 300;
    const ROLL = 650;
    // The next gesture counts once the new milestone has begun to come in.
    const PLAY_MIN = 330;
    const { DUR, CURVE } = journeyWindow.TruongThinhTokens;
    // The shown milestone prints in after the old one has faded (--dur-base). Time runs linearly: printJourneyArt eases each
    // line and block in its own window, so the drawing and the halftone stay smooth from start to end (owner 2026-12-14).
    const PRINT = { duration: 2.2, ease: "none" };
    let pinned = false;
    let start = 0;
    let marks = [];
    let prints = [];
    let target = -2;
    let railStart = 0;
    let railEnd = 0;
    let length = 0;
    let shown = -2;
    let onScreen = false;
    let within = false;
    let touch = 0;
    let carousel = false;
    let lastStop = -1;
    let wasLandscape = landscape.matches;
    let announce = 0;
    // Swipe strip semantics (modern-web-guidance carousel): a focusable track, numbered slides, and a polite status that
    // names the milestone once the swipe settles. Words follow the page language.
    const english = () => journeyWindow.TruongThinhEnv.locale() === "en";
    const status = document.createElement("p");
    status.className = "sr-only";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    // After a tap or a rotation, a card whose top hides under the header and year strip is scrolled into view below them.
    const revealCard = () => {
      const below = index.getBoundingClientRect().bottom;
      const top = list.getBoundingClientRect().top;
      if (top < below || top > window.innerHeight * 0.5) window.scrollBy({ top: top - below - 8, behavior: journeyWindow.TruongThinhEnv.scrollBehavior() });
    };
    const setStrip = (on) => {
      if (on) {
        list.tabIndex = 0;
        list.setAttribute("role", "group");
        list.setAttribute("aria-label", journey.getAttribute("aria-label") ?? "");
        items.forEach((item, i) => {
          item.setAttribute("role", "group");
          item.setAttribute("aria-roledescription", english() ? "milestone" : "mốc");
          item.setAttribute("aria-label", `${i + 1} / ${items.length}`);
        });
      } else {
        for (const name of ["tabindex", "role", "aria-label"]) list.removeAttribute(name);
        items.forEach((item) => ["role", "aria-roledescription", "aria-label"].forEach((name) => item.removeAttribute(name)));
      }
    };
    // One milestone at a time (pinned or strip): the others are inert, so neither focus nor a pointer lands on a hidden
    // one; the shown text box is a named, focusable region so a keyboard can scroll it. The status names it after a step.
    years.forEach((year, i) => { year.id ||= `about-journey-year-${i + 1}`; });
    const setShown = (next) => {
      const steps = pinned || carousel;
      items.forEach((item, i) => {
        const on = !steps || i === next || next < 0;
        item.inert = !on;
        const copy = copies[i];
        if (steps && i === next) {
          copy.tabIndex = 0;
          copy.setAttribute("role", "region");
          copy.setAttribute("aria-labelledby", years[i].id);
        } else {
          copy.removeAttribute("tabindex");
          copy.removeAttribute("role");
          copy.removeAttribute("aria-labelledby");
        }
      });
      if (steps && status.previousElementSibling !== list) list.after(status);
      if (!steps) status.remove();
    };
    // Year marks: the current one and those passed (shared by the pinned rail and the phone strip).
    const markStops = (current) => {
      if (current === lastStop) return;
      stops.forEach((stop, i) => {
        // aria-current needs a token: an empty value reads as false.
        if (i === current) stop.setAttribute("aria-current", "step");
        else stop.removeAttribute("aria-current");
        stop.classList.toggle("is-on", i < current);
      });
      const first = lastStop < 0;
      lastStop = current;
      clearTimeout(announce);
      if (!first) announce = window.setTimeout(() => { status.textContent = stops[current].textContent.trim(); }, 300);
      if (!carousel) return;
      // The entry, not the button: the button's offsetParent is its positioned entry, so its offsetLeft is 0.
      const entry = stops[current].parentElement;
      index.scrollTo({ left: entry.offsetLeft - (index.clientWidth - entry.offsetWidth) / 2, behavior: journeyWindow.TruongThinhEnv.scrollBehavior() });
    };
    let tween;
    let rawTimer = 0;
    const paint = (i, progress) => {
      const print = prints[i];
      const layered = journeyPlates.has(thumbs[i]);
      // Without its layers a drawing shows the vector (is-raw), except where a held scrollbar or, on a desktop, a step brought it:
      // its lines, then at rest, once its layers are drawn, the halftone.
      print.raw ||= !pinned || (onScreen && !print.draft && !thumbHeld() && !(jump && desktop.matches));
      const draft = onScreen && !layered && !print.raw;
      clearTimeout(rawTimer);
      const finish = (tries) => window.setTimeout(() => {
        if (tries && !journeyPlates.has(thumbs[i])) {
          rawTimer = finish(tries - 1);
          return;
        }
        print.raw = true;
        const gsap = /** @type {any} */ (window).gsap;
        if (progress < 1 || !gsap) paint(i, progress);
        // From where the lines are whole (LINES in printJourneyArt).
        else tween = gsap.fromTo(print, { fill: 0.62 }, { fill: 1, duration: 0.6, ease: "none", onUpdate: () => paint(i, print.fill) });
      }, 250);
      if (draft) rawTimer = finish(12);
      thumbs[i].classList.toggle("is-raw", !layered && print.raw);
      if (progress === print.progress && draft === print.draft && layered === print.layered) return;
      Object.assign(print, { progress, draft, layered });
      thumbs[i].classList.toggle("is-queued", progress === 0);
      // A milestone about to print, then the one after it, get their layers first.
      if (progress === 0) {
        layers?.want(thumbs[i + 1]);
        layers?.want(thumbs[i]);
      }
      // A print begun on the fallback mask moves to its own layers as soon as they are drawn.
      if (progress === 0 || (progress === 1 && !draft) || (print.mask && (print.mask.layered !== layered || !!print.mask.draft !== draft))) {
        print.mask?.remove();
        print.mask = null;
      }
      if (progress > 0 && (progress < 1 || draft)) {
        print.mask ??= printJourneyArt(thumbs[i], print.box, draft);
        print.mask?.seek(progress);
      }
    };
    const show = (i, text, progress) => {
      const print = prints[i];
      if (text !== print.text) {
        print.text = text;
        const delay = `${-700 * text}ms`;
        years[i].style.setProperty("--rise-offset", delay);
        copies[i].style.setProperty("--rise-offset", delay);
      }
      paint(i, progress);
    };
    // Rolling year (owner 2026-12-14): between two milestones the new year rolls from the old one like an odometer, sought by
    // the scroll. Each digit column passes the digits between the two, the rightmost first; a label with words ("Những năm
    // 2000", "Hôm nay") swaps whole in its slot. The years keep their text (so the accessible names are right); the roll plays
    // on a layer laid over them, not inside the heading, where new boxes make the browser lay out every drawing again on each
    // frame. The layer sits in the pinned stage, so a reader who scrolls on before the roll ends takes the title along.
    /** @type {{ key: string, pair: HTMLElement[], layer: HTMLElement, runs: Animation[], end: number } | null} */
    let rolling = null;
    let resetTimer = 0;
    const settleRoll = () => {
      rolling?.runs.forEach((run) => run.cancel());
      rolling?.layer.remove();
      rolling?.pair.forEach((year) => year.classList.remove("is-rolling"));
      rolling = null;
    };
    const rollYear = (a0, b0) => {
      const [from, to] = [years[a0], years[b0]].map((year) => year.textContent.trim());
      const dir = b0 > a0 ? 1 : -1;
      const year = years[a0];
      const span = year.firstElementChild;
      const box = span.getBoundingClientRect();
      const style = getComputedStyle(span);
      const node = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {}, text == null ? {} : { textContent: text });
      const runs = [];
      const timing = (delay, duration = 450) => ({ duration, delay, easing: "cubic-bezier(0.3, 0.1, 0.2, 1)", fill: "both" });
      const swap = (a, b) => {
        if (a === b) return document.createTextNode(b);
        // Each word sits in a cell of its own height: "Những năm 2000" can take two lines where a year takes one, and each
        // slides only through its own box.
        const slot = node("span", "about-journey__odo-swap");
        const old = slot.appendChild(node("span")).appendChild(node("span", "", a));
        const neu = slot.appendChild(node("span")).appendChild(node("span", "", b));
        runs.push(old.animate([{ transform: "none", opacity: 1 }, { transform: `translateY(${-100 * dir}%)`, opacity: 0 }], timing(120)));
        runs.push(neu.animate([{ transform: `translateY(${100 * dir}%)`, opacity: 0 }, { transform: "none", opacity: 1 }], timing(120)));
        return slot;
      };
      // Year to year rolls digit by digit; a label with words at either end ("Những năm 2000", "Hôm nay") swaps whole
      // (owner 2026-12-19).
      const split = (text) => text.match(/^()(\d{4})$/);
      const a = split(from);
      const b = split(to);
      const visual = node("span", "about-journey__odo");
      visual.setAttribute("aria-hidden", "true");
      if (!a || !b) visual.append(swap(from, to));
      else {
        visual.append(swap(a[1], b[1]));
        [...b[2]].forEach((digit, k) => {
          const passed = [Number(a[2][k])];
          while (passed.at(-1) !== Number(digit)) passed.push((passed.at(-1) + (dir > 0 ? 1 : 9)) % 10);
          const column = visual.appendChild(node("span", "about-journey__odo-col"));
          const strip = column.appendChild(node("span"));
          (dir > 0 ? passed : passed.toReversed()).forEach((value) => strip.append(node("span", "", String(value))));
          const n = passed.length - 1;
          if (!n) return;
          const end = `translateY(${(-100 * n) / (n + 1)}%)`;
          runs.push(strip.animate(dir > 0 ? [{ transform: "none" }, { transform: end }] : [{ transform: end }, { transform: "none" }],
            timing(120 + (3 - k) * 60, 500 + n * 70)));
        });
      }
      const layer = node("span", "about-journey__odo-layer");
      // Longhands, not the font shorthand: with tabular digits the shorthand reads back empty and the layer fell back to 16px.
      const stage = list.getBoundingClientRect();
      Object.assign(layer.style, { left: `${box.left - stage.left}px`, top: `${box.top - stage.top}px`, fontFamily: style.fontFamily, fontSize: style.fontSize,
        fontWeight: style.fontWeight, fontStyle: style.fontStyle, lineHeight: style.lineHeight, fontVariantNumeric: style.fontVariantNumeric,
        letterSpacing: style.letterSpacing, color: style.color });
      layer.append(visual);
      list.append(layer);
      const pair = [years[a0], years[b0]];
      pair.forEach((one) => one.classList.add("is-rolling"));
      runs.forEach((run) => run.pause());
      rolling = { key: `${a0}-${b0}`, pair, layer, runs, end: Math.max(1, ...runs.map((run) => Number(run.effect?.getComputedTiming().endTime))) };
    };
    // The text and print share last shown: a gesture during a change leaves from there, not from a whole milestone.
    let last = { text: 1, draw: 1 };
    // The pinned stage between milestones a and b at u (0: a settled, 1: b settled). A pure function of the place, so a drag
    // back and Back / Forward land on the same frame. Texts move toward the past, the drawings the other way (owner 2026-12-22).
    const scrub = (a, b, u, draws, base = { text: 1, draw: 1 }, turn = clamp((u - OUT) / (DONE - OUT))) => {
      const late = u > SWAP;
      const k = late ? b : a;
      const dir = b >= a ? 1 : -1;
      const out = clamp((u - OUT) / (OUT_END - OUT)) ** 2;
      const text = late ? 1 - (1 - clamp((u - IN) / TEXT_IN)) ** 3 : 1;
      if (k !== shown) {
        shown = k;
        items.forEach((item, i) => item.classList.toggle("is-shown", i === k));
        setShown(k);
        // Out of sight the others rest printed: a print left half way would keep its canvases.
        prints.forEach((print, i) => {
          if (i === k) return;
          print.mask?.remove();
          Object.assign(print, { mask: null, progress: undefined, raw: false });
          thumbs[i].classList.remove("is-queued", "is-raw");
        });
        layers?.want(thumbs[k - 1]);
        layers?.want(thumbs[k + 1]);
        layers?.want(thumbs[k]);
      }
      tween?.kill();
      last = { text: late ? text : base.text * (1 - out), draw: late && draws ? clamp((u - IN) / (DONE - IN)) : base.draw };
      copies[k].style.opacity = String(last.text);
      copies[k].style.translate = `${dir * (late ? 50 * (1 - text) : -30 * out)}px 0`;
      thumbs[k].style.opacity = String(late ? 1 : 1 - out);
      thumbs[k].style.transform = `translateX(${dir * (late ? -50 * (1 - text) : 30 * out)}px)`;
      paint(k, last.draw);
      if (a !== b && turn > 0 && turn < 1) {
        if (rolling?.key !== `${a}-${b}`) {
          settleRoll();
          rollYear(a, b);
        }
        rolling?.runs.forEach((run) => { run.currentTime = turn * rolling.end; });
      } else settleRoll();
    };
    const unscrub = () => {
      settleRoll();
      copies.forEach((copy) => { copy.style.opacity = copy.style.translate = ""; });
      thumbs.forEach((thumb) => { thumb.style.opacity = thumb.style.transform = ""; });
    };
    // The phone strip: the card swiped in raises its text and prints its drawing in time.
    const showPinned = (next, still, draws) => {
      if (next === shown) return;
      const from = shown;
      const dir = from < 0 ? 1 : next < 0 ? (from >= items.length / 2 ? 1 : -1) : Math.sign(next - from);
      list.style.setProperty("--dir", String(dir));
      journey.classList.toggle("is-stepped", from >= 0 && next >= 0);
      shown = next;
      tween?.kill();
      items.forEach((item, i) => item.classList.toggle("is-shown", i === next));
      setShown(next);
      // The leaving drawing keeps its print while it fades and moves back (380ms); the others reset at once, so coming back
      // replays them.
      clearTimeout(resetTimer);
      prints.forEach((_, i) => { if (i !== next && i !== from) paint(i, still ? 1 : 0); });
      if (from >= 0 && from !== next) resetTimer = window.setTimeout(() => { if (shown !== from) paint(from, still ? 1 : 0); }, still ? 0 : 400);
      if (next < 0) return;
      const gsap = /** @type {any} */ (window).gsap;
      // The milestone the page comes in on shows printed; only a step prints the new drawing (owner 2026-12-20).
      if (!draws || !gsap || from < 0) {
        paint(next, 1);
        return;
      }
      paint(next, 0);
      const state = { p: 0 };
      // A step prints at once, so the new drawing starts while the old one fades.
      tween = gsap.to(state, { p: 1, ...PRINT, onUpdate: () => paint(next, state.p), onComplete: () => paint(next, 1) });
    };
    const setCurrent = (next) => {
      if (next === target) return;
      target = next;
      items.forEach((item, index) => item.classList.toggle("is-current", index === Math.max(target, 0)));
      nodes.forEach((node, index) => node.classList.toggle("is-on", index <= target));
    };
    // A sticky stage moves back against every scroll, and where a CSS pixel is not a whole number of screen pixels the two round
    // apart: under a finger the text and drawing shook by a pixel (owner 2026-12-27). While the page moves inside the track the stage
    // is fixed instead. It turns sticky again before the track's ends, so it leaves with the page, and under a transformed parent
    // (the open menu shrinks the page), which would carry it off.
    let lastY = 0;
    let lastMove = 0;
    const fix = (on) => {
      if (on === list.classList.contains("is-fixed")) return;
      const { left, width } = list.getBoundingClientRect();
      const margin = parseFloat(getComputedStyle(list).marginLeft);
      list.style.width = on ? `${width}px` : "";
      list.style.left = on ? `${left - margin}px` : "";
      list.classList.toggle("is-fixed", on);
    };
    const update = () => {
      if (!prints.length) return;
      const box = journey.getBoundingClientRect();
      onScreen = box.bottom > 0 && box.top < window.innerHeight;
      const y = pageY();
      const height = window.innerHeight;
      const still = reduced.matches || document.body.classList.contains("motion-paused");
      const draws = !still && !!window.Path2D;
      if (pinned) {
        const at = (y - start) / (unit * STEP) - SETTLE;
        const end = prints.length - 1;
        within = at > 0 && at < end;
        const by = y - lastY;
        const now = performance.now();
        if (!within || !finger.matches || smooth() || journey.closest('[style*="transform"]')) fix(false);
        else if (by && now - lastMove > 48) {
          // How long to the end ahead at this speed, read over a few frames: 250ms also cover a stalled main thread, and going back to
          // fixed takes more, so an uneven speed does not flip the stage.
          const left = (by > 0 ? box.bottom - height : -box.top) * (now - lastMove) / Math.abs(by);
          if (left <= 250) fix(false);
          else if (left > 400) fix(true);
          [lastY, lastMove] = [y, now];
        }
        // Before the first and after the last settled point the end milestone holds, whole.
        const place = Math.max(0, Math.min(end, at));
        const i = Math.min(end - 1, Math.floor(place));
        const u = still ? Math.round(place - i) : place - i;
        // The thumb was grabbed during a change: it plays on until the drag leaves its milestone, then the drag decides.
        if (jump && (!jump.adrift || thumbHeld()) && !byHand() && Math.abs(at - jump.to) > HOLD) dropJump();
        // A gesture's own scroll (a fling into the timeline) does not scrub: the shown milestone holds until it rests.
        held = !jump && byHand() && shown >= 0;
        if (jump) scrub(jump.from, jump.to, jump.u, draws, jump.base, jump.turn);
        else if (held) scrub(shown, shown, 0, draws);
        else scrub(i, i + 1, u, draws);
        journey.classList.toggle("is-still", still);
        // The bar, the marks and the milestone share one place. The bar lights a mark as its tip touches it: going back it
        // leaves the marks it uncovers, except in a play, which lights each as it comes to it.
        const tip = jump ? jump.tip : held ? shown : place;
        fill.style.transform = `scaleY(${tip / end})`;
        if (landscape.matches && !desktop.matches) {
          stops.forEach((stop, n) => {
            const part = String(clamp(tip - n));
            const slot = stop.parentElement;
            if (slot.style.getPropertyValue("--fill") !== part) slot.style.setProperty("--fill", part);
          });
        }
        const lit = jump && jump.to < jump.from ? Math.ceil(tip - touch) : Math.floor(tip + touch);
        setCurrent(lit);
        markStops(lit);
        return;
      }
      // Phones: the milestones sit side by side in a swipe strip and play like a pinned step (owner 2026-12-13: keep the swipe,
      // add the desktop motion): the card swiped in raises its title and text and prints its drawing on the site's beats,
      // once the strip is on screen.
      if (carousel) {
        const current = Math.min(prints.length - 1, Math.max(0, Math.round(list.scrollLeft / Math.max(1, list.clientWidth))));
        showPinned(list.getBoundingClientRect().top > height ? -1 : current, still, draws);
        journey.classList.toggle("is-still", still);
        // The strip is as tall as the card in view, so a short card leaves no gap below it.
        const tall = `${items[current].offsetHeight}px`;
        if (list.style.height !== tall) list.style.height = tall;
        setCurrent(current);
        markStops(current);
        return;
      }
      const line = y + height * 0.55;
      prints.forEach((print, i) => show(i,
        still ? 1 : clamp((y + height * 0.91 - marks[i]) / (height * 0.42)),
        draws ? clamp((y + height * 0.96 - print.top) / (height * 0.64)) : 1));
      if (!desktop.matches) return;
      fill.style.transform = `scaleY(${clamp((Math.min(line, railEnd) - railStart) / length)})`;
      setCurrent(marks.filter((mark) => mark < line).length - 1);
    };
    // Pin only when every milestone's text fits the stage; the drawings are capped to it in CSS.
    // Year to end of text of the tallest milestone (offsets ignore the rise transform).
    const tallestText = () => Math.max(...items.map((_, i) => copies[i].offsetTop + copies[i].offsetHeight - years[i].offsetTop));
    // Every title starts at one spot, set so the tallest text block is centred in the given height (owner 2026-12-13: keep
    // the text block as near the vertical centre as possible, at the same place for every milestone).
    const centreText = (height) => {
      list.style.setProperty("--about-journey-text-top", `${Math.max(0, Math.round((height - tallestText()) / 2))}px`);
    };
    const pin = (height, phone = false) => {
      journey.classList.add("is-pinned");
      journey.style.setProperty("--about-journey-track", `${Math.round(unit * track())}px`);
      // Phones lay out their own stage; a title offset left by the strip (centred on a taller card) would push the landscape
      // milestone down onto the year marks.
      if (phone) {
        list.style.removeProperty("--about-journey-text-top");
        return true;
      }
      const stage = list.clientHeight - parseFloat(getComputedStyle(list).paddingTop) - parseFloat(getComputedStyle(list).paddingBottom);
      if (stage > 0 && tallestText() <= stage) {
        centreText(stage);
        return true;
      }
      journey.classList.remove("is-pinned");
      journey.style.removeProperty("--about-journey-track");
      return false;
    };
    // Where a year's ink starts below its milestone's top edge: the padding, the half-leading and the font's space above
    // the digits (a dated year, not a label with marks above its letters).
    let inkPen;
    const yearInkTop = () => {
      const span = years[1].firstElementChild;
      const style = getComputedStyle(span);
      inkPen ??= document.createElement("canvas").getContext("2d");
      inkPen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const m = inkPen.measureText(span.textContent.trim());
      const leading = (parseFloat(style.lineHeight) - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
      return parseFloat(getComputedStyle(items[1]).paddingTop) + leading + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent;
    };
    let measuredWidth = 0;
    const measure = () => {
      const height = window.innerHeight;
      // A rotation can switch between the vertical and the horizontal timeline: remember where the reader was.
      // Whether it was on screen comes from the last scroll update: by now the new size has already reflowed the page.
      const before = { pinned, carousel, at: Math.max(0, target), seen: onScreen, width: measuredWidth };
      measuredWidth = window.innerWidth;
      unit = screenHeight();
      STEP = finger.matches ? 0.5 : 1;
      drag = null;
      dropCoast();
      fix(false);
      // Phones keep the header on screen: everything sticky in the timeline starts under it.
      const stripTop = !desktop.matches ? Math.ceil(journeyWindow.TruongThinhMotion?.headerBottom() ?? 0) : 0;
      // Phones also keep the floating contact buttons at the bottom: the timeline stops above them (owner 2026-12-14).
      // Their box is measured even while they slide out sideways, so the space stays the same as they come and go.
      // offsetLeft/offsetTop ignore the slide transform. Landscape (owner 2026-12-14) puts the year strip at the stage bottom beside
      // the buttons instead: the stage runs down to their bottom line and the strip keeps clear of their column.
      const across = !desktop.matches && landscape.matches;
      const buttons = /** @type {HTMLElement | null} */ (!desktop.matches ? document.querySelector(".floating-cta") : null);
      const bottom = !buttons ? 0 : Math.max(0, Math.ceil(height - buttons.offsetTop - (across ? buttons.offsetHeight : 0)));
      const cluster = buttons ? Math.max(0, Math.ceil(window.innerWidth - buttons.offsetLeft)) : 0;
      // Set only after every read above (a read after a write restyles once more), and on the list, which holds all that reads
      // them: set on the section they also restyle the drawing sources beside it, about 6,500 nodes (card #1698).
      list.style.setProperty("--about-journey-strip-top", `${stripTop}px`);
      if (!across) list.style.setProperty("--about-journey-bottom", `${bottom}px`);
      list.style.setProperty("--about-journey-cluster", `${cluster}px`);
      // Desktop pins when the text fits; portrait phones always pin (their text scrolls in its own box) for the vertical
      // timeline; landscape phones get the horizontal strip (owner 2026-12-13).
      // A phone pins only with room for drawing, year and some text (about 340px between header and buttons; a 200% zoom
      // falls back to the strip).
      // Landscape phones pin too (owner 2026-12-14: one behaviour on desktop, portrait and landscape), with a lower bar: 210px
      // down to the buttons' bottom line holds the strip and about 150px of milestone.
      journey.classList.toggle("is-across", across);
      journey.classList.toggle("is-armed", desktop.matches);
      // Phones show marks only; the year stays the button's name, read but not shown (desktop shows it beside the mark).
      index.querySelectorAll(".about-journey__stop-label").forEach((label) => label.classList.toggle("sr-only", !desktop.matches));
      // The width read at the top: reading innerWidth here, after the writes, would lay the page out once more.
      const roomy = measuredWidth >= 300 && height - stripTop - bottom >= (across ? 210 : 340);
      pinned = !reduced.matches && (desktop.matches ? pin(height) : roomy && pin(height, true));
      // Landscape (owner 2026-12-19): the strip's marks end as far above the screen bottom as the year's ink starts below the
      // header, so the two bands match; the stage ends there instead of at the buttons' bottom line.
      // Written once: measuring again finds the same value and restyles nothing (card #1698).
      if (across) list.style.setProperty("--about-journey-bottom", `${pinned ? Math.round(yearInkTop()) : bottom}px`);
      if (!pinned) {
        grab = -1;
        unscrub();
        journey.classList.remove("is-pinned");
        journey.style.removeProperty("--about-journey-track");
      }
      const wasCarousel = carousel;
      carousel = !desktop.matches && !pinned;
      journey.classList.toggle("is-carousel", carousel);
      setStrip(carousel);
      if (!pinned && !carousel) setShown(-1);
      // Re-measuring keeps the last milestone, so a swipe after a resize is still announced.
      if (carousel !== wasCarousel) lastStop = -1;
      // A rotation keeps the old scroll offset: put the card back under the strip when the timeline is on screen.
      const turned = carousel && wasCarousel && landscape.matches !== wasLandscape;
      wasLandscape = landscape.matches;
      // The pinned rail keeps the marks inside the list; the phone strip puts them above it.
      if (carousel) {
        // Moving the strip in the DOM would reset its scroll, so move it only when it is not in place.
        if (index.nextElementSibling !== list) list.before(index);
        // Landscape phones put the drawing beside the text; the card fills the screen under the sticky strip.
        if (landscape.matches) {
          // The zones win over size: on the smallest landscape screens the card shrinks rather than slide under them.
          const card = Math.max(60, height - stripTop - bottom - index.offsetHeight - parseFloat(getComputedStyle(index).marginBottom) - 8);
          list.style.setProperty("--about-journey-card-h", `${card}px`);
          centreText(card);
        }
      } else {
        // First in the list: screen readers and Tab meet the year marks before the milestones they lead to.
        if (list.firstElementChild !== index) list.prepend(index);
        list.style.removeProperty("height");
      }
      items.forEach((item) => item.classList.remove("is-shown"));
      // Laid out for the old size: the next update lays it again where the year now stands.
      settleRoll();
      tween?.kill();
      shown = -2;
      const y = pageY();
      const box = list.getBoundingClientRect();
      start = journey.getBoundingClientRect().top + y - unit * lead();
      const boxes = years.map((year) => year.getBoundingClientRect());
      // Half a mark, in steps along the line.
      const [near, far] = [stops[0], stops.at(-1)].map((stop) => stop.getBoundingClientRect());
      touch = 6 * (stops.length - 1) / Math.max(6, Math.hypot(far.left - near.left, far.top - near.top));
      marks = boxes.map((b) => b.top + y);
      const centers = boxes.map((b) => b.top + b.height / 2 - box.top);
      if (pinned) {
        const style = getComputedStyle(list);
        const tail = parseFloat(style.paddingBottom);
        // Portrait phones (owner 2026-12-14): the first mark sits as far under the header as the last one sits above the screen
        // bottom; the stage starts at the header and stops `bottom` px above the screen bottom. Measured equal, the top band
        // still read as tighter (header rule, drawing top), so the whole bar sits 8px lower, the spacing unchanged (owner
        // 2026-12-20: the gap looked uneven to the eye).
        const portrait = !desktop.matches && !landscape.matches;
        const top = portrait ? Math.max(parseFloat(style.paddingTop), bottom + tail) : parseFloat(style.paddingTop);
        railStart = top + (portrait ? 8 : 0);
        length = Math.max(1, list.clientHeight - top - tail);
      } else {
        railStart = centers[0] + box.top + y;
        railEnd = centers.at(-1) + box.top + y;
        length = Math.max(1, box.height - centers[0]);
      }
      const next = thumbs.map((thumb) => {
        const rect = thumb.getBoundingClientRect();
        return { box: rect, top: rect.top + y };
      });
      prints.forEach((print) => print.mask?.remove());
      prints = next;
      target = -2;
      // Before the rail's own values: update() reads the page first, and after a write that read restyles once more.
      update();
      list.style.setProperty("--about-journey-rail-top", `${(pinned ? railStart : centers[0]).toFixed(1)}px`);
      list.style.setProperty("--about-journey-rail-height", `${length.toFixed(1)}px`);
      list.style.setProperty("--about-journey-rail-tail", pinned ? "0px" : `${(length - centers.at(-1) + centers[0]).toFixed(1)}px`);
      if (turned && list.getBoundingClientRect().bottom > 0 && list.getBoundingClientRect().top < window.innerHeight) revealCard();
      syncCopies();
      // Switching timelines keeps the same milestone in view; so does turning the phone while both sides pin, since the
      // pinned track scales with the screen height (a width change: the browser bars only change the height).
      const turnedPinned = pinned && before.pinned && before.width > 0 && before.width !== measuredWidth;
      if (before.seen && (before.pinned !== pinned || before.carousel !== carousel || turnedPinned)) {
        if (pinned) window.scrollTo({ top: settleY(before.at), behavior: "instant" });
        else if (carousel) {
          list.scrollLeft = before.at * list.clientWidth;
          window.scrollTo({ top: index.getBoundingClientRect().top + window.scrollY - stripTop, behavior: "instant" });
          // The header and strip settle a frame later after a rotation: place the card under them again then.
          requestAnimationFrame(() => requestAnimationFrame(() => {
            const gap = list.getBoundingClientRect().top - index.getBoundingClientRect().bottom;
            window.scrollTo({ top: index.getBoundingClientRect().top + window.scrollY - stripTop, behavior: "instant" });
            if (gap < 0) revealCard();
          }));
        }
      }
    };

    const { signal } = state.abort;
    const settleY = (i) => start + (i + SETTLE) * unit * STEP;
    // A gesture or a year mark: the page goes to the milestone at once under the pinned stage while the stage plays from the one
    // shown straight to it, so the milestones between never show (owner 2026-12-19).
    /** @type {{ from: number, to: number, u: number, tip: number, turn: number, base: { text: number, draw: number },
     *   adrift: boolean } | null} */
    let jump = null;
    let jumpFrame = 0;
    let busyUntil = 0;
    // A scroll belongs to a wheel or key until HAND_MS after its last event or the last scroll that followed from it
    // (long enough for the frames of a slow phone); any other is a finger, a scrollbar drag (Locomotive marks its own thumb, a
    // native scrollbar sends no event) or the page's return to a place, and scrubs.
    const HAND_MS = 500;
    let handUntil = 0;
    let touching = false;
    // The last input was a finger; it, or the coast after it, is scrolling the page.
    let fingered = false;
    let swiping = false;
    let held = false;
    const byHand = () => !thumbHeld() && performance.now() < handUntil;
    const dropJump = () => {
      cancelAnimationFrame(jumpFrame);
      jump = null;
    };
    const scrollPage = (top) => {
      if (!journeyWindow.TruongThinhMotion?.setLogicalScroll?.(top)) window.scrollTo({ top, behavior: "instant" });
    };
    const go = (to) => {
      const base = last;
      const from = shown;
      const still = reduced.matches || document.body.classList.contains("motion-paused");
      dropJump();
      dropCoast();
      swiping = false;
      const top = settleY(to);
      const at = (pageY() - start) / unit - lead();
      // Off the pinned stretch the stage still moves with the page: glide there.
      const adrift = at < 0 || at > track() - 1;
      if (adrift || (from === to && !still)) glide(top);
      else scrollPage(top);
      if (from === to || from < 0 || still) {
        if (still) scrub(to, to, 0, false);
        update();
        return;
      }
      layers?.want(thumbs[to]);
      busyUntil = performance.now() + PLAY_MIN;
      jump = { from, to, u: OUT, tip: from, turn: 0, base, adrift };
      // An ease-out whose tip touches the mark exactly at the swap, whatever the distance, then settles on its centre.
      const steps = to - from;
      const barMs = SWAP_MS / (1 - Math.cbrt(Math.min(0.5, touch / Math.abs(steps))));
      const began = performance.now();
      const play = (now) => {
        if (!jump) return;
        const t = Math.max(0, now - began);
        const k = PLAY.findIndex(([ms]) => ms > t);
        // Played out before a slow glide has brought the page there: hold the end until it has.
        if (k < 0 && jump.adrift && t < 6000 && Math.abs(pageY() - top) > HOLD * STEP * unit) Object.assign(jump, { u: 1, tip: to });
        else if (k < 0) dropJump();
        else {
          jump.tip = from + steps * (1 - (1 - clamp(t / barMs)) ** 3);
          jump.turn = clamp(t / ROLL);
          jump.u = PLAY[k - 1][1] + (PLAY[k][1] - PLAY[k - 1][1]) * (t - PLAY[k - 1][0]) / (PLAY[k][0] - PLAY[k - 1][0]);
        }
        update();
        if (jump) jumpFrame = requestAnimationFrame(play);
      };
      update();
      jumpFrame = requestAnimationFrame(play);
    };
    let coast = 0;
    // The finger that landed last stopped the page on its way to a milestone.
    let caught = false;
    const dropCoast = () => {
      cancelAnimationFrame(coast);
      coast = 0;
    };
    let gliding = 0;
    const glide = (top) => {
      gliding = performance.now() + DUR.card + 60;
      busyUntil = gliding;
      if (journeyWindow.TruongThinhMotion) journeyWindow.TruongThinhMotion.glideTo(top, DUR.card, CURVE.standard);
      else window.scrollTo({ top, behavior: "smooth" });
    };
    // Once the scroll rests the page settles on a milestone, so it never stops on the gap. A held scrollbar or finger is not
    // a rest: native scroll reports scrollend on release, Locomotive marks its own thumb drag.
    let restTimer = 0;
    // Baseline Newly available since 2025-12: without it a pause in the scroll events counts as the rest.
    const ends = "onscrollend" in window;
    const rest = () => {
      if (touching || coast || performance.now() < gliding) return;
      swiping = false;
      if (!pinned || jump || (dragged && grab >= 0) || shown < 0) return;
      if (thumbHeld()) {
        restSoon();
        return;
      }
      const at = (pageY() - start) / (unit * STEP) - SETTLE;
      const end = items.length - 1;
      const near = Math.round(at);
      // Left past an end (Home, End): that end's milestone waits there.
      if (at <= 0 || at >= end) scrub(at <= 0 ? 0 : end, at <= 0 ? 0 : end, 0, false);
      // A short scroll of the reader's own (arrow keys) still moves on, the way it went: it is never pulled back. Tab does not
      // scroll: where the scroller brings the focused text to the middle, the page goes back to its milestone.
      else if (held && Math.abs(at - shown) > REST && !(tabbed && list.contains(document.activeElement))) {
        go(at > shown ? Math.max(shown + 1, near) : Math.min(shown - 1, near));
      } else if (Math.abs(at - (held ? shown : near)) > REST) {
        // A finger leaves it at the nearest one, a dragged bar at the one shown.
        glide(settleY(fingered ? near : shown));
        busyUntil = 0;
        // Still the finger's scroll: a milestone it brings in shows its lines, not the vector (97ms to paint on a Galaxy A05s).
        swiping = fingered;
      }
    };
    const restSoon = () => {
      clearTimeout(restTimer);
      // A slow phone's coast can pause longer than 180ms between two events; its scrollend comes on its own.
      restTimer = window.setTimeout(rest, swiping && ends ? HAND_MS : 180);
    };
    let tabbed = false;
    const taken = (event) => {
      tabbed = event.key === "Tab";
      fingered = swiping = false;
      handUntil = performance.now() + HAND_MS;
      gliding = 0;
      dropCoast();
      restSoon();
    };
    window.addEventListener("wheel", taken, { capture: true, passive: true, signal });
    window.addEventListener("keydown", taken, { capture: true, signal });
    window.addEventListener("touchstart", (event) => {
      caught = !!coast || performance.now() < gliding;
      dropCoast();
      if (onRail(event.target) || (dragged && grab >= 0)) return;
      touching = fingered = true;
      tabbed = false;
      handUntil = gliding = 0;
    }, { capture: true, passive: true, signal });
    for (const type of ["touchend", "touchcancel"]) {
      window.addEventListener(type, (event) => {
        touching = [.../** @type {TouchEvent} */ (event).touches].some((touch) => !onRail(touch.target));
        restSoon();
      }, { passive: true, signal });
    }
    window.addEventListener(ends ? "scrollend" : "scroll", ends ? rest : restSoon, { passive: true, signal });
    window.addEventListener("site:scroll", restSoon, { signal });
    const carry = () => {
      if (touching || swiping) {
        swiping = true;
        dropJump();
        restSoon();
        return;
      }
      if (!byHand()) return;
      handUntil = performance.now() + HAND_MS;
      // A fling is not at rest while it still scrolls.
      restSoon();
    };
    window.addEventListener("scroll", carry, { capture: true, passive: true, signal });
    window.addEventListener("site:scroll", carry, { capture: true, signal });
    // The year marks on the rail: built from the headings so each locale keeps its own words.
    const index = document.createElement("ol");
    index.className = "about-journey__index";
    const stops = years.map((year, i) => {
      const entry = document.createElement("li");
      entry.style.setProperty("--i", String(i / (years.length - 1)));
      const stop = document.createElement("button");
      stop.type = "button";
      stop.className = "about-journey__stop";
      // The label is a child so phones can keep it for screen readers only (marks only, owner 2026-12-14).
      stop.append(Object.assign(document.createElement("span"), { className: "about-journey__stop-label", textContent: year.textContent.trim() }));
      stop.addEventListener("click", () => {
        if (carousel) {
          list.scrollTo({ left: i * list.clientWidth, behavior: journeyWindow.TruongThinhEnv.scrollBehavior() });
          revealCard();
          return;
        }
        go(i);
      }, { signal });
      entry.append(stop);
      index.append(entry);
      return stop;
    });
    list.append(index);
    // legacy-scan-exempt scrollspy/js: the strip's scroll drives the print mask and the card height, not only the marks; scroll-target-group is not Baseline.
    list.addEventListener("scroll", update, { passive: true, signal });
    // Phones cannot always grab the page's scrollbar, so there the line of year marks is the playhead too (owner 2026-12-22):
    // a drag along it scrubs, a tap on a mark still jumps. The marks stay buttons, for the keyboard and screen readers.
    let grab = -1;
    let grabbed = { x: 0, y: 0 };
    let dragged = false;
    const onRail = (target) => pinned && !desktop.matches && index.contains(target);
    // A finger on the page counts only between the first and the last milestone: the one it brings in shows whole.
    railHeld = () => ((dragged && grab >= 0) || (swiping && within)) && !signal.aborted;
    index.addEventListener("pointerdown", (event) => {
      if (grab >= 0 && index.hasPointerCapture(grab)) return;
      dragged = false;
      grab = onRail(event.target) && event.button === 0 ? event.pointerId : -1;
      grabbed = { x: event.clientX, y: event.clientY };
    }, { signal });
    index.addEventListener("pointermove", (event) => {
      // Let go outside the line before the drag began.
      if (!event.buttons) grab = -1;
      if (event.pointerId !== grab) return;
      if (!dragged) {
        if (Math.hypot(event.clientX - grabbed.x, event.clientY - grabbed.y) < 8) return;
        dragged = true;
        index.setPointerCapture(grab);
        dropJump();
        fingered = false;
        handUntil = gliding = 0;
      }
      const across = journey.classList.contains("is-across");
      const [first, end] = [stops[0], stops.at(-1)].map((stop) => {
        const box = stop.getBoundingClientRect();
        return across ? box.left + box.width / 2 : box.top + box.height / 2;
      });
      const place = clamp(((across ? event.clientX : event.clientY) - first) / (end - first)) * (stops.length - 1);
      scrollPage(settleY(place));
    }, { signal });
    const letGo = (event) => {
      // A finger is captured by the mark it touches first; that capture passing to the line is not a release.
      if (event.pointerId !== grab || (event.type === "lostpointercapture" && event.target !== index)) return;
      grab = -1;
      const tapped = stops.indexOf(event.target.closest?.(".about-journey__stop"));
      if (dragged) restSoon();
      // Chromium drops the click of the first tap after a quick drag; when it does come, going there twice changes nothing.
      else if (event.type === "pointerup" && tapped >= 0) go(tapped);
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) index.addEventListener(type, letGo, { signal });
    // The click that ends a drag on a mark is not a tap.
    index.addEventListener("click", (event) => {
      if (dragged && event.detail > 0) event.stopPropagation();
      dragged = false;
    }, { capture: true, signal });
    // Inside the track a gesture moves one milestone: its first event picks the next settled point, every later event of the
    // same gesture (wheel inertia) is swallowed until it pauses. Past either end the page scrolls on.
    let gestureUntil = 0;
    let lastDelta = 0;
    let lastClaim = 0;
    let pace = 0;
    const step = (down) => {
      const y = pageY();
      const top = start + lead() * unit;
      if (down ? y >= settleY(items.length - 1) - 2 || y < top - unit * 0.25
        : y <= settleY(0) + 2 || y > top + (track() - 0.75) * unit) return false;
      const at = (y - start) / (unit * STEP) - SETTLE;
      // Count from the milestone shown.
      const near = shown >= 0 && Math.abs(at - shown) <= 1 ? shown : Math.round(at);
      const next = at < -HOLD && down ? 0 : at > items.length - 1 + HOLD && !down ? items.length - 1 : near + (down ? 1 : -1);
      go(Math.max(0, Math.min(items.length - 1, next)));
      return true;
    };
    // Inertia decays, so once the glide is over a wheel delta that grows again is a new gesture even without a pause.
    // A gesture ends after a pause of 140ms, or of nearly twice its own event spacing when the events come slower (a busy
    // device paints slowly and its input arrives further apart), up to 260ms, so a slow stream still moves one milestone.
    const claim = (event, down, delta = 0) => {
      if (!pinned) return;
      const now = performance.now();
      const fresh = now >= busyUntil && delta > lastDelta * 1.5 + 4;
      lastDelta = delta;
      const busy = !fresh && now < Math.max(busyUntil, gestureUntil);
      const gap = now - lastClaim;
      lastClaim = now;
      pace = busy ? (pace ? pace * 0.6 + gap * 0.4 : gap) : 0;
      if (busy || step(down)) {
        gestureUntil = now + Math.min(260, Math.max(140, pace * 1.8));
        event.preventDefault();
        event.stopPropagation();
      }
    };
    let textUntil = 0;
    window.addEventListener("wheel", (event) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return;
      const now = performance.now();
      // Same rule for the wheel: a gesture that starts on scrollable text stays with the text until it pauses.
      if (now < textUntil || (now >= Math.max(busyUntil, gestureUntil) && pinned && textCanScroll(event.target, event.deltaY > 0))) {
        textUntil = now + 140;
        return;
      }
      claim(event, event.deltaY > 0, Math.abs(event.deltaY));
    }, { capture: true, passive: false, signal });
    // Page Up and Page Down step one milestone too (owner 2026-12-13); fields and the open menu keep their keys.
    window.addEventListener("keydown", (event) => {
      if (!pinned || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "PageDown" && event.key !== "PageUp") return;
      if (document.body.classList.contains("menu-open")
        || /** @type {Element} */ (event.target).closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (performance.now() < busyUntil || step(event.key === "PageDown")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, { capture: true, signal });
    // A gesture that starts in the shown milestone's text scrolls that text while it can go further that way; only the next
    // gesture, once the text is at its end, steps the milestone (owner 2026-12-13). Elsewhere a gesture steps at once. A finger's
    // drag goes on from the text to the timeline (owner 2026-12-27, below).
    const textCanScroll = (target, down) => {
      const copy = /** @type {HTMLElement | null} */ (target?.closest?.(".about-journey__item.is-shown .about-journey__copy"));
      if (!copy || copy.scrollHeight <= copy.clientHeight + 1) return false;
      return down ? copy.scrollTop + copy.clientHeight < copy.scrollHeight - 1 : copy.scrollTop > 0;
    };
    // The browser scrolls under a finger until the stage is pinned and on the way out past an end; between them a drag is driven here:
    // the browser's own coast threw a 2cm flick three milestones on (owner 2026-12-27: too sensitive) and cannot be shortened. One
    // begun in the text's own scroll box goes on from the text's end to the timeline (even at that end a part of a pixel left keeps
    // the browser in the box), and one sideways on a screen lying down counts half the screen's width as one milestone. Its first
    // pixels decide; `at` is how far the drag has gone.
    /** @type {{ x: number, y: number, t: number, target: Element, caught: boolean, live?: boolean, far?: number, sideways?: boolean, copy?: HTMLElement, text?: number,
     *   room?: number, page?: number, at?: number, moves?: { t: number, at: number }[] } | null} */
    let drag = null;
    const pull = (d, at) => {
      const want = d.text + at;
      const text = Math.max(0, Math.min(d.room, want));
      if (d.copy) d.copy.scrollTop = text;
      const top = d.page + want - text;
      if (smooth()) scrollPage(top);
      else window.scrollTo({ top, behavior: "instant" });
      d.at = at;
    };
    list.addEventListener("touchstart", (event) => {
      const [{ clientX: x, clientY: y }] = event.touches;
      drag = pinned && event.touches.length === 1 && !onRail(event.target) ? { x, y, t: event.timeStamp, target: /** @type {Element} */ (event.target), caught } : null;
      // As when it stops the browser's own coast, no long press follows: on Android that selected the text beside the finger, took the
      // touch away and let the page glide on under it. The browser no longer scrolls for this finger, so its drag is driven here.
      if (drag && caught && event.cancelable) event.preventDefault();
    }, { passive: false, signal });
    list.addEventListener("touchmove", (event) => {
      if (!drag) return;
      const [{ clientX: x, clientY: y }] = event.touches;
      const [dx, dy] = [drag.x - x, drag.y - y];
      const far = Math.hypot(dx, dy);
      const sideways = landscape.matches && Math.abs(dx) > Math.abs(dy);
      if (!drag.live) {
        // Safari reports the first pixel or two, which is noise.
        if (far < 6) return;
        const copy = sideways || desktop.matches ? undefined
          : /** @type {HTMLElement | undefined} */ (drag.target.closest(".about-journey__item.is-shown .about-journey__copy") ?? undefined);
        const box = journey.getBoundingClientRect();
        const past = (pageY() - start) / (unit * STEP) - SETTLE;
        const inside = finger.matches && box.top <= 0 && box.bottom >= window.innerHeight
          && (dy > 0 ? past < items.length - 1 - REST : past > REST);
        if (!sideways && !copy && !inside && !drag.caught) {
          drag = null;
          return;
        }
        // As in the browser's own drags the first 15px at most only tell a drag from a tap, so nothing jumps.
        const slop = Math.min(1, 15 / far);
        Object.assign(drag, { x: drag.x - dx * slop, y: drag.y - dy * slop, live: true, far: 0, copy, text: copy?.scrollTop ?? 0,
          room: copy ? copy.scrollHeight - copy.clientHeight : 0, page: pageY(), at: 0, moves: [{ t: drag.t, at: 0 }] });
      }
      // A finger lands slanted: over its first 48px the axis may still change.
      if (drag.far < 48) Object.assign(drag, { sideways, far });
      // A drag begun during a coast cannot be cancelled: the browser moves the text as well, to the same place.
      if (event.cancelable) event.preventDefault();
      pull(drag, drag.sideways ? (drag.x - x) * unit / window.innerWidth : drag.y - y);
      drag.moves.push({ t: event.timeStamp, at: drag.at });
    }, { passive: false, signal });
    // Let go: on at the finger's speed over COAST_MS of it, then to rest on a milestone, in one slowing move. A usual flick goes one
    // milestone, a hard one two or three.
    const COAST_MS = 200;
    const release = (event) => {
      const d = drag;
      drag = null;
      if (!d?.live) return;
      const from = d.at;
      // Over its last 40ms or a little more: a busy phone hands over a whole flick in one or two moves. Held still, it has none.
      const last = d.moves.at(-1);
      const recent = d.moves.findLast((move) => last.t - move.t >= 40) ?? d.moves[0];
      const speed = event.timeStamp - last.t > 100 ? 0 : (from - recent.at) / Math.max(16, last.t - recent.t);
      // On a screen lying down a milestone is short for a finger going up: both ways coast as far as one sideways does.
      const turn = Math.min(1, unit / window.innerWidth);
      const flick = d.sideways ? speed / turn : speed;
      let to = from + flick * turn * COAST_MS;
      const over = d.text + to - Math.max(0, Math.min(d.room, d.text + to));
      const place = (d.page + over - start) / (unit * STEP) - SETTLE;
      if (over && place > 0 && place < items.length - 1) {
        // A light flick still turns to the milestone ahead instead of falling back.
        const here = (pageY() - start) / (unit * STEP) - SETTLE;
        const next = flick > 0.3 ? Math.max(Math.round(place), Math.ceil(here)) : flick < -0.3 ? Math.min(Math.round(place), Math.floor(here)) : Math.round(place);
        to += settleY(next) - d.page - over;
      }
      const ms = speed * (to - from) > 0 ? Math.max(DUR.card, Math.min(1500, 3 * (to - from) / speed)) : DUR.card;
      const began = performance.now();
      const step = (now) => {
        const t = clamp((now - began) / ms);
        pull(d, from + (to - from) * (1 - (1 - t) ** 3));
        coast = t < 1 ? requestAnimationFrame(step) : 0;
        if (!coast) rest();
      };
      coast = requestAnimationFrame(step);
    };
    for (const type of ["touchend", "touchcancel"]) list.addEventListener(type, release, { passive: true, signal });
    // The text boxes reuse the Primary description's scroll box (owner 2026-12-14): fading edges and a draggable bar on
    // hover. The module loads with the page's other masonry code; until then the boxes scroll plainly.
    const bars = copies.map((copy) => {
      const bar = document.createElement("span");
      bar.className = "about-journey__copy-bar";
      bar.setAttribute("aria-hidden", "true");
      bar.hidden = true;
      copy.after(bar);
      return bar;
    });
    const thumbs2 = bars.map(() => 0);
    let scrollBox;
    // All sizes are read before the first write: one restyle for the nine boxes instead of one each (card #1698).
    const syncCopies = (which = copies.map((_, i) => i)) => {
      if (!scrollBox) return;
      const boxes = which.map((i) => {
        const { offsetTop, offsetHeight, scrollTop, scrollHeight, clientHeight } = copies[i];
        return { offsetTop, offsetHeight, scrollTop, scrollHeight, clientHeight };
      });
      which.forEach((i, n) => {
        bars[i].style.setProperty("--bar-top", `${boxes[n].offsetTop}px`);
        bars[i].style.setProperty("--bar-height", `${boxes[n].offsetHeight}px`);
        thumbs2[i] = scrollBox.syncScrollBox(copies[i], bars[i], boxes[n]);
      });
    };
    // A served path, not a source path: the type check cannot follow it (like the masonry runtime above).
    const scrollBoxUrl = "/masonry/scroll-box.mjs";
    import(scrollBoxUrl).then((module) => {
      if (signal.aborted) return;
      scrollBox = module;
      copies.forEach((copy, i) => {
        copy.addEventListener("scroll", () => syncCopies([i]), { passive: true, signal });
        module.dragScrollBar(copy, bars[i], () => thumbs2[i], signal);
      });
      syncCopies();
    }).catch(() => { /* The text still scrolls without the fades and bar. */ });
    reduced.addEventListener("change", measure, { signal });
    const pauseObserver = new MutationObserver(update);
    pauseObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    state.observers.push(pauseObserver);
    desktop.addEventListener("change", measure, { signal });
    window.addEventListener("resize", () => {
      // The browser's bars slid away or back: nothing in the pinned stage moved.
      if (pinned && finger.matches && window.innerWidth === measuredWidth && screenHeight() === unit) return;
      measure();
    }, { signal });
    window.addEventListener("site:scroll", update, { signal });
    // legacy-scan-exempt scrollspy/js: page scroll drives the print mask, the text rise and the pinned steps, not only the marks; scroll-target-group is not Baseline.
    window.addEventListener("scroll", update, { passive: true, signal });
    // The phone strip sets its own height per card; only a width change re-measures it (a height change would restart the
    // card's motion).
    let listWidth = 0;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (carousel && width === listWidth) return;
      listWidth = width;
      measure();
    });
    observer.observe(list);
    state.observers.push(observer);
    signal.addEventListener("abort", () => {
      prints.forEach((print) => print.mask?.remove());
      tween?.kill();
      clearTimeout(announce);
      clearTimeout(restTimer);
      clearTimeout(rawTimer);
      dropJump();
      dropCoast();
      unscrub();
      setStrip(false);
      bars.forEach((bar) => bar.remove());
      items.forEach((item) => { item.inert = false; });
      status.remove();
      index.remove();
      journey.classList.remove("is-armed", "is-pinned", "is-carousel", "is-across");
    }, { once: true });
  };

  const mount = (
    container = document.querySelector('[data-barba="container"]'),
    { settled = false, softNavigation = false, introStart = Promise.resolve() } = {},
  ) => {
    if (!container || activePage?.container === container) return activePage?.catalogReady;
    unmount();

    // data-content-first: the hero has been on screen since the first paint (site-shell R7), playing it now would hide it again.
    const advertisingHeroSettled = isCatalogNamespace(container.dataset.barbaNamespace)
      && (advertisingHeroPlayed.has(container) || document.documentElement.hasAttribute("data-content-first"));

    const reduceMotion = window.TruongThinhEnv.reducedMotion.matches;
    const gsap = window.gsap;
    if (
      isCatalogNamespace(container.dataset.barbaNamespace)
      && (settled || reduceMotion || (gsap && window.SplitText))
    ) advertisingHeroPlayed.add(container);
    const abort = new AbortController();
    const observers = [];
    const frames = new Set();
    const state = {
      abort,
      carousels: new Set(),
      catalogReady: Promise.resolve(),
      container,
      frames,
      gsapContext: undefined,
      observers,
      splitInstances: new Map(),
      splitObservers: new Map(),
    };
    activePage = state;

    if (container.dataset.barbaNamespace === "advertising-product-detail") {
      state.catalogReady = mountAdvertisingDetailCarousels(container, state, reduceMotion);
    }

    if (container.dataset.barbaNamespace === "advertising-products") {
      state.catalogReady = loadAdvertisingCatalog()
        .then(({ mountMasonry }) => {
          if (!abort.signal.aborted) {
            return mountMasonry(container, {
              signal: abort.signal,
              scroll: window.TruongThinhMotion,
              softNavigation,
            });
          }
        })
        .then((result) => {
          // Search bar after the grid (Barba does not rerun scripts outside the container); a failed grid keeps the plain CTA link.
          // Idle time: the bar must not compete with the first cards (plan P6 performance gate).
          const loadSearch = () => !abort.signal.aborted && import("/advertising-products/search.mjs")
            .then((search) => !abort.signal.aborted && search.mount(container, { signal: abort.signal, softNavigation }))
            .catch(() => {});
          journeyWindow.TruongThinhEnv.tick.idle(loadSearch, 1500, 200);
          return result;
        });
    }

    // Projects page (projects R2): the advertising masonry runtime itself, with the projects artifact embedded in the page, no
    // detail view; it does not load the advertising page's catalog-artifact or catalog-detail.
    const projectArtifact = container.dataset.barbaNamespace === "projects"
      && container.querySelector("script[data-project-artifact]");
    if (projectArtifact) {
      // Parse inside the promise chain: broken JSON goes down the error branch (static cards) instead of bubbling up to the shell and reloading the page forever.
      const artifactReady = Promise.resolve().then(() => JSON.parse(projectArtifact.textContent));
      // The "updating" line follows the active filter (the runtime changes aria-current when filtering in place).
      const emptyLine = container.querySelector(".projects-empty");
      const rail = container.querySelector(".project-filters");
      startGridWorker();
      state.catalogReady = Promise.all([artifactReady, ensureAdvertisingDependencies(), import("/masonry/runtime.mjs")])
        .then(([artifact, , { mountMasonry }]) => {
          if (emptyLine && rail) {
            const syncEmpty = () => {
              const filter = rail.querySelector('[data-masonry-filter][aria-current="true"]')?.dataset.masonryFilter ?? "all";
              emptyLine.hidden = filter === "all" || artifact.cards.some((card) => card.category === filter || card.clusterIds?.includes(filter));
            };
            const railObserver = new MutationObserver(syncEmpty);
            railObserver.observe(rail, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
            observers.push(railObserver);
          }
          if (!abort.signal.aborted) {
            return mountMasonry(container, {
              signal: abort.signal,
              scroll: window.TruongThinhMotion,
              softNavigation,
              artifact,
              viewer: false,
            });
          }
        })
        .catch((error) => {
          console.error("[projects] catalog mount failed", error);
          const grid = container.querySelector("[data-project-grid]");
          const fallback = grid?.querySelector("noscript");
          if (fallback && !grid.querySelector(".masonry-card")) grid.insertAdjacentHTML("afterbegin", fallback.textContent);
        });
    }

    const selectAll = (selector) => [...container.querySelectorAll(selector)];
    const scheduleFrame = (callback) => {
      const frame = window.requestAnimationFrame(() => {
        frames.delete(frame);
        callback();
      });
      frames.add(frame);
      return frame;
    };
    const cancelFrame = (frame) => {
      if (frame === undefined) return;
      window.cancelAnimationFrame(frame);
      frames.delete(frame);
    };
    const scheduleHeroFrame = (callback) => {
      const run = () => scheduleFrame(() => scheduleFrame(callback));
      if (document.readyState !== "loading") {
        run();
        return;
      }
      document.addEventListener("DOMContentLoaded", run, {
        once: true,
        signal: abort.signal,
      });
    };
    const observe = (observer, targets) => {
      observers.push(observer);
      targets.forEach((target) => observer.observe(target));
    };

    // The row's hidden position inside the mask is computed by motion.js; fall back to 2em when missing.
    const hiddenY = (index, line) => window.TruongThinhMotion?.maskHiddenY?.(index, line) ?? "2em";
    const SplitText = window.SplitText;
    if (gsap && !reduceMotion) {
      state.gsapContext = gsap.context(() => {
        // Without SplitText the text stays as is and fully visible; media and hero motion still run.
        const splitRoute = Boolean(SplitText) && routes.split.has(container.dataset.barbaNamespace);
        const lineGroups = splitRoute ? selectAll("[data-motion-lines]") : [];
        const wordGroups = splitRoute ? selectAll("[data-motion-words]") : [];
        const fadeItems = selectAll("[data-motion-fade]");
        const upItems = selectAll("[data-motion-up], [data-motion-left]");
        const mediaItems = selectAll("[data-motion-media]");
        const motionItems = [...fadeItems, ...upItems, ...mediaItems];
        const completedTextGroups = new WeakSet();
        const observedTextGroups = new WeakSet();
        const lineTweens = new WeakMap();
        const lineStates = new WeakMap();
        const heroProfile =
          document.body.dataset.detailHeroProfile || "words-09";
        const heroKicker = container.querySelector(
          "[data-motion-hero-kicker]",
        );
        const heroFade = container.querySelector("[data-motion-hero-fade]");
        const heroWrapperZoom = container.querySelector(
          "[data-motion-hero-wrapper-zoom]",
        );
        const heroMediaZoom = container.querySelector(
          "[data-motion-hero-media]",
        );
        // About keeps its title unsplit, so there is no hero word group to tween.
        const heroWordGroup = wordGroups.find((group) =>
          group.hasAttribute("data-motion-hero-title"),
        );
        const heroSettled = settled || advertisingHeroSettled;
        let advertisingHeroTextStarted = false;
        const isHeroGroup = (group) => group === heroWordGroup;
        const isGroupSettled = (group) => settled || (
          isHeroGroup(group) && (
            advertisingHeroSettled || (
              isCatalogNamespace(container.dataset.barbaNamespace) && advertisingHeroTextStarted
            )
          )
        );
        const settleHeroItem = (item) => {
          if (advertisingHeroSettled) item.style.transition = "none";
          item.classList.add("is-motion-inview");
        };
        // The hero intro counts its delay from when the veil starts opening (first-load-parity R2): a direct open still waits for the catalog and fonts
        // longer than a soft transition, and counting from mount would make the text run under the veil.
        let startedAt = performance.now();
        const afterIntroStart = (callback) => introStart.then(() => {
          if (activePage === state) callback();
        });
        introStart.then(() => {
          startedAt = performance.now();
        });
        let rebuildFrame;
        let rebuildTimer;
        let resolveRebuild;

        const getDelay = (element) =>
          Number.parseFloat(element.dataset.motionDelay || "0") || 0;
        const getRemainingDelay = (delay) =>
          Math.max(0, delay - (performance.now() - startedAt) / 1000);
        const captureLineState = (group) => {
          const previous = lineTweens.get(group);
          const lineState = lineStates.get(group) || {
            completed: isGroupSettled(group),
            started: false,
            totalTime: 0,
          };
          if (previous) {
            lineState.totalTime = previous.totalTime();
            lineState.started = lineState.started || previous.totalTime() > 0;
            lineState.completed = lineState.completed || previous.progress() >= 1;
          }
          lineStates.set(group, lineState);
          return lineState;
        };
        const resetSplit = (group) => {
          captureLineState(group);
          lineTweens.get(group)?.kill();
          lineTweens.delete(group);
          state.splitInstances.get(group)?.revert();
          state.splitInstances.delete(group);
          state.splitObservers.get(group)?.disconnect();
          state.splitObservers.delete(group);
        };
        // aria-label names a heading, but a paragraph (role paragraph) cannot take a name, so its split text would not be read at all
        // (News post date, QA of PR 1170). Paragraphs keep their word and line spans readable instead (aria "none").
        const splitAria = (group) => (/^H[1-6]$/.test(group.tagName) ? "auto" : "none");
        const syncSplitAria = (group) => {
          if (splitAria(group) === "none") return;
          group.setAttribute(
            "aria-label",
            group.textContent.replace(/\s+/g, " ").trim(),
          );
        };
        const splitWords = (group) => {
          resetSplit(group);
          const split = SplitText.create(group, {
            type: "words",
            wordsClass: "motion-word",
            aria: splitAria(group),
          });
          state.splitInstances.set(group, split);
          syncSplitAria(group);
          return split.words;
        };
        const splitLines = (group) => {
          resetSplit(group);
          const split = SplitText.create(group, {
            type: "lines",
            linesClass: "motion-line",
            mask: "lines",
            aria: splitAria(group),
            onSplit: (self) => {
              const lineState = captureLineState(group);
              lineTweens.get(group)?.kill();
              const completed = isGroupSettled(group) || lineState.completed;
              let tween;
              tween = gsap.to(self.lines, {
                y: "-0.1em",
                duration: completed ? 0 : 1.9,
                ease: "power4.out",
                stagger: 0.1,
                paused: !completed && !lineState.started,
                overwrite: true,
                onComplete: () => {
                  self.lines.forEach((line) => window.TruongThinhMotion?.openTextMask?.(line));
                  lineState.completed = true;
                  lineState.totalTime = tween?.totalTime() ?? 1.9;
                  completedTextGroups.add(group);
                },
                onUpdate: () => {
                  if (tween) lineState.totalTime = tween.totalTime();
                },
              });
              lineTweens.set(group, tween);
              if (lineState.started && !completed) {
                tween.totalTime(
                  Math.min(lineState.totalTime, tween.totalDuration()),
                  true,
                ).play();
              }
              return tween;
            },
          });
          state.splitInstances.set(group, split);
          // Replaces SplitText's autoSplit: it re-splits even when the group is hidden (width 0), like the grid CTA when opening the Advertising detail,
          // costing over 50ms on an old A05s and splitting again on Back (decision phone-frame-budget).
          let width = group.offsetWidth;
          let timer;
          const observer = new ResizeObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(() => {
              const next = group.offsetWidth;
              if (!next || next === width || state.splitInstances.get(group) !== split) return;
              width = next;
              split.split();
            }, 200);
          });
          observer.observe(group);
          state.splitObservers.set(group, observer);
          syncSplitAria(group);
          return split.lines;
        };
        const revealTextGroup = (group, delayOverride) => {
          const delay = delayOverride ?? getDelay(group);
          if (group.hasAttribute("data-motion-lines")) {
            const lineState = lineStates.get(group) || {
              completed: false,
              started: false,
              totalTime: 0,
            };
            lineState.completed = false;
            lineState.started = true;
            lineState.totalTime = 0;
            lineStates.set(group, lineState);
            completedTextGroups.delete(group);
            lineTweens.get(group)?.delay(delay).play(0);
          } else {
            window.TruongThinhMotion.revealWords(group.querySelectorAll(".motion-word"), {
              delay,
              onComplete: () => completedTextGroups.add(group),
            });
          }
        };
        const textObserver = new IntersectionObserver(
          (entries, observer) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              revealTextGroup(entry.target);
              observer.unobserve(entry.target);
            });
          },
          { threshold: 0 },
        );
        observers.push(textObserver);
        const prepareTextGroup = (group) => {
          const parts = group.hasAttribute("data-motion-lines")
            ? splitLines(group)
            : splitWords(group);
          const isRevealed =
            isGroupSettled(group) ||
            completedTextGroups.has(group) ||
            lineStates.get(group)?.completed;
          gsap.set(
            parts,
            group.hasAttribute("data-motion-lines")
              ? { y: isRevealed ? "-0.1em" : hiddenY }
              : { opacity: isRevealed ? 1 : 0 },
          );
          gsap.set(group, { opacity: 1 });
          if (isGroupSettled(group)) completedTextGroups.add(group);
          if (
            !isGroupSettled(group) &&
            group !== heroWordGroup &&
            !isRevealed &&
            !observedTextGroups.has(group)
          ) {
            observedTextGroups.add(group);
            textObserver.observe(group);
          }
          return parts;
        };
        const cancelPendingRebuild = () => {
          clearTimeout(rebuildTimer);
          if (rebuildFrame === undefined) return;
          cancelFrame(rebuildFrame);
          rebuildFrame = undefined;
          resolveRebuild?.();
          resolveRebuild = undefined;
        };
        const rebuildText = (initial = false) => {
          cancelPendingRebuild();
          return new Promise((resolve) => {
            resolveRebuild = resolve;
            const groups = [...lineGroups, ...wordGroups];
            // Each group split forces one layout; split into several ~8ms tasks to avoid long tasks > 50ms on Android phones
            // when entering the page (decision phone-frame-budget). rebuildFrame keeps the value until done so it can be cancelled.
            const prepareBatch = (index) => {
              const deadline = performance.now() + 8;
              do prepareTextGroup(groups[index++]);
              while (index < groups.length && performance.now() < deadline);
              if (index < groups.length) {
                rebuildTimer = setTimeout(() => prepareBatch(index));
                return;
              }
              finishRebuild();
            };
            const finishRebuild = () => {
              rebuildFrame = undefined;
              const startHeroText = initial && !heroSettled && !advertisingHeroTextStarted;
              if (startHeroText && heroWordGroup) advertisingHeroTextStarted = true;
              if (startHeroText && heroWordGroup) {
                const titleDelay = heroProfile === "words-06" ? 0.6 : 0.9;
                afterIntroStart(() => window.TruongThinhMotion.revealWords(heroWordGroup.querySelectorAll(".motion-word"), {
                  delay: getRemainingDelay(titleDelay),
                  onComplete: () => completedTextGroups.add(heroWordGroup),
                }));
              }
              window.dispatchEvent(new CustomEvent("site:layout"));
              resolveRebuild?.();
              resolveRebuild = undefined;
            };
            rebuildFrame = scheduleFrame(() => {
              if (groups.length) prepareBatch(0);
              else finishRebuild();
            });
          });
        };
        state.revertSplitText = () => {
          cancelPendingRebuild();
          state.splitInstances.forEach((split) => split.revert());
          state.splitInstances.clear();
          state.splitObservers.forEach((observer) => observer.disconnect());
          state.splitObservers.clear();
          [...lineGroups, ...wordGroups].forEach((group) => {
            observedTextGroups.delete(group);
          });
          lineGroups.forEach((group) => {
            captureLineState(group);
            lineTweens.get(group)?.kill();
            lineTweens.delete(group);
          });
        };
        state.rebuildSplitText = () => rebuildText(true);

        [...lineGroups, ...wordGroups].forEach((group) => {
          gsap.set(group, { opacity: isGroupSettled(group) ? 1 : 0 });
        });

        const itemObserver = new IntersectionObserver(
          (entries, observer) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              entry.target.classList.add("is-motion-inview");
              observer.unobserve(entry.target);
            });
          },
          { threshold: 0 },
        );
        if (settled) {
          motionItems.forEach((item) => item.classList.add("is-motion-inview"));
        } else {
          observe(itemObserver, motionItems);
        }
        motionItems.forEach((item) => {
          item.style.setProperty("--motion-delay", `${getDelay(item)}s`);
        });
        // A block is placed into a new layout (the CTA cluster moves between masonry and detail, or the detail image changes): text and buttons return to the
        // not-yet-revealed state and wait for the next view entry, like the first time in masonry (advertising-cta-center-parallax R9).
        state.rearmMotion = (root) => {
          if (settled || !root) return;
          [...lineGroups, ...wordGroups].filter((group) => root.contains(group)).forEach((group) => {
            textObserver.unobserve(group);
            observedTextGroups.delete(group);
            completedTextGroups.delete(group);
            lineStates.delete(group);
            lineTweens.get(group)?.kill();
            lineTweens.delete(group);
            prepareTextGroup(group);
          });
          motionItems.filter((item) => root.contains(item)).forEach((item) => {
            item.classList.remove("is-motion-inview");
            itemObserver.unobserve(item);
            itemObserver.observe(item);
          });
        };

        // Hero intro items wait for the veil like the title: the kicker slides in at 1.2s (0.9s on words-06), the project hero CTA fades in at 1.8s
        // (Espacio project pages, projects R3).
        [
          [heroKicker, heroProfile === "words-06" ? 0.9 : 1.2],
          [heroFade, 1.8],
        ].forEach(([item, delay]) => {
          if (!item) return;
          if (heroSettled) {
            settleHeroItem(item);
            return;
          }
          gsap.killTweensOf(item);
          gsap.set(item, {
            clearProps: "opacity,visibility,transform",
          });
          afterIntroStart(() => {
            item.style.setProperty(
              "--motion-delay",
              `${getRemainingDelay(delay)}s`,
            );
            scheduleHeroFrame(() => item.classList.add("is-motion-inview"));
          });
        });
        if (heroWrapperZoom && heroSettled) {
          settleHeroItem(heroWrapperZoom);
        } else if (heroWrapperZoom) {
          // Once the intro zoom ends, or on resize mid-intro, drop the transition: past the 1024px breakpoint the transform changes and the title must snap back
          // to its place like on other pages.
          const stopZoom = (event) => {
            if (event.type === "transitionend" && event.target !== heroWrapperZoom) return;
            heroWrapperZoom.style.transition = "none";
            heroWrapperZoom.removeEventListener("transitionend", stopZoom);
            window.removeEventListener("resize", stopZoom);
          };
          heroWrapperZoom.addEventListener("transitionend", stopZoom);
          window.addEventListener("resize", stopZoom, { signal: state.abort.signal });
          afterIntroStart(() => scheduleHeroFrame(() =>
            heroWrapperZoom.classList.add("is-motion-inview"),
          ));
        }
        if (heroMediaZoom && heroSettled) {
          settleHeroItem(heroMediaZoom);
        } else if (heroMediaZoom) {
          afterIntroStart(() => scheduleHeroFrame(() =>
            heroMediaZoom.classList.add("is-motion-inview"),
          ));
        }
        if (heroProfile === "zoom-09") {
          const heroImages = selectAll(".detail-hero .hero-slide img");
          gsap.killTweensOf(heroImages);
          gsap.set(heroImages, { clearProps: "transform" });
        }

        Promise.resolve(document.fonts?.ready)
          .catch(() => undefined)
          .then(() => {
            if (activePage === state) rebuildText(true);
          });

        const filters = selectAll("[data-masonry-filter]");
        if (filters.length && heroSettled) {
          gsap.set(filters, {
            clearProps: "transform,opacity,visibility",
          });
        } else if (filters.length) {
          gsap.set(filters, { y: 20, opacity: 0, visibility: "hidden" });
          afterIntroStart(() => state.gsapContext.add(() => gsap.to(filters, {
            y: 0,
            opacity: 1,
            visibility: "visible",
            delay: 1.3,
            duration: 1,
            stagger: 0.15,
            ease: "expo.out",
            clearProps: "transform,opacity,visibility",
          })));
        }
      }, container);
    }

    selectAll("[data-gallery]").forEach((gallery) => {
      const track = gallery.querySelector("[data-gallery-track]");
      track.querySelectorAll("img").forEach((image) => {
        image.draggable = false;
      });
      track.addEventListener("dragstart", (event) => event.preventDefault(), {
        signal: abort.signal,
      });
      // Focusable region: arrow keys switch images when Swiper is running; before that, the track scrolls natively with the keyboard.
      track.addEventListener(
        "keydown",
        (event) => {
          const step = { ArrowLeft: "slidePrev", ArrowRight: "slideNext" }[event.key];
          if (!step || !track.swiper) return;
          event.preventDefault();
          track.swiper[step]();
        },
        { signal: abort.signal },
      );

      // Drag, swipe and pagination dots like the Espacio gallery: Swiper with the same parameters they use (detail-pages R7).
      // Load Swiper when the gallery is one screen away from the viewport so it does not compete with the hero for network.
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer.disconnect();
          ensureAdvertisingCarouselModules()
            .then(({ Mousewheel, Pagination, Swiper }) => {
              if (abort.signal.aborted) return;
              state.carousels.add(new Swiper(track, {
                ...swiperBase(reduceMotion, gallery.querySelector("[data-gallery-pagination]")),
                modules: [Mousewheel, Pagination],
                wrapperClass: "detail-gallery__slides",
                slideClass: "detail-gallery__item",
                breakpoints: {
                  120: { spaceBetween: 10, pagination: { dynamicBullets: true } },
                  600: { spaceBetween: 20 },
                },
                // The whole track (gap under the caption, dot row) accepts drag, not just the image wrapper: dragging from there does not select the caption text.
                touchEventsTarget: "container",
                edgeSwipeDetection: true,
                mousewheel: { forceToAxis: true },
              }));
            })
            // Swiper failed to load: keep the track natively scrollable.
            .catch(() => {});
        },
        { rootMargin: "100% 0px" },
      );
      observer.observe(gallery);
      observers.push(observer);
    });

    mountAboutJourney(container, state);

    return state.catalogReady;
  };

  const revertSplitText = () => activePage?.revertSplitText?.();
  const rebuildSplitText = () => activePage?.rebuildSplitText?.();
  const rearmMotion = (root) => activePage?.rearmMotion?.(root);

  window.TruongThinhDetail = { routes, mount, revertSplitText, rebuildSplitText, rearmMotion, ensureAdvertisingDependencies, loadAdvertisingCatalog, unmount };
  if (document.documentElement.classList.contains("motion-fallback")) {
    mount(undefined, { settled: true });
  }
})();
