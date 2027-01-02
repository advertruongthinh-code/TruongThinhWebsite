// Marked text of the CMS (cms-content R8, cms-editor R5, cms-plan part 2 K2): **bold**, *italic*, __underline__, ^sup^, [text](link), a
// line break in a paragraph, U+00A0 kept. Bold, italic and underline may lie on the same words, in that order only: ***__x__***. One pure module for build, preview and Worker. Every other HTML character is escaped, so no raw
// HTML reaches the page. The site keeps its two-locale model: each segment is a leaf element with VI inside and EN in data-en.
import { escapeHtml } from "../../scripts/site/lib-pure.mjs";
import { descriptionRows } from "../site/masonry/description.mjs";
import { LINK, hrefAttrs, resolveLink } from "./links.ts";
import type { LinkContext } from "./links.ts";
import type { RecordError } from "./contract.ts";

/** Bold, italic, underline: the letters of those that a piece of text has, always in this order, so that one look has one way to be written. */
export type Style = "b" | "i" | "u" | "bi" | "bu" | "iu" | "biu";
export type MarkToken =
  | { t: "text" | Style | "sup"; s: string; link?: undefined }
  | { t: "a"; s: string; link: string }
  | { t: "br"; s?: undefined; link?: undefined };
// What a field may hold besides plain text: a mark, or one of the two paragraph structures.
export type AllowedMark = "b" | "i" | "u" | "sup" | "a" | "br" | "list" | "paragraph" | "rows";
export type MarksKind = "name" | "title" | "body" | "quote" | "small" | "card" | "plain";
type Allowed = MarksKind | readonly AllowedMark[];

// Where each kind of text slot accepts which marks; "list" is the bullet and numbered list of a body paragraph, "paragraph"
// a blank line between paragraphs (only kinds rendered as paragraphs take it). "rows": a description, where every line stands for
// itself: a line of text, an item or an indented line (src/site/masonry/description.mjs).
export const MARKS_BY_KIND: Record<MarksKind, readonly AllowedMark[]> = {
  name: ["b", "i", "u"],
  title: ["b", "i", "u", "br"],
  body: ["b", "i", "u", "sup", "a", "br", "list", "paragraph"],
  quote: ["b", "i", "u", "br", "paragraph"],
  small: ["b", "i", "u", "sup"],
  card: ["b", "i", "u", "br", "rows"],
  plain: [],
};
const STYLE_TAG = { b: "strong", i: "em", u: "u" } as const;
const styleOf = (t: MarkToken["t"]) => (/^b?i?u?$/.test(t) ? [...t] as (keyof typeof STYLE_TAG)[] : []);
/** The marks of a token by their own names: a style is one or more of them. */
const marksOf = (t: MarkToken["t"]) => (styleOf(t).length ? styleOf(t) : [t as AllowedMark]);
const ESCAPABLE = new Set(["*", "_", "^", "[", "\\"]);
const startsMark = (line: string, at: number) => "*^[".includes(line[at]) || line.startsWith("__", at); // one _ is a character like any other
/** What opens at a place: the style marks by their length, the longest that closes again. */
function openAt(line: string, at: number): [type: Exclude<MarkToken["t"], "text" | "br">, open: string, close: string] {
  if (line[at] === "^") return ["sup", "^", "^"];
  if (line[at] === "[") return ["a", "[", "]("];
  const stars = line.startsWith("***", at) && line.indexOf("***", at + 3) > 0 ? 3 : line.startsWith("**", at) ? 2 : line[at] === "*" ? 1 : 0;
  const under = line.startsWith("__", at + stars) ? "__" : "";
  const star = "*".repeat(stars);
  return [`${["", "i", "b", "bi"][stars]}${under && "u"}` as Style, star + under, under + star];
}
const shape = (message: string, code: string): RecordError => ({ message, level: "shape", code });

