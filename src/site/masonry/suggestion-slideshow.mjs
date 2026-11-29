import { env } from "./host.mjs";
import { mountPushRotator, PUSH_TIMING } from "./push-rotator.mjs";
import { shuffleWithSeed } from "./random-order.mjs";
export { PUSH_TIMING };
const decks = new Map();

// Keep each group's sample set stable for the lifetime of this document.
export function suggestionDeck(key, cards) {
  if (!decks.has(key)) {
    decks.set(key, shuffleWithSeed(cards, Math.random(), key).slice(0, 9));
  }
  return decks.get(key);
}

// Timing follows the home hero (motion.js): each image holds 5s (owner dropped zoom out 2026-10-10). Horizontal push transition
// (owner chose D+B 2026-10-10): the new image slides in from the right, pushing the old image left over 0.9s; each later button
// is offset 0.4s from the previous one to form a wave. A one-image set pushes itself so the loop still repeats. The timing core
// is shared with the home News cells (push-rotator.mjs).
export function mountSuggestionSlides(root, { cards, createImage, isReduced, signal }) {
  const layer = button => button.querySelector('[data-masonry-suggestion-image-layer="current"]');
  return mountPushRotator(root, {
    cells: () => root.querySelectorAll("[data-masonry-suggestion-tag]"),
    hold: 5000, isReduced, reducedQuery: env.reducedMotion, signal,
    current: layer,
    next: (button) => {
      const tag = button.dataset.masonrySuggestionTag;
      const deck = suggestionDeck(tag, cards.filter(card => card.tagIds?.includes(tag)));
      if (!deck.length) return null;
      const index = deck.findIndex(card => card.id === layer(button)?.dataset.masonrySuggestionPhoto);
      const card = deck[(index + 1) % deck.length];
      const next = createImage(card);
      // Eager drops "auto" from sizes; pin the button width before the request starts.
      if (next.srcset) next.sizes = `${Math.ceil(button.getBoundingClientRect().width)}px`;
      next.loading = "eager";
      next.dataset.masonrySuggestionImageLayer = "next";
      next.dataset.masonrySuggestionPhoto = card.id;
      return { incoming: next, ready: next.decode() };
    },
    place: (button, next, current) => button.insertBefore(next, current?.nextSibling || null),
    settle: (button, next, current) => {
      current?.remove();
      next.dataset.masonrySuggestionImageLayer = "current";
    },
    discard: (button, next) => next.remove(),
    cellPaused: button => button.getAttribute("aria-pressed") === "true",
    watch: [[root, { attributes: true, attributeFilter: ["aria-pressed"], subtree: true }]],
  });
}
