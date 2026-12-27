// Script inlined into the <head> of every page at build time (prepare-static-assets.mjs replaces <!-- head-inline -->).
// One source for 6 pages so it does not fragment (progressive-loading R7).
// The one definition of the environment every page script and module reads (masonry/host.mjs falls back to the same
// queries when this script is absent). The queries are live: each consumer reads .matches, or calls the helpers, at its
// own moment, so a reduced-motion setting changed after load counts from the next call.
// Wrapped so its names stay out of the page's global scope (a classic script's top-level const is shared by every script).
window.TruongThinhEnv = (() => {
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
// Kept from the change event: reading .matches in a scroll or frame handler can make the browser recompute styles first.
let reduced = reducedMotion.matches;
reducedMotion.addEventListener("change", (event) => { reduced = event.matches; });
return Object.freeze({
  reducedMotion,
  phone: matchMedia("(hover: none) and (pointer: coarse)"),
  // Desktop layout and smooth scroll from this width; Locomotive takes the number.
  desktopMin: 981,
  desktop: matchMedia("(min-width: 981px)"),
  // Back or Forward pressed while the page still loads moves the address bar without a new document; motion.js compares.
  loadedUrl: location.href,
  // Script motion plays when GSAP is loaded and the reader has not asked for less motion.
  reduced: () => reduced,
  animate: () => typeof (/** @type {any} */ (window)).gsap !== "undefined" && !reduced,
  scrollBehavior: () => (reduced ? "auto" : "smooth"),
  locale: () => (document.documentElement.lang.startsWith("en") ? "en" : "vi"),
  // Waits. idle runs `run` at idle, `timeout` ms at the latest; without requestIdleCallback (Safari) a task `fallback` ms later with no
  // deadline, or never when fallback is null. Returns the cancel.
  tick: Object.freeze({
    frame: () => new Promise((resolve) => requestAnimationFrame(resolve)),
    task: () => new Promise((resolve) => setTimeout(resolve)),
    idle: (run, timeout, fallback = 0) => {
      if (typeof requestIdleCallback === "function") {
        const id = requestIdleCallback(run, { timeout });
        return () => cancelIdleCallback(id);
      }
      const timer = fallback === null ? 0 : setTimeout(run, fallback);
      return () => clearTimeout(timer);
    },
  }),
});
})();
// page-home R3, detail-pages R5: a hero page calls preloadHero(slides) in its head, after this script and before CSS. It picks the first
// slide and preloads it, so the image loads in parallel with CSS like a ready-made src; hero-order-inline.js, after .hero-slides, puts
// that slide first. slides: [image URL without ".webp", width] per slide, a repo path or a media origin URL (cms-plan part 2 K4).
// Widths: media-src.mjs WEBP_WIDTHS and JXL_WIDTHS (head-inline.test.mjs keeps them equal).
/** @type {any} */ (window).preloadHero = (slides) => {
  const first = Math.floor(Math.random() * slides.length);
  const [path, width] = slides[first];
  document.documentElement.dataset.heroFirst = String(first);
  // Preload exactly the <picture> candidate that will be chosen: JXL if the browser can decode a 1x1 image, otherwise the img's WebP.
  // Phone (the first source media) only gets WebP up to 960, not the original (owner 2026-11-07).
  const phone = /** @type {any} */ (window).TruongThinhEnv.phone.matches;
  const preload = (format, widths) => document.head.append(Object.assign(document.createElement("link"), {
    rel: "preload", as: "image", type: `image/${format}`, href: `${path}.${format}`, imageSizes: "100vw",
    imageSrcset: [...widths.filter((size) => size < width).map((size) => `${path}-${size}.${format} ${size}w`),
      ...(phone && width > 960 ? [] : [`${path}.${format} ${width}w`])].join(", "),
  }));
  if (phone) return preload("webp", [240, 480, 960]);
  const probe = new Image();
  probe.addEventListener("load", () => preload("jxl", [240, 480, 960, 1600, 2048]));
  probe.addEventListener("error", () => preload("webp", [240, 480, 960]));
  probe.src = "data:image/jxl;base64,/woAEBAJCAQBACwASxiLFcJJQR6A/gA=";
};
try {
  // A direct load (link, reload, Back/Forward) runs the enter phase of route-transition under the veil. Pages with a masonry (data-content-first
  // on <html>) show their text from the first paint instead, the cards wait for their own media (site-shell R7, owner 2026-12-27); a load that
  // returns to a place down the page keeps the veil, that place only exists once the cards are laid out.
  const returning = performance.getEntriesByType("navigation")[0]?.type === "back_forward" || history.state?.ttAdvertisingHistoryFallback
    || Number(sessionStorage.getItem(`tt-locale-scroll:${location.pathname}${location.search}`)) > 0;
  if (returning) document.documentElement.removeAttribute("data-content-first");
  if (!window.TruongThinhEnv.reducedMotion.matches && !document.documentElement.hasAttribute("data-content-first")) {
    document.documentElement.classList.add("route-enter");
  }
  const routeLocale = document.documentElement.dataset.routeLocale;
  document.documentElement.lang = routeLocale === "en" ? "en" : "vi";
  // A #q= search link (or an older #tim= one): kept for the search bar before motion.js drops the hash (advertising-search R10).
  if (/^#(q|tim)=/.test(location.hash) && location.pathname.includes("/advertising-products/")) sessionStorage.setItem("tt-search-hash", location.hash);
} catch {}
// The image frame keeps its shimmer until the image has loaded and decoded; listening from the head so no image's event is missed.
document.documentElement.classList.add("media-gate");
(() => {
  // failed: when an image fails to load, the frame also gets .is-media-error so CSS draws the error indicator (media-delivery R8).
  // The waiting sweep stops while its frame is off screen; a settled frame is no longer watched (media-delivery R6).
  const offscreen = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    if (target.classList.contains("is-media-settled")) offscreen.unobserve(target);
    else target.classList.toggle("is-media-offscreen", !isIntersecting);
  }));
  const settle = (image, failed = false) => {
    const parent = image.parentElement;
    const frame = image.closest("[data-media-frame]") || (parent?.tagName === "PICTURE" ? parent.parentElement : parent);
    parent?.classList.add("is-media-settled");
    frame?.classList.add("is-media-settled");
    frame?.classList.toggle("is-media-error", failed);
    if (frame) offscreen.unobserve(frame);
  };
  const isImage = (target) => target.tagName === "IMG";
  const isContentSrc = (src) => /^(\/assets\/content\/|https:\/\/[^/]+\/v\/\w{32}\/)/.test(src || "");
  // The waiting frame is the parent of the content image (or of the picture), except grid, photo view, the Advertising "Xem lớn hơn" viewer and the client logo strip:
  // add the class when the image enters the DOM instead of a page-wide :has() selector, which made every style recalculation about 1/4 slower.
  // A [data-media-frame] ancestor opts any image in (any src, no exclusions); the nearest one is the frame.
  const markFrame = (image) => {
    const marked = image.closest("[data-media-frame]");
    if (!marked && !isContentSrc(image.getAttribute("src"))) return;
    const parent = image.parentElement;
    const frame = marked || (parent?.tagName === "PICTURE" ? parent.parentElement : parent);
    if (frame && (marked || !frame.closest("[data-project-grid], [data-detail-view], [data-detail-dialog], .client-logo-marquee"))) {
      frame.classList.add("media-frame");
      offscreen.observe(frame);
    }
  };
  // An in-viewport image upgrades to the original after the frame-fit version has shown (progressive-loading R10, owner 2026-10-31): load the original
  // separately and swap only once decoded; runs only when the page stops scrolling and no in-viewport image is still loading, one image per turn.
  const VARIANT = /-(?:240|480|960|1600|2048)(\.(?:jxl|webp))$/;
  const SCROLL_IDLE_MS = 250;
  // Only large frames upgrade to the original: width from 640px or wide, height from 60% of the viewport (hero, large detail images including portrait); a 4K
  // masonry card dropped the A04s from 72 to 39-47 FPS while looking no different in a small cell (owner's choice 2026-10-31).
  const LARGE_FRAME_PX = 640;
  const inView = new Set();
  let scrolledAt = 0;
  let upgrading = false;
  let upgradeTimer = 0;
  // checkVisibility: the grid kept under an open detail (content-visibility: hidden, detail.css) keeps its layout, so its lazy images
  // sit inside the viewport but never load and would hold every upgrade.
  const visible = (node) => {
    const { top, bottom, width } = node.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < innerHeight && (node.checkVisibility?.() ?? true);
  };
  const scheduleUpgrade = (wait = SCROLL_IDLE_MS) => {
    if (!upgradeTimer && !upgrading && inView.size) upgradeTimer = setTimeout(upgradeNext, wait);
  };
  // Milliseconds still to wait before an image may load or swap; 0 means the page is idle.
  const busyFor = () => {
    const wait = scrolledAt + SCROLL_IDLE_MS - performance.now();
    if (wait > 0 || document.readyState !== "complete" || document.documentElement.classList.contains("has-scroll-scrolling")
      || [...document.images].some((node) => !node.complete && visible(node))) return Math.max(wait, SCROLL_IDLE_MS);
    return 0;
  };
  const upgradeNext = () => {
    upgradeTimer = 0;
    const wait = busyFor();
    if (wait) return scheduleUpgrade(wait);
    let image;
    let pending = false;
    for (const node of inView) {
      // A small frame waits for ResizeObserver to report it growing. A stylesheet filter is a fixed blur (primary background): skip it entirely. An
      // inline filter (blur awaiting the image), an animation, or a hidden image (hero slide not yet its turn): wait for the next turn.
      const { width, height } = node.getBoundingClientRect();
      if (width < Math.min(LARGE_FRAME_PX, innerWidth * 0.6) && height < innerHeight * 0.6) continue;
      if (getComputedStyle(node).filter !== "none" && !node.style.filter) forget(node);
      else if (node.style.filter || node.getAnimations().length
        || !(node.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true)) pending = true;
      else {
        image = node;
        break;
      }
    }
    if (!image) return pending && scheduleUpgrade();
    forget(image);
    const shown = image.currentSrc;
    const original = shown.replace(VARIANT, "$1");
    // URLs this upgrade put on the image: while its currentSrc is one of them the image still shows this media. The Advertising primary reuses one img for
    // every media, so switching media mid-load must drop the upgrade, otherwise the old media's original overwrites the new media.
    const owned = new Set([shown]);
    upgrading = true;
    const done = () => {
      upgrading = false;
      scheduleUpgrade(0);
    };
    // Decode off-screen, then swap once the page is idle: painting a 4K image for the first time costs one long frame.
    // A streamed copy also marks which original it is and whether it is whole, so the viewer can reuse it (detail-viewer showImage).
    const show = (url, copy) => new Promise((resolve) => {
      const swap = () => {
        const wait = busyFor();
        if (wait) return setTimeout(swap, wait);
        if (image.isConnected && owned.has(image.currentSrc)) {
          owned.add(new URL(url, location.href).href);
          if (copy) Object.assign(image.dataset, { original: new URL(original, location.href).href, originalWhole: copy === "whole" ? "1" : "" });
          // Inside a picture, swap the exact source the browser is using (JXL); WebP sits on the img itself. An img with only src (Advertising
          // primary) swaps src: the runtime assigns src for later media, and a srcset assigned here would override it forever.
          const source = original.endsWith(".jxl") && image.parentElement?.querySelector('source[type="image/jxl"]');
          if (source) source.srcset = url;
          else image[image.hasAttribute("srcset") ? "srcset" : "src"] = url;
        }
        resolve();
      };
      Object.assign(new Image(), { src: url }).decode().then(swap, resolve);
    });
    streamOriginal(original, shown, show).then((streamed) => streamed || show(original)).then(done, done);
  };
  // Progressive original (progressive-loading R2, R10): stream a JXL original and show a partial copy once the bytes received reach the build's threshold
  // for the tier on screen (from there the partial file is already sharper than that tier at its size), once more halfway to the end, then the file
  // whole (a blob too, so the file is requested only once whatever the cache headers). Resolves false before any request when there is no threshold
  // (WebP, a tier without one, a cross-origin R2 file until E21 adds CORS); the caller then loads the whole file.
  let thresholds;
  const streamOriginal = async (original, shown, show) => {
    const tier = /-(\d+)\.jxl$/.exec(shown)?.[1];
    if (!tier || !original.endsWith(".jxl")) return false;
    thresholds ||= fetch("/assets/content/jxl-thresholds.json").then((response) => response.json()).catch(() => ({}));
    const url = new URL(original, location.href);
    if (url.origin !== location.origin) return false;
    const at = (await thresholds)[url.pathname.slice(1)]?.[tier];
    if (!at) return false;
    const response = await fetch(original);
    if (!response.ok || !response.body) throw new Error(original);
    const total = Number(response.headers.get("content-length")) || Infinity;
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0, next = at, showing = Promise.resolve(), pending = false, previous;
    // One step at a time, in order; a partial step is skipped while the previous one still waits for idle. A partial copy is revoked once the next step shows.
    const step = (url, copy) => {
      const before = previous;
      previous = url;
      pending = true;
      showing = showing.then(() => show(url, copy)).then(() => {
        pending = false;
        if (before) URL.revokeObjectURL(before);
      });
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (received >= next && received < total && !pending) {
        next = received + (total - received) / 2;
        step(URL.createObjectURL(new Blob(chunks, { type: "image/jxl" })), "partial");
      }
    }
    step(URL.createObjectURL(new Blob(chunks, { type: "image/jxl" })), "whole");
    await showing;
    return true;
  };
  const upgradeObserver = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    if (!target.isConnected) forget(target);
    else if (isIntersecting && VARIANT.test(target.currentSrc)) inView.add(target);
    else inView.delete(target);
    scheduleUpgrade();
  }));
  // When the frame changes size (primary sets its size after the image loads, screen rotation), re-evaluate.
  const resized = new ResizeObserver(() => scheduleUpgrade());
  const forget = (image) => {
    upgradeObserver.unobserve(image);
    resized.unobserve(image);
    inView.delete(image);
  };
  // Masonry cards, including related cards and suggestion cards on detail, keep the frame-fit version even if a portrait card is taller than 60% of the viewport (owner
  // choice 2026-10-31): upgrading related cards to the original made the PC stall 200-480ms on each 4K JXL decode between two scrolls (measured 2026-11-09).
  // Phones do not upgrade to the 4K original (owner 2026-11-07, media query like the build's phone <source>).
  // The "Xem lớn hơn" viewer loads its own original (detail-viewer showImage, R3): upgrading it too requested the original three times.
  const phone = window.TruongThinhEnv.phone.matches;
  const watchUpgrade = (image) => {
    if (phone || !VARIANT.test(image.currentSrc)
      || image.closest("[data-masonry-item], [data-detail-dialog]")) return;
    upgradeObserver.observe(image);
    resized.observe(image);
  };
  addEventListener("scroll", () => { scrolledAt = performance.now(); }, { capture: true, passive: true });
  document.addEventListener("load", ({ target }) => {
    if (!isImage(target)) return;
    if (!retrying.size) retryDelay = 2000;
    watchUpgrade(target);
    target.decode().catch(() => {}).then(() => settle(target));
  }, true);
  // A content image that failed (network cut, owner 2026-11-17: media stayed broken until F5) loads again once the network is back: on
  // the online event, else after 2s, doubling up to 30s while some image still fails. Setting the same src starts a new request.
  const retrying = new Set();
  let retryTimer = 0;
  let retryDelay = 2000;
  const retryFailed = () => {
    clearTimeout(retryTimer);
    retryTimer = 0;
    retrying.forEach((image) => {
      retrying.delete(image);
      const src = image.getAttribute("src");
      if (image.isConnected && src) image.src = src;
    });
  };
  addEventListener("online", () => {
    retryDelay = 2000;
    retryFailed();
  });
  document.addEventListener("error", ({ target }) => {
    if (!isImage(target)) return;
    settle(target, true);
    if (!isContentSrc(target.getAttribute("src"))) return;
    retrying.add(target);
    if (!retryTimer) {
      retryTimer = setTimeout(retryFailed, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 30_000);
    }
  }, true);
  // sizes follows the part of the image visible after the cover crop (media-delivery R2). ResizeObserver runs after layout,
  // before lazy loading starts fetching, and again when the frame changes size; only raises the variant, never lowers it.
  // The cap is the largest variant: the original loads only through the R10 upgrade step when a large frame is visible and the page is idle. Without a cap a phone at
  // DPR 1.875 needs about 2050px for a landscape slide covering a portrait screen, so 9 slides would defer loading even the original (2.5 MB).
  const MAX_VARIANT_PX = 2048;
  const fit = new ResizeObserver((entries) => entries.forEach(({ target: image }) => {
    const { width, height } = image.getBoundingClientRect();
    const ratio = image.getAttribute("width") / image.getAttribute("height");
    const needed = Math.min(Math.floor(MAX_VARIANT_PX / devicePixelRatio),
      Math.ceil(getComputedStyle(image).objectFit === "cover" && ratio > 0 ? Math.max(width, height * ratio) : width));
    const loaded = image.currentSrc.replace(/\.\w+$/, "");
    if (!width || (loaded && (loaded === image.src.replace(/\.\w+$/, "") || loaded.match(/-(\d+)$/)?.[1] >= needed * devicePixelRatio))) return;
    [image, ...image.parentElement.querySelectorAll(":scope > source")].forEach((node) => node.setAttribute("sizes", `${needed}px`));
  }));
  const fitted = 'picture > img[loading="lazy"], picture > img[data-srcset]';
  // Only masonry stays lazy (owner 2026-12-13, media-delivery R4). Other images keep loading="lazy" in the HTML so the first screen loads first
  // and native lazy waits for layout; once the page has loaded and no visible image is still loading, they switch to eager a few at a time, nearest
  // the viewport first. Switching all at once filled a 10 Mbps link on the A05s, so a fast scroll met images still queued behind parked carousel slides;
  // images not switched yet keep native lazy, so whatever the visitor scrolls to still loads at once.
  const NOT_EAGER = "[data-masonry-item], [data-project-grid], [data-detail-view], [data-detail-dialog]";
  const EAGER_AT_ONCE = 3;
  const rest = new Set();
  const flying = new Set();
  let restQueued = false;
  // Pixels outside the viewport; sideways (a parked carousel slide) counts double, the visitor reaches the page below first.
  const distance = (image) => {
    const { top, bottom, left, right } = image.getBoundingClientRect();
    return Math.max(0, top - innerHeight, -bottom) + 2 * Math.max(0, left - innerWidth, -right);
  };
  const loadRest = () => {
    restQueued = false;
    flying.forEach((image) => (image.complete || !image.isConnected) && flying.delete(image));
    if (document.readyState !== "complete" || [...document.images].some((node) => !node.complete && visible(node))) return;
    // No box (display: none): sizes has no laid-out width and would fall back to 100vw, so native lazy loads it once it is shown.
    rest.forEach((image) => (!image.isConnected || image.complete || !image.getClientRects().length) && rest.delete(image));
    for (const image of [...rest].sort((a, b) => distance(a) - distance(b))) {
      if (flying.size >= EAGER_AT_ONCE) break;
      rest.delete(image);
      // Eager drops "auto" from sizes (the fallback is 100vw), so pin what auto would give: the laid-out width, or the part shown after a cover crop (R2).
      // Not capped like fit above and written even if currentSrc already names a variant, so the file is never smaller than native lazy picked.
      if (image.matches(fitted)) {
        const { width, height } = image.getBoundingClientRect();
        const ratio = image.getAttribute("width") / image.getAttribute("height");
        const shown = Math.ceil(getComputedStyle(image).objectFit === "cover" && ratio > 0 ? Math.max(width, height * ratio) : width);
        [image, ...image.parentElement.querySelectorAll(":scope > source")].forEach((node) => node.setAttribute("sizes", `${shown}px`));
      }
      image.loading = "eager";
      flying.add(image);
    }
  };
  const scheduleRest = () => {
    if (restQueued || !rest.size) return;
    restQueued = true;
    setTimeout(loadRest);
  };
  const queueRest = (image) => {
    if (image.loading !== "lazy" || image.closest(NOT_EAGER)) return;
    rest.add(image);
    scheduleRest();
  };
  addEventListener("load", scheduleRest);
  document.addEventListener("load", scheduleRest, true);
  document.addEventListener("error", scheduleRest, true);
  // The Barba container is built outside the document, so an image may finish loading before it is attached and the load event never reaches the document;
  // such an image is settled as soon as it is attached.
  // An image with data-src receives src on hydrate (hero slide), so the frame only gets the shimmer then.
  new MutationObserver((records) => records.forEach(({ target, addedNodes }) => (isImage(target) ? markFrame(target) : addedNodes.forEach((node) => node.nodeType === 1
    && [node, ...node.querySelectorAll("img")].forEach((image) => {
      if (isImage(image)) {
        markFrame(image);
        queueRest(image);
      }
      if (image.matches(fitted)) fit.observe(image);
      if (isImage(image) && image.complete && image.naturalWidth) {
        watchUpgrade(image);
        image.decode().catch(() => {}).then(() => settle(image));
      } else if (isImage(image) && image.complete && image.currentSrc) settle(image, true);
    })))))
    .observe(document, { childList: true, subtree: true, attributeFilter: ["src"] });
})();
// Touch screens: a tap on the header logo or menu button acts at touchend (owner 2026-11-30). iOS spends the first tap of a still-gliding page on
// stopping the glide and sends no click, so the visitor had to tap 2-3 times; touchend still fires there. A tap is one finger that moved under
// TAP_SLOP px within TAP_MS; preventDefault drops the browser's own click so the one dispatched here is the only one, and every click handler
// (menu, logo, soft route) runs as before.
(() => {
  const TAP_SLOP = 10;
  const TAP_MS = 600;
  const TARGETS = "#header-logo, [data-menu-open]";
  let start = null;
  addEventListener("touchstart", (event) => {
    const target = event.touches.length === 1 && event.target.closest?.(TARGETS);
    start = target ? { target, x: event.touches[0].clientX, y: event.touches[0].clientY, at: event.timeStamp } : null;
  }, { capture: true, passive: true });
  addEventListener("touchend", (event) => {
    const tap = start;
    start = null;
    const touch = event.changedTouches[0];
    if (!tap || event.touches.length || !touch || event.timeStamp - tap.at > TAP_MS) return;
    if (Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) > TAP_SLOP) return;
    if (document.elementFromPoint(touch.clientX, touch.clientY)?.closest(TARGETS) !== tap.target) return;
    event.preventDefault();
    tap.target.click();
  }, { capture: true, passive: false });
})();