// One line of text, no line breaks: returns { tokens, errors }. Text inside a mark is plain (escapes allowed); marks do not nest.
function scanLine(line: string, tokens: MarkToken[], errors: RecordError[]) {
  let text = "";
  const flush = () => { if (text) tokens.push({ t: "text", s: text }); text = ""; };
  // Plain text from `from` up to the closing string; null when a mark starts inside or the close is missing.
  const inner = (from: number, close: string): { s: string; end: number; nested?: undefined } | { nested: true } | null => {
    let out = "";
    for (let at = from; at < line.length; at += 1) {
      const character = line[at];
      if (character === "\\" && ESCAPABLE.has(line[at + 1])) { out += line[at + 1]; at += 1; continue; }
      if (line.startsWith(close, at)) return { s: out, end: at + close.length };
      if (startsMark(line, at)) return { nested: true };
      out += character;
    }
    return null;
  };
  for (let at = 0; at < line.length; at += 1) {
    const character = line[at];
    if (character === "\\" && ESCAPABLE.has(line[at + 1])) { text += line[at + 1]; at += 1; continue; }
    if (!startsMark(line, at)) { text += character; continue; }
    const [type, open, close] = openAt(line, at);
    const found = inner(at + open.length, close);
    if (!found) { errors.push(shape(`"${line}": ${close === "](" ? "[" : close} has no closing mark on the same line`, "mark-unclosed")); return; }
    if (found.nested) { errors.push(shape(`"${line}": marks cannot be nested`, "mark-nested")); return; }
    if (!found.s.trim()) { errors.push(shape(`"${line}": a mark needs text inside`, type === "a" ? "link" : "mark-unclosed")); return; }
    flush();
    if (type !== "a") { tokens.push({ t: type, s: found.s }); at = found.end - 1; continue; }
    const end = line.indexOf(")", found.end);
    const link = end < 0 ? "" : line.slice(found.end, end);
    if (!LINK.test(link)) { errors.push(shape(`"${line}": link must be page:<id>, contact:<channel> or https://…`, "link")); return; }
    tokens.push({ t: "a", s: found.s, link });
    at = end;
  }
  flush();
}

function scan(text: unknown) {
  const tokens: MarkToken[] = [];
  const errors: RecordError[] = [];
  String(text ?? "").split("\n").forEach((line, index) => {
    if (index) tokens.push({ t: "br" });
    scanLine(line, tokens, errors);
  });
  return { tokens, errors };
}

// Tokens of one string: [{ t: "text" | Style | "sup" | "a" | "br", s?, link? }]. Throws on bad marks (validate first).
export function parseMarks(text: unknown): MarkToken[] {
  const { tokens, errors } = scan(text);
  if (errors.length) throw new Error(errors[0].message);
  return tokens;
}
// Link targets of one string (never throws: bad marks are a shape error reported elsewhere).
export const linksOf = (text: unknown) => scan(text).tokens.filter(({ t }) => t === "a").map(({ link }) => link as string); // only "a" tokens are left
export const skeleton = (tokens: readonly MarkToken[]) => tokens.filter(({ t }) => t !== "text").map(({ t }) => t).join(",");
// Never throws: text with bad marks comes back as typed (search and related-post ranking must not stop the build).
export const plainText = (text: unknown) => {
  const { tokens, errors } = scan(text);
  return errors.length ? String(text ?? "") : tokens.map((token) => (token.t === "br" ? "\n" : token.s)).join("");
};

