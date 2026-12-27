(() => {
  const env = window.TruongThinhEnv;
  // Motion tokens from masonry/motion-tokens.mjs, written into the head at build (prepare-static-assets.mjs).
  const tokens = /** @type {any} */ (window).TruongThinhTokens;
  const reduceMotionQuery = env.reducedMotion;
  const { gsap, SplitText } = window;
  const hasGsap = typeof gsap !== "undefined";
  const smoothMedia = env.desktop;
  // Unique id per mount: when Barba switches pages, the old (hidden) container is still in the DOM with the News grid.
  let stickyScopeCount = 0;
  const headerHoverMedia = window.matchMedia(
    "(any-hover: hover) and (any-pointer: fine)",
  );
  const header = document.querySelector("[data-site-header]");
  const routeVeil = document.querySelector(".route-veil");
  const floatingCta = document.querySelector(".floating-cta");
  const phoneQuery = env.phone;
  // The PC header follows the page (site-shell R3): it leaves with the bottom edge of a hero picture (0: from the page top) and comes
  // back at the page end: where that reaches the top of the screen (R14), or 1.25 screens before the end on a page without one.
  let heroPictureBottom = 0;
  let pageEndTop;
  // Touch screens always show it (owner 2026-11-29); so does a screen without a mouse, which could not call it back.
  const headerStays = () => phoneQuery.matches || !headerHoverMedia.matches;
  const headerBottom = () => header.offsetTop + header.offsetHeight;
  const atHeaderEnd = (y, pageHeight = document.documentElement.scrollHeight) => y >= (pageEndTop ?? pageHeight - window.innerHeight * 1.25);
  // An element's top in page coordinates; offsetTop ignores Locomotive's transform and a running slide.
  const pageTop = (node) => {
    let top = 0;
    for (; node; node = node.offsetParent) top += node.offsetTop;
    return top;
  };
  // The masonry grid's top, read again after a layout change.
  let masonryGridTop;
  // The scroll that puts the masonry grid's top one outer margin under the header, or under the top of the screen where the PC header
  // is away (search-bar R9, site-shell R3); touch keeps it shown. Null off a masonry page.
  const masonryTop = () => {
    const grid = document.querySelector("[data-project-grid]");
    if (!grid) return null;
    // While searching, the line that says what the grid shows is its top (advertising-inquiry R3).
    masonryGridTop ??= pageTop(document.querySelector("[data-masonry-summary]") ?? grid);
    const outer = Number.parseFloat(getComputedStyle(grid.closest(".masonry-section") || grid).getPropertyValue("--masonry-outer")) || 0;
    const top = masonryGridTop - outer;
    return Math.max(0, headerStays() || atHeaderEnd(top) ? top - headerBottom() : top);
  };
  const dialog = document.querySelector("#site-menu");
  const openButton = document.querySelector("[data-menu-open]");
  const closeButton = document.querySelector("[data-menu-close]");
  const runtimeAbort = new AbortController();
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();
  // The Advertising root page and cluster and product pages (taxonomy R4) are the same masonry page.
  const isAdvertisingPath = (pathname) =>
    /^\/(?:en\/)?advertising-products(?:\/(?:[^/]+\/){0,2})?$/.test(pathname);
  // Barba keeps the namespace of each history entry. Projects (/projects/ and its filter pages) runs the same masonry
  // runtime, but its paths look like project detail paths, so only the entry namespace tells a grid page apart.
  const isMasonryHistoryEntry = (pathname) => isAdvertisingPath(pathname)
    || window.history.state?.states?.[window.history.state.index]?.ns === "projects";
  // Detail: card page (media-seo R1) or the old ?photo=.
  const isAdvertisingPhotoUrl = (url) =>
    url.searchParams.has("photo") || /^\/(?:en\/)?advertising-products\/p\//.test(url.pathname);
  const leftScrollKey = () => `tt-left-scroll:${window.location.pathname}${window.location.search}`;
  const localeScrollStateKey = (url) =>
    `tt-locale-scroll:${url.pathname}${url.search}`;
  const textMaskSelector =
    ".hero-line-mask, .line-mask, .heritage-text, .portal-title-mask, .portal-title__quiet, .portal-title__strong, .detail-line, .motion-line-mask";
  const maskContext = document.createElement("canvas").getContext("2d");
  const runtimeBodyClasses = [
    "is-transitioning",
    "menu-open",
    "motion-paused",
  ];
  const persistentSelectors = [
    "[data-site-header]",
    ".floating-cta",
    "#site-menu",
  ];

  if (!header || !routeVeil || !dialog || !openButton || !closeButton) return;
  // Small-size mark (brand.md Logo): the header and menu rebuild the 4 strips on the device-pixel grid so the bottom
  // lands on a pixel, and the stripe gap and strip period are whole pixels; the original mark has a 7.48-unit gap.
  // ponytail: assumes the svg top edge sits on a whole pixel (true at DPR 1; a fractional DPR may be off by under 1 device pixel), revisit when a phone screenshot shows a seam in the mark.
  const brandLockups = [...document.querySelectorAll("[data-site-header] .brand-lockup, #site-menu .brand-lockup")];
  const brandMarkDeviceHeight = new WeakMap();
  const snapBrandMark = (svg) => {
    const paths = [...svg.querySelectorAll(".brand-lockup__mark > path")];
    const deviceHeight = brandMarkDeviceHeight.get(svg);
    if (paths.length !== 4 || !deviceHeight) return;
    // Mark units to device pixels: the mark's scale over the viewBox height, read as attribute text because the SVG DOM
    // (viewBox.baseVal, transform.baseVal) hands both back as float32, which changes the third decimal of the path.
    const viewHeight = Number(svg.getAttribute("viewBox").trim().split(/[\s,]+/)[3]);
    const markScale = Number(/scale\(\s*([\d.]+)/.exec(svg.querySelector(".brand-lockup__mark").getAttribute("transform"))[1]);
    const unit = (deviceHeight * markScale) / viewHeight;
    // The bottom shifts at most half a device pixel to the nearest pixel; keep the height and the original mark width.
    const base = Math.round(deviceHeight);
    const width = (2 * deviceHeight) / Math.sqrt(3);
    const gap = Math.max(2, Math.round(7.48 * unit));
    const period = Math.round((width + gap) / 4);
    // Point on the line parallel to the left edge, going from the foot x to the triangle's right edge.
    const toRightEdge = (x) => {
      const t = (width - x) / 2;
      return [x + t, base - t * Math.sqrt(3)];
    };
    paths.forEach((path, index) => {
      // DOM: black, yellow, magenta, cyan; cyan is the leftmost strip.
      const band = 3 - index;
      const left = band * period;
      const right = band === 3 ? width : left + period - gap;
      const points = [[left, base], [right, base], toRightEdge(right), toRightEdge(left)];
      path.setAttribute("d", `M${points.map(([x, y]) => `${(x / unit).toFixed(3)} ${(y / unit).toFixed(3)}`).join("L")}Z`);
    });
  };
  if (typeof ResizeObserver !== "undefined") {
    const brandMarkObserver = new ResizeObserver((entries) => entries.forEach((entry) => {
      // devicePixelContentBoxSize is already rounded; the real height is needed to know which pixel is the bottom.
      const deviceHeight = entry.contentRect.height * window.devicePixelRatio;
      if (!deviceHeight) return;
      brandMarkDeviceHeight.set(entry.target, deviceHeight);
      snapBrandMark(entry.target);
    }));
    brandLockups.forEach((svg) => {
      try {
        brandMarkObserver.observe(svg, { box: "device-pixel-content-box" });
      } catch {
        brandMarkObserver.observe(svg);
      }
    });
    runtimeAbort.signal.addEventListener("abort", () => brandMarkObserver.disconnect());
  }
  const headerLogo = header.querySelector("#header-logo");
  const desktopNav = header.querySelector("#header-menu-items");
  const desktopNavList = desktopNav?.querySelector("ul");
  const measureDesktopNav = () => {
    if (!desktopNavList) return;
    const hiddenByBreakpoint = getComputedStyle(desktopNavList).display === "none";
    const items = [...desktopNavList.children];
    const listRect = desktopNavList.getBoundingClientRect();
    // The logo is measured by layout box, ignoring transform: during intro scale(0) the rect has 0 width so the nav overlaps the logo without being hidden.
    const logoParent = headerLogo?.offsetParent;
    const logoRight = logoParent
      && logoParent.getBoundingClientRect().left + logoParent.clientLeft + headerLogo.offsetLeft + headerLogo.offsetWidth;
    const menuRect = openButton.getBoundingClientRect();
    const wraps = items.length > 0
      && items.some((item) => Math.abs(item.offsetTop - items[0].offsetTop) > 1);
    const clips = desktopNavList.scrollWidth > desktopNavList.clientWidth + 1;
    const overlaps = Boolean(logoRight) && (listRect.left < logoRight - 1 || listRect.right > menuRect.left + 1);
    const hidden = hiddenByBreakpoint || items.length === 0 || wraps || clips || overlaps;
    desktopNav.classList.toggle("is-space-hidden", hidden);
    desktopNav.inert = hidden;
    desktopNav.setAttribute("aria-hidden", String(hidden));
    desktopNav.dataset.navMeasured = "true";
  };
  if (desktopNavList && typeof ResizeObserver !== "undefined") {
    const navResizeObserver = new ResizeObserver(measureDesktopNav);
    navResizeObserver.observe(header);
    navResizeObserver.observe(desktopNavList);
  }
  if (hasGsap) {
    gsap.registerEase("expo.out", (progress) =>
      progress === 1 ? 1 : 1 - 2 ** (-10 * progress),
    );
  }
  if (env.animate()) {
    document.documentElement.classList.add("motion-enabled");
  }
  const markMotionReady = () =>
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() =>
        document.documentElement.classList.add("motion-ready"),
      ),
    );
  if (document.readyState === "complete") markMotionReady();
  else document.addEventListener("DOMContentLoaded", markMotionReady, { once: true });
  if ("scrollRestoration" in window.history) {
    window.history.scrollRestoration = "manual";
  }

  let currentLanguage = "vi";
  let pageState;
  let toneRanges = [];
  let ticking = false;
  let lastHeaderCollapsed;
  let headerOffset = 0;
  let headerFollowHeight = Infinity;
  let headerFollowStale = true;
  let currentHeaderColor = "";
  let routeTimeline;
  // Bumped by every coverRoute(); a pending playRouteEnter from an older route checks it before touching the veil.
  let routeCoverCount = 0;
  let routeInFlight = false;
  let routeDestinationReady = false;
  let routeMountReady = false;
  // Mount under the waiting veil when the veil starts opening, to count the hero intro delay (first-load-parity R2).
  let resolveRouteReveal;
  const startRouteReveal = () => {
    resolveRouteReveal?.();
    resolveRouteReveal = undefined;
  };
  let advertisingCatalogLoad;
  let catalogLate = false;
  let lastHeaderWhiteSurface;
  let routeMarkHeld = false;
  // The scrolled-away header slides in when the veil opens: its mark and text wear the destination's color from the first visible frame (logo-route-crossfade R8).
  let routeHeaderSlidesIn = false;
  // Soft route: the header is in veil tone (bold text, CMYK mark) from the click until the destination page mounts
  // (logo-route-crossfade R1, R2; Espacio timing, owner 2026-11-15).
  let routeVeilInk = false;
  // Route header tone changes tween text color over 0.3s expo.out like Espacio's colorHeader (owner 2026-11-15); scroll tone changes stay immediate.
  let headerColorTween = false;
  let pageHeaderInk = false;
  let hardFallbackPending = false;
  let menuTimeline;
  let menuPageTween;
  let menuCloseTimer;
  let menuClosePromise;
  let resolveMenuClose;
  let localeSwitchPromise;
  const routeScrollPositions = new Map();
  // The history entry of the page on screen; undefined while a skipped page lies under the veil.
  let shownEntry;
  let pendingTraversal;
  let endReveal;
  let pendingLocaleNavigation;

  const getRouteLocale = () => document.documentElement.dataset.routeLocale;
  // Locomotive leaves the scroll to the browser on tablets and touch PCs, wide ones too: only this class says it moves the page itself.
  const scrollsSmooth = () => Boolean(pageState?.smoothScroll) && document.documentElement.classList.contains("has-scroll-smooth");
  const getPageScroll = () =>
    scrollsSmooth()
      ? Math.max(pageState.smoothScrollY, window.scrollY)
      : window.scrollY;
  const getPageChildren = () =>
    pageState ? [...pageState.container.children] : [];

  // Hero text (hero-typography R2): measure the longest line in em; CSS only shrinks the text when the frame width divided by this number is smaller than
  // the shared size, so resize needs no re-measure. Re-measure on language change or when fonts finish loading.
  const fitHeroLines = () => {
    document
      .querySelectorAll(".hero > .hero-content > :is(h1, p.hero-title):not(.hero-kicker), .legacy-copy h2")
      .forEach((title) => {
        title.setAttribute("data-hero-fit", "");
        // The hero wrapper may be scaling (zoom on page entry); convert the rect to layout px.
        const scale = title.getBoundingClientRect().width / (title.offsetWidth || 1) || 1;
        // One font size for the whole title: the longest line fits the frame, the two lines keep the same rhythm.
        const widths = [];
        title.querySelectorAll(":scope > :is(.hero-line-mask, .detail-hero-line-mask, .line-mask)").forEach((line) => {
          let left = Infinity;
          let right = -Infinity;
          const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          for (let text = walker.nextNode(); text; text = walker.nextNode()) {
            if (!text.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            const rect = range.getBoundingClientRect();
            left = Math.min(left, rect.left);
            right = Math.max(right, rect.right);
          }
          const size = Number.parseFloat(getComputedStyle(line).fontSize);
          if (right > left && size) widths.push((right - left) / scale / size);
        });
        if (!widths.length) return;
        // Leave 1%: hinting makes text width not shrink exactly in proportion to font size, so a line fitting tight to the frame could overflow by 1-2px.
        // Hero writes to hero-content so the kicker can read it too (detail.css); the legacy CTA writes to the h2 itself.
        const host = title.closest(".hero-content") || title;
        host.style.setProperty("--hero-line-em", (Math.max(...widths) * 1.01).toFixed(3));
        // Two partially nested lines like the EN home hero (hero-typography R2): the pair's line width is the sum of both lines minus 30% of the
        // short line; CSS pushes the two lines to the middle when the frame is wider than the pair.
        if (widths.length === 2) {
          const pair = widths[0] + widths[1] - 0.3 * Math.min(...widths);
          host.style.setProperty("--hero-pair-em", (pair * 1.01).toFixed(3));
        }
        // The kicker sits the same distance from the real ink top of line 1 in every hero, including text with stacked diacritics ("Ể"): the kicker is pulled down
        // by as many em as line 1 sits lower than "Ể" (detail.css).
        const firstLine = title.firstElementChild;
        if (host !== title && maskContext && firstLine) {
          const style = getComputedStyle(firstLine.querySelector("*") || firstLine);
          const size = Number.parseFloat(style.fontSize);
          maskContext.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const ink = maskContext.measureText(firstLine.textContent.trim().toLocaleUpperCase("vi")).actualBoundingBoxAscent;
          const drop = (maskContext.measureText("Ể").actualBoundingBoxAscent - ink) / size;
          if (size) host.style.setProperty("--hero-ink-drop", Math.max(0, drop).toFixed(3));
        }
      });
  };

  const measureTextMasks = () => {
    if (!maskContext) return;
    // Read everything first, then write: writing mask variables between getComputedStyle calls forces a style recalc per mask (phone).
    const overflows = [...document.querySelectorAll(textMaskSelector)].map((mask) => {
      const line = mask.firstElementChild || mask;
      const style = getComputedStyle(line);
      const fontSize = Number.parseFloat(style.fontSize);
      if (!fontSize) return undefined;
      maskContext.font =
        style.font ||
        `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const metrics = maskContext.measureText(line.textContent.trim());
      const capMetrics = maskContext.measureText("H");
      // Floor 0.24em: enough for the part of the text content box exceeding the line box (about 0.14em) plus the 0.1em lift of
      // .heritage-line / .line-mask > span, so the mask does not clip the text box on a short landscape screen.
      const topOverflow = Math.max(
        fontSize * 0.24,
        metrics.actualBoundingBoxAscent -
          capMetrics.actualBoundingBoxAscent +
          fontSize * 0.1 +
          4,
      );
      const bottomOverflow = Math.max(
        fontSize * 0.2,
        metrics.actualBoundingBoxDescent + 4,
      );
      return [mask, Math.ceil(topOverflow), Math.ceil(bottomOverflow)];
    });
    overflows.forEach((entry) => {
      if (!entry) return;
      const [mask, top, bottom] = entry;
      mask.style.setProperty("--mask-ink-overflow", `${Math.max(top, bottom)}px`);
      mask.style.setProperty("--mask-ink-overflow-top", `${top}px`);
      mask.style.setProperty("--mask-ink-overflow-bottom", `${bottom}px`);
    });
  };
  // Hidden position of a text line in the mask: dropped fully below the clip-path edge (mask bottom, bottom ink, fixed shadow zone
  // --text-shadow-reach). Dropping only 2em lets small text (portal kicker) show the top of the glyphs through the 12px shadow zone.
  // Bound 0.6em + 8px covers the ink measured later by measureTextMasks; large text still takes 2em as before.
  const maskHiddenY = (_, line) => {
    const size = Number.parseFloat(getComputedStyle(line).fontSize) || 16;
    const mask = line.parentElement;
    if (!mask?.matches(textMaskSelector)) return 2 * size;
    mask.classList.add("is-text-masked");
    const reach = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--text-shadow-reach"),
    ) || 0;
    return Math.max(2 * size, mask.offsetHeight + 0.6 * size + 8 + reach);
  };
  // Text back in place: reopen the shadow zone below the mask, the shadow fades in over 0.6s (owner 2026-10-26).
  const openTextMask = (line) => {
    const mask = line.parentElement;
    if (!mask?.classList.contains("is-text-masked")) return;
    mask.classList.remove("is-text-masked");
    mask.animate([{ textShadow: "none" }, {}], { duration: 600, easing: "ease-out" });
  };
  // onComplete of the reveal tween.
  function openTextMasks() {
    this.targets().forEach(openTextMask);
  }
  // Shared text motion (hero-typography spec, design-system motion.md). vars override the defaults; vars.from turns the tween into fromTo.
  const revealLines = (lines, { from, ...vars } = {}) => {
    const to = { y: "-0.1em", duration: 1.9, ease: "power4.out", stagger: 0.1, onComplete: openTextMasks, ...vars };
    return from ? gsap.fromTo(lines, from, to) : gsap.to(lines, to);
  };
  const revealWords = (words, vars = {}) =>
    gsap.to(words, { opacity: 1, duration: 1, ease: "expo.out", stagger: 0.2, ...vars });
  // Calls callback(target) the first time each element intersects, then stops watching it. Returns the observer for cleanup.
  const onceInView = (elements, callback, options) => {
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      callback(entry.target);
      observer.unobserve(entry.target);
    }), options);
    elements.forEach((element) => element && observer.observe(element));
    return observer;
  };
  // Motto (page-home R7): the ink of a character in the column of the adjacent line's image must be at least
  // max(0.1em, 6px) from the image; if short, only that pair of lines is spread. Ink per character is measured with canvas, text positions
  // are taken at the animation's end state (.heritage-line lifts 0.1em when motion is on).
  const fitHeritageGaps = () => {
    if (!maskContext) return false;
    const root = document.documentElement;
    const lift = root.classList.contains("motion-enabled") && !root.classList.contains("motion-fallback") ? 0.1 : 0;
    let changed = false;
    document.querySelectorAll(".heritage-rows").forEach((rowsRoot) => {
      const rows = [...rowsRoot.querySelectorAll(".heritage-row")];
      const before = rows.map((row) => row.style.cssText);
      rows.forEach((row) => {
        row.style.removeProperty("margin-top");
        row.style.removeProperty("row-gap");
      });
      const images = [];
      const inks = [];
      rows.forEach((row, rowIndex) => {
        row.querySelectorAll(".heritage-image").forEach((image) => {
          // Center from the rect, size from the layout box to drop the scale during reveal.
          const { left, top, width, height } = image.getBoundingClientRect();
          const dx = (width - image.offsetWidth) / 2;
          const dy = (height - image.offsetHeight) / 2;
          images.push({ row: rowIndex, left: left + dx, right: left + width - dx, top: top + dy, bottom: top + height - dy });
        });
        row.querySelectorAll(".heritage-text").forEach((mask) => {
          const line = mask.querySelector(".heritage-line");
          if (!line) return;
          const style = getComputedStyle(line);
          const fontSize = Number.parseFloat(style.fontSize);
          maskContext.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          // Drop the text line's running transform, replacing it with the final position.
          const shift = line.getBoundingClientRect().top - mask.getBoundingClientRect().top + lift * fontSize;
          const range = document.createRange();
          [...line.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).forEach((node) => {
            const text = node.textContent;
            for (let index = 0; index < text.length; index += 1) {
              if (!text[index].trim()) continue;
              range.setStart(node, index);
              range.setEnd(node, index + 1);
              const box = range.getBoundingClientRect();
              // Motto is always text-transform uppercase.
              const metrics = maskContext.measureText(text[index].toUpperCase());
              const baseline = box.top - shift + metrics.fontBoundingBoxAscent;
              const top = baseline - metrics.actualBoundingBoxAscent;
              inks.push({ row: rowIndex, left: box.left, right: box.right, top, bottom: baseline + metrics.actualBoundingBoxDescent });
            }
          });
        });
      });
      const marginAdd = rows.map(() => 0);
      const rowGapAdd = rows.map(() => 0);
      images.forEach((image) => {
        const fontSize = Number.parseFloat(getComputedStyle(rows[image.row]).fontSize);
        // +1px for the antialiased edge of the diacritic.
        const need = Math.max(0.1 * fontSize, 6) + 1;
        inks.forEach((ink) => {
          if (ink.right <= image.left || ink.left >= image.right) return;
          const below = ink.top + ink.bottom > image.top + image.bottom;
          const add = need - (below ? ink.top - image.bottom : image.top - ink.bottom);
          if (add <= 0) return;
          const upper = below ? image.row : ink.row;
          const lower = below ? ink.row : image.row;
          // Same row is a wrapped line on phone: spread the row's row-gap; different row: spread the lower row's margin.
          if (upper === lower) rowGapAdd[upper] = Math.max(rowGapAdd[upper], add);
          else if (lower === upper + 1) marginAdd[lower] = Math.max(marginAdd[lower], add);
        });
      });
      rows.forEach((row, index) => {
        const style = getComputedStyle(row);
        if (marginAdd[index]) row.style.marginTop = `${Number.parseFloat(style.marginTop) + marginAdd[index]}px`;
        if (rowGapAdd[index]) row.style.rowGap = `${(Number.parseFloat(style.rowGap) || 0) + rowGapAdd[index]}px`;
        if (row.style.cssText !== before[index]) changed = true;
      });
    });
    return changed;
  };
  let textMaskFrame;
  let heroFitPending = false;
  // Merge calls in the same frame (font loadingdone, layout update, page change) into one measure pass.
  // Layout update does not re-measure hero text (see fitHeroLines): measuring forces a whole-page style recalc, a long task when opening detail on phone.
  const scheduleTextMaskMeasurement = (fitHero = true) => {
    heroFitPending ||= Boolean(fitHero);
    if (textMaskFrame) return;
    textMaskFrame = window.requestAnimationFrame(() => {
      textMaskFrame = undefined;
      if (heroFitPending) fitHeroLines();
      heroFitPending = false;
      measureTextMasks();
      // When the motto line gap changes, page height changes: update smooth scroll and header tone.
      if (fitHeritageGaps()) requestLayoutUpdate();
    });
  };

  const translateTree = (root, language) => {
    const textNodes = [
      ...(root.matches?.("[data-en]") ? [root] : []),
      ...root.querySelectorAll("[data-en]"),
    ];
    textNodes.forEach((node) => {
      if (!originalText.has(node)) {
        originalText.set(node, node.dataset.vi ?? node.textContent.trim());
      }
      node.textContent =
        language === "en" ? node.dataset.en : node.dataset.vi ?? originalText.get(node);
    });
    [
      ["aria-label", "enAriaLabel"],
      ["alt", "enAlt"],
      ["content", "enContent"],
      // Advertising cluster page link: the EN slug differs from the VI slug so it cannot be changed with just the locale prefix.
      ["href", "enHref"],
    ].forEach(([attribute, dataKey]) => {
      const nodes = [
        ...(root.matches?.(`[data-en-${attribute}]`) ? [root] : []),
        ...root.querySelectorAll(`[data-en-${attribute}]`),
      ];
      nodes.forEach((node) => {
        let values = originalAttributes.get(node);
        if (!values) {
          values = new Map();
          originalAttributes.set(node, values);
        }
        const viDataKey = `vi${dataKey.slice(2)}`;
        if (!values.has(attribute)) {
          values.set(
            attribute,
            node.dataset[viDataKey] ?? node.getAttribute(attribute),
          );
        }
        node.setAttribute(
          attribute,
          language === "en"
            ? node.dataset[dataKey]
            : node.dataset[viDataKey] ?? values.get(attribute),
        );
      });
    });
  };

  const updateLanguageControls = () => {
    document.querySelectorAll("[data-language-option]").forEach((link) => {
      const active = link.dataset.languageOption === currentLanguage;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  };

  const applyLanguage = (language, persist = true, translate = true) => {
    currentLanguage = language === "en" ? "en" : "vi";
    if (translate) window.TruongThinhDetail?.revertSplitText?.();
    document.documentElement.lang = currentLanguage;
    if (translate) translateTree(document.documentElement, currentLanguage);
    updateLanguageControls();
    if (persist) {
      try {
        window.localStorage.setItem("tt-lang", currentLanguage);
      } catch {}
    }
    pageState?.smoothScroll?.update();
    window.dispatchEvent(
      new CustomEvent("languagechange", {
        detail: { language: currentLanguage },
      }),
    );
    scheduleTextMaskMeasurement();
    if (!translate) return Promise.resolve();
    return Promise.resolve(document.fonts?.ready)
      .catch(() => undefined)
      .then(() => window.TruongThinhDetail?.rebuildSplitText?.());
  };

  const setLanguageFromDocument = () => {
    const routeLocale = getRouteLocale();
    const translatedByServer = routeLocale === "vi" || routeLocale === "en";
    if (translatedByServer) {
      currentLanguage = routeLocale;
    } else {
      try {
        currentLanguage =
          window.localStorage.getItem("tt-lang") === "en" ? "en" : "vi";
      } catch {
        currentLanguage = "vi";
      }
    }
    applyLanguage(currentLanguage, false, !translatedByServer);
  };

  // Logo text, nav, hamburger change color immediately on a section tone change (owner 2026-11-09); a page transition tweens them 0.3s expo.out
  // (headerColorTween, logo-route-crossfade R1, R2); on collapse and open the header reel shows each color on its side of the edge.
  const colorHeader = (color) => {
    currentHeaderColor = color;
    const texts = header.querySelectorAll("#header-logo, .desktop-nav a, .menu-button");
    const lines = header.querySelectorAll(".menu-button line");
    if (hasGsap) gsap.killTweensOf([...texts, ...lines], "color,stroke");
    if (headerColorTween && env.animate()) {
      gsap.to(texts, { color, duration: headerBeat, ease: "expo.out" });
      gsap.to(lines, { stroke: color, duration: headerBeat, ease: "expo.out" });
      return;
    }
    texts.forEach((target) => target.style.setProperty("color", color));
    lines.forEach((target) => target.style.setProperty("stroke", color));
  };

  /**
   * @param {DOMRect | null} beforeRect
   */
  function playHeaderLockupScaleMotion(beforeRect) {
    if (
      env.reduced() ||
      !hasGsap ||
      !(headerLogo instanceof HTMLElement) ||
      !beforeRect
    ) {
      return;
    }
    const afterRect = headerLogo.getBoundingClientRect();
    const sizeChanged =
      Math.abs(beforeRect.width - afterRect.width) > 0.5 ||
      Math.abs(beforeRect.height - afterRect.height) > 0.5;
    if (!sizeChanged || afterRect.width <= 0 || afterRect.height <= 0) return;

    gsap.killTweensOf(headerLogo, "transform");
    // The logo's WAAPI intro covers the inline transform of FLIP; beforeRect already includes the intro scale.
    headerLogo.getAnimations()
      .filter((animation) => animation.effect?.getKeyframes().some((frame) => "transform" in frame))
      .forEach((animation) => animation.cancel());
    gsap.fromTo(
      headerLogo,
      {
        x: beforeRect.left - afterRect.left,
        y: beforeRect.top - afterRect.top,
        scaleX: beforeRect.width / afterRect.width,
        scaleY: beforeRect.height / afterRect.height,
        transformOrigin: "top left",
      },
      {
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        duration: headerBeatNow,
        ease: "expo.out",
        overwrite: "auto",
        clearProps: "transform",
      },
    );
  }

  const headerSlideTargets = () =>
    [...header.querySelectorAll(".desktop-nav, [data-menu-open] svg")].filter((el) => el instanceof Element);

  function playHeaderSlideMotion(before) {
    if (!env.animate() || !before) return;
    before.forEach(([el, top]) => {
      const dy = top - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 0.5) return;
      gsap.fromTo(el, { y: dy }, { y: 0, duration: headerBeatNow, ease: "expo.out", overwrite: "auto", clearProps: "y" });
    });
  }

  // The collapsed header's bottom line fades where it stands while the white background changes at once (owner 2026-12-26). Height 0: no fade.
  let headerLine;
  const fadeHeaderLine = (collapsed, heightBefore) => {
    const from = headerLine?.playState === "running"
      ? getComputedStyle(header, "::before").borderBottomColor
      : collapsed ? "transparent" : "var(--rule)";
    headerLine?.cancel();
    if (!heightBefore) return;
    const line = collapsed ? {} : { opacity: 1, background: "transparent", bottom: `${header.offsetHeight - heightBefore}px` };
    headerLine = header.animate(
      [{ ...line, borderBottomColor: from }, { ...line, borderBottomColor: collapsed ? "var(--rule)" : "transparent" }],
      { pseudoElement: "::before", duration: headerBeatNow * 1000 },
    );
  };

  // Header reel (brand.md Motion, owner 2026-12-24): on collapse and open while scrolling, a white surface sweeps out of the logo and back into it behind
  // an edge parallel to the mark's strips. The surface carries an ink and CMYK copy of the header, held still by the inverse transform, so every
  // letter and strip changes color exactly where the edge crosses it. Every run starts from where the header stands on screen, so turning round midway
  // goes back without a jump. One GSAP tween places every layer in the same frame: as separate compositor animations they started a frame or two apart
  // and the white surface blinked (owner 2026-12-24).
  // The surface box starts this far above and left of the header (style.css .header-reel), so its slanted top and left side stay off screen.
  const reelBleed = 300;
  let headerReel;
  const finishHeaderReel = () => {
    if (!headerReel) return;
    headerReel.tween.kill();
    reelParts(header).forEach((part) => part.style.removeProperty("transform"));
    headerReel.layer.remove();
    header.classList.remove("is-reel", "is-reel-ink");
    headerReel = undefined;
  };
  const reelParts = (root) => [".brand", ".desktop-nav", ".menu-button svg"].map((selector) => root.querySelector(selector));
  // Part boxes and surface height of the current layout, from the header's corner (the header itself may be sliding). At its tallest the surface leaves
  // the large logo the same room above and below (owner 2026-11-09), so it reaches below the open header.
  const measureReel = () => {
    const corner = header.getBoundingClientRect();
    const top = Number.parseFloat(getComputedStyle(header).paddingTop) || 0;
    return {
      parts: reelParts(header).map((part) => {
        const box = part.getBoundingClientRect();
        return { x: box.left - corner.left, y: box.top - corner.top, width: box.width, height: box.height };
      }),
      height: Math.max(header.offsetHeight, 2 * top + headerLogo.offsetHeight),
      ink: currentHeaderColor !== "#ffffff",
    };
  };
  // Before the layout changes: the state being left, without a header transform still running (intro, route FLIP).
  const leaveHeaderState = () => {
    if (headerReel) return null;
    pageState?.headerIntro?.progress(1);
    const moving = [headerLogo, ...headerSlideTargets()];
    gsap.killTweensOf(moving, "x,y,scaleX,scaleY,transform");
    gsap.set(moving, { clearProps: "transform" });
    return measureReel();
  };
  const buildHeaderReel = (open, shut) => {
    const layer = document.createElement("div");
    layer.className = "header-reel";
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML = "<div><div></div></div>";
    const surface = /** @type {HTMLElement} */ (layer.firstElementChild);
    const copy = /** @type {HTMLElement} */ (header.cloneNode(true));
    copy.querySelectorAll(".brand-lockup__mark-flip").forEach((flip) => flip.remove());
    [copy, ...copy.querySelectorAll("*")].forEach((node) =>
      ["id", "href", "style", "data-site-header", "data-menu-open"].forEach((name) => node.removeAttribute(name)));
    const width = header.getBoundingClientRect().width;
    surface.style.width = `${width + reelBleed}px`;
    surface.style.height = `${shut.height + reelBleed}px`;
    copy.style.width = getComputedStyle(header).width;
    surface.firstElementChild.append(copy);
    header.append(layer);
    header.classList.add("is-reel");
    header.classList.toggle("is-reel-ink", open.ink);
    headerReel = { layer, surface, copy, open, shut, width, tween: undefined, step: 0, large: 0 };
  };
  const playHeaderReel = (collapsed, left) => {
    if (left) {
      const reached = measureReel();
      buildHeaderReel(collapsed ? left : reached, collapsed ? reached : left);
      // Where the header stands: `step`, the edge's place in time from behind the logo (0) to the far side (1), and `large`, from the collapsed size (0) to
      // the open size (1).
      Object.assign(headerReel, collapsed ? { step: 0, large: 1 } : { step: 1, large: 0 });
    }
    const reel = headerReel;
    const { surface, copy, open, shut, width } = reel;
    reel.tween?.kill();
    copy.className = `site-header is-ink is-brand-color${collapsed ? " is-collapsed" : ""}`;
    const layout = collapsed ? shut : open;
    const parts = [header, copy].flatMap((root) => reelParts(root).map((part, index) => ({ part, scales: !index, own: layout.parts[index], small: shut.parts[index], big: open.parts[index] })));
    // The strips lean 60 degrees.
    const lean = 1 / Math.sqrt(3);
    const hidden = open.height * lean;
    // The edge goes by place, not evenly (owner 2026-12-24): one slow speed across the logo and a little past it, then faster and faster to the far side.
    // Opening is the same in reverse. The slow part takes 60% of the time, more on a phone, where the logo fills half the way and the rest must still speed up.
    const [logo] = open.parts;
    const slowWay = logo.x + logo.width * 1.15 - (open.height - logo.y - logo.height / 2) * lean + hidden;
    const fastWay = width + hidden - slowWay;
    const slowTime = Math.max(0.6, 1 / (1 + fastWay / slowWay / 2));
    const edge = (step) => {
      const late = Math.max(0, step - slowTime) / (1 - slowTime);
      const steady = (slowWay / slowTime) * (1 - slowTime);
      return (slowWay / slowTime) * Math.min(step, slowTime) + steady * late + (fastWay - steady) * late * late - hidden;
    };
    const draw = () => {
      const { step, large } = reel;
      const drop = large * (open.height - shut.height);
      // The corner lies on the slanted line at the open height; a shorter surface moves it along that line.
      const corner = edge(step) + (open.height - shut.height - drop) * lean - width;
      surface.style.transform = `translate(${corner}px, ${drop}px) skewX(-30deg)`;
      surface.firstElementChild.style.transform = `skewX(30deg) translate(${-corner}px, ${-drop}px)`;
      parts.forEach(({ part, scales, own, small, big }) => {
        const mix = (key) => small[key] + (big[key] - small[key]) * large;
        part.style.transform = `translate(${mix("x") - own.x}px, ${mix("y") - own.y}px) scale(${scales ? mix("height") / own.height : 1})`;
      });
    };
    draw();
    const from = { step: reel.step, large: reel.large };
    const run = { done: 0 };
    const eased = gsap.parseEase("expo.out");
    reel.tween = gsap.to(run, {
      id: "header-reel",
      done: 1,
      // Turned round midway, only the way back is left to run.
      duration: headerBeatNow * (collapsed ? 1 - from.step : from.step),
      ease: "none",
      onUpdate: () => {
        reel.step = from.step + ((collapsed ? 1 : 0) - from.step) * run.done;
        reel.large = from.large + ((collapsed ? 0 : 1) - from.large) * eased(run.done);
        draw();
      },
      onComplete: finishHeaderReel,
    });
  };

  // The page end (site-shell R14) starts with its top margin, where the content above it ends. Its height is the screen minus the footer, which
  // is as tall as its text; written only on change.
  const fitPageEnd = (container) => {
    const end = container.querySelector("[data-page-end]");
    const footer = container.querySelector(".site-footer");
    if (end && footer) {
      const footerHeight = `${footer.getBoundingClientRect().height}px`;
      if (end.style.getPropertyValue("--footer-height") !== footerHeight) end.style.setProperty("--footer-height", footerHeight);
    }
    return end;
  };
  // Before the page's scripts mount, so its picture keeps the box it is drawn with.
  fitPageEnd(document);
  const measurePageEnd = () => {
    const end = fitPageEnd(pageState.container);
    pageEndTop = end ? pageTop(end) - Number.parseFloat(getComputedStyle(end).marginTop) : undefined;
    const heroPicture = pageState.container.querySelector(".hero:has(.hero-slides, .hero-photo)");
    heroPictureBottom = heroPicture ? pageTop(heroPicture) + heroPicture.offsetHeight : 0;
  };

  const updateToneRanges = () => {
    if (!pageState) {
      toneRanges = [];
      return;
    }
    measurePageEnd();
    const scrollY = getPageScroll();
    toneRanges = [
      ...pageState.container.querySelectorAll("[data-header-tone]"),
    ].map((section) => {
      const rect = section.getBoundingClientRect();
      return {
        bottom: rect.bottom + scrollY,
        section,
        top: rect.top + scrollY,
      };
    });
  };

  const showHeader = () => {
    header.classList.remove("is-hidden", "is-scroll-away");
    headerOffset = 0;
    header.style.removeProperty("transform");
  };

  // Header beat (brand.md Motion): the reel, and on a route the logo FLIP and navbar, run expo.out. A tone change without collapse (white-background
  // section): the mark flips after 0.1s, 0.1s is also the nav stagger beat during the intro.
  const headerBeat = 0.3;
  const headerSettle = 0.1;
  // The collapse and open beat follows scroll speed (owner 2026-12-13): a slow drag runs it long, a flick or a jump short; an ordinary wheel step stays near 0.3s.
  // Speed is px/ms, smoothed over the last frames; the first frame after idle counts as one frame so a resting page does not read as a crawl.
  let headerBeatNow = headerBeat;
  let scrollSample;
  const sampleScrollSpeed = (scrollY) => {
    const now = performance.now();
    // Several updates in one frame (scroll event and a direct call) share the frame's sample.
    if (scrollSample && now - scrollSample.at < 8) return scrollSample.speed;
    const dt = scrollSample ? Math.min(now - scrollSample.at, 34) : 16;
    const speed = scrollSample ? Math.abs(scrollY - scrollSample.y) / Math.max(dt, 1) : 0;
    const smoothed = scrollSample && now - scrollSample.at < 100 ? (scrollSample.speed + speed) / 2 : speed;
    scrollSample = { at: now, y: scrollY, speed: smoothed };
    return smoothed;
  };
  const beatForSpeed = (speed) => Math.min(0.45, Math.max(0.24, 0.5 - 0.1 * speed));
  // A route changes the mark at once (updateHeader, tweenRouteHeader).
  let headerMarkLeadFor = headerSettle;
  const paintHeaderSurface = (ink, collapsed) => {
    header.classList.toggle("is-ink", ink);
    header.classList.toggle("is-logo-ink", collapsed);
    header.classList.toggle("is-surface", collapsed);
    const color = ink ? "#2f2f2f" : "#ffffff";
    if (color !== currentHeaderColor) colorHeader(color);
  };
  // Over a hero picture the PC header collapses once the page moves down 4px and opens on the way up from 100px (owner 2026-12-26). `turn` is the
  // farthest scroll since it last changed; a page restored between the two marks starts collapsed.
  const collapsesOverPicture = (scrollY) => {
    const turn = pageState?.headerTurn ?? { collapsed: false, y: 0 };
    const collapsed = scrollY > (turn.collapsed ? Math.max(4, turn.y - 4) : turn.y + 4);
    const y = collapsed !== turn.collapsed ? scrollY : Math[collapsed ? "max" : "min"](turn.y, scrollY);
    if (pageState) pageState.headerTurn = { collapsed, y };
    return collapsed;
  };
  const updateHeader = (scrollY = getPageScroll()) => {
    const routeTransitionActive =
      document.body.classList.contains("is-transitioning") ||
      document.documentElement.classList.contains("route-enter");
    const overPicture = heroPictureBottom > 0 && !headerStays();
    const probeY = scrollY + Math.min(80, window.innerHeight * 0.12);
    const activeSection = toneRanges.find(
      ({ top, bottom }) => top <= probeY && bottom > probeY,
    )?.section;
    // Advertising photo detail has no hero so the header is always collapsed (advertising-detail R10).
    const collapsed = (overPicture && collapsesOverPicture(scrollY)) || scrollY > 100 || document.body.classList.contains("is-detail");
    // The page's own tone, ignoring the route pin layer; playRouteEnter reads it to change the mark when the veil opens.
    pageHeaderInk = collapsed || activeSection?.dataset.headerTone === "ink";
    // Soft route (routeMarkHeld): veil tone from the click until the destination page mounts; direct entry: until the destination page is ready.
    const ink = (routeTransitionActive && (routeMarkHeld ? routeVeilInk : !routeDestinationReady)) || pageHeaderInk;
    const collapsedChanged =
      lastHeaderCollapsed !== undefined && lastHeaderCollapsed !== collapsed;
    const scrollSpeed = sampleScrollSpeed(scrollY);
    // Opening and collapsing run the same beat (owner 2026-12-13).
    if (collapsedChanged) headerBeatNow = beatForSpeed(scrollSpeed);
    // Only scrolling plays the reel: under a route veil the header changes tone with the route (logo-route-crossfade). A PC page without a hero picture
    // resizes the logo and nav and fades the bottom line, no reel; a header that is off screen changes at once (owner 2026-12-26).
    const scrolls = collapsedChanged && env.animate() && !routeTransitionActive && !routeMarkHeld;
    const away = scrolls && header.getBoundingClientRect().bottom <= 1;
    const reels = scrolls && !away && (overPicture || headerStays());
    const left = reels ? leaveHeaderState() : null;
    const logoBeforeRect =
      collapsedChanged && headerLogo instanceof HTMLElement
        ? headerLogo.getBoundingClientRect()
        : null;
    // Padding changes immediately (no layout transition); nav and menu button slide by transform from the old position.
    const slideBefore = collapsedChanged ? headerSlideTargets().map((el) => [el, el.getBoundingClientRect().top]) : null;
    const heightBefore = scrolls && !away && !reels ? header.offsetHeight : 0;
    // The boxes above hold a resize still running; the new one starts from them.
    if (scrolls && !reels) leaveHeaderState();
    header.classList.toggle("is-collapsed", collapsed);
    if (scrolls) fadeHeaderLine(collapsed, heightBefore);
    paintHeaderSurface(ink, collapsed);
    if (collapsedChanged) headerMarkLeadFor = 0;
    if (!routeMarkHeld && (activeSection || routeTransitionActive || collapsed)) {
      // The reel recolors the mark itself.
      syncHeaderBrandSurface(ink, !reels);
    }
    headerMarkLeadFor = headerSettle;
    if (collapsedChanged) headerFollowStale = true;
    if (reels) {
      playHeaderReel(collapsed, left);
    } else if (collapsedChanged) {
      finishHeaderReel();
      if (!away) {
        playHeaderLockupScaleMotion(logoBeforeRect);
        playHeaderSlideMotion(slideBefore);
      }
    }
    lastHeaderCollapsed = collapsed;

    const pageHeight = document.documentElement.scrollHeight;
    const maxScroll = Math.max(0, pageHeight - window.innerHeight);
    // Floating CTA only on the first screen: the end of each page already has its own Zalo button (home invitation,
    // `.detail-cta`) so the floating button does not repeat there (owner 12/10). Also hidden when the footer enters the
    // viewport (short pages like 404) so the footer does not have to reserve a button lane.
    const footerTop =
      toneRanges.find(({ section }) => section.classList.contains("site-footer"))?.top ?? Infinity;
    const nextCtaShown = scrollY <= window.innerHeight && scrollY + window.innerHeight <= footerTop;
    if (nextCtaShown !== pageState?.floatingCtaShown) {
      if (pageState) pageState.floatingCtaShown = nextCtaShown;
      floatingCta?.classList.toggle("show", nextCtaShown);
    }
    if (pageState?.scrollCue instanceof HTMLElement) {
      const cueHidden = scrollY > 200;
      pageState.scrollCue.classList.toggle("is-hidden", cueHidden);
      pageState.scrollCue.tabIndex = cueHidden ? -1 : 0;
    }

    const settledY = Math.max(0, Math.min(scrollY, maxScroll));
    atPageEnd = pageEndTop !== undefined && maxScroll > 0 && scrollY >= maxScroll - 2;
    if (routeTransitionActive) {
      // Soft route: pinHeaderForRoute decides at the click; a scrolled-away header waits for playRouteEnter.
      if (!routeInFlight) showHeader();
    } else if (document.body.classList.contains("menu-open")) {
      // Scroll locked: the header stays as it is.
    } else if (headerStays()) {
      showHeader();
    } else {
      // The header scrolls away with the page like content (owner 2026-11-23 on Advertising detail, 2026-12-26 everywhere), over a hero
      // picture once the picture's bottom edge touches it. Once gone it is is-hidden, so the mouse at the top edge (forceShow) and the page
      // end slide it in; scrolling up mid-page does not show it (owner 2026-11-22).
      if (headerFollowStale) {
        headerFollowHeight = header.offsetHeight;
        headerFollowStale = false;
      }
      const start = Math.max(0, heroPictureBottom - headerFollowHeight);
      headerOffset = atHeaderEnd(settledY, pageHeight) ? 0 : Math.min(Math.max(0, settledY - start), headerFollowHeight);
      const gone = headerOffset >= headerFollowHeight;
      // Called out or let go while partly off, it glides; once that ends it moves with the page again.
      if (header.classList.contains("is-gliding") && !header.getAnimations().some((run) => run.transitionProperty === "transform")) {
        header.classList.remove("is-gliding");
      }
      header.classList.toggle("is-hidden", gone);
      header.classList.toggle("is-scroll-away", headerOffset > 0 && !gone);
      if (headerOffset && !gone) header.style.transform = `translateY(${-headerOffset}px)`;
      else header.style.removeProperty("transform");
    }
    ticking = false;
  };

  const requestHeaderUpdate = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => updateHeader());
  };
  const headerMark = header.querySelector(".brand-lockup__mark");
  const headerMarkPaths = [...(headerMark?.querySelectorAll("path") || [])];
  const markBlack = headerMarkPaths.map(() => "rgb(43, 42, 41)");
  let headerMarkFlip;
  // Flip axis of each strip: the midpoint of the strip's foot segment, in path coordinates. The line through this point parallel to the triangle's left edge
  // also passes through the midpoint of the strip's right edge. Cached by `d` because snapBrandMark may rebuild the path.
  const bandAxis = new Map();
  const readBandAxis = (path) => {
    const d = path.getAttribute("d");
    if (!bandAxis.has(d)) {
      const length = path.getTotalLength();
      const points = Array.from({ length: 97 }, (_, step) => path.getPointAtLength((length * step) / 96));
      const base = Math.max(...points.map((point) => point.y));
      const foot = points.filter((point) => base - point.y < 0.5).map((point) => point.x);
      bandAxis.set(d, [(Math.min(...foot) + Math.max(...foot)) / 2, base]);
    }
    return bandAxis.get(d);
  };
  // Currently displayed color of each strip mid-flip: a strip whose new face has just turned out takes the new color, otherwise the old one.
  const readFlipFaces = () => headerMarkFlip.bands.map(({ front, back }) => {
    const timing = front.getAnimations()[0]?.effect.getComputedTiming();
    return timing && timing.progress !== null && timing.progress < 1 ? front.dataset.fill : back.dataset.fill;
  });
  const stopHeaderMarkFlip = () => {
    if (!headerMarkFlip) return;
    headerMarkFlip.root.remove();
    headerMark.style.removeProperty("visibility");
    headerMarkFlip = undefined;
  };
  // Remove the flip layer when all faces finish running. Each rewind increments `gen`, and the old wait is ignored.
  // Flip done: remove the flip layer, or if midway the target color switches to a third color (`flip.next`), flip on from the color just reached,
  // after the header beat of that change ends.
  const advanceHeaderMarkFlip = (flip) => {
    if (headerMarkFlip !== flip) return;
    const next = flip.next;
    if (!next) {
      stopHeaderMarkFlip();
      return;
    }
    const wait = next.at - performance.now();
    if (wait > 0 && hasGsap) {
      gsap.delayedCall(wait / 1000, () => advanceHeaderMarkFlip(flip));
      return;
    }
    stopHeaderMarkFlip();
    flipHeaderMark(flip.dest, next.target, next.backward);
  };
  const settleHeaderMarkFlip = (flip) => {
    const gen = flip.gen;
    Promise.all(flip.animations.map((animation) => animation.finished)).then(
      () => flip.gen === gen && advanceHeaderMarkFlip(flip),
      () => {},
    );
  };
  // A flip pass is a motion segment running forward (`front` to `back`, cyan first) or backward (`back` to `front`, black first).
  // Changing the target back to the other end mid-flip: rewind immediately from where it stands, like a tape rewind (owner 2026-11-09).
  const runHeaderMarkFlip = (flip, rate) => {
    flip.next = undefined;
    flip.dest = rate > 0 ? flip.back : flip.front;
    if (flip.animations[0].playbackRate === rate) return;
    flip.animations.forEach((animation) => animation.reverse());
    flip.gen += 1;
    settleHeaderMarkFlip(flip);
  };
  // Strip face shadow while tilted: color and maximum strength, reached when the face turns edge-on (90 degrees).
  const headerFlipShade = "#000";
  const headerFlipShadeMax = 0.5;
  // Build the flip layer and flip each strip from `from` to `target`. `backward` (to white): build the flip pass from `target` to `from`
  // then run backward from the end, so black flips first and cyan last, exactly white to CMYK rewound (owner 2026-11-09).
  const flipHeaderMark = (from, target, backward) => {
    const front = backward ? target : from;
    const back = backward ? from : target;
    // The flip layer frame coincides with the mark frame, computed as a % of #header-logo: the ratio does not depend on the running FLIP scale,
    // and when the header collapses or opens mid-flip the layer scales with the lockup instead of keeping the old size and overflowing the header.
    const logoRect = headerLogo.getBoundingClientRect();
    const markRect = headerMark.getBoundingClientRect();
    const box = headerMark.getBBox();
    const width = (markRect.width / logoRect.width) * headerLogo.offsetWidth;
    const percent = (value, whole) => `${(value / whole) * 100}%`;
    const root = document.createElement("span");
    root.className = "brand-lockup__mark-flip";
    root.setAttribute("aria-hidden", "true");
    Object.assign(root.style, {
      left: percent(markRect.left - logoRect.left, logoRect.width),
      top: percent(markRect.top - logoRect.top, logoRect.height),
      width: percent(markRect.width, logoRect.width),
      height: percent(markRect.height, logoRect.height),
    });
    // Each face has an extra shadow layer of the strip's shape: darkening as the face turns edge-on, brightening again as it turns toward the viewer (owner 2026-11-09:
    // a thin strip rotating about its vertical axis looks like a sweep, the shadow gives the eye depth). The shadow runs opacity only.
    const svg = (fill, d) => `<svg viewBox="${box.x} ${box.y} ${box.width} ${box.height}"><path fill="${fill}" d="${d}"/></svg>`;
    const face = (path, fill) => {
      const layer = document.createElement("span");
      layer.dataset.fill = fill;
      const d = path.getAttribute("d");
      layer.innerHTML = `${svg(fill, d)}<span>${svg(headerFlipShade, d)}</span>`;
      return layer;
    };
    const bands = headerMarkPaths.map((path, index) => {
      const [axisX, axisY] = readBandAxis(path);
      const origin = `${((axisX - box.x) / box.width) * 100}% ${((axisY - box.y) / box.height) * 100}%`;
      const band = document.createElement("span");
      // The perspective sits right on each strip's axis, the strip flips in place; perspective size follows the mark size.
      band.style.perspective = `${width * 6}px`;
      band.style.perspectiveOrigin = origin;
      const frontFace = face(path, front[index]);
      const backFace = face(path, back[index]);
      frontFace.style.transformOrigin = backFace.style.transformOrigin = origin;
      band.append(frontFace, backFace);
      root.append(band);
      return { front: frontFace, back: backFace };
    });
    // An SVG cannot contain an HTML layer; the flip layer sits inside #header-logo so it takes the same FLIP scale.
    headerLogo.prepend(root);
    headerMark.style.visibility = "hidden";
    const flip = { root, bands, front, back, dest: target, gen: 0, animations: [] };
    headerMarkFlip = flip;
    // Axis parallel to the triangle's left edge (up at 60 degrees). DOM: black, yellow, magenta, cyan; cyan flips first, each strip offset by `stagger`.
    // All faces end at the pass's final mark (endDelay), so whether running backward from the end or rewinding midway the strips
    // keep exactly the same offset, in reverse order. Tempo (owner 2026-12-13): the mark lagged the text by ~0.3s and took ~1s, now 0.41s.
    const stagger = 50;
    const half = 130;
    const total = (bands.length - 1) * stagger + 2 * half;
    const turn = (angle) => `rotate3d(0.5, -0.866, 0, ${angle}deg)`;
    const shade = (layer, keyframes, timing) => flip.animations.push(layer.lastElementChild.animate(keyframes, timing));
    bands.forEach(({ front, back }, index) => {
      const delay = (bands.length - 1 - index) * stagger;
      // The back face uses exactly the mirrored curve of the front face, same duration: running backward looks like running forward, no stall at the start of the pass.
      // A cubic ease-in moves from the first frames; the old quartic-like curve sat still for about half the face.
      const frontTiming = { delay, duration: half, endDelay: total - delay - half, easing: "cubic-bezier(0.32, 0, 0.67, 0)", fill: "both" };
      const backTiming = { delay: delay + half, duration: half, endDelay: total - delay - 2 * half, easing: "cubic-bezier(0.33, 1, 0.68, 1)", fill: "both" };
      shade(front, [{ opacity: 0 }, { opacity: headerFlipShadeMax }], frontTiming);
      shade(back, [{ opacity: headerFlipShadeMax }, { opacity: 0 }], backTiming);
      flip.animations.push(front.animate(
        [
          { transform: turn(0), opacity: 1 },
          { transform: turn(90), opacity: 1, offset: 0.999 },
          { transform: turn(90), opacity: 0 },
        ],
        frontTiming,
      ));
      flip.animations.push(back.animate(
        [
          { transform: turn(-90), opacity: 0 },
          { transform: turn(-90), opacity: 1, offset: 0.001 },
          { transform: turn(0), opacity: 1 },
        ],
        backTiming,
      ));
    });
    if (backward) flip.animations.forEach((animation) => animation.reverse());
    settleHeaderMarkFlip(flip);
  };
  let headerMarkLead;
  // Wait for the header beat to end before running `run`. `from`: the mark color on entering beat 1; if absent, the strips that are mid-flip
  // rest at their current angle while waiting.
  const leadHeaderMark = (className, run, from) => {
    // Not waiting for the beat (veil fully covering or starting to open): flip immediately in this frame.
    if (!hasGsap || !headerMarkLeadFor) {
      run();
      return;
    }
    const call = gsap.delayedCall(headerMarkLeadFor, () => {
      if (headerMarkLead?.call === call) headerMarkLead = undefined;
      run();
    });
    headerMarkLead = { className, call, from };
  };
  // Change the mark color layer; each strip flips about the strip's vertical axis, parallel to the triangle's left edge, cyan first and black last (brand.md Motion).
  // The four strips are separate HTML layers running only transform and opacity so the GPU runs them itself, and a busy main thread while scrolling does not cause jank.
  // A direction change within beat 1 tweens each strip's color instead of flipping. Page transitions flip, except a header sliding in from the top:
  // it already wears the destination's color (`rise: false`, logo-route-crossfade R8).
  const paintHeaderMark = (
    className,
    { from = headerMarkPaths.map((path) => getComputedStyle(path).fill), rise = true } = {},
  ) => {
    let tween;
    const flipping = headerMarkFlip;
    const leading = headerMarkLead;
    // Waiting for the header beat to end to flip to exactly this color: keep waiting.
    if (leading && rise && leading.className === className) return;
    if (leading) {
      leading.call.kill();
      headerMarkLead = undefined;
    }
    header.classList.remove("is-brand-color", "is-brand-inverse");
    header.classList.add(className);
    // Stop the running color tween and remove the inline fill before reading the target color by class.
    if (hasGsap) gsap.killTweensOf(headerMarkPaths);
    headerMarkPaths.forEach((path) => path.style.removeProperty("fill"));
    const target = headerMarkPaths.map((path) => getComputedStyle(path).fill);
    const same = (colors) => colors.every((color, index) => color === target[index]);
    if (leading?.from && rise && !env.reduced()) {
      // Direction change within beat 1, flip layer not yet built: back to the color at beat entry, the mark just tweens back to the same text, no flip;
      // to a different color, treat beat 1 as not having run and flip from the old color.
      if (same(leading.from)) tween = { duration: headerBeat, ease: "expo.out" };
      else from = leading.from;
    }
    // To white runs backward, black flips first (owner 2026-11-09); to another color runs forward, cyan first.
    const backward = className === "is-brand-inverse";
    // Mid-flip and the target is one end of the flip pass: run forward or rewind from where it stands (if the target is approaching, keep flipping).
    // To a third color: the running pass finishes flipping, then flips on to that color after the header beat of this change.
    if (flipping && rise && !tween && !env.reduced()) {
      const rate = same(flipping.back) ? 1 : same(flipping.front) ? -1 : 0;
      if (rate) runHeaderMarkFlip(flipping, rate);
      else flipping.next = { target, at: performance.now() + headerMarkLeadFor * 1000, backward };
      return;
    }
    // Page transition or immediate draw while flipping: the old layer is the currently displayed face of each strip.
    if (flipping) from = readFlipFaces();
    stopHeaderMarkFlip();
    if (tween && env.animate() && headerMark) {
      // Same color means no motion. A linear fill tween between two solid colors of the same shape is exactly a crossfade of two layers.
      if (same(from)) return;
      gsap.fromTo(
        headerMarkPaths,
        { fill: (index) => from[index] },
        { fill: (index) => target[index], ...tween, clearProps: "fill" },
      );
      return;
    }
    if (!rise || env.reduced() || !headerMark || !(headerLogo instanceof HTMLElement)) return;
    // Mark already the right color (for example CMYK when clicking a link on a white background): no flip.
    if (same(from)) return;
    // Beat 1: the mark keeps its old color; beat 2: the header is visually done, the strips flip straight to the target color.
    headerMarkPaths.forEach((path, index) => path.style.setProperty("fill", from[index]));
    leadHeaderMark(className, () => {
      headerMarkPaths.forEach((path) => path.style.removeProperty("fill"));
      flipHeaderMark(from, target, backward);
    }, from);
  };
  function syncHeaderBrandSurface(whiteSurface, flips = true) {
    if (whiteSurface) {
      if (lastHeaderWhiteSurface === undefined) {
        // Opening a page on a white background: CMYK grows over the black layer.
        paintHeaderMark("is-brand-color", { from: markBlack });
      } else if (
        lastHeaderWhiteSurface !== true ||
        !header.classList.contains("is-brand-color")
      ) {
        paintHeaderMark("is-brand-color", { rise: flips && !routeHeaderSlidesIn });
      }
    } else if (
      lastHeaderWhiteSurface !== false ||
      !header.classList.contains("is-brand-inverse")
    ) {
      // Opening a page on an image background: draw white immediately, no motion.
      paintHeaderMark("is-brand-inverse", { rise: flips && lastHeaderWhiteSurface !== undefined && !routeHeaderSlidesIn });
    }
    lastHeaderWhiteSurface = whiteSurface;
  };
  const prepareRouteDestination = (container) => {
    routeDestinationReady = true;
    const destinationWhiteSurface =
      container?.querySelector("[data-header-tone]")?.dataset.headerTone === "ink";
    // A soft route keeps the CMYK mark under the veil and changes to the destination page's tone when the veil opens (playRouteEnter).
    if (!routeMarkHeld) syncHeaderBrandSurface(destinationWhiteSurface);
    return destinationWhiteSurface;
  };
  const releaseHeaderInteractionState = () => {
    const activeElement = document.activeElement;
    if (
      activeElement instanceof HTMLElement &&
      header.contains(activeElement)
    ) {
      activeElement.blur();
    }
    header.classList.remove("forceShow");
  };
  const pinHeaderForRoute = () => {
    // A reel under way plays on. An opening uncovers bold text and the CMYK mark instead of white ones, the tone the veil needs, so the mark does not flip.
    if (headerReel && !lastHeaderCollapsed) {
      header.classList.add("is-reel-ink");
      syncHeaderBrandSurface(true, false);
      colorHeader("#2f2f2f");
    }
    routeDestinationReady = false;
    // The click handler pins only; coverRoute switches to veil tone (inkRouteHeader) when the route starts.
    routeMarkHeld = true;
    routeVeilInk = false;
    // A header scrolled away (not forced into view by the mouse or focus) stays hidden while the veil covers and slides in
    // with its own transition when the veil opens (playRouteEnter), like Espacio (owner 2026-12-14, logo-route-crossfade R7).
    // Without the veil (reduced motion, no GSAP) nothing would slide it back in, so it shows at once as before.
    routeHeaderSlidesIn = env.animate() && header.classList.contains("is-hidden")
      && !header.classList.contains("forceShow") && !header.matches(":focus-within");
    if (routeHeaderSlidesIn) return;
    header.style.transitionDuration = "0s";
    header.classList.remove("is-hidden");
    header.classList.add("is-route-pinned");
    void header.offsetHeight;
    header.style.removeProperty("transition-duration");
  };
  // Smooth scroll keeps its old position when the window changes size, so a page read to its end would stop short of the new end or run past it
  // (owner 2026-12-26: the page end's top and bottom gaps differed): at the end it stays at the end, for a second of resizing.
  let atPageEnd = false;
  let keepPageEndUntil = 0;
  // Turning a phone or tablet keeps the px of scroll while the page above gets shorter or taller, so another block came on screen (site-shell
  // R8, card #1910). The place being read is remembered while the page scrolls, and put back when the width changes: the box near mid-screen
  // and its parents, how far into each the point lies, and where on the screen it was.
  let place;
  let placeTimer;
  let placeTries = 0;
  // The layout's own width and height: while a grid still has the width of the other way up, the browser zooms out and innerWidth grows.
  const layoutWidth = () => document.documentElement.clientWidth;
  let placeWidth = layoutWidth();
  let keepPlaceUntil = 0;
  // The scroll set for the place. Until the reader moves on, turning back uses the same place again and returns to the same px.
  let keptAt;
  // Where a box lies on the page once everything stands still: offsets leave out the transforms of slides, entrances, the drifting CTA words
  // and the page shrunk under the menu. A card asks its grid, which knows the place of one not built yet.
  const placeBox = ({ node, card }) => {
    const inGrid = card && window.TruongThinhMasonry?.getAdapter?.()?.cardBox(card);
    let top = inGrid ? inGrid.top : 0;
    for (let at = inGrid ? inGrid.grid : node; at; at = at.offsetParent) top += at.offsetTop;
    return { top, height: inGrid ? inGrid.height : node.offsetHeight };
  };
  const cardId = (card) => card.dataset.masonryCard || card.dataset.masonryRelatedCard;
  const notePlace = () => {
    placeTimer = undefined;
    const y = getPageScroll();
    if (!pageState || layoutWidth() !== placeWidth || performance.now() < keepPlaceUntil) return;
    const { layoutHeight } = getViewportMetrics();
    if (keptAt !== undefined && Math.abs(y - keptAt) < layoutHeight / 2) return;
    keptAt = undefined;
    place = undefined;
    if (y <= 0) return;
    let hit;
    let settling = false;
    // Beside the middle, which is a gutter in a grid of two or four columns; on the right where the left column has ended.
    for (const [across, share] of [0.3, 0.7].flatMap((x) => [0.5, 0.45, 0.55, 0.4, 0.6, 0.3, 0.7].map((y) => [x, y]))) {
      const node = document.elementsFromPoint(placeWidth * across, layoutHeight * share).find((under) => pageState.container.contains(under));
      if (!node) continue;
      const card = node.closest("[data-masonry-card], [data-masonry-related-card]");
      if (card) {
        // A card still sliding in is seen where it will not stay.
        const { top, height } = placeBox({ node: card, card: cardId(card) });
        const into = y + layoutHeight * share - top;
        if (into < 0 || into > height) {
          settling = true;
          continue;
        }
      }
      hit ??= { share, node, card };
      // A gap between blocks says little about the place: the nearest box shorter than the screen counts.
      if (node.getBoundingClientRect().height >= layoutHeight) continue;
      hit = { share, node, card };
      break;
    }
    // Back into the middle of a grid scrolls it before its cards are there, and its height alone names no card: look again until one is.
    if (!hit?.card && (settling || hit?.node.closest(".masonry-grid")) && placeTries++ < 60) placeTimer = window.setTimeout(notePlace, 150);
    // The About journey keeps its own milestone (detail-pages R9).
    if (!hit || hit.node.closest(".about-journey")) return;
    const { card } = hit;
    const boxes = [];
    // Text lines are split again and cards unmount: the next parent still there stands in for them.
    for (let node = card || hit.node; node && pageState.container.contains(node); node = node.parentElement) {
      const box = { node, card: node === card ? cardId(card) : undefined };
      const { top, height } = placeBox(box);
      // An SVG shape has no offset box: its parents do.
      if (height) boxes.push({ ...box, into: (y + layoutHeight * hit.share - top) / height });
    }
    place = { share: hit.share, boxes };
  };
  const keepPlace = () => {
    if (!place || !pageState || performance.now() >= keepPlaceUntil) return false;
    for (const box of place.boxes) {
      const { top, height } = placeBox(box);
      if (!height) continue;
      const target = top + height * box.into - getViewportMetrics().layoutHeight * place.share;
      if (Math.abs(target - getPageScroll()) >= 1) setPageScroll(pageState, target, { instant: true });
      break;
    }
    keptAt = getPageScroll();
    if (logicalScrollLock) logicalScrollLock.scrollY = keptAt;
    return true;
  };
  // Lines split again and grids built after the turn move the place once more: put it back before that frame is painted.
  const placeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(keepPlace);
  let layoutUpdateFrame;
  const requestLayoutUpdate = (event) => {
    if (event?.type === "resize" && atPageEnd && !phoneQuery.matches) keepPageEndUntil = performance.now() + 1000;
    if (event?.type === "resize" && layoutWidth() !== placeWidth) {
      placeWidth = layoutWidth();
      if (phoneQuery.matches && place) {
        // Long enough for a grid packed on a slow phone.
        keepPlaceUntil = performance.now() + 3000;
        keptAt = getPageScroll();
        placeObserver?.disconnect();
        if (pageState) placeObserver?.observe(pageState.container);
      }
    }
    if (layoutUpdateFrame) return;
    layoutUpdateFrame = window.requestAnimationFrame(() => {
      layoutUpdateFrame = undefined;
      masonryGridTop = undefined;
      headerFollowStale = true;
      if (headerReel && headerReel.width !== header.getBoundingClientRect().width) finishHeaderReel();
      measureDesktopNav();
      if (pageState?.smoothScroll) {
        // Locomotive reads the new window height one callback later; its scroll limit must not come from the old height.
        pageState.smoothScroll.scroll.windowHeight = window.innerHeight;
        pageState.smoothScroll.update();
        if (performance.now() < keepPageEndUntil) setPageScroll(pageState, Infinity);
      }
      keepPlace();
      updateToneRanges();
      updateHeader();
      scheduleTextMaskMeasurement(false);
    });
  };

  // Locomotive emits "scroll" synchronously in update()/scrollTo() with the old y; the header following that y would collapse then switch back
  // in the same task and run the logo FLIP even though the end state is unchanged (photo view returning to masonry via navbar, owner 2026-11-08).
  // setPageScroll itself calls updateHeader with the target y at the end.
  let pageScrollSetting = false;
  const setPageScroll = (state, scrollY, { instant = false } = {}) => {
    const target = Math.max(0, Number(scrollY) || 0);
    // Going to the top needs no clamp: it does not read scrollHeight, so it does not force layout in the task that calls it.
    const nextScroll = target && Math.min(
      target,
      Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    );
    state.smoothScrollY = nextScroll;
    const smooth = scrollsSmooth();
    if (smooth) try {
      pageScrollSetting = true;
      // Without passing behavior, `html { scroll-behavior: smooth }` slides native scroll off toward 0 over many frames;
      // Chrome ignores newly set inline style with scrollTo(0, 0) because it does not update style for this coordinate.
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      // Navigating by query can replace a short detail with a much taller grid.
      state.smoothScroll.update();
      state.smoothScroll.scrollTo(nextScroll, {
        duration: 0,
        disableLerp: true,
      });
      // Locomotive 4.1.4 may defer a zero-duration scroll by one more frame; its next "scroll" event would then still carry the old y
      // and collapse the header again for one frame (logo click from mid-page, owner 2026-11-29). Set the position now when going to
      // the top.
      if (instant || !nextScroll) state.smoothScroll.setScroll(0, nextScroll);
      state.smoothScroll.update();
    } finally {
      pageScrollSetting = false;
    } else {
      window.scrollTo({ top: nextScroll, left: 0, behavior: instant ? "instant" : "auto" });
    }
    // An instant scroll to the top (opening Advertising detail) measures the header in the next frame, before paint, so the new page's style and layout
    // run only once instead of being forced again in the card-tap task (decision phone-frame-budget).
    if (instant && !nextScroll && !smooth) {
      cancelAnimationFrame(state.headerSyncFrame);
      state.headerSyncFrame = requestAnimationFrame(() => {
        updateToneRanges();
        updateHeader(getPageScroll());
      });
      return;
    }
    updateToneRanges();
    // Native scroll glides there (html scroll-behavior): the header follows the page, or it would open at once, collapse on the next scroll event and open again.
    updateHeader(smooth ? nextScroll : getPageScroll());
  };
  let logicalScrollLock;
  const viewportProbe = document.querySelector(".site-viewport-metrics") || document.createElement("div");
  viewportProbe.className = "site-viewport-metrics";
  viewportProbe.setAttribute("aria-hidden", "true");
  if (!viewportProbe.isConnected) document.body.append(viewportProbe);
  // Resolve native CSS viewport units; displayed measurements never own persistent geometry.
  const getViewportMetrics = () => {
    const visible = window.visualViewport;
    return {
      layoutWidth: document.documentElement.clientWidth,
      layoutHeight: viewportProbe.getBoundingClientRect().height || window.innerHeight,
      visible: {
        width: visible?.width ?? window.innerWidth,
        height: visible?.height ?? window.innerHeight,
        left: visible?.offsetLeft ?? 0,
        top: visible?.offsetTop ?? 0,
        scale: visible?.scale ?? 1,
      },
    };
  };
  // The floating search bar lives outside the smooth container: a wheel over it that nothing used scrolls the page as anywhere else.
  // The chip panel keeps its own scroll.
  window.addEventListener("wheel", (event) => {
    if (event.defaultPrevented || !event.target.closest?.(".search-host") || event.target.closest(".search-bar__all")) return;
    pageState?.smoothScroll?.scroll?.vs?._onWheel(event);
  }, { passive: true, signal: runtimeAbort.signal });
  let glideFrame = 0;
  let glideStop;
  window.TruongThinhMotion = {
    maskHiddenY,
    openTextMask,
    revealLines,
    revealWords,
    onceInView,
    getLogicalScroll: getPageScroll,
    getViewportMetrics,
    masonryTop,
    headerBottom,
    keepPlace,
    // Glides the page to y on the card curve (search-bar R9: to the grid top after a search). Native scroll (phones) has no duration
    // option, so it is tweened here; a touch, wheel or key stops it. A caller may pass its own curve (About journey: ease-out,
    // so a step answers the gesture at once); native scroll then eases out too.
    glideTo(y, duration = tokens.DUR.hover, easing) {
      const target = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
      if (pageState?.smoothScroll) {
        pageState.smoothScroll.scrollTo(target, { duration: env.reduced() ? 0 : duration, easing: easing ?? tokens.CURVE.card, disableLerp: env.reduced() });
        return;
      }
      cancelAnimationFrame(glideFrame);
      glideStop?.abort();
      const from = window.scrollY;
      if (env.reduced() || Math.abs(target - from) < 1) {
        window.scrollTo({ top: target, behavior: "instant" });
        return;
      }
      const stop = (glideStop = new AbortController());
      const halt = () => { cancelAnimationFrame(glideFrame); stop.abort(); };
      for (const type of ["touchstart", "wheel", "keydown"]) window.addEventListener(type, halt, { passive: true, once: true, signal: stop.signal });
      const start = performance.now();
      const ease = easing ? (t) => 1 - (1 - t) ** 3 : (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        window.scrollTo({ top: from + (target - from) * ease(t), behavior: "instant" });
        if (t < 1) glideFrame = requestAnimationFrame(step);
        else stop.abort();
      };
      glideFrame = requestAnimationFrame(step);
    },
    lockLogicalScroll() {
      if (logicalScrollLock) return logicalScrollLock.scrollY;
      logicalScrollLock = {
        bodyOverflow: document.body.style.overflow,
        htmlOverflow: document.documentElement.style.overflow,
        scrollY: getPageScroll(),
      };
      pageState?.smoothScroll?.stop?.();
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
      return logicalScrollLock.scrollY;
    },
    setLogicalScroll(scrollY) {
      if (!pageState) return false;
      setPageScroll(pageState, scrollY, { instant: true });
      return true;
    },
    unlockLogicalScroll(scrollY = logicalScrollLock?.scrollY) {
      if (!logicalScrollLock) return false;
      const lock = logicalScrollLock;
      logicalScrollLock = undefined;
      document.body.style.overflow = lock.bodyOverflow;
      document.documentElement.style.overflow = lock.htmlOverflow;
      pageState?.smoothScroll?.start?.();
      if (pageState) setPageScroll(pageState, scrollY, { instant: true });
      return true;
    },
  };

  // True when the key belongs to the focused element: a text field, a select, an editable region, or a box (up to the page root)
  // that scrolls on its own.
  const keyOwnedByTarget = (target, root) => {
    for (let node = target; node instanceof Element && node !== root && node !== document.body; node = node.parentElement) {
      if (node.matches("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return true;
      if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) return true;
    }
    return false;
  };

  const initSmoothScroll = (state, scrollY) => {
    if (
      env.reduced() ||
      !smoothMedia.matches ||
      document.body.classList.contains("menu-open") ||
      typeof window.LocomotiveScroll === "undefined"
    ) {
      document.documentElement.classList.remove("has-scroll-smooth");
      window.scrollTo({ top: scrollY, behavior: "instant" });
      return;
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    // News R2 and every sticky column: the sticky mark is read when smooth is enabled (always from 981px) so it does not drift when the header
    // height changes with the breakpoint.
    for (const column of state.container.querySelectorAll("[data-scroll-sticky]")) {
      const stickyTop = Math.round(Number.parseFloat(getComputedStyle(column).top) || 0);
      column.setAttribute("data-scroll-offset", `${-stickyTop},${stickyTop}`);
    }
    state.smoothScroll = new window.LocomotiveScroll({
      el: state.container,
      smooth: true,
      lerp: 0.085,
      multiplier: 0.9,
      smartphone: { smooth: false },
      tablet: { smooth: false, breakpoint: env.desktopMin },
    });
    // Locomotive 4.1.4 drops the keyboard's start timestamp and only sets a flag for stop().
    const smooth = state.smoothScroll;
    const core = smooth.scroll;
    // Locomotive scrolls the page on Home, End, PageUp, PageDown even with the caret in a field, and on arrows and Space inside a box
    // that scrolls itself. A key a field, a scrolling box or a page handler already owns stays there; Tab keeps the vendor's centring.
    window.removeEventListener("keydown", core.checkKey, false);
    const checkKey = core.checkKey;
    core.checkKey = (event) => {
      if (event.key !== "Tab" && (event.defaultPrevented || keyOwnedByTarget(event.target, state.container))) return;
      checkKey(event);
    };
    window.addEventListener("keydown", core.checkKey, false);
    if (core.scrollbarThumb) {
      let thumbMoveFrame;
      const cancelThumbMove = () => {
        window.cancelAnimationFrame(thumbMoveFrame);
        thumbMoveFrame = undefined;
      };
      // Replacing the vendor RAF has no guard at the instance boundary; keep a single input path.
      window.removeEventListener("mousemove", core.moveScrollBar);
      core.moveScrollBar = (event) => {
        if (core.stop || !core.isDraggingScrollbar) return;
        cancelThumbMove();
        thumbMoveFrame = window.requestAnimationFrame(() => {
          thumbMoveFrame = undefined;
          if (core.stop || !core.isDraggingScrollbar) return;
          const { clientY } = event;
          const { top } = core.scrollbarBCR;
          const y = clientY - top;
          // The final CSS pixel reached must hit the document limit.
          core.instance.delta.y = Math.max(0, Math.min(core.instance.limit.y,
            y >= core.scrollbarHeight - 1 ? core.instance.limit.y
              : y / core.scrollbarHeight * core.instance.limit.y));
        });
      };
      window.addEventListener("mousemove", core.moveScrollBar);
      // When the vendor releases the thumb it stops the lerp loop even though it has not reached the target: the page stands midway, and the next wheel notch slides the whole
      // remaining distance as a jump. The listener registers after the vendor's releaseScrollBar so it runs after it; keep sliding to the target.
      const glideAfterThumbRelease = () => {
        if (core.stop || core.isScrolling || core.isDraggingScrollbar) return;
        if (Math.abs(core.instance.delta.y - core.instance.scroll.y) >= 0.5) core.startScrolling();
      };
      window.addEventListener("mouseup", glideAfterThumbRelease);
      const checkScroll = core.checkScroll.bind(core);
      const updateDelta = core.updateDelta.bind(core);
      core.updateDelta = (event) => {
        if (!core.stop) updateDelta(event);
      };
      const startScrolling = core.startScrolling.bind(core);
      core.startScrolling = () => {
        if (!core.stop) startScrolling();
      };
      core.checkScroll = (forced = false) => {
        if (core.stop && !forced) return;
        if (core.isScrolling && core.startScrollTs === undefined) {
          core.startScrollTs = Date.now();
        }
        checkScroll(forced);
      };
      const stop = smooth.stop.bind(smooth);
      smooth.stop = () => {
        const { x, y } = core.instance.scroll;
        stop();
        cancelThumbMove();
        core.releaseScrollBar();
        core.stopScrolling();
        core.hasScrollTicking = false;
        core.animatingScroll = false;
        core.setScroll(x, y);
      };
      const start = smooth.start.bind(smooth);
      smooth.start = () => {
        // Drop the thumb-move callback queued right before the overlay lock.
        core.instance.delta = { ...core.instance.scroll };
        start();
      };
      const blockLockedThumb = (event) => {
        if (!core.stop) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      core.scrollbarThumb.addEventListener("mousedown", blockLockedThumb,
        { capture: true, signal: state.abort.signal });
      const destroy = smooth.destroy.bind(smooth);
      smooth.destroy = () => {
        cancelThumbMove();
        window.removeEventListener("mouseup", glideAfterThumbRelease);
        core.scrollbarThumb.removeEventListener("mousedown", blockLockedThumb, true);
        destroy();
      };
    }
    state.smoothScroll.on("scroll", ({ scroll }) => {
      state.smoothScrollY = scroll.y;
      window.dispatchEvent(
        new CustomEvent("site:scroll", { detail: { y: scroll.y } }),
      );
      if (!pageScrollSetting) updateHeader(scroll.y);
    });
    // No update() here: Locomotive would emit "scroll" at y 0 and the header would open, then collapse again (#1700).
    // Every caller sets the position next with setPageScroll, which updates Locomotive itself.
    if (logicalScrollLock) state.smoothScroll.stop();
  };

  const clearSmoothScrollStyles = (state, keepNativeHidden = false) => {
    document.documentElement.classList.remove(
      "has-scroll-init",
      "has-scroll-scrolling",
      "has-scroll-dragging",
    );
    // Between two pages (route), keep has-scroll-smooth's overflow hidden until the new page re-inits:
    // otherwise the native scrollbar shows for a few frames then hides, and the layout jerks by one scrollbar width.
    document.documentElement.classList.toggle("has-scroll-smooth", keepNativeHidden);
    state.container.style.removeProperty("transform");
    state.container.style.removeProperty("will-change");
    state.container.querySelectorAll("[data-scroll]").forEach((element) => {
      element.style.removeProperty("transform");
      element.style.removeProperty("will-change");
    });
    document.body.style.removeProperty("height");
    // html has scroll-behavior: smooth; restoring position must be instant, otherwise scrollY slides gradually from 0 and
    // the next mode change (fast resize across the 981px mark) misreads a mid-slide position.
    // Read the latest position on every call: cleanup frames run after destroy, when the viewer may have reset the scroll.
    window.scrollTo({ top: state.smoothScrollY, behavior: "instant" });
  };

  const destroySmoothScroll = (state, { keepNativeHidden = false } = {}) => {
    keepNativeHidden &&= Boolean(state.smoothScroll);
    if (state.smoothScroll) {
      state.smoothScroll.stop();
      state.smoothScroll.destroy();
      state.smoothScroll = undefined;
    }
    clearSmoothScrollStyles(state, keepNativeHidden);

    let cleanupFrames = 2;
    const finishNativeCleanup = () => {
      if (
        state.smoothScroll ||
        state.abort.signal.aborted ||
        !state.container.isConnected
      ) {
        return;
      }
      clearSmoothScrollStyles(state, keepNativeHidden);
      cleanupFrames -= 1;
      if (cleanupFrames > 0) {
        window.requestAnimationFrame(finishNativeCleanup);
      }
    };
    window.requestAnimationFrame(finishNativeCleanup);
  };

  const hydrateDeferredHeroImages = (state) => {
    state.container
      .querySelectorAll(".hero-slide img[data-src]")
      .forEach((image) => {
        // The build-time <picture> wrapper carries the deferred variant as data-srcset.
        [...image.parentElement.querySelectorAll(":scope > source"), image].forEach((node) => {
          if (!node?.dataset.srcset) return;
          node.srcset = node.dataset.srcset;
          node.removeAttribute("data-srcset");
        });
        image.src = image.dataset.src;
        image.removeAttribute("data-src");
      });
  };

  // Header intro (logo, menu items, menu button) runs with WAAPI on the compositor: the mount's long task and text measurement right after
  // load do not stall the logo (decision phone-frame-budget). GSAP's power4.out is sampled into linear(), with the same
  // duration, delay and stagger as the old GSAP timeline; a browser without linear() still runs the GSAP timeline.
  const compositorEase = window.CSS?.supports?.("animation-timing-function", "linear(0, 1)")
    ? `linear(${Array.from({ length: 41 }, (_, index) => (1 - (1 - index / 40) ** 5).toFixed(4)).join(", ")})`
    : "";
  // The same timeline API that mount and route use: play, paused, progress(1) to jump to the end, kill.
  const createHeaderIntro = () => {
    const toggle = header.querySelector("#header-toggle-svg");
    if (toggle) toggle.style.transformOrigin = "center";
    const steps = [
      [headerLogo, [{ transform: "scale(0)" }, { transform: "none" }], 0, 1500],
      ...[...header.querySelectorAll("#header-menu-items > ul > li")]
        .map((item, index) => [item, [{ transform: "translateY(-150px)" }, { transform: "none" }], 300 + index * 100, 1500]),
      [toggle, [{ transform: "scaleX(0)" }, { transform: "none" }], 1500, 1000],
    ].filter(([node]) => node);
    // fill backwards holds the initial value while waiting like GSAP's from(); when done it returns to the original style.
    const animations = steps.map(([node, keyframes, delay, duration]) => {
      const animation = node.animate(keyframes, { delay, duration, easing: compositorEase, fill: "backwards" });
      animation.pause();
      return animation;
    });
    let paused = true;
    return {
      paused: () => paused,
      play: () => {
        paused = false;
        animations.forEach((animation) => animation.play());
      },
      progress: () => animations.forEach((animation) => animation.finish()),
      kill: () => animations.forEach((animation) => animation.cancel()),
    };
  };

  const mountPageMotion = (state, softNavigation, settledStartup = false) => {
    const clientLogoTrack = state.container.querySelector(
      ".client-logo-marquee__track",
    );
    const scrollCue = state.container.querySelector("[data-scroll-cue]");
    const scrollTarget = state.hero?.nextElementSibling;
    state.scrollCue = scrollCue;
    const scrollToElement = (target) => {
      if (!(target instanceof HTMLElement)) return;
      if (state.smoothScroll) {
        state.smoothScroll.scrollTo(target, {
          duration: env.reduced() ? 0 : 900,
          disableLerp: env.reduced(),
        });
      } else {
        target.scrollIntoView({
          behavior: env.scrollBehavior(),
          block: "start",
        });
      }
    };
    scrollCue?.addEventListener("click", () => scrollToElement(scrollTarget), {
      signal: state.abort.signal,
    });
    // In-page links (project hero CTA to the Zalo block, projects R3) scroll the same way; without JS the anchor jumps natively.
    state.container.querySelectorAll("a[data-scroll-to]").forEach((link) => {
      link.addEventListener(
        "click",
        (event) => {
          const target = document.getElementById(link.hash.slice(1));
          if (!target) return;
          event.preventDefault();
          scrollToElement(target);
        },
        { signal: state.abort.signal },
      );
    });
    let clientLogoInView = false;
    const syncClientLogoMotion = () => {
      clientLogoTrack?.classList.toggle(
        "is-running",
        clientLogoInView &&
          !document.hidden &&
          !document.body.classList.contains("motion-paused"),
      );
    };
    const clientLogoObserver =
      clientLogoTrack && !env.reduced()
        ? new IntersectionObserver(([entry]) => {
            clientLogoInView = entry.isIntersecting;
            syncClientLogoMotion();
          })
        : null;
    clientLogoObserver?.observe(clientLogoTrack);
    if (!env.animate()) {
      state.container.querySelector("[data-motion-toggle]")?.setAttribute("hidden", "");
      // Watch live preference changes so CSS and the motion runtime continue without a reload.
      const syncReducedPause = () =>
        document.body.classList.toggle(
          "motion-paused",
          !env.animate(),
        );
      syncReducedPause();
      reduceMotionQuery.addEventListener("change", syncReducedPause, {
        signal: state.abort.signal,
      });
      document.addEventListener("visibilitychange", syncClientLogoMotion, {
        signal: state.abort.signal,
      });
      return () => clientLogoObserver?.disconnect();
    }
    document.body.classList.remove("motion-paused");
    const gsap = window.gsap;
    const observers = [];
    const timelines = new Set();
    let scrollCueSplit;
    const context = gsap.context(() => {
      const selectAll = (selector) => [...state.container.querySelectorAll(selector)];
      const revealItems = selectAll(".reveal");
      const revealGroups = selectAll(".legacy-copy h2");
      const legacyLabels = selectAll(".legacy-copy > p");
      const heritageTextMasks = selectAll(".heritage-text");
      const heritageImages = selectAll(".heritage-image");
      const planCtas = selectAll(".plan-cta");
      const planTitles = selectAll(".plan-cta__title");
      const portalCards = selectAll(".service-portal");
      const portalTitles = portalCards.map((card) => ({
        card,
        target:
          card.querySelector(".portal-title__quiet") ||
          card.querySelector(".portal-title-mask") ||
          card.querySelector(".portal-copy strong"),
        lines: card.querySelectorAll(".portal-line"),
      }));
      const portalSubtitles = portalCards.map((card) => ({
        card,
        target: card.querySelector(".portal-subtitle"),
      }));
      const heroWords = selectAll(".hero-word");
      const heroLabels = selectAll("[data-hero-label]");
      const heroShade = state.hero?.querySelector(".hero-shade");
      const motionToggle = state.container.querySelector("[data-motion-toggle]");
      const scrollCueLabel = scrollCue?.querySelector("[data-scroll-cue-label]");
      const splitCueRoute = /** @type {any} */ (window).TruongThinhDetail?.routes.cueSplit.has(state.container.dataset.barbaNamespace);
      let scrollCueTimeline;
      const buildScrollCueTimeline = () => {
        if (!(scrollCueLabel instanceof HTMLElement)) return;
        scrollCueTimeline?.kill();
        if (scrollCueTimeline) timelines.delete(scrollCueTimeline);
        // revert() restores the HTML from split time (old language); keep the text translateTree just set.
        const label = scrollCueLabel.textContent;
        scrollCueSplit?.revert();
        scrollCueLabel.textContent = label;
        const characters = splitCueRoute && SplitText
          ? (scrollCueSplit = SplitText.create(scrollCueLabel, {
              type: "chars",
              charsClass: "scroll-cue-char",
              aria: "auto",
            })).chars
          : [...scrollCueLabel.textContent].flatMap((character, index) => {
              if (index === 0) scrollCueLabel.replaceChildren();
              // Whitespace stays plain text, matching SplitText's char split on other routes.
              if (/\s/.test(character)) {
                scrollCueLabel.append(character);
                return [];
              }
              const item = document.createElement("span");
              item.className = "scroll-cue-char";
              item.textContent = character;
              scrollCueLabel.append(item);
              return item;
            });
        scrollCueTimeline = gsap
          .timeline({ delay: 3, repeat: -1, repeatDelay: 3 })
          .from(characters, {
            top: -20,
            opacity: 0,
            duration: 0.4,
            stagger: { each: 0.1 },
          })
          .to(characters, {
            top: 20,
            opacity: 0,
            duration: 0.4,
            delay: 3,
            stagger: { each: 0.1 },
          });
        timelines.add(scrollCueTimeline);
      };
      buildScrollCueTimeline();
      const heritageLines = heritageTextMasks
        .map((mask) => mask.querySelector(".heritage-line"))
        .filter(Boolean);
      if (settledStartup) {
        if (revealItems.length) gsap.set(revealItems, { opacity: 1, y: 0 });
        revealGroups.forEach((group) =>
          gsap.set(group.querySelectorAll(".line-mask > span"), { y: "-0.1em" }),
        );
        legacyLabels.forEach((label) => label.classList.add("is-inview"));
        if (heritageLines.length) gsap.set(heritageLines, { y: "-0.1em" });
        portalTitles.forEach(({ card, lines }) =>
          gsap.set(
            lines.length ? lines : card.querySelectorAll(".portal-copy strong"),
            { y: "-0.1em" },
          ),
        );
        [...heritageImages, ...planCtas, ...planTitles].forEach((node) => node.classList.add("is-inview"));
        portalSubtitles.forEach(({ card }) =>
          card.classList.add("is-subtitle-inview"),
        );
        if (heroWords.length) gsap.set(heroWords, { opacity: 1 });
      } else {
        if (revealItems.length) gsap.set(revealItems, { opacity: 0, y: 60 });
        revealGroups.forEach((group) =>
          gsap.set(group.querySelectorAll(".line-mask > span"), { y: maskHiddenY }),
        );
        if (heritageLines.length) gsap.set(heritageLines, { y: maskHiddenY });
        portalTitles.forEach(({ card, lines }) =>
          gsap.set(
            lines.length ? lines : card.querySelectorAll(".portal-copy strong"),
            { y: maskHiddenY },
          ),
        );
      }

      // Settled startup shows everything at once, so no element is watched.
      const watch = (elements) => (settledStartup ? [] : elements);
      observers.push(
        onceInView(watch([...revealItems, ...revealGroups]), (target) => {
          if (target.matches(".reveal")) {
            gsap.to(target, { opacity: 1, y: 0, duration: 0.6, ease: "power3.out" });
            return;
          }
          revealLines(target.querySelectorAll(".line-mask > span"));
          target.closest(".legacy-copy")?.querySelector(":scope > p")?.classList.add("is-inview");
        }),
        onceInView(watch(heritageTextMasks), (mask) => {
          const line = mask.querySelector(".heritage-line");
          if (line) {
            revealLines(line, {
              from: { y: maskHiddenY },
              stagger: 0,
              delay: line.classList.contains("heritage-line--delay") ? 0.3 : 0,
            });
          }
        }),
        onceInView(watch(heritageImages), (target) => target.classList.add("is-inview")),
        onceInView(watch(planTitles), (target) => target.classList.add("is-inview"), { threshold: 0.6 }),
        // The floor-plan invitation draws itself once half of its Zalo room, where the drawing ends, shows (site-shell R14).
        onceInView(
          watch(planCtas.map((cta) => cta.querySelector(".plan-cta__room") || cta)),
          (target) => target.closest(".plan-cta").classList.add("is-inview"),
          { threshold: 0.5 },
        ),
        onceInView(watch(portalTitles.map(({ target }) => target)), (target) => {
          const portal = portalTitles.find((item) => item.target === target);
          // Left to right within the card's own grid row (page-home R5); a one-column stack keeps the old 3-beat cycle.
          const grid = portal.card.parentElement;
          const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
          const position = [...grid.children].indexOf(portal.card);
          revealLines(portal.lines.length ? portal.lines : portal.card.querySelectorAll(".portal-copy strong"), {
            stagger: 0,
            delay: (position % (columns > 1 ? columns : 3)) * 0.3,
          });
        }),
        onceInView(watch(portalSubtitles.map(({ target }) => target)), (target) =>
          portalSubtitles.find((item) => item.target === target)?.card.classList.add("is-subtitle-inview"),
        ),
      );

      const intro = gsap.timeline({ defaults: { ease: "power4.out" } });
      timelines.add(intro);
      const playsHeaderIntro = !settledStartup && !softNavigation && !document.documentElement.hasAttribute("data-content-first");
      // A direct load runs the header intro once when the veil starts to reveal; soft navigation skips it.
      if (playsHeaderIntro) {
        // the FLIP collapse from scroll at mount time would become the intro's final value and leave the logo scaled.
        gsap.killTweensOf(headerLogo, "x,y,scaleX,scaleY");
        gsap.set(headerLogo, { clearProps: "transform,transformOrigin" });
      }
      const headerIntro = playsHeaderIntro && compositorEase
        ? createHeaderIntro()
        : gsap.timeline({ defaults: { ease: "power4.out" }, paused: true });
      timelines.add(headerIntro);
      if (playsHeaderIntro && !compositorEase) {
        headerIntro
          .from(headerLogo, { scale: 0, duration: 1.5 })
          .from(
            header.querySelectorAll("#header-menu-items > ul > li"),
            { y: -150, duration: 1.5, stagger: 0.1 },
            0.3,
          )
          .from(
            header.querySelector("#header-toggle-svg"),
            { scaleX: 0, transformOrigin: "center", duration: 1 },
            1.5,
          );
      }
      if (!settledStartup && heroWords.length) {
        intro.from(
          heroWords,
          {
            opacity: 0,
            duration: 1,
            stagger: 0.2,
            ease: "expo.out",
            clearProps: "opacity",
          },
          0.9,
        );
      }
      // Runs when the veil starts opening, after the mount's long task, so the start of the intro is not lost (first-load-parity R2).
      intro.pause();
      state.introStart.then(() => intro.play());
      if (document.documentElement.classList.contains("route-enter")) state.headerIntro = headerIntro;
      else window.requestAnimationFrame(() => headerIntro.play());
      // Slide order is set by a reorder script after .hero-slides (page-home R3); slides[0] is the first image shown.
      const slides = selectAll(".hero-slide");
      const carouselEnabled = slides.length > 1;
      let heroIntroPending = Boolean(
        state.hero?.hasAttribute("data-hero-intro") &&
          !settledStartup &&
          !softNavigation,
      );
      if (slides.length) gsap.set(slides, { autoAlpha: 0 });
      if (slides[0] && !heroIntroPending) gsap.set(slides[0], { autoAlpha: 1 });
      if (heroShade) gsap.set(heroShade, { opacity: heroIntroPending ? 0 : 1 });
      const setActiveSlide = (index) => {
        slides.forEach((slide, slideIndex) =>
          slide.classList.toggle("is-active", slideIndex === index),
        );
        heroLabels.forEach((label, labelIndex) =>
          label.classList.toggle("is-active", labelIndex === index),
        );
      };
      let userPaused = false;
      let heroInView = true;
      let carouselStopped = false;
      let holdSettledSlide = settledStartup;
      const heroTimelines = new Set();
      // [from, to] tween vars of a slide image. Desktop zooms 1.06 to 1; on a phone a slide zooms 1.1 to 1 or pans
      // straight by 8% of the frame height (page-home R3). Reduced motion never pans: the CSS box is not widened then.
      const heroMotion = (slide) => {
        if (!window.TruongThinhEnv.phone.matches) return [{ scale: 1.06 }, { scale: 1 }];
        const dir = reduceMotionQuery.matches || slide.dataset.heroMove !== "pan" ? "" : slide.dataset.heroPanDir;
        if (!dir) return [{ scale: 1.1 }, { scale: 1 }];
        const pan = 0.08 * slide.clientHeight;
        slide.style.setProperty("--hero-pan", `${pan}px`);
        const axis = dir === "left" || dir === "right" ? "x" : "y";
        const forward = dir === "right" || dir === "down";
        return [{ scale: 1, [axis]: forward ? 0 : -pan }, { [axis]: forward ? -pan : 0 }];
      };
      const startSlide = (index) => {
        if (carouselStopped || !slides[index]) return;
        const slide = slides[index];
        const nextIndex = (index + 1) % slides.length;
        const next = slides[nextIndex];
        const introOffset = heroIntroPending && index === 0 ? 1 : 0;
        heroIntroPending = false;
        const timeline = gsap.timeline({
          paused: userPaused || document.hidden || !heroInView,
          onComplete: () => {
            heroTimelines.delete(timeline);
            timelines.delete(timeline);
          },
        });
        heroTimelines.add(timeline);
        timelines.add(timeline);
        setActiveSlide(index);
        const [moveFrom, moveTo] = heroMotion(slide);
        if (holdSettledSlide) {
          holdSettledSlide = false;
          gsap.set(slide.querySelector("img"), { ...moveFrom, ...moveTo });
          timeline.to({}, { duration: 5 }, 0);
        } else {
          timeline.fromTo(
            slide.querySelector("img"),
            moveFrom,
            // The move lasts through the crossfade (5s shown + 1.6s fade), so the old image keeps moving until fully faded.
            { ...moveTo, duration: 6.6, ease: "sine.inOut" },
            introOffset,
          );
        }
        if (introOffset) {
          timeline
            .to(
              slide,
              { autoAlpha: 1, duration: 1.6, ease: "power2.inOut" },
              introOffset,
            )
            .to(
              heroShade,
              { opacity: 1, duration: 1.6, ease: "power2.inOut" },
              introOffset,
            );
        }
        if (next !== slide) {
          // The new image starts zooming from the first crossfade frame, overlapping the remaining zoom of the old image.
          timeline
            .to(
              next,
              { autoAlpha: 1, duration: 1.6, ease: "power2.inOut" },
              introOffset + 5,
            )
            .to(
              slide,
              { autoAlpha: 0, duration: 1.6, ease: "power2.inOut" },
              introOffset + 5,
            )
            .call(() => startSlide(nextIndex), null, introOffset + 5);
        }
      };
      const syncMotionState = () => {
        const pagePaused =
          userPaused || document.hidden || reduceMotionQuery.matches;
        document.body.classList.toggle("motion-paused", pagePaused);
        syncClientLogoMotion();
        heroTimelines.forEach((timeline) => {
          if (pagePaused || !heroInView) timeline.pause();
          else timeline.resume();
        });
        if (scrollCueTimeline) {
          if (pagePaused || !heroInView) scrollCueTimeline.pause();
          else scrollCueTimeline.resume();
        }
        if (motionToggle) {
          const label =
            currentLanguage === "en"
              ? userPaused
                ? "Resume motion"
                : "Pause motion"
              : userPaused
                ? "Tiếp tục chuyển động"
                : "Tạm dừng chuyển động";
          motionToggle.setAttribute("aria-pressed", String(userPaused));
          motionToggle.setAttribute("aria-label", label);
        }
      };
      const toggleMotion = () => {
        userPaused = !userPaused;
        syncMotionState();
      };
      const heroObserver = state.hero
        ? new IntersectionObserver(([entry]) => {
            heroInView = entry.isIntersecting;
            syncMotionState();
          })
        : null;
      if (heroObserver) {
        observers.push(heroObserver);
        heroObserver.observe(state.hero);
      }
      motionToggle?.addEventListener("click", toggleMotion, {
        signal: state.abort.signal,
      });
      document.addEventListener("visibilitychange", syncMotionState, {
        signal: state.abort.signal,
      });
      reduceMotionQuery.addEventListener("change", syncMotionState, {
        signal: state.abort.signal,
      });
      window.addEventListener("languagechange", () => {
        buildScrollCueTimeline();
        syncMotionState();
      }, {
        signal: state.abort.signal,
      });
      if (carouselEnabled) startSlide(0);
      syncMotionState();
      state.stopCarousel = () => {
        carouselStopped = true;
        heroTimelines.forEach((timeline) => {
          timeline.kill();
          timelines.delete(timeline);
        });
        heroTimelines.clear();
      };
    }, state.container);

    return () => {
      state.stopCarousel?.();
      observers.forEach((observer) => observer.disconnect());
      timelines.forEach((timeline) => timeline.kill());
      scrollCueSplit?.revert();
      context.revert();
    };
  };

  const unmountPage = ({ keepNativeHidden = false } = {}) => {
    if (!pageState) return;
    const state = pageState;
    state.abort.abort();
    state.motionCleanup?.();
    window.TruongThinhDetail?.unmount();
    state.cancelHeroHydrate?.();
    destroySmoothScroll(state, { keepNativeHidden });
    pageState = undefined;
    place = undefined;
    keptAt = undefined;
    toneRanges = [];
  };

  // A request that never answers must not hold the page under the veil (site-shell R7, owner 2026-12-24): past these waits the page shows
  // what it has and the late part joins when it arrives. boot.html covers a script that hangs before this file runs.
  const VEIL_WAIT = { mount: 10_000, fonts: 3_000 };
  const settlesWithin = (promise, wait) => new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, wait, false);
    Promise.resolve(promise).then(() => resolve(true), reject).finally(() => window.clearTimeout(timer));
  });

  const mountPage = async (
    container,
    {
      scrollY = 0,
      settledStartup = false,
      softNavigation = false,
      wait = VEIL_WAIT.mount,
      onLateFailure = undefined,
    } = {},
  ) => {
    if (!container) return false;
    unmountPage();
    const state = {
      abort: new AbortController(),
      container,
      floatingCtaShown: undefined,
      hero: container.querySelector(".hero"),
      smoothScroll: undefined,
      smoothScrollY: Math.max(0, Number(scrollY) || 0),
    };
    pageState = state;

    const heroMedia = container.querySelector(".hero-slides, .hero-photo");
    // Barba builds the container with DOMParser so the hero slide reorder script (page-home R3) does not run; run a classic copy,
    // synchronously, before mount reads the slides.
    const heroShuffle = softNavigation && heroMedia?.nextElementSibling;
    if (heroShuffle?.tagName === "SCRIPT") {
      heroShuffle.replaceWith(Object.assign(document.createElement("script"), { textContent: heroShuffle.textContent }));
    }
    const projectTrack = container.querySelector(".blk-projects__track");
    if (heroMedia) {
      heroMedia.setAttribute("data-scroll", "");
      heroMedia.setAttribute("data-scroll-speed", "-2");
    }
    if (projectTrack) {
      projectTrack.setAttribute("data-scroll", "");
      projectTrack.setAttribute("data-scroll-speed", "4");
      projectTrack.setAttribute("data-scroll-direction", "horizontal");
    }
    // Sticky columns (News R2 large card, and any [data-sticky-column]) stick inside their parent. Smooth scroll moves the container by transform
    // so CSS sticky does not work; use Locomotive's sticky, released at the parent's bottom; the sticky mark (data-scroll-offset) is set in
    // initSmoothScroll. Native scroll still uses CSS.
    for (const column of container.querySelectorAll(".blk-news-list__main, [data-sticky-column]")) {
      const scope = column.parentElement;
      scope.id ||= `sticky-scope-${++stickyScopeCount}`;
      column.setAttribute("data-scroll", "");
      column.setAttribute("data-scroll-sticky", "");
      column.setAttribute("data-scroll-target", `#${scope.id}`);
      // Locomotive reads the sticky range and scroll limit once; the parent still grows for a few frames after init while its content lays out,
      // which released the column early and cut the page end short (News at 1366x650). Re-measure whenever the parent height changes.
      if (typeof ResizeObserver !== "undefined") {
        const scopeObserver = new ResizeObserver(requestLayoutUpdate);
        scopeObserver.observe(scope);
        state.abort.signal.addEventListener("abort", () => scopeObserver.disconnect(), { once: true });
      }
    }

    // Back near the end of a page needs its final height.
    if (state.smoothScrollY) measurePageEnd();
    initSmoothScroll(state, state.smoothScrollY);
    setPageScroll(state, state.smoothScrollY, { instant: true });
    // Hero font size is fixed before SplitText splits words and motion reads positions.
    fitHeroLines();
    startRouteReveal();
    let introStart = Promise.resolve();
    if (routeInFlight || document.documentElement.classList.contains("route-enter")) {
      ({ promise: introStart, resolve: resolveRouteReveal } = Promise.withResolvers());
    }
    state.introStart = introStart;
    const detailMount = window.TruongThinhDetail?.mount(container, { settled: settledStartup, softNavigation, introStart });
    if (!(await settlesWithin(detailMount, wait))) {
      container.dataset.mountLate = "";
      detailMount.then(() => {
        delete container.dataset.mountLate;
        requestLayoutUpdate();
      }).catch((error) => {
        if (pageState === state) onLateFailure?.(error);
      });
    }
    // Page motion is its own task, not added to the catalog's render task.
    if (softNavigation) await env.tick.task();
    if (
      pageState !== state ||
      state.abort.signal.aborted ||
      !state.container.isConnected
    ) return false;
    state.motionCleanup = mountPageMotion(
      state,
      softNavigation,
      settledStartup,
    );
    // Home News rotation (news R4): its own module, loaded only where the block exists; torn down with the page.
    const homeNews = container.querySelector(".home-news");
    if (homeNews) {
      import("/home-news.mjs")
        .then(({ mountHomeNews }) => {
          if (!state.abort.signal.aborted) mountHomeNews(homeNews, state.abort.signal);
        })
        .catch((error) => console.error("home-news", error));
    }
    state.cancelHeroHydrate = env.tick.idle(() => hydrateDeferredHeroImages(state), 1800, 250);
    updateToneRanges();
    updateHeader(state.smoothScrollY);
    scheduleTextMaskMeasurement();

    return pageState === state && !state.abort.signal.aborted && state.container.isConnected;
  };

  const setReducedMenuState = (opened) => {
    if (!env.reduced()) return;
    const setMotion = (elements, opacity, transform) => {
      elements.filter(Boolean).forEach((element) => {
        element.style.opacity = String(opacity);
        element.style.transform = transform;
      });
    };
    const menuNav = dialog.querySelector(".menu-nav");
    const menuGroups = [...dialog.querySelectorAll(".menu-group")];
    const menuDetailItems = [
      ...dialog.querySelectorAll(
        ".menu-group__number, .menu-group__title, .menu-option",
      ),
    ];
    dialog.querySelectorAll(".menu-shutters i").forEach((shutter) => {
      shutter.style.height = opened ? "100vh" : "0px";
    });
    setMotion(
      [dialog.querySelector(".menu-brand")],
      opened ? 1 : 0,
      opened ? "translateY(0px)" : "translateY(-140px)",
    );
    setMotion(
      [
        ...dialog.querySelectorAll(".menu-language > [data-language-option]"),
        dialog.querySelector(".menu-appointment"),
        ...menuDetailItems,
      ],
      opened ? 1 : 0,
      opened ? "translateY(0px)" : "translateY(-20px)",
    );
    setMotion(
      menuGroups,
      opened ? 1 : 0,
      opened ? "translateY(0px)" : "translateY(-140px)",
    );
    setMotion([menuNav], opened ? 1 : 0, "none");
    setMotion(
      [dialog.querySelector(".menu-close__icon")],
      opened ? 1 : 0,
      opened ? "rotate(0deg)" : "rotate(90deg)",
    );
  };

  setReducedMenuState(false);

  const resumePage = () => {
    showHeader();
    if (pageState?.smoothScroll) {
      pageState.smoothScroll.start();
    } else if (pageState && smoothMedia.matches && !env.reduced()) {
      const scrollY = pageState.smoothScrollY;
      initSmoothScroll(pageState, scrollY);
      setPageScroll(pageState, scrollY);
    }
  };
  // After a touch nothing holds focus, so browsers draw the keyboard ring on whatever a script focuses next. The mark hides that ring and
  // passes on with the menu's focus until a key is pressed (owner 2026-12-27).
  const focusIsQuiet = () => document.activeElement === document.body || document.activeElement?.matches("[data-focus-quiet]") === true;
  const moveFocus = (element, quiet = focusIsQuiet()) => {
    element.focus({ preventScroll: true });
    if (!quiet) return;
    element.setAttribute("data-focus-quiet", "");
    ["blur", "keydown"].forEach((type) => element.addEventListener(type, () => element.removeAttribute("data-focus-quiet"), { once: true }));
  };
  const returnFocus = (restoreFocus, quiet) => {
    if (restoreFocus && !routeInFlight) moveFocus(openButton, quiet);
    window.dispatchEvent(new CustomEvent("site:menu-closed"));
  };

  // Back with the menu open closes the menu first, like the photo viewer (owner 2026-12-27): the open menu holds a history entry of its
  // own. A menu closed any other way drops that entry, so `menuPop` runs when its popstate arrives.
  let menuEntry = false;
  let menuHref = "";
  let menuPop;
  const addMenuEntry = () => {
    if (menuPop) {
      menuPop = addMenuEntry;
      return;
    }
    window.history.pushState(window.history.state, "");
    menuEntry = true;
    menuHref = window.location.href;
  };
  const dropMenuEntry = (then = () => {}) => {
    if (!menuEntry && !menuPop) return;
    if (menuEntry) window.history.back();
    menuEntry = false;
    menuPop = then;
  };

  // The visitor closed the menu: the page takes input at once, like Espacio (owner 2026-12-24), while the menu plays out above it as an
  // inert, non-modal dialog. `dialog.inert` marks that state until finishClose or a reopen.
  const releasePage = () => {
    const menuNav = dialog.querySelector(".menu-nav");
    const { scrollTop } = menuNav;
    const quiet = focusIsQuiet();
    dialog.close();
    dialog.inert = true;
    dialog.show();
    menuNav.scrollTop = scrollTop;
    resumePage();
    returnFocus(true, quiet);
  };

  const finishClose = (restoreFocus = true) => {
    window.clearTimeout(menuCloseTimer);
    menuCloseTimer = undefined;
    const released = dialog.inert;
    const quiet = focusIsQuiet();
    dialog.inert = false;
    if (dialog.open) dialog.close();
    dialog.classList.remove("is-active");
    document.body.classList.remove("menu-open");
    openButton.setAttribute("aria-expanded", "false");
    if (!released) resumePage();
    if (env.reduced()) {
      setReducedMenuState(false);
    } else if (!hasGsap) {
      dialog.querySelectorAll(".menu-shutters i").forEach((shutter) => {
        shutter.style.height = "100vh";
      });
    } else {
      menuPageTween?.kill();
      menuPageTween = undefined;
      window.gsap.set(getPageChildren(), { clearProps: "transform,transformOrigin,willChange" });
    }
    const resolve = resolveMenuClose;
    resolveMenuClose = undefined;
    menuClosePromise = undefined;
    resolve?.();
    if (!released) returnFocus(restoreFocus, quiet);
  };

  const closeMenu = (restoreFocus = true) => {
    if (!dialog.open) return Promise.resolve();
    if (menuClosePromise) return menuClosePromise;
    dropMenuEntry();
    ({ promise: menuClosePromise, resolve: resolveMenuClose } = Promise.withResolvers());
    document.body.classList.remove("menu-open");
    dialog.classList.remove("is-active");
    openButton.setAttribute("aria-expanded", "false");
    if (!env.animate()) {
      finishClose(restoreFocus);
      return menuClosePromise || Promise.resolve();
    }
    menuTimeline?.timeScale(2.25).reverse();
    menuPageTween?.kill();
    menuPageTween = window.gsap.to(getPageChildren(), {
      scale: 1,
      duration: 0.7,
      delay: 0.85,
      ease: "power2.out",
      onComplete: () => finishClose(restoreFocus),
    });
    menuCloseTimer = window.setTimeout(() => finishClose(restoreFocus), 1750);
    // A route keeps the page locked: its veil covers it.
    if (restoreFocus) releasePage();
    return menuClosePromise;
  };

  // The menu-open timeline is built once (when idle after page load, or on first open) then only play(0): rebuilding on every open
  // makes GSAP clear then re-read each element's style, a 60-90ms long task on the A04s. fromTo in a paused timeline still sets
  // the initial state immediately, so reversing to 0 is the waiting state for the next open. The menu sits outside the Barba container and survives routes.
  // Each fromTo target costs GSAP about 3ms of style parsing on a 6x-throttled CPU, so building all of it in one idle callback was a
  // 220-270ms long task on the A04s Advertising page. The build is a list of one-target steps (index * stagger keeps the stagger timing)
  // run while idle time remains; opening the menu runs whatever is left at once.
  let menuTimelineSteps;
  const createMenuTimelineSteps = () => {
    const shutters = [...dialog.querySelectorAll(".menu-shutters i")];
    const menuBrand = dialog.querySelector(".menu-brand");
    const menuLanguage = dialog.querySelector(".menu-language");
    const menuAppointment = dialog.querySelector(".menu-appointment");
    const menuNav = dialog.querySelector(".menu-nav");
    const menuGroups = [...menuNav.querySelectorAll(".menu-group")];
    const menuLanguageItems = [
      ...menuLanguage.querySelectorAll("[data-language-option]"),
    ];
    const menuAppointmentItems = [menuAppointment];
    const menuCloseIcon = closeButton.querySelector(".menu-close__icon");
    const menuDetailItems = [
      ...menuNav.querySelectorAll(
        ".menu-group__number, .menu-group__title, .menu-option",
      ),
    ];
    const timeline = window.gsap.timeline({
      paused: true,
      onComplete: () => moveFocus(closeButton),
    });
    const steps = [];
    const fromTo = (targets, from, { stagger = 0, ...to }, position) => {
      [targets].flat().filter(Boolean).forEach((target, index) => {
        steps.push(() => timeline.fromTo(target, { ...from }, { ...to }, position + index * stagger));
      });
    };
    fromTo(shutters, { height: 0 }, { height: "100vh", duration: 0.6, ease: "power4.inOut", stagger: 0.15 }, 0);
    // Espacio's positions (owner 2026-12-24): text comes in while the shutters still cover, each part over a column already white.
    // All text is hidden before the label; a route closes the menu here when reversing (coverRouteFromMenu).
    steps.push(() => timeline.addLabel("content", 0.3));
    fromTo(menuBrand, { y: -140, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: "expo.out" }, 0.3);
    fromTo(menuLanguageItems, { y: -20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.1, ease: "expo.out" }, 0.6);
    fromTo(menuAppointmentItems, { y: -20, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.1, ease: "expo.out" }, 0.8);
    fromTo(menuCloseIcon, { opacity: 0, rotation: 90 }, { opacity: 1, rotation: 0, duration: 0.6, ease: "expo.out" }, 1.15);
    fromTo(menuNav, { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0.3);
    fromTo(menuGroups, { y: -140, yPercent: 0, opacity: 0 }, { y: 0, yPercent: 0, opacity: 1, duration: 1, ease: "expo.out", stagger: 0.02 }, 0.15);
    fromTo(menuDetailItems, { y: -20, yPercent: 0, opacity: 0 }, { y: 0, yPercent: 0, opacity: 1, duration: 0.6, ease: "expo.out", stagger: 0.03 }, 0.75);
    steps.push(() => { menuTimeline = timeline.timeScale(1.15); });
    return steps;
  };
  // Where idle callbacks are missing (Safari, no deadline) a step still gets a 10ms slice: without a deadline buildMenuTimeline finishes at once.
  const requestIdle = (run) => env.tick.idle((deadline) => {
    const end = performance.now() + 10;
    run(deadline ?? { timeRemaining: () => end - performance.now() });
  });
  // With a deadline: run steps while idle time remains, then continue in the next idle period. Without one: finish now.
  const buildMenuTimeline = (deadline) => {
    if (menuTimeline) return menuTimeline;
    menuTimelineSteps ||= createMenuTimelineSteps();
    do menuTimelineSteps.shift()();
    while (menuTimelineSteps.length && (!deadline || deadline.timeRemaining() > 3));
    if (!menuTimeline) requestIdle(buildMenuTimeline);
    return menuTimeline;
  };

  const openMenu = () => {
    const reopening = dialog.inert;
    if ((dialog.open && !reopening) || routeInFlight) return;
    // The scale origin is the middle of the screen in each child's coordinates. "50vw 50vh" counts from the child's top so when scrolled deep the origin sits
    // far above the screen, and the whole grid flies up as if cards were dealt again (A04s, scrollY 3677: cards shifted 315-354px). Measure before
    // showModal, while layout is still clean; closing keeps this origin.
    const pageOrigins = getPageChildren().map((child) => {
      const rect = child.getBoundingClientRect();
      return `${window.innerWidth / 2 - rect.left}px ${window.innerHeight / 2 - rect.top}px`;
    });
    if (reopening) {
      // Pressed again while closing: the timeline turns around from where it is.
      window.clearTimeout(menuCloseTimer);
      dialog.close();
      dialog.inert = false;
      resolveMenuClose();
      resolveMenuClose = menuClosePromise = undefined;
    }
    const quiet = focusIsQuiet();
    dialog.showModal();
    addMenuEntry();
    // The open timeline moves focus to the close button when it ends; reopened before its first reverse frame it never ends again.
    moveFocus(reopening ? closeButton : dialog, quiet);
    document.body.classList.add("menu-open");
    window.requestAnimationFrame(() => {
      if (dialog.open && document.body.classList.contains("menu-open")) {
        dialog.classList.add("is-active");
      }
    });
    openButton.setAttribute("aria-expanded", "true");
    showHeader();
    pageState?.smoothScroll?.stop();
    if (!env.animate()) {
      dialog.querySelectorAll(".menu-shutters i").forEach((shutter) => {
        shutter.style.height = "100vh";
      });
      dialog.querySelector(".menu-nav")?.style.setProperty("opacity", "1");
      setReducedMenuState(true);
      moveFocus(closeButton);
      return;
    }
    menuPageTween?.kill();
    buildMenuTimeline().timeScale(1.15).play(reopening ? undefined : 0);
    // will-change keeps the next page's raster scale fixed: without it, each new scale frame makes the GPU re-raster the whole page
    // (A04s: GPU busy 1.1-1.45s in the 2s menu open). Removed in finishClose.
    if (!reopening) {
      window.gsap.set(getPageChildren(), { scale: 1, willChange: "transform", transformOrigin: (index) => pageOrigins[index] });
    }
    menuPageTween = window.gsap.to(getPageChildren(), { scale: 0.9, duration: 0.7, ease: "power2.out" });
  };
  if (env.animate()) {
    requestIdle(buildMenuTimeline);
  }

  const setRouteVeil = (opacity) => {
    if (hasGsap) window.gsap.set(routeVeil, { opacity });
    else routeVeil.style.opacity = String(opacity);
  };

  const clearRouteEntry = () => {
    startRouteReveal();
    routeTimeline?.kill();
    routeTimeline = undefined;
    routeInFlight = false;
    routeDestinationReady = false;
    routeMountReady = false;
    document.documentElement.classList.remove("route-enter");
    document.body.classList.remove("is-transitioning");
    header.classList.remove("is-route-pinned");
    updateToneRanges();
    updateHeader();
    // The destination page tone read when the veil opens may drift while layout is still changing; the mark flips to the right color (logo-route-crossfade R2).
    if (routeMarkHeld) syncHeaderBrandSurface(pageHeaderInk);
    routeMarkHeld = false;
    routeHeaderSlidesIn = false;
    routeVeilInk = false;
    setRouteVeil(0);
    // An intro that never ran leaves the header at its from() start value.
    if (pageState?.headerIntro?.paused()) pageState.headerIntro.progress(1);
    pageState?.smoothScroll?.start();
  };

  // Route header tone (Espacio colorHeader, owner 2026-11-15): text, nav, hamburger tween 0.3s expo.out and the mark flips at once,
  // to bold and CMYK at the click (R1), to the destination tone when the destination page mounts (R2). An unchanged tone does nothing.
  const tweenRouteHeader = (ink) => {
    routeVeilInk = ink;
    if (!ink) updateToneRanges();
    headerColorTween = !routeHeaderSlidesIn;
    updateHeader();
    headerColorTween = false;
    headerMarkLeadFor = 0;
    syncHeaderBrandSurface(ink || pageHeaderInk);
    headerMarkLeadFor = headerSettle;
  };
  const inkRouteHeader = () => {
    if (routeMarkHeld) tweenRouteHeader(true);
  };

  const coverRoute = () => {
    routeCoverCount += 1;
    routeInFlight = true;
    routeMountReady = false;
    pinHeaderForRoute();
    document.body.classList.add("is-transitioning");
    inkRouteHeader();
    pageState?.smoothScroll?.stop();
    const fade = new Promise((resolve) => {
      routeTimeline?.kill();
      // The veil already covers when a newer Back or Forward skipped the page below it.
      if (!env.animate() || Number(window.gsap.getProperty(routeVeil, "opacity")) === 1) {
        setRouteVeil(1);
        resolve();
        return;
      }
      routeTimeline = window.gsap.to(routeVeil, {
        opacity: 1,
        duration: 0.75,
        ease: "power4.inOut",
        onComplete: resolve,
      });
    });
    return fade;
  };

  // Route from the full menu: the menu reverses at the same time the veil covers. The white shutter coincides with the veil and the old page sits under the veil, so
  // close the menu as soon as the veil fully covers and the menu text has finished reversing, without waiting for the shutter and page scale.
  const coverRouteFromMenu = () => {
    const covered = coverRoute();
    const closing = closeMenu(false);
    if (dialog.open && env.animate() && menuTimeline) {
      // timeScale() is negative while the timeline is reversing: fast enough for the text to be gone just before the 0.75s veil has covered.
      menuTimeline.timeScale(-Math.max(2.25, (menuTimeline.time() - menuTimeline.labels.content) / 0.7));
      void covered.then(() => {
        if (menuClosePromise !== closing) return;
        menuPageTween?.eventCallback("onComplete", null);
        finishClose(false);
      });
    }
    return Promise.all([covered, closing]);
  };

  // cover: the coverRoute count this reveal belongs to; the direct-load reveal passes the count from before any soft route.
  const playRouteEnter = async (cover = routeCoverCount) => {
    if (!env.animate()) {
      clearRouteEntry();
      return;
    }
    // Destination page mounted: the header turns to the destination tone now, under the still covering veil (logo-route-crossfade R2).
    // routeMarkHeld holds until clearRouteEntry so updateHeader while the veil opens does not redraw the mark.
    if (routeMarkHeld && cover === routeCoverCount) tweenRouteHeader(false);
    // The veil also waits for fonts so hero text does not change font after being revealed; a failed font still completes ready (progressive-loading R4).
    // No minimum covered time: the veil opens as soon as the page is ready, like Espacio (owner 2026-11-15).
    await settlesWithin(document.fonts.ready, VEIL_WAIT.fonts);
    // A route that started covering during the waits owns the veil now: killing its cover tween would drop the
    // onComplete that Barba's leave() awaits, so the transition would never finish (site-shell R6).
    if (cover !== routeCoverCount || pendingTraversal) return;
    routeTimeline?.kill();
    showHeader();
    header.classList.add("is-route-pinned");
    document.body.classList.add("is-transitioning");
    setRouteVeil(1);
    startRouteReveal();
    pageState?.headerIntro?.play();
    return new Promise((resolve) => {
      const reveal = window.gsap.to(routeVeil, {
        opacity: 0,
        duration: 1,
        ease: "power4.inOut",
        onComplete: () => {
          clearRouteEntry();
          resolve();
        },
      });
      routeTimeline = reveal;
      // A newer Back or Forward: the veil covers again from where it stands.
      endReveal = () => {
        reveal.kill();
        resolve();
      };
    });
  };

  const TRAVERSALS = ["popstate", "back", "forward"];
  const isAddressBarUrl = (href) => {
    const url = new URL(href, window.location.href);
    return url.origin === location.origin && url.pathname === location.pathname && url.search === location.search;
  };
  // Barba counts entries from 0 again in every rebuilt page, so two entries can share an index; the browser's own key stays unique.
  const entryKey = () => /** @type {any} */ (window).navigation?.currentEntry?.key ?? window.history.state?.index;
  const entryScroll = () => routeScrollPositions.get(entryKey()) ?? window.history.state?.ttScroll ?? 0;

  const hardNavigate = (destination, trigger) => {
    const url = new URL(destination, window.location.href);
    url.hash = "";
    const traversal = TRAVERSALS.includes(trigger) && isAddressBarUrl(url.href);
    // A later Back or Forward replaces the load still on its way.
    if (hardFallbackPending && !traversal) return;
    hardFallbackPending = true;
    if (traversal) try {
      if (!isMasonryHistoryEntry(url.pathname)) {
        window.sessionStorage.setItem(localeScrollStateKey(url), String(entryScroll()));
      } else if (window.history.state) {
        window.history.replaceState({
          ...window.history.state,
          ttAdvertisingHistoryFallback: url.href,
        }, "", window.location.href);
      }
    } catch { /* Without storage the page starts at the top. */ }
    window.location.assign(url.href);
  };

  const syncAttributes = (current, next) => {
    // The style in the menu is the GSAP start state of the open timeline built once (buildMenuTimeline): clearing it on page change
    // would make the menu text show immediately on the previous page before the shutter covers on the next open. The header in HTML has no inline style;
    // the style in the header is runtime state (text color, FLIP, mark hidden while the flip layer runs): clearing it mid-flip makes the original CMYK mark
    // reappear under the white face, exposing a faint colored edge around each strip on the white veil (owner 2026-11-09).
    const keep = (name) => name === "open" || (name === "style" && (dialog.contains(current) || header.contains(current)));
    [...current.attributes].forEach(({ name }) => {
      if (!keep(name) && !next.hasAttribute(name)) current.removeAttribute(name);
    });
    [...next.attributes].forEach(({ name, value }) => {
      if (!keep(name)) current.setAttribute(name, value);
    });
  };

  const syncElementTree = (current, next) => {
    if (!current || !next || current.tagName !== next.tagName) return false;
    syncAttributes(current, next);
    // The flip layer (paintHeaderMark) and the reel (playHeaderReel) are inserted at runtime and the new page's HTML lacks them; skip them when comparing trees.
    const currentChildren = [...current.children].filter(
      (child) => !child.matches(".brand-lockup__mark-flip, .header-reel"),
    );
    const nextChildren = [...next.children];
    if (currentChildren.length !== nextChildren.length) return false;
    if (!currentChildren.length) {
      current.textContent = next.textContent;
      return true;
    }
    return currentChildren.every((child, index) =>
      syncElementTree(child, nextChildren[index]),
    );
  };

  const syncKeyedHead = (nextDocument, selector, keyFor) => {
    const currentNodes = [...document.head.querySelectorAll(selector)];
    const nextNodes = [...nextDocument.head.querySelectorAll(selector)];
    const currentByKey = new Map(currentNodes.map((node) => [keyFor(node), node]));
    const nextKeys = new Set();
    nextNodes.forEach((nextNode) => {
      const key = keyFor(nextNode);
      nextKeys.add(key);
      const current = currentByKey.get(key);
      if (current) {
        syncAttributes(current, nextNode);
        current.textContent = nextNode.textContent;
      } else {
        document.head.append(nextNode.cloneNode(true));
      }
    });
    currentNodes.forEach((node) => {
      if (!nextKeys.has(keyFor(node))) node.remove();
    });
  };

  const organizationScripts = (root) =>
    [...root.querySelectorAll('script[type="application/ld+json"]')].filter(
      (script) => {
        try {
          const value = JSON.parse(script.textContent);
          const entries = value?.["@graph"] || [value];
          return entries.some((entry) => entry?.["@type"] === "Organization");
        } catch {
          return false;
        }
      },
    );

  const syncDocumentState = (html) => {
    if (!html) return false;
    const nextDocument = new DOMParser().parseFromString(html, "text/html");
    if (!nextDocument.querySelector('[data-barba="container"]')) return false;
    document.title = nextDocument.title;
    syncKeyedHead(
      nextDocument,
      'meta[name="description"], meta[name="theme-color"], meta[property^="og:"], meta[name^="twitter:"]',
      (node) => `${node.tagName}:${node.getAttribute("name") || node.getAttribute("property")}`,
    );
    syncKeyedHead(
      nextDocument,
      'link[rel="canonical"], link[rel="alternate"][hreflang]',
      (node) => `${node.rel}:${node.hreflang || "canonical"}`,
    );
    const currentOrganizations = organizationScripts(document.head);
    const nextOrganizations = organizationScripts(nextDocument.head);
    currentOrganizations.forEach((script, index) => {
      if (nextOrganizations[index]) {
        script.textContent = nextOrganizations[index].textContent;
      } else {
        script.remove();
      }
    });
    nextOrganizations.slice(currentOrganizations.length).forEach((script) => {
      document.head.append(script.cloneNode(true));
    });

    document.documentElement.lang = nextDocument.documentElement.lang || "vi";
    const nextLocale = nextDocument.documentElement.dataset.routeLocale;
    if (nextLocale) document.documentElement.dataset.routeLocale = nextLocale;
    else delete document.documentElement.dataset.routeLocale;
    const preservedClasses = runtimeBodyClasses.filter((name) =>
      document.body.classList.contains(name),
    );
    document.body.className = nextDocument.body.className;
    preservedClasses.forEach((name) => document.body.classList.add(name));
    const nextProfile = nextDocument.body.dataset.detailHeroProfile;
    if (nextProfile) document.body.dataset.detailHeroProfile = nextProfile;
    else delete document.body.dataset.detailHeroProfile;

    // The header's `is-*` classes (mark color, tone, background) are runtime state; the new page's HTML lacks them so keep them, otherwise the logo
    // text flashes white for one frame on the veil (owner 2026-11-09). The inline style in the header is already kept by syncAttributes.
    const brandClasses = [...header.classList].filter((name) => name.startsWith("is-"));
    const persistentReady = persistentSelectors.every((selector) =>
      syncElementTree(
        document.querySelector(selector),
        nextDocument.querySelector(selector),
      ),
    );
    header.classList.add(...brandClasses);
    if (!persistentReady) return false;
    // syncAttributes just reset the mark's `d` to the original from the new page's HTML.
    brandLockups.forEach(snapBrandMark);
    setLanguageFromDocument();
    return true;
  };

  const rememberCurrentScroll = () => {
    if (shownEntry !== undefined) routeScrollPositions.set(shownEntry, Math.round(getPageScroll()));
  };

  const resolveNextScroll = (data) =>
    pendingLocaleNavigation?.scrollY ?? (TRAVERSALS.includes(data.trigger) ? entryScroll() : 0);

  // Back or Forward pressed again during a route: the page of the running route is not mounted, the last entry is (site-shell R8).
  const skippedByTraversal = (data) => {
    // A native load is on its way: mounting this page would write into an entry that is not its own.
    if (hardFallbackPending) return true;
    if (!pendingTraversal) return false;
    if (isAddressBarUrl(data.next.url.href)) {
      // Two entries of one URL: this page is the destination.
      pendingTraversal = undefined;
      return false;
    }
    shownEntry = undefined;
    return true;
  };

  const restorePendingLocaleUrl = (nextUrl) => {
    if (!pendingLocaleNavigation) return false;
    const pendingUrl = pendingLocaleNavigation.url;
    if (
      pendingUrl.pathname !== nextUrl.pathname ||
      pendingUrl.search !== nextUrl.search
    ) {
      return false;
    }
    window.history.replaceState(
      window.history.state,
      "",
      `${pendingUrl.pathname}${pendingUrl.search}`,
    );
    return true;
  };

  const clearPendingLocaleNavigation = (removeFallback = false) => {
    if (removeFallback && pendingLocaleNavigation) {
      try {
        window.sessionStorage.removeItem(
          localeScrollStateKey(pendingLocaleNavigation.url),
        );
      } catch {}
    }
    pendingLocaleNavigation = undefined;
  };

  const isExcludedRoute = (url) =>
    /^(?:\/admin|\/api|\/assets|\/media|\/downloads?)(?:\/|$)/.test(
      url.pathname,
    );
  const normalizePathname = (pathname) =>
    pathname === "/" ? "/" : `${pathname.replace(/\/+$/, "")}/`;
  const currentRouteLinkSelector =
    '[data-site-header] a[aria-current="page"], #site-menu a[aria-current="page"]';
  const isExactCurrentUrl = (url) =>
    url.origin === window.location.origin &&
    normalizePathname(url.pathname) === normalizePathname(window.location.pathname) &&
    url.search === window.location.search;
  const shouldPreventBarba = ({ el, href }) => {
    if (!href) return true;
    if (el?.matches?.("[data-language-option]")) {
      return true;
    }
    const url = new URL(href, window.location.href);
    if (
      url.origin !== window.location.origin ||
      isExcludedRoute(url) ||
      el?.target ||
      el?.hasAttribute?.("download")
    ) {
      return true;
    }
    return (
      url.pathname === window.location.pathname &&
      url.search === window.location.search
    );
  };




  const switchLocaleRoute = (language) => {
    const routeLocale = getRouteLocale();
    if (routeLocale !== "vi" && routeLocale !== "en") return Promise.resolve(false);
    if (localeSwitchPromise) return localeSwitchPromise;
    const nextLanguage = language === "en" ? "en" : "vi";
    localeSwitchPromise = (async () => {
      if (nextLanguage === currentLanguage) {
        await closeMenu(false);
        return true;
      }
      // Owner 2026-11-08: a language switch reruns all motion like F5. The veil covers then the destination page loads from scratch
      // (head-inline's route-enter opens the veil, the intro reruns, scroll returns to top); replace so no history entry is added.
      // Owner 2026-11-10: do not show the old-language header when the menu closes back on the veil; the reloaded destination page shows the new header.
      // replace() removes the old page from history so bfcache does not return the hidden header.
      header.style.visibility = "hidden";
      await (env.reduced() ? closeMenu(false) : coverRouteFromMenu());

      const url = new URL(window.location.href);
      const suffix = url.pathname.replace(/^\/(?:vi|en)(?=\/|$)/, "") || "/";
      // Advertising cluster and product pages: the language link already carries the path with the destination locale's slug.
      // Project detail and News pages have different VI and EN slugs: use the link when the current locale's link
      // points at the page being viewed (in-place filtering has not updated the link, so keep the prefix swap).
      const pathOf = (link) => link && new URL(link.href).pathname;
      const linksMatchPage = pathOf(document.querySelector(`[data-language-option="${currentLanguage}"][href]`)) === url.pathname;
      const option = (isAdvertisingPath(url.pathname) || linksMatchPage)
        && document.querySelector(`[data-language-option="${nextLanguage}"][href]`);
      url.pathname = option ? new URL(option.href).pathname : `${nextLanguage === "en" ? "/en" : ""}${suffix}`;
      url.hash = "";
      try {
        window.localStorage.setItem("tt-lang", nextLanguage);
      } catch {}
      hardFallbackPending = true;
      window.location.replace(url.href);
      return true;
    })().finally(() => {
      localeSwitchPromise = undefined;
    });
    return localeSwitchPromise;
  };

  document.addEventListener(
    "click",
    (event) => {
      const languageOption = event.target.closest("[data-language-option]");
      if (
        languageOption
        && (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      ) return;
      if (languageOption) {
        event.preventDefault();
        const nextLanguage = languageOption.dataset.languageOption;
        void switchLocaleRoute(nextLanguage).then((handled) => {
          if (!handled) applyLanguage(nextLanguage);
        });
        return;
      }

      const link = event.target.closest("a[href]");
      if (!link) return;
      if (link.getAttribute("aria-disabled") === "true") {
        event.preventDefault();
        return;
      }
      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      const plainPrimaryClick = event.button === 0
        && !event.altKey
        && !event.ctrlKey
        && !event.metaKey
        && !event.shiftKey;
      const persistentNavbarLink = link.matches(
        "[data-site-header] .desktop-nav a, #site-menu .menu-group__title",
      );
      const persistentAdvertisingLink = persistentNavbarLink
        && /^\/(?:en\/)?advertising-products\/?$/.test(destination.pathname);
      const currentParentLink = plainPrimaryClick
        && persistentNavbarLink
        && !link.target
        && !link.hasAttribute("download")
        && /^\/(?:en\/)?(?:residential|commercial|advertising-products)\/?$/.test(
          window.location.pathname,
        )
        && normalizePathname(destination.pathname) === normalizePathname(window.location.pathname)
        && (!persistentAdvertisingLink || destination.search === window.location.search)
        && !isAdvertisingPhotoUrl(new URL(window.location.href));
      // Touch screens have no back-to-top button (owner 2026-11-29, site-shell R3): the header logo first takes the page to the top,
      // and from the top it goes to the homepage.
      if (plainPrimaryClick && phoneQuery.matches && link.matches("[data-site-header] .brand") && getPageScroll() > 1) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setPageScroll(pageState, 0);
        return;
      }
      if (currentParentLink) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const returnToTop = () => setPageScroll(pageState, 0);
        if (link.closest("#site-menu")) {
          setPageScroll(pageState, 0, { instant: true });
          void closeMenu(false);
        } else {
          returnToTop();
        }
        return;
      }
      if (
        plainPrimaryClick
        && persistentAdvertisingLink
        && !link.target
        && !link.hasAttribute("download")
        // Detail or a cluster, product page in the same locale back to masonry in place (taxonomy R4).
        && isAdvertisingPath(window.location.pathname)
        && destination.pathname.slice(0, 4) === window.location.pathname.slice(0, 4)
        && destination.search === ""
        && destination.pathname !== `${window.location.pathname}${window.location.search}`
        && window.TruongThinhMasonry?.getAdapter?.()
      ) {
        // From photo, the navbar returns to the exact spot on the source masonry; from a filtered masonry it returns to All at the top.
        const fromGrid = !isAdvertisingPhotoUrl(new URL(window.location.href));
        const navigateToAdvertisingParent = (instant = false) => {
          if (window.TruongThinhMasonry?.navigateQuery?.(
            destination.href,
            { reason: "navbar" },
          )) {
            if (fromGrid) setPageScroll(pageState, 0, { instant });
            return true;
          }
          if (window.barba?.go) {
            window.barba.go(destination.href);
          } else {
            window.location.assign(destination.href);
          }
          return true;
        };
        if (link.closest("#site-menu")) {
          event.preventDefault();
          event.stopImmediatePropagation();
          void closeMenu(false).then(() => navigateToAdvertisingParent(true));
          return;
        }
        if (navigateToAdvertisingParent()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
      }
      if (
        plainPrimaryClick &&
        !link.target &&
        !link.hasAttribute("download") &&
        link.matches(currentRouteLinkSelector) &&
        isExactCurrentUrl(destination)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const sameDocument =
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search;
      if (!sameDocument) {
        // Ctrl/Shift/Meta+click opens a new tab, no route clears the pin layer.
        if (
          plainPrimaryClick &&
          !isExcludedRoute(destination) &&
          !link.target &&
          !link.hasAttribute("download")
        ) {
          pinHeaderForRoute();
        }
        return;
      }
      if (!link.matches(".brand")) return;
      event.preventDefault();
      setPageScroll(pageState, 0);
    },
    { signal: runtimeAbort.signal },
  );

  // A link in the menu leaves from the page's own entry, never from the menu's: drop that one first, then follow the link.
  window.addEventListener(
    "click",
    (event) => {
      const link = event.target instanceof Element && event.target.closest("#site-menu a[href]");
      if (!(link instanceof HTMLAnchorElement) || (!menuEntry && !menuPop)) return;
      if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (link.target || link.hasAttribute("download") || link.getAttribute("aria-disabled") === "true") return;
      if (link.origin !== window.location.origin || isExactCurrentUrl(link)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dropMenuEntry(() => link.click());
    },
    { capture: true, signal: runtimeAbort.signal },
  );
  openButton.addEventListener("click", openMenu, {
    signal: runtimeAbort.signal,
  });
  closeButton.addEventListener("click", () => closeMenu(), {
    signal: runtimeAbort.signal,
  });
  dialog.setAttribute("tabindex", "-1");
  dialog.addEventListener(
    "cancel",
    (event) => {
      event.preventDefault();
      closeMenu();
    },
    { signal: runtimeAbort.signal },
  );
  dialog.addEventListener(
    "click",
    (event) => {
      const link = event.target?.closest?.("a[href]");
      if (!link || !dialog.contains(link)) return;
      if (
        event.button !== 0 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        link.target ||
        link.hasAttribute("download")
      ) return;
      const destination = new URL(link.href, window.location.href);
      if (
        link.matches(currentRouteLinkSelector) &&
        isExactCurrentUrl(destination)
      ) {
        return;
      }
      if (link.getAttribute("aria-disabled") !== "true") closeMenu(false);
    },
    { signal: runtimeAbort.signal },
  );

  // Header padding changes gradually on collapse: re-measure height after the transition.
  header.addEventListener(
    "transitionend",
    (event) => {
      if (event.target !== header || !event.propertyName.startsWith("padding")) return;
      headerFollowStale = true;
      requestHeaderUpdate();
    },
    { signal: runtimeAbort.signal },
  );
  window.addEventListener("scroll", requestHeaderUpdate, {
    passive: true,
    signal: runtimeAbort.signal,
  });
  window.addEventListener("scroll", () => { placeTries = 0; if (phoneQuery.matches) placeTimer ??= window.setTimeout(notePlace, 150); }, {
    passive: true,
    signal: runtimeAbort.signal,
  });
  // A hand on the page ends the keeping. The place stays until the page scrolls: turned back after a tap, the page still returns to it.
  for (const type of ["touchstart", "wheel", "keydown"]) {
    window.addEventListener(type, () => { keepPlaceUntil = 0; keptAt = undefined; }, { capture: true, passive: true, signal: runtimeAbort.signal });
  }
  // The browser zooms back in once a grid has shrunk to the new width; until then the page end lay too high.
  window.visualViewport?.addEventListener("resize", keepPlace, { signal: runtimeAbort.signal });
  window.addEventListener("resize", requestLayoutUpdate, {
    passive: true,
    signal: runtimeAbort.signal,
  });
  window.addEventListener("site:layout", requestLayoutUpdate, {
    signal: runtimeAbort.signal,
  });
  window.addEventListener("languagechange", requestLayoutUpdate, {
    signal: runtimeAbort.signal,
  });
  document.addEventListener(
    "mousemove",
    (event) => {
      const canForceShow = headerHoverMedia.matches && event.screenY <= 350;
      if (canForceShow === header.classList.contains("forceShow")) return;
      header.classList.add("is-gliding");
      header.classList.toggle("forceShow", canForceShow);
    },
    { passive: true, signal: runtimeAbort.signal },
  );
  // Keyboard focus shows the header the same way (:focus-within).
  for (const type of ["focusin", "focusout"]) {
    header.addEventListener(type, () => header.classList.add("is-gliding"), { signal: runtimeAbort.signal });
  }
  // Chrome-style middle-mouse autoscroll (scroll-feel R6): Locomotive blocks native autoscroll so push the delta
  // through the wheel's own path; if Locomotive is not running or is locked, leave it to the browser.
  let autoscroll;
  let swallowClick = false;
  const autoscrollDeadZone = 15;
  const stopAutoscroll = () => {
    if (!autoscroll) return;
    window.cancelAnimationFrame(autoscroll.frame);
    autoscroll.origin.remove();
    delete document.documentElement.dataset.autoscroll;
    autoscroll = undefined;
  };
  const stepAutoscroll = (time) => {
    const { core } = autoscroll;
    if (core !== pageState?.smoothScroll?.scroll || core.stop) {
      stopAutoscroll();
      return;
    }
    const distance = autoscroll.mouseY - autoscroll.y;
    // Chrome's autoscroll formula: 0.000008 × |d|^2.2 times FixedVelocityCurve's 5000, no cap.
    const speed = Math.abs(distance) <= autoscrollDeadZone ? 0
      : Math.sign(distance) * 0.04 * Math.abs(distance) ** 2.2;
    document.documentElement.dataset.autoscroll = speed < 0 ? "up" : speed > 0 ? "down" : "idle";
    const seconds = Math.min(0.1, (time - (autoscroll.time ?? time)) / 1000);
    autoscroll.time = time;
    if (speed && seconds) {
      // updateDelta subtracts deltaY × multiplier like a reversed wheel event from virtual-scroll.
      core.updateDelta({ deltaX: 0, deltaY: -speed * seconds / core.multiplier });
      if (!core.isScrolling) core.startScrolling();
    }
    autoscroll.frame = window.requestAnimationFrame(stepAutoscroll);
  };
  document.addEventListener("mousedown", (event) => {
    if (autoscroll) {
      // The tap that stops autoscroll does not reach the link or button underneath.
      stopAutoscroll();
      swallowClick = true;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    swallowClick = false;
    const core = pageState?.smoothScroll?.scroll;
    if (event.button !== 1 || !core || core.stop
      || event.target.closest?.("a[href], button, input, textarea, select, label, dialog, [contenteditable]")) return;
    event.preventDefault();
    const origin = document.createElement("div");
    origin.className = "autoscroll-origin";
    origin.setAttribute("aria-hidden", "true");
    // Round to screen pixels so the icon edge does not fall on a half pixel at 125%, 150% scale.
    const snap = (value) => Math.round(value * window.devicePixelRatio) / window.devicePixelRatio;
    origin.style.left = `${snap(event.clientX)}px`;
    origin.style.top = `${snap(event.clientY)}px`;
    // Equal 2.5 gaps: ring inner edge to arrow, arrow to dot, dot to arrow, arrow to ring inner edge.
    origin.innerHTML = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="15"/><circle cx="16" cy="16" r="3"/>'
      + '<path d="M16 4.5l6 6H10z"/><path d="M16 27.5l6-6H10z"/></svg>';
    document.body.append(origin);
    autoscroll = { core, origin, y: event.clientY, mouseY: event.clientY, moved: false };
    autoscroll.frame = window.requestAnimationFrame(stepAutoscroll);
  }, { capture: true, signal: runtimeAbort.signal });
  document.addEventListener("mousemove", (event) => {
    if (!autoscroll) return;
    autoscroll.mouseY = event.clientY;
    if (Math.abs(event.clientY - autoscroll.y) > autoscrollDeadZone) autoscroll.moved = true;
  }, { passive: true, signal: runtimeAbort.signal });
  // Releasing the middle button inside the dead zone enters sticky mode; if dragged outside, it stops.
  document.addEventListener("mouseup", (event) => {
    if (autoscroll && event.button === 1 && autoscroll.moved) stopAutoscroll();
  }, { signal: runtimeAbort.signal });
  for (const type of ["click", "auxclick"]) {
    document.addEventListener(type, (event) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, signal: runtimeAbort.signal });
  }
  for (const type of ["wheel", "keydown", "blur"]) {
    window.addEventListener(type, stopAutoscroll, { capture: true, passive: true, signal: runtimeAbort.signal });
  }
  smoothMedia.addEventListener(
    "change",
    () => {
      if (!pageState) return;
      const scrollY = getPageScroll();
      destroySmoothScroll(pageState);
      initSmoothScroll(pageState, scrollY);
      setPageScroll(pageState, scrollY, { instant: true });
    },
    { signal: runtimeAbort.signal },
  );
  document.fonts?.addEventListener("loadingdone", requestLayoutUpdate, {
    signal: runtimeAbort.signal,
  });
  document.fonts?.addEventListener("loadingdone", scheduleTextMaskMeasurement, {
    signal: runtimeAbort.signal,
  });
  window.addEventListener("load", requestLayoutUpdate, {
    once: true,
    signal: runtimeAbort.signal,
  });

  setLanguageFromDocument();
  // The observer measures after the first layout; reading it here used to force that layout to run inside this task.
  if (typeof ResizeObserver === "undefined") measureDesktopNav();
  const directUrl = new URL(window.location.href);
  // Back or Forward pressed while this file was still loading: the URL moved on, the document did not. Nothing below may write to that
  // entry; the veil stays until its own page loads (site-shell R8).
  if (!isAddressBarUrl(env.loadedUrl)) {
    window.__ttMotionBoot?.claim?.();
    // Another press during that load: nothing else in this document listens, and the veil would stay for good.
    window.addEventListener("popstate", () => hardNavigate(window.location.href, "popstate"));
    hardNavigate(directUrl.href, "popstate");
    return;
  }
  window.history.replaceState(
    window.history.state,
    "",
    `${directUrl.pathname}${directUrl.search}`,
  );
  let directScroll;
  try {
    const saved = window.sessionStorage.getItem(localeScrollStateKey(directUrl));
    if (saved !== null && Number.isFinite(Number(saved))) directScroll = Number(saved);
    window.sessionStorage.removeItem(localeScrollStateKey(directUrl));
  } catch {}
  // Back from another site rebuilds the page when bfcache did not keep it; a reload starts at the top (owner 2026-12-22, #1700).
  try {
    const left = window.sessionStorage.getItem(leftScrollKey());
    window.sessionStorage.removeItem(leftScrollKey());
    if (left !== null && window.performance?.getEntriesByType?.("navigation")?.[0]?.type === "back_forward") directScroll ??= Number(left);
  } catch { /* Without storage the page starts at the top. */ }
  const directContainer = document.querySelector('[data-barba="container"]');
  const settledStartup = window.__ttMotionBoot?.fallback === true;
  const enteredViaRoute = document.documentElement.classList.contains("route-enter");
  let pendingAdvertisingFilter;
  let advertisingFilterQueueEnabled =
    directContainer?.dataset.barbaNamespace === "advertising-products";
  const clearPendingAdvertisingFilter = () => {
    pendingAdvertisingFilter = undefined;
    advertisingFilterQueueEnabled = false;
  };
  const replayPendingAdvertisingFilter = () => {
    const intent = pendingAdvertisingFilter;
    clearPendingAdvertisingFilter();
    if (!intent) return;
    const control = directContainer.querySelector(
      `[data-masonry-filter="${CSS.escape(intent.filter)}"]`,
    );
    if (control instanceof HTMLElement) {
      control.click();
      return;
    }
    hardNavigate(intent.href);
  };
  // Dragging the mouse to select the footer phone number or address to copy does not open its tel: or Maps link (owner 12/10).
  document.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest(".footer-hotline, .footer-office, .footer-address")
      && getSelection().toString()) event.preventDefault();
  });
  document.addEventListener("click", (event) => {
    if (!advertisingFilterQueueEnabled || window.TruongThinhMasonry?.getAdapter?.()) return;
    const control = event.target instanceof Element
      ? event.target.closest("[data-masonry-filter]")
      : null;
    const link = control?.closest("a[href]");
    if (
      !control
      || !link
      || !directContainer?.contains(control)
      || event.button !== 0
      || event.altKey
      || event.ctrlKey
      || event.metaKey
      || event.shiftKey
      || link.target
      || link.hasAttribute("download")
    ) return;
    const destination = new URL(link.href, window.location.href);
    // The rail points to a cluster page (advertising-taxonomy R4); the same Advertising root (VI at /advertising-products, EN at
    // /en/advertising-products, owner 2026-11-22) still queues in-place filtering.
    const advertisingRoot = (pathname) => pathname.replace(/^((?:\/en)?\/advertising-products)(?:\/.*)?$/, "$1");
    if (
      destination.origin !== window.location.origin
      || advertisingRoot(destination.pathname) !== advertisingRoot(window.location.pathname)
    ) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    pendingAdvertisingFilter = {
      filter: control.dataset.masonryFilter || "all",
      href: destination.href,
    };
  }, { capture: true, signal: runtimeAbort.signal });
  // Mount and Barba read layout; after the first frame that layout is done, so this script is still a short task.
  const afterFirstFrame = env.tick.frame().then(env.tick.task);
  if (enteredViaRoute) prepareRouteDestination(directContainer);
  const directCover = routeCoverCount;
  const directMount = afterFirstFrame.then(() => mountPage(directContainer, {
    scrollY: directScroll ?? window.scrollY,
    settledStartup,
    onLateFailure: (error) => handleDirectMountFailure(error),
  }));
  // The first paint has been taken over: later routes from this page run their own motion.
  void directMount.catch(() => {}).then(() => document.documentElement.removeAttribute("data-content-first"));
  const handleDirectMountFailure = (error) => {
    const intent = pendingAdvertisingFilter;
    clearPendingAdvertisingFilter();
    console.error("[advertising-products] direct dependency readiness failed", error);
    if (pageState?.container === directContainer) unmountPage();
    // The visitor has left for another page: neither load this one again nor touch that route's veil.
    if (directCover !== routeCoverCount) return;
    if (directContainer?.dataset.barbaNamespace !== "advertising-products") {
      hardNavigate(directUrl.href);
      return;
    }
    if (intent) {
      hardNavigate(intent.href);
      return;
    }
    const grid = directContainer.querySelector("[data-project-grid]");
    grid?.replaceChildren();
    if (grid) grid.hidden = true;
    directContainer.dataset.masonryFallback = "failed";
    document.documentElement.classList.add("motion-fallback");
    clearRouteEntry();
  };
  if (enteredViaRoute) {
    void directMount.then(
      (mounted) => {
        if (mounted) replayPendingAdvertisingFilter();
        else clearPendingAdvertisingFilter();
        if (mounted) return playRouteEnter(directCover);
        // A Back pressed during the mount: the veil belongs to that route, whose leave() and enter() await its tweens (card 1875).
        if (directCover === routeCoverCount) clearRouteEntry();
      },
      handleDirectMountFailure,
    );
  } else {
    setRouteVeil(0);
    void directMount.then(
      (mounted) => {
        if (mounted) replayPendingAdvertisingFilter();
        else clearPendingAdvertisingFilter();
      },
      handleDirectMountFailure,
    );
  }

  const replayTraversal = () => {
    const barba = /** @type {any} */ (window).barba;
    if (barba?.transitions?.isRunning) {
      requestAnimationFrame(replayTraversal);
      return;
    }
    const event = pendingTraversal;
    pendingTraversal = undefined;
    if (!event || hardFallbackPending) return;
    if (!isAddressBarUrl(barba.history.current.url)) barba.go(window.location.href, "popstate", event);
    // Back and Forward ended on the page of the route that just ran, which Barba ignores: open the veil again, or load a page that was skipped.
    else if (shownEntry === undefined) hardNavigate(window.location.href, "popstate");
    else void playRouteEnter();
  };
  window.addEventListener("popstate", (event) => {
    const advertising = window.TruongThinhMasonry;
    // Back while the photo viewer is open only closes the viewer (advertising-viewer-touch-zoom R10).
    if (advertising?.handleViewerPopState?.()) {
      event.stopImmediatePropagation();
      return;
    }
    if (menuPop || (menuEntry && isAddressBarUrl(menuHref))) {
      event.stopImmediatePropagation();
      const then = menuPop || closeMenu;
      menuPop = undefined;
      menuEntry = false;
      void then();
      return;
    }
    // Back held down and sent further than the menu's own entry: that page opens and the menu closes with it.
    if (menuEntry) {
      menuEntry = false;
      void closeMenu(false);
    }
    const previousHref = advertising?.getCurrentHref?.() || window.barba?.history?.current?.url;
    const nextHref = window.location.href;
    const running = window.barba?.transitions?.isRunning;
    if (running) {
      // Barba forces a native load (back to the top) for a traversal while a transition runs: hold the latest one, skip the page of
      // the running route and go straight to the last entry as a soft route (owner 2026-12-27, site-shell R8).
      event.stopImmediatePropagation();
      // Grid pages (Projects, Advertising) keep the native load: they restore scroll and card order from history state, while a deferred
      // soft route there can stall under the running mount (#1700 CI, projects-back-scroll). A press during that load replaces it.
      if (hardFallbackPending || isMasonryHistoryEntry(location.pathname)) {
        hardNavigate(nextHref, "popstate");
        return;
      }
      if (!pendingTraversal) requestAnimationFrame(replayTraversal);
      pendingTraversal = event;
      endReveal?.();
      return;
    }
    if (!advertising?.canHandlePopState?.(previousHref, nextHref)) {
      // Before Barba starts, nothing else would load the page of the new URL.
      if (!window.barba?.history?.current && !isAddressBarUrl(directUrl.href)) hardNavigate(nextHref, "popstate");
      return;
    }
    window.barba?.history?.change?.(nextHref, "popstate", event);
    const handled = advertising.handlePopState?.(
      event,
      previousHref,
      nextHref,
    );
    if (!handled) return;
    shownEntry = entryKey();
    event.stopImmediatePropagation();
  }, { signal: runtimeAbort.signal });

  void afterFirstFrame.then(() => {
    if (window.barba) {
      try {
        window.barba.init({
          preventRunning: true,
          timeout: 15_000,
          prefetchIgnore: true,
          prevent: shouldPreventBarba,
          requestError: (trigger, _action, url) => {
            const fallbackUrl = new URL(
              pendingLocaleNavigation?.url.href || url,
              window.location.href,
            );
            clearPendingLocaleNavigation();
            hardNavigate(fallbackUrl.href, trigger);
            return false;
          },
          transitions: [
            {
              name: "persistent-shell",
              sync: false,
              beforeLeave(data) {
                // Advertising destination: load the catalog in parallel with the veil covering; errors are left to beforeEnter and mount to handle as before.
                advertisingCatalogLoad = isAdvertisingPath(data.next.url.path)
                  ? window.TruongThinhDetail?.loadAdvertisingCatalog?.().catch(() => {})
                  : undefined;
                // Pin before releasing: forceShow and focus still say whether the header is in view (Back has no click to pin first).
                pinHeaderForRoute();
                releaseHeaderInteractionState();
                routeMountReady = false;
                rememberCurrentScroll();
              },
              async leave(data) {
                await coverRouteFromMenu();
                // Wait for the catalog before unmount: removing smooth scroll makes the native scrollbar appear and push the header left
                // during the network wait.
                catalogLate = !(await settlesWithin(advertisingCatalogLoad, VEIL_WAIT.mount));
                // Unmount runs outside the frame that just ended the veil.
                await env.tick.task();
                // The new page re-mounts smooth scroll right after; keep the native scrollbar hidden across the gap (site-shell R9).
                unmountPage({ keepNativeHidden: true });
                data.current.container.hidden = true;
              },
              async beforeEnter(data) {
                // Each heavy step (unmount, document sync, mount) is its own task so there is no long task > 50ms
                // on Android phones (decision phone-frame-budget).
                await env.tick.task();
                if (skippedByTraversal(data)) return;
                if (!syncDocumentState(data.next.html)) {
                  const fallbackUrl = new URL(
                    pendingLocaleNavigation?.url.href || data.next.url.href,
                    window.location.href,
                  );
                  hardNavigate(fallbackUrl.href);
                  return;
                }
                if (/** @type {any} */ (window).TruongThinhDetail?.routes.catalog.has(data.next.container.dataset.barbaNamespace)) {
                  try {
                    await window.TruongThinhDetail?.ensureAdvertisingDependencies?.(data.next.url.href);
                  } catch (error) {
                    console.error("[advertising-products] Barba dependency readiness failed", error);
                    hardNavigate(data.next.url.href, data.trigger);
                    return;
                  }
                }
                await env.tick.task();
                if (skippedByTraversal(data)) return;
                const nextUrl = new URL(data.next.url.href, window.location.href);
                restorePendingLocaleUrl(nextUrl);
                const scrollY = resolveNextScroll(data);
                shownEntry = entryKey();
                prepareRouteDestination(data.next.container);
                try {
                  routeMountReady = await mountPage(data.next.container, {
                    scrollY,
                    softNavigation: true,
                    // The veil already waited for this catalog once.
                    wait: catalogLate ? 0 : undefined,
                    onLateFailure: () => hardNavigate(data.next.url.href, data.trigger),
                  });
                } catch (error) {
                  console.error("[advertising-products] destination mount failed", error);
                  hardNavigate(data.next.url.href, data.trigger);
                }
              },
              async enter() {
                if (routeMountReady && !pendingTraversal) await playRouteEnter();
              },
              after() {
                if (pendingLocaleNavigation && pageState) {
                  setPageScroll(pageState, pendingLocaleNavigation.scrollY);
                }
                clearPendingLocaleNavigation(true);
              },
            },
          ],
        });
        // Barba treats every status other than 200 as an error and reloads the whole document, so Back to the 404 page loses the veil and reruns
        // the header intro. The site's 404 page (status 404) still takes the soft route like any other page (Shell R6).
        // barba.request is an internal API of the vendored 2.10.3; when upgrading Barba, rerun not-found-routes.e2e.mjs.
        shownEntry = entryKey();
        const barbaRequest = window.barba.request;
        window.barba.request = (href, timeout, onError, cache, headers) =>
          barbaRequest(href, timeout, (url, error) => error?.status === 404 || onError(url, error), cache, headers)
            .catch(async (error) => {
              if (error?.status !== 404) throw error;
              const html = await fetch(href).then((response) => response.text()).catch(() => "");
              if (!html.includes('data-barba-namespace="not-found"')) {
                onError(href, error);
                throw error;
              }
              cache.update(href, { status: "fulfilled", target: href });
              return { html, url: { href, ...window.barba.url.parse(href) } };
            });
      } catch {
        clearRouteEntry();
      }
    }
  });
  // The masonry keeps its own position with the card order; mid-route the entry is not the page on screen.
  const ownsEntry = () => !hardFallbackPending && !isMasonryHistoryEntry(location.pathname) && !window.barba?.transitions?.isRunning;
  // Chrome drops a history.replaceState made while leaving for another site; sessionStorage keeps the write.
  window.addEventListener("pagehide", () => {
    try { if (ownsEntry()) window.sessionStorage.setItem(leftScrollKey(), String(Math.round(getPageScroll()))); } catch { /* Storage is optional. */ }
  }, { signal: runtimeAbort.signal });
  // Each entry carries its own position for a rebuilt page. Capture: Barba pushes the next entry on the same click.
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !event.target.closest("a[href]")) return;
    // The grid adds entries of its own without a route.
    if (!window.barba?.transitions?.isRunning) shownEntry = entryKey();
    if (!ownsEntry()) return;
    window.history.replaceState({ ...window.history.state, ttScroll: Math.round(getPageScroll()) }, "");
  }, { capture: true, signal: runtimeAbort.signal });
  window.addEventListener(
    "pageshow",
    (event) => {
      releaseHeaderInteractionState();
      // A soft route frozen into bfcache resumes on its own; clearing it would kill the veil tween Barba's leave() still awaits,
      // leaving the old page under the new URL with links dead (card 1658). Reset only when no transition runs or hardNavigate left the page.
      if (event.persisted && (hardFallbackPending || !/** @type {any} */ (window).barba?.transitions?.isRunning)) {
        hardFallbackPending = false;
        routeInFlight = false;
        if (dialog.hasAttribute("open") || document.body.classList.contains("menu-open")) finishClose(false);
        dropMenuEntry();
        clearRouteEntry();
      }
      // No forced showHeader() (also inside finishClose without a menu): updateHeader (via requestLayoutUpdate) restores the header
      // for its zone, and a forced show made a scrolled-away PC header drop in on a bfcache Back (card 1658).
      requestLayoutUpdate();
    },
    { signal: runtimeAbort.signal },
  );

  window.__ttMotionRuntimeHealthy = true;
  window.__ttMotionBoot?.claim?.();
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => window.__ttMotionBoot?.release?.()),
  );
})();
