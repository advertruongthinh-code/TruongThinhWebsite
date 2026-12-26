// The marks on the page (docs/designs/cms/cms-staging-hud.md R2): one stylesheet for the document, so frame and label move with the
// card and no element or attribute of the site changes.
export type Item = { type: string; id: string; name: string | null; kind: "new" | "edit" | "delete"; pending: boolean; by: string; at: string };
export const KIND = { new: "Mới", edit: "Sửa", delete: "Xóa" };

const sheet = new CSSStyleSheet();
document.adoptedStyleSheets.push(sheet);
let current = "";

const LABEL = `position: absolute; padding: 1px 8px; border-radius: 6px; background: #ba5b3c; color: #fff;
  font: 600 12px/16px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; letter-spacing: normal; text-transform: none; pointer-events: none;`;

// cards: the changed cards; page: the change of the page itself. Without both the page has no mark.
export function showMarks(cards: Item[], page?: Item) {
  // The label hangs on the link, because the site draws the color layer of a loading card with both pseudo-elements of the card. It
  // stays inside the card: the hero of a grid page paints over what stands above the first row. The focus ring of the
  // card link has the place of the frame, so the frame gives way to it.
  const rules = (["new", "edit"] as const).flatMap((kind) => {
    const list = cards.filter((card) => card.kind === kind).flatMap(({ id }) => ["card", "related-card"].map((name) => `[data-masonry-${name}="${CSS.escape(id)}"]`)).join();
    return list ? [`:is(${list}) { outline: 2px dashed #ba5b3c; outline-offset: 4px; }`, `:is(${list}):has(> a:focus-visible) { outline-color: transparent; }`,
      `:is(${list}) > a::before { content: "${KIND[kind]}"; ${LABEL} z-index: 1; top: 8px; left: 8px; }`] : [];
  });
  // Under the header at rest, like the panel; on a phone the folded panel takes the whole width, so the label goes below it.
  if (page) {
    rules.push(`[data-barba="container"]::before { content: "${KIND[page.kind]}"; ${LABEL} z-index: 997; top: calc(var(--header-row-height, 68px) + 44px); left: var(--gutter, 16px); }`,
      `@media (max-width: 599px) { [data-barba="container"]::before { top: calc(var(--header-row-height, 60px) + 108px); } }`);
  }
  const next = rules.join("\n");
  if (next !== current) sheet.replaceSync(current = next);
}
