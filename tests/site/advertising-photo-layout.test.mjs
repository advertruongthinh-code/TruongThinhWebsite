import assert from "node:assert/strict";
import { test } from "node:test";
import { ADVERTISING_CARDS } from "../../src/site/advertising-products/catalog.mjs";
import { masonrySpacing, columnsForWidth, computeDetailGeometry } from "../../src/site/masonry/layout.mjs";

// Info stays within 28% of the viewport, unless primary fills its height cap: a short image leaves that space to a long
// description (advertising-detail R2, owner 2026-11-22).
const infoWithinCap = (geometry, viewportHeight) => geometry.descriptionHeight + geometry.internalGap <= viewportHeight * 0.28 + 1e-9
  || Math.abs(geometry.height - geometry.heightCap) <= 0.01;

const closeTo = (actual, expected, tolerance = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is within ${tolerance} of ${expected}`);
};

const measuredViewports = [
  { layoutViewportWidth: 310, viewportHeight: 740, headerHeight: 72.59375 },
  { layoutViewportWidth: 380, viewportHeight: 844, headerHeight: 72.59375 },
  { layoutViewportWidth: 834, viewportHeight: 390, headerHeight: 132.78125 },
  { layoutViewportWidth: 810, viewportHeight: 1180, headerHeight: 132.78125 },
  { layoutViewportWidth: 1024, viewportHeight: 768, headerHeight: 85.390625 },
  { layoutViewportWidth: 1329, viewportHeight: 912, headerHeight: 102.515625 },
  { layoutViewportWidth: 2560, viewportHeight: 1440, headerHeight: 102.515625 },
];

const base = {
  layoutViewportWidth: 1329,
  viewportHeight: 1400,
  columns: 4,
  headerHeight: 100,
  imageWidth: 1000,
  imageHeight: 1000,
};

test("uses span min(3, N) and ignores the old 1.80 ratio boundary", () => {
  const belowBand = computeDetailGeometry({ ...base, imageWidth: 1799 });
  const atBand = computeDetailGeometry({ ...base, imageWidth: 1800 });
  const aboveBand = computeDetailGeometry({ ...base, imageWidth: 1801 });

  assert.equal(belowBand.mode, "split");
  assert.equal(belowBand.span, 3);
  assert.equal(atBand.mode, "split");
  assert.equal(atBand.span, 3);
  assert.equal(aboveBand.mode, "split");
  assert.equal(aboveBand.span, 3);

  const sparse = computeDetailGeometry({ ...base, columns: 1, imageWidth: 2000 });
  assert.equal(sparse.span, 1);
  const narrow = computeDetailGeometry({ ...base, columns: 2, imageWidth: 1000 });
  assert.equal(narrow.span, 2, "narrow grids clamp D10 span to N=2");
});

test("uses the approved 220px grid target without decreasing columns on wider viewports", () => {
  const cases = [
    [719, 2], [720, 3], [721, 3], [750, 3], [751, 3], [960, 3], [961, 3],
    [1004, 3], [1005, 4], [1006, 4], [1200, 4], [1201, 4],
  ];
  let previous = 0;
  for (const [width, expected] of cases) {
    const columns = columnsForWidth(width);
    assert.equal(columns, expected, `${width}px`);
    assert.ok(columns >= previous, `${width}px never decreases the column count`);
    previous = columns;
  }
});

test("splits a three-column desktop primary into a two-column hero and one-column info", () => {
  const geometry = computeDetailGeometry(base);

  assert.equal(geometry.mode, "split");
  assert.equal(geometry.span, 3);
  closeTo(geometry.width, 935.5);
  closeTo(geometry.imageZoneWidth, 612);
  closeTo(geometry.descriptionWidth, 288.5);
  closeTo(geometry.internalGap, 35);
  closeTo(geometry.imageZoneHeight, 612, 1e-9);
  closeTo(geometry.height, 612);
});

test("split primary takes the media height up to the viewport cap (primary-video-player R6)", () => {
  const viewport = { layoutViewportWidth: 1440, viewportHeight: 900, columns: 4, headerHeight: 102.515625 };
  const landscape = computeDetailGeometry({ ...viewport, imageWidth: 960, imageHeight: 640 });
  assert.equal(landscape.mode, "split");
  closeTo(landscape.imageZoneWidth, 668, 1);
  closeTo(landscape.imageZoneHeight, landscape.imageZoneWidth / 1.5);
  closeTo(landscape.height, landscape.imageZoneHeight);
  closeTo(landscape.descriptionHeight, landscape.height);
  assert.equal(landscape.hasContainOverflow, false, "landscape media has no zoom blur band above or below");
  const portrait = computeDetailGeometry({ ...viewport, imageWidth: 640, imageHeight: 960 });
  closeTo(portrait.imageZoneHeight, portrait.heightCap);
  closeTo(portrait.height, portrait.heightCap);
  assert.equal(portrait.hasContainOverflow, true, "portrait media keeps zoom blur at both sides");
});

test("full-span landscape primary ends after its width-fitted image and natural description", () => {
  const geometry = computeDetailGeometry({
    layoutViewportWidth: 390, viewportHeight: 800, columns: 1,
    headerHeight: 72.59375, imageWidth: 2000, imageHeight: 1000,
    descriptionHeight: 120,
  });
  assert.equal(geometry.mode, "pinterest");
  closeTo(geometry.width, 360);
  closeTo(geometry.descriptionHeight, 120);
  closeTo(geometry.imageZoneHeight, 180);
  closeTo(geometry.height, 315);
  closeTo(geometry.imageWidth, geometry.imageZoneWidth);
  closeTo(geometry.imageHeight, geometry.imageZoneHeight);
  assert.equal(geometry.hasContainOverflow, false);
});

test("full-span portrait primary caps height and leaves side overflow only", () => {
  const geometry = computeDetailGeometry({
    layoutViewportWidth: 390, viewportHeight: 800, columns: 1,
    headerHeight: 72.59375, imageWidth: 400, imageHeight: 1000,
    descriptionHeight: 120,
  });
  // Stacked primary has no peek (advertising-detail R2, owner 2026-11-23): the image takes the room the description leaves above the margin.
  assert.equal(geometry.belowPeek, 0);
  closeTo(geometry.imageZoneHeight, 800 - geometry.top - 15 - 120 - geometry.internalGap);
  closeTo(geometry.height, 800 - geometry.top - 15);
  closeTo(geometry.imageHeight, geometry.imageZoneHeight);
  assert(geometry.imageWidth < geometry.imageZoneWidth);
  assert.equal(geometry.hasContainOverflow, true);
});

test("stacked primary gives a clipped description the room down to the outer margin", () => {
  const options = { layoutViewportWidth: 768, viewportHeight: 1024, columns: 3, headerHeight: 72, imageWidth: 560, imageHeight: 1000 };
  const short = computeDetailGeometry({ ...options, descriptionHeight: 150 });
  const long = computeDetailGeometry({ ...options, descriptionHeight: 300 });
  const clipped = computeDetailGeometry({ ...options, descriptionHeight: 2000 });
  assert.equal(short.mode, "pinterest");
  closeTo(short.descriptionHeight, 150);
  // Past the 28% floor the image keeps its size, whatever the description needs.
  closeTo(long.imageZoneHeight, clipped.imageZoneHeight);
  for (const geometry of [short, long, clipped]) closeTo(geometry.height, geometry.heightCap);
  // A landscape image leaves more room than a short description needs: primary ends with the text.
  const wide = computeDetailGeometry({ ...options, imageWidth: 2000, descriptionHeight: 150 });
  closeTo(wide.descriptionHeight, 150);
  assert(wide.height < wide.heightCap);
  // The button at the end of the description keeps the margin of the sides and top from the screen bottom (owner 2026-12-24).
  closeTo(clipped.top + clipped.height, 1024 - (clipped.top - 72));
  closeTo(clipped.top - 72, 25);
  closeTo(clipped.descriptionHeight, clipped.heightCap - clipped.imageZoneHeight - clipped.internalGap);
});

// Owner 2026-12-24: a photo on an upright phone either fills the width or leaves strips wide enough to look meant; the button margin stays.
test("zoom blur strips of a stacked primary are never a thin sliver", () => {
  for (const [width, height] of [[360, 553], [360, 640], [375, 667], [360, 740], [390, 664], [390, 844], [430, 932], [820, 1180]]) {
    for (let ratio = 0.5; ratio <= 2; ratio += 0.01) {
      const geometry = computeDetailGeometry({ layoutViewportWidth: width, viewportHeight: height, headerHeight: 80,
        imageWidth: 1000 * ratio, imageHeight: 1000, descriptionHeight: 5000, minimumDescriptionHeight: 165 });
      const strip = (geometry.imageZoneWidth - geometry.imageWidth) / 2;
      const label = `${width}x${height} ratio ${ratio.toFixed(2)}: strip ${strip}`;
      assert(strip < 0.01 || strip >= geometry.imageZoneWidth / 10 - 0.01, label);
      if (geometry.width / ratio <= geometry.heightCap - geometry.internalGap - 165) assert(strip < 0.01, `${label}, though the photo fits`);
      closeTo(geometry.top + geometry.height, height - (width <= 750 ? 15 : 25));
    }
  }
});

test("stacked primary on a very short viewport sizes the image from the full height", () => {
  const options = { layoutViewportWidth: 300, viewportHeight: 320, columns: 2, headerHeight: 52, imageWidth: 1000, imageHeight: 1000 };
  for (const minimumDescriptionHeight of [150, 190]) {
    const geometry = computeDetailGeometry({ ...options, minimumDescriptionHeight, descriptionHeight: 400 });
    assert(geometry.imageZoneHeight > 40, `min ${minimumDescriptionHeight}: image zone ${geometry.imageZoneHeight}`);
    assert(geometry.top + geometry.height <= 320 + 1e-9);
  }
});

test("full-span long description takes the room a short image leaves, up to the height cap", () => {
  const geometry = computeDetailGeometry({
    layoutViewportWidth: 390, viewportHeight: 800, columns: 1,
    headerHeight: 72.59375, imageWidth: 2000, imageHeight: 1000,
    descriptionHeight: 600,
  });
  assert(infoWithinCap(geometry, 800));
  closeTo(geometry.imageZoneHeight, 180);
  closeTo(geometry.height, geometry.imageZoneHeight + geometry.descriptionHeight + geometry.internalGap);
  closeTo(geometry.height, geometry.heightCap);
  assert(geometry.height < 800);
});

test("uses Pinterest layout whenever the primary spans every column", () => {
  const phone = computeDetailGeometry({
    ...base,
    layoutViewportWidth: 750,
    viewportHeight: 900,
    columns: 3,
  });
  const tablet = computeDetailGeometry({
    ...base,
    layoutViewportWidth: 751,
    viewportHeight: 900,
    columns: 3,
  });

  const split = computeDetailGeometry({
    ...base,
    layoutViewportWidth: 1005,
    viewportHeight: 900,
    columns: 4,
  });

  for (const geometry of [phone, tablet]) {
    assert.equal(geometry.mode, "pinterest");
    assert.equal(geometry.span, geometry.columns);
    assert.equal(geometry.descriptionWidth, geometry.width);
    assert.ok(geometry.top + geometry.height <= 900);
    assert.ok(infoWithinCap(geometry, 900));
    closeTo(geometry.imageZoneHeight + geometry.descriptionHeight + geometry.internalGap, geometry.height);
  }
  assert.equal(split.mode, "split");
  assert.equal(split.span, 3);
});

test("keeps responsive gaps and safe insets while capping full-span primary at the viewport", () => {
  const cases = [
    { width: 700, height: 500, gap: 15, peek: 50 },
    { width: 1000, height: 1400, gap: 25, peek: 0 },
    { width: 1000, height: 900, gap: 25, peek: 50 },
    { width: 1300, height: 1500, gap: 35, peek: 50 },
  ];

  for (const sample of cases) {
    const geometry = computeDetailGeometry({
      ...base,
      layoutViewportWidth: sample.width,
      viewportHeight: sample.height,
      columns: columnsForWidth(sample.width),
      headerHeight: 70,
      safeTop: 5,
      safeBottom: 7,
      imageWidth: 3000,
    });

    assert.equal(geometry.gap, sample.gap);
    assert.equal(geometry.belowPeek, sample.peek);
    closeTo(geometry.top, 70 + sample.gap + 5);
    // Split leaves the gap and peek; stacked (pinterest) primary leaves the outer margin at any column count (advertising-detail R2).
    closeTo(
      geometry.heightCap,
      sample.height - geometry.top - (sample.peek ? sample.gap + sample.peek : geometry.top - 70 - 5) - 7,
    );
    assert.equal(geometry.mode, geometry.span === geometry.columns && sample.width <= sample.height ? "pinterest" : "split");
    if (geometry.mode === "split") {
      closeTo(geometry.height, Math.min(geometry.imageZoneWidth / 3, geometry.heightCap));
      assert.ok(geometry.top + geometry.height + (sample.peek && sample.gap + sample.peek) + 7 <= sample.height);
    } else {
      assert.ok(geometry.top + geometry.height + (sample.peek && sample.gap + sample.peek) + 7 <= sample.height + 1e-9);
      assert.ok(geometry.imageZoneHeight <= geometry.width / (3000 / base.imageHeight) + 1e-9);
      closeTo(geometry.imageZoneHeight + geometry.descriptionHeight + geometry.internalGap, geometry.height);
    }
  }
});

test("uses one responsive token for detail outer edges and the navbar-to-primary gap", () => {
  for (const layoutViewportWidth of [320, 750, 751, 820, 960, 961, 1200, 1201, 1569, 1920, 2560]) {
    const geometry = computeDetailGeometry({
      ...base,
      layoutViewportWidth,
      viewportHeight: 1200,
      columns: columnsForWidth(layoutViewportWidth),
      headerHeight: 100,
    });
    assert.equal(geometry.top - base.headerHeight, masonrySpacing(layoutViewportWidth).outer,
      `${layoutViewportWidth}px detail outer gap matches the navbar-to-primary gap`);
  }
});

test("fits split primary to its media and keeps a wide full-span image at natural height", () => {
  const split = computeDetailGeometry(base);
  const pinterest = computeDetailGeometry({ ...base, layoutViewportWidth: 390, columns: 1, imageWidth: 4000 });

  closeTo(split.height, split.imageZoneWidth);
  assert.equal(pinterest.mode, "pinterest");
  assert(pinterest.height < base.viewportHeight);
  closeTo(pinterest.imageWidth / pinterest.imageHeight, 4);
  closeTo(pinterest.imageWidth, pinterest.imageZoneWidth);
  closeTo(pinterest.imageHeight, pinterest.imageZoneHeight);
  assert.equal(pinterest.hasContainOverflow, false);
});

test("keeps split primary at its media height when measured text changes", () => {
  const first = computeDetailGeometry(base);
  const measured = computeDetailGeometry({ ...base, descriptionHeight: 500 });

  assert.equal(measured.mode, "split");
  closeTo(measured.width, first.width);
  closeTo(measured.descriptionWidth, first.descriptionWidth);
  closeTo(measured.height, first.height);
  closeTo(measured.descriptionHeight, first.descriptionHeight);
  closeTo(measured.imageZoneHeight, first.imageZoneHeight);
});

test("uses natural full-span description until its viewport cap, then paginates", () => {
  const first = computeDetailGeometry({ ...base, layoutViewportWidth: 390, columns: 1, viewportHeight: 1600, imageWidth: 2000 });
  const measured = computeDetailGeometry({
    ...base,
    layoutViewportWidth: 390,
    columns: 1,
    viewportHeight: 1600,
    imageWidth: 2000,
    descriptionHeight: 400,
  });
  const overflow = computeDetailGeometry({
    ...base,
    layoutViewportWidth: 390,
    columns: 1,
    viewportHeight: 800,
    imageWidth: 2000,
    descriptionHeight: 2000,
  });

  assert.equal(measured.mode, "pinterest");
  closeTo(measured.width, first.width);
  closeTo(measured.descriptionWidth, first.descriptionWidth);
  closeTo(measured.descriptionHeight, 400);
  assert.ok(measured.height < first.height && first.height < 1600);
  assert.ok(infoWithinCap(measured, 1600));
  closeTo(measured.imageZoneHeight + measured.descriptionHeight + measured.internalGap, measured.height);
  closeTo(measured.imageZoneHeight, first.imageZoneHeight);
  assert(measured.descriptionHeight < first.descriptionHeight);
  assert(overflow.height < 800);
  assert.ok(infoWithinCap(overflow, 800));
  closeTo(overflow.imageZoneHeight + overflow.descriptionHeight + overflow.internalGap, overflow.height);
});

test("preserves output fields and contains every catalog photo across measured viewports", () => {
  const expectedFields = [
    "belowPeek", "cardWidth", "columns", "descriptionHeight", "descriptionWidth",
    "gap", "gridWidth", "hasContainOverflow", "height", "heightCap", "imageHeight", "imageWidth",
    "imageZoneHeight", "imageZoneWidth", "internalGap", "mode", "span", "top", "width",
  ];
  let cases = 0;

  for (const viewport of measuredViewports) {
    for (const card of ADVERTISING_CARDS) {
      const first = computeDetailGeometry({
        ...viewport,
        imageWidth: card.media.width,
        imageHeight: card.media.height,
      });
      const measured = computeDetailGeometry({
        ...viewport,
        imageWidth: card.media.width,
        imageHeight: card.media.height,
        descriptionHeight: 180,
      });
      const ratio = card.media.width / card.media.height;
      const expectedSpan = Math.min(3, first.columns);

      cases += 1;
      assert.deepEqual(Object.keys(first).sort(), expectedFields);
      assert.equal(first.span, expectedSpan);
      const fullSpan = first.span === first.columns;
      assert.equal(first.mode, fullSpan && viewport.layoutViewportWidth <= viewport.viewportHeight ? "pinterest" : "split");
      assert.ok(first.imageWidth > 0);
      assert.ok(first.imageHeight > 0);
      assert.ok(first.descriptionWidth > 0);
      assert.ok(first.descriptionHeight > 0);
      closeTo(first.imageWidth / first.imageHeight, ratio, 1e-12);
      assert.ok(first.imageWidth <= first.imageZoneWidth + 1e-9);
      assert.ok(first.imageHeight <= first.imageZoneHeight + 1e-9);
      assert.equal(first.hasContainOverflow,
        first.imageWidth < first.imageZoneWidth - 0.5 || first.imageHeight < first.imageZoneHeight - 0.5);
      if (first.mode === "split") {
        closeTo(first.imageZoneHeight, Math.min(first.imageZoneWidth / ratio, first.heightCap));
        closeTo(first.height, first.imageZoneHeight);
        closeTo(first.descriptionHeight, first.height);
        assert.ok(first.top + first.height + (first.belowPeek ? first.gap + (fullSpan ? 0 : first.belowPeek) : 0) <= viewport.viewportHeight + 1e-9);
      } else {
        assert.ok(first.top + first.height <= viewport.viewportHeight);
        assert.ok(first.imageZoneHeight <= first.width / ratio + 1e-9);
        assert.ok(infoWithinCap(first, viewport.viewportHeight));
        closeTo(first.imageZoneHeight + first.descriptionHeight + first.internalGap, first.height);
      }
      closeTo(measured.width, first.width);
      closeTo(measured.descriptionWidth, first.descriptionWidth);
      assert.equal(measured.span, first.span);
      assert.equal(measured.mode, first.mode);
      if (first.mode === "split") closeTo(measured.height, first.height);
      else assert.ok(measured.top + measured.height <= viewport.viewportHeight);
    }
  }

  assert.equal(cases, measuredViewports.length * ADVERTISING_CARDS.length);
});

test("L04R keeps existing geometry when readable floors fit and grows only insufficient zones", () => {
  const options = { ...base, layoutViewportWidth: 390, columns: 1, viewportHeight: 844, imageWidth: 2000, descriptionHeight: 300 };
  const original = computeDetailGeometry(options);
  assert.deepEqual(computeDetailGeometry({ ...options, minimumDescriptionHeight: 0, minimumImageZoneHeight: 0 }), original);
  assert.deepEqual(computeDetailGeometry({ ...options, minimumDescriptionHeight: 100, minimumImageZoneHeight: 80 }), original);
  const readable = computeDetailGeometry({ ...options, minimumDescriptionHeight: 340, minimumImageZoneHeight: 104 });
  assert.equal(readable.descriptionHeight, 340);
  assert.ok(readable.descriptionHeight > original.descriptionHeight);
  assert.ok(readable.imageZoneHeight >= 104);
  closeTo(readable.imageWidth / readable.imageHeight, options.imageWidth / options.imageHeight);
  closeTo(readable.height, readable.imageZoneHeight + readable.descriptionHeight + readable.internalGap);
  const split = computeDetailGeometry({ ...base, viewportHeight: 390, minimumDescriptionHeight: 420, minimumImageZoneHeight: 104 });
  assert.equal(split.mode, "split");
  assert.equal(split.descriptionHeight, 420);
  assert.equal(split.height, 420);
  assert.ok(split.imageZoneHeight < split.height, "the image zone keeps its media height; taller info runs below it");
  assert.ok(split.top + split.height > 390, "insufficient viewport becomes scrollable");
  for (const field of ["minimumDescriptionHeight", "minimumImageZoneHeight"]) {
    for (const value of [-1, NaN, Infinity]) assert.throws(() => computeDetailGeometry({ ...base, [field]: value }), TypeError);
  }
});

test("validates finite inputs and rejects physically impossible geometry", () => {
  assert.throws(() => computeDetailGeometry(), TypeError);
  assert.throws(() => computeDetailGeometry({ ...base, imageWidth: 0 }), TypeError);
  assert.throws(() => computeDetailGeometry({ ...base, columns: null }), TypeError);
  assert.throws(() => computeDetailGeometry({ ...base, safeTop: -1 }), TypeError);
  assert.throws(() => computeDetailGeometry({ ...base, descriptionHeight: -1 }), TypeError);
  assert.throws(() => computeDetailGeometry({ ...base, descriptionHeight: Number.NaN }), TypeError);
  assert.throws(() => computeDetailGeometry({ ...base, descriptionHeight: Number.POSITIVE_INFINITY }), TypeError);
  assert.throws(() => computeDetailGeometry({
    ...base,
    layoutViewportWidth: 390,
    viewportHeight: 180,
    headerHeight: 100,
  }), RangeError);
  const compactLandscape = computeDetailGeometry({
    ...base,
    layoutViewportWidth: 390,
    columns: columnsForWidth(390),
    viewportHeight: 188,
    headerHeight: 100,
    imageWidth: 2000,
  });
  assert.equal(compactLandscape.mode, "split");
  assert.ok(compactLandscape.top + compactLandscape.height <= 188);
  const compactPinterest = computeDetailGeometry({
    ...base,
    layoutViewportWidth: 390,
    columns: columnsForWidth(390),
    viewportHeight: 400,
    headerHeight: 280,
    imageWidth: 2000,
  });
  assert.equal(compactPinterest.mode, "pinterest");
  assert.ok(compactPinterest.top + compactPinterest.height <= 400);
  assert.ok(infoWithinCap(compactPinterest, 400));
});

test("touch shows the whole description: the info column grows, the media keeps its size", () => {
  for (const viewport of [{ layoutViewportWidth: 390, viewportHeight: 844 }, { layoutViewportWidth: 844, viewportHeight: 390 }]) {
    const options = { ...viewport, headerHeight: 80, imageWidth: 2000, imageHeight: 3000, descriptionHeight: 575, minimumDescriptionHeight: 170 };
    const clipped = computeDetailGeometry(options);
    const whole = computeDetailGeometry({ ...options, fullDescription: true });
    closeTo(whole.descriptionHeight, 575);
    assert(clipped.descriptionHeight < 575);
    closeTo(whole.imageZoneHeight, clipped.imageZoneHeight);
    closeTo(whole.height, whole.mode === "split" ? 575 : whole.imageZoneHeight + whole.internalGap + 575);
  }
});