/** Words that were typed where no mark can be meant, as a marked text that reads the same. */
export const escapeMarks = (text: string) => (scan(text).errors.length || plainText(text) !== text ? text.replace(/[*_^[\\]/g, "\\$&") : text);

// Paragraphs split by a blank line, as the block renderer does.
export const paragraphs = (text: unknown) => String(text ?? "").split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
// A paragraph whose every line starts with "• " (ul) or "<n>. " (ol) is a list; returns null otherwise.
const LIST = { ul: /^• /, ol: /^(\d+)\. / };
export interface MarkedList { tag: string; start: number; items: string[] }
export function listOf(paragraph: string): MarkedList | null {
  const lines = paragraph.split("\n");
  for (const [tag, pattern] of Object.entries(LIST)) {
    // match cannot be null: every line just passed the pattern.
    if (lines.every((line) => pattern.test(line))) return { tag, start: tag === "ol" ? Number((lines[0].match(pattern) as RegExpMatchArray)[1]) : 1, items: lines.map((line) => line.replace(pattern, "")) };
  }
  return null;
}

// Tie the last two words of the whole token list with U+00A0, same rule as tieLastWord of the build: a word without a letter or
// digit (a separator such as "·") stays with the word after it. Only spaces and tabs split words; an author's U+00A0 is kept.
function tieTokens(tokens: readonly MarkToken[]) {
  const tail = tokens.slice(tokens.findLastIndex(({ t }) => t === "br") + 1).filter((token) => token.s !== undefined);
  const chars = tail.flatMap((token, index) => [...token.s].map((character, offset) => ({ index, offset, character })));
  const words: { start: number; text: string }[] = [];
  for (const [at, { character }] of chars.entries()) {
    const space = /[ \t\n]/.test(character);
    if (!space && (!at || /[ \t\n]/.test(chars[at - 1].character))) words.push({ start: at, text: "" });
    // The first character that is no space opened a word just above.
    if (!space) (words.at(-1) as (typeof words)[number]).text += character;
  }
  if (words.length < 2) return;
  const glue = new Set<number>();
  let last = words.length - 1;
  glue.add(last);
  while (last > 1 && !/[\p{L}\p{N}]/u.test(words[last - 1].text)) glue.add((last -= 1));
  const replace = new Map<number, string>();
  for (const word of glue) {
    let at = words[word].start - 1;
    replace.set(at, "\u00a0");
    while (at > 0 && /[ \t\n]/.test(chars[at - 1].character)) replace.set((at -= 1), "");
  }
  const parts = tail.map((token) => [...token.s]);
  for (const [at, value] of replace) parts[chars[at].index][chars[at].offset] = value;
  tail.forEach((token, index) => { token.s = parts[index].join(""); });
}

// text, mark, text, mark, …, text: every mark (and break) sits between two text slots, empty or not.
const slots = (tokens: readonly MarkToken[]) => tokens.reduce<MarkToken[]>((list, token) => {
  if (token.t === "text") list[list.length - 1] = token;
  else list.push(token, { t: "text", s: "" });
  return list;
}, [{ t: "text", s: "" }]);

function segmentsHtml(viTokens: MarkToken[], enTokens: MarkToken[], ctx: LinkContext, tie = true) {
  if (tie) [viTokens, enTokens].forEach(tieTokens);
  const en = slots(enTokens);
  return slots(viTokens).map((vi, index) => {
    if (vi.t === "br") return "<br>";
    const pair = en[index] ?? { t: "text", s: "" }; // EN may be empty (E2) or not validated yet
    if (vi.t === "text" && !vi.s && !pair.s) return "";
    const text = ` data-en="${escapeHtml(pair.s)}" data-vi="${escapeHtml(vi.s)}" data-seg>${escapeHtml(vi.s)}`;
    const target = vi.t === "a" ? resolveLink(vi.link, ctx) : null;
    if (vi.t === "a" && target) {
      const external = target.external ? ' target="_blank" rel="noopener noreferrer"' : "";
      return `<a ${hrefAttrs(escapeHtml(target.vi), escapeHtml(resolveLink(pair.link, ctx)?.en ?? target.en))}${external}${text}</a>`;
    }
    const tags = vi.t === "sup" ? ["sup"] : styleOf(vi.t).map((mark) => STYLE_TAG[mark]);
    const leaf = tags.pop() ?? "span"; // the words stay in a leaf element, the other styles lie around it
    return `${tags.map((tag) => `<${tag}>`).join("")}<${leaf}${text}</${leaf}>${tags.reverse().map((tag) => `</${tag}>`).join("")}`;
  }).join("");
}

// Inner HTML of one marked text (no paragraph or list), or null when VI has no mark and no break: callers then keep their
// existing plain-text path, so current data renders the same HTML. Call only with text that passed marksErrors.
export function markedInner(vi: unknown, en: unknown, ctx: LinkContext = {}, tie = true) {
  const viTokens = parseMarks(vi);
  // Plain only when both sides read as typed: an escape (5\^) must render without its backslash, so it takes the segment path.
  const asTyped = (text: unknown, tokens: MarkToken[]) => tokens.every(({ t }) => t === "text") && tokens.map(({ s }) => s).join("") === String(text ?? "");
  if (asTyped(vi, viTokens) && asTyped(en, parseMarks(en))) return null;
  return segmentsHtml(viTokens, parseMarks(en), ctx, tie);
}

// Call only with a VI paragraph that listOf reads as a list.
// A list paragraph as <ul> or <ol>; every item is a row of segments, so the parent never carries data-en.
export function listHtml(vi: string, en?: string | null, ctx: LinkContext = {}) {
  const viList = listOf(vi) as MarkedList;
  const enItems = listOf(en ?? "")?.items ?? [];
  const start = viList.tag === "ol" && viList.start !== 1 ? ` start="${viList.start}"` : "";
  return `<${viList.tag}${start}>${viList.items.map((item, index) => `<li>${segmentsHtml(parseMarks(item), parseMarks(enItems[index] ?? ""), ctx)}</li>`).join("")}</${viList.tag}>`;
}

// Errors of one side only; allowed is a MARKS_BY_KIND key or a list of token types.
export function sideMarksErrors(text: unknown, allowed: Allowed): RecordError[] {
  const kinds = new Set<MarkToken["t"] | AllowedMark>(typeof allowed === "string" ? MARKS_BY_KIND[allowed] : allowed);
  const { tokens, errors } = scan(text);
  // A plain field renders as typed, so an escape would show its backslash there.
  if (!kinds.size && /\\[*_^[\\]/.test(String(text ?? ""))) errors.push(shape(`"${text}": escapes are not allowed here`, "mark-not-allowed"));
  for (const type of new Set(tokens.flatMap(({ t }) => (t === "text" ? [t] : marksOf(t))))) {
    if (type !== "text" && !kinds.has(type)) errors.push(shape(`"${text}": ${type === "br" ? "a line break" : `mark ${type}`} is not allowed here`, "mark-not-allowed"));
  }
  return errors;
}

// Errors of a VI and EN pair: syntax, allowed marks, and the same mark sequence on both sides (per paragraph and list item).
export function marksErrors(vi: unknown, en: unknown, allowed: Allowed): RecordError[] {
  const kinds = typeof allowed === "string" ? MARKS_BY_KIND[allowed] : allowed;
  // Empty EN (a draft being typed): only VI is checked; fullErrors reports the missing EN (cms-content R2).
  if (!String(en ?? "").trim()) return !String(vi ?? "").trim() ? [] : marksErrors(vi, vi, kinds).filter((error, index, list) => list.findIndex(({ message }) => message === error.message) === index);
  const lists = kinds.includes("list");
  const errors: RecordError[] = [];
  const pair = (viText: string, enText: string) => {
    const found = [...sideMarksErrors(viText, kinds), ...sideMarksErrors(enText, kinds)];
    if (found.length) return errors.push(...found);
    if (skeleton(parseMarks(viText)) !== skeleton(parseMarks(enText))) errors.push(shape(`"${viText}": VI and EN must use the same marks and line breaks in the same order`, "marks-mismatch"));
  };
  if (kinds.includes("rows")) {
    const [viRows, enRows] = [vi, en].map((text) => descriptionRows(String(text ?? "")));
    const kindsOf = (rows: typeof viRows) => rows.map(({ className }) => className.split(" ")[0]).join();
    if (kindsOf(viRows) !== kindsOf(enRows)) return [...sideMarksErrors(vi, kinds), ...sideMarksErrors(en, kinds), shape(`"${vi}": VI and EN must have the same lines and items`, "list-mismatch")];
    viRows.forEach(({ words }, index) => pair(words, enRows[index].words));
    return errors;
  }
  // A blank line is a paragraph break only where the field renders paragraphs; elsewhere it would print two <br>.
  const split = kinds.includes("paragraph") ? paragraphs : (text: unknown) => [String(text ?? "")];
  for (const text of kinds.includes("paragraph") ? [] : [vi, en]) if (/\n\s*\n/.test(String(text ?? ""))) errors.push(shape(`"${text}": a blank line is not allowed here`, "mark-not-allowed"));
  const viParts = split(vi);
  const enParts = split(en);
  for (const [index, viPart] of viParts.entries()) {
    const enPart = enParts[index] ?? "";
    const viList = lists ? listOf(viPart) : null;
    const enList = lists ? listOf(enPart) : null;
    if (!viList && !enList) { pair(viPart, enPart); continue; }
    // One of the two is a list; with equal tags both are, which the compiler cannot follow.
    if (viList?.tag !== enList?.tag || (viList as MarkedList).items.length !== (enList as MarkedList).items.length) { errors.push(shape(`"${viPart}": VI and EN lists must have the same kind and number of lines`, "list-mismatch")); continue; }
    (viList as MarkedList).items.forEach((item, line) => pair(item, (enList as MarkedList).items[line]));
  }
  return errors;
}

// Writing checks of cms-editor R5 (warnings, the editor says them under the text): an intentional line break must not end with , . or ;
// (the break carries the pause, hero-typography R7), and a word must not stand alone on the line after a break.
export const LINE_END_PUNCT = /[,.;]\s*$/;
export function typoWarnings(text: unknown): { code: string; message: string; line: string }[] {
  const lines = String(text ?? "").split("\n");
  return lines.flatMap((line, index) => [
    ...(index < lines.length - 1 && line.trim() && LINE_END_PUNCT.test(line) ? [{ code: "line-end-punct", line: line.trim(), message: `"${line}": a line must not end with , . or ;` }] : []),
    ...(index > 0 && /^\S+$/.test(line.trim()) && lines[index - 1].trim() ? [{ code: "lone-word", line: line.trim(), message: `"${line}": one word alone after a line break` }] : []),
  ]);
}
