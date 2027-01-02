// The description of a card, a project or a News post as it is stored (cms-content R8): one row for each line, "• " or "1. " before an item,
// a tab before an indented line, a blank line before a new paragraph, and **bold**, *italic*, __underline__ in it. Plain JS without the
// marks of src/cms/inline-marks.ts, as the browser draws it too (masonry/runtime.mjs); scripts/site/description.mjs writes the same rows as HTML.
const LEAD = /^\t*(•|\d+\.) |^\t+/;
const OPEN = /^(\*\*\*(?=.+?\*\*\*)|\*\*|\*)?(__)?/;
const ROWS = { bullet: "detail-description__bullet", number: "detail-description__number", indent: "detail-description__indent", line: "detail-description__line" };
const TAGS = { b: "strong", i: "em", u: "u" };

/** `mark`: the bullet or the number of an item. `words`: the line without it, with its marks. */
export function descriptionRows(text) {
  const rows = [];
  let gap = false;
  for (const line of text.split("\n")) {
    if (!line.trim()) { gap = rows.length > 0; continue; }
    const [lead, mark = ""] = LEAD.exec(line) ?? [""];
    const kind = mark === "•" ? "bullet" : mark ? "number" : lead ? "indent" : "line";
    rows.push({ mark, className: `${ROWS[kind]}${gap ? " is-new-paragraph" : ""}`, words: line.slice(lead.length) });
    gap = false;
  }
  return rows;
}

/** The words of a row by their look: "b", "i", "u" or more of them in that order. A mark that does not close is text. */
export function looksOf(words) {
  const runs = [];
  let [text, look, close] = ["", "", ""];
  const flush = () => { if (text) runs.push({ text, look }); text = ""; };
  for (let at = 0; at < words.length;) {
    if (close && words.startsWith(close, at)) {
      flush();
      at += close.length;
      look = close = "";
      continue;
    }
    const [open, stars = "", under = ""] = close ? [""] : OPEN.exec(words.slice(at));
    if (open) {
      flush();
      look = ["", "i", "b", "bi"][stars.length] + (under && "u");
      close = under + stars;
      at += open.length;
      continue;
    }
    if (/^\\[*_^[\\]/.test(words.slice(at, at + 2))) at += 1;
    text += words[at];
    at += 1;
  }
  flush();
  return close ? [{ text: words, look: "" }] : runs;
}

const wrap = (name, ...children) => {
  const node = document.createElement(name);
  node.append(...children);
  return node;
};
/** Draws a description into its element, from text nodes only. */
export function renderDescription(node, text) {
  node.replaceChildren(...descriptionRows(text).map(({ mark, className, words }) => {
    const body = looksOf(words).map(({ text: part, look }) => [...look].reduceRight((inner, style) => wrap(TAGS[style], inner), part));
    const row = mark ? wrap("span", wrap("span", mark), wrap("span", ...body)) : wrap("span", ...body);
    row.className = className;
    return row;
  }));
}
