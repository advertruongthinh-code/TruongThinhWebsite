// Shared blocks (`.blk-*`, scripts/site/blocks.mjs) look the same on every page (owner 2026-12-15, duplicate audit pattern A): a CSS
// selector must not scope a block to one page with `[data-barba-namespace=...]`. The list below holds the page-scoped selectors that
// already exist; it may only shrink: a new one fails, and a listed one that is gone must be removed from the list.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const ALLOWED = new Set([
  // Temporary: the project strip rules for 1023px and below and touch screens. Merging them changes how phones render, so DRY step 4
  // does it in its own PR (owner 2026-12-19: the PC card does not touch mobile); remove these entries then.
  'detail.css: :is([data-barba-namespace="home"], [data-barba-namespace="residential"], [data-barba-namespace="commercial"]) .blk-projects .project-card',
  'detail.css: :is([data-barba-namespace="home"], [data-barba-namespace="residential"], [data-barba-namespace="commercial"]) .blk-projects .project-card:nth-child(even)',
  'detail.css: :is([data-barba-namespace="home"], [data-barba-namespace="residential"], [data-barba-namespace="commercial"]) .blk-projects .project-card__media',
  'detail.css: :is([data-barba-namespace="home"], [data-barba-namespace="residential"], [data-barba-namespace="commercial"]) .blk-projects__track',
  'detail.css: :root :is([data-barba-namespace="home"], [data-barba-namespace="residential"], [data-barba-namespace="commercial"]) .blk-projects .project-card__media',
  'detail.css: [data-barba-namespace="project"] .blk-projects .project-card',
  'detail.css: [data-barba-namespace="project"] .blk-projects .project-card--low',
  'detail.css: [data-barba-namespace="project"] .blk-projects .project-card__media',
  'detail.css: [data-barba-namespace="project"] .blk-projects__name',
  'detail.css: [data-barba-namespace="project"] .blk-projects__track',
  'detail.css: [data-barba-namespace="project"] .blk-title h2',
  'detail.css: [data-barba-namespace="project"] .blk-pair',
  'detail.css: [data-barba-namespace="project"] .blk-pair--right-large .blk-pair__item:nth-child(1)',
  'detail.css: [data-barba-namespace="project"] .blk-pair--left-large .blk-pair__item:nth-child(2)',
  'detail.css: [data-barba-namespace="project"] .blk-facts',
  'detail.css: [data-barba-namespace="project"] .blk-facts__list',
  'detail.css: [data-barba-namespace="project"] .blk-facts__label',
  'detail.css: [data-barba-namespace="project"] .blk-facts__text',
  'detail.css: [data-barba-namespace="project"] .blk-facts__item',
  'detail.css: [data-barba-namespace="project"] .blk-facts__item:first-child',
  'detail.css: [data-barba-namespace="project"] .blk-facts__item:last-child',
  'detail.css: [data-barba-namespace="project"] .blk-facts__item:nth-child(2n)',
  'detail.css: [data-barba-namespace="project"] .blk-facts__item::before',
  'detail.css: :is([data-barba-namespace="news"], [data-barba-namespace="project"]) .blk-cta__arrow',
  'detail.css: :is([data-barba-namespace="news"], [data-barba-namespace="project"]) .blk-cta__link',
]);

const dir = new URL("../../src/site/", import.meta.url);

const pageScopedBlockSelectors = () => {
  const found = new Set();
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".css"))) {
    const css = readFileSync(new URL(file, dir), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [, head] of css.matchAll(/([^{}]+)\{/g)) {
      const selector = head.trim().replace(/\s+/g, " ");
      if (selector.startsWith("@")) continue;
      // Split the list on top-level commas only, not the ones inside :is().
      for (const part of selector.split(/,(?![^(]*\))/)) {
        if (part.includes("data-barba-namespace=") && part.includes(".blk-")) found.add(`${file}: ${part.trim()}`);
      }
    }
  }
  return found;
};

test("no new page-scoped selector on a shared block", () => {
  const found = pageScopedBlockSelectors();
  const added = [...found].filter((selector) => !ALLOWED.has(selector));
  assert.deepEqual(added, [], "style the shared block once for every page instead of scoping it with [data-barba-namespace]");
});

test("the exception list only shrinks: drop entries that no longer exist", () => {
  const found = pageScopedBlockSelectors();
  assert.deepEqual([...ALLOWED].filter((selector) => !found.has(selector)), []);
});
