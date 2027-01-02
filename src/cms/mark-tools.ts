// What the text buttons do to a marked text (cms-editor R5). Pure module. A selection is two places in the text as it is stored, marks
// included; every function gives the whole text back with the same words selected, or null when there is nothing for it to do.
import { linksOf, listOf, sideMarksErrors } from "./inline-marks.ts";

export interface Selected { text: string; from: number; to: number }
export type Look = "b" | "i" | "u" | "sup";
/** A character with what it takes in the text ("\\*" is one), where that is, and its marks. */
interface Letter { raw: string; at: number; marks: string; link?: string }

const ORDER: readonly string[] = ["b", "i", "u"];
const OPEN: Record<string, string> = { b: "**", i: "*", u: "__", sup: "^" };
const ANY: Parameters<typeof sideMarksErrors>[1] = ["b", "i", "u", "sup", "a", "br"];

/** The letters of one line without errors. */
function lettersOf(line: string, offset: number): Letter[] {
  const letters: Letter[] = [];
  let marks = "";
  let close = "";
  let first = 0; // the first letter of the link that is open
  for (let at = 0; at < line.length;) {
    if (close && line.startsWith(close, at)) {
      at += close.length;
      if (marks === "a") {
        const end = line.indexOf(")", at);
        for (const letter of letters.slice(first)) letter.link = line.slice(at, end);
        at = end + 1;
      }
      marks = close = "";
      continue;
    }
    if (!close) {
      const open = /^(?:\*\*\*(?=.*?\*\*\*)|\*\*|\*)?(?:__)?/.exec(line.slice(at))![0];
      if (open) {
        const stars = open.replace("__", "").length;
        marks = `${["", "i", "b", "bi"][stars]}${open.endsWith("__") ? "u" : ""}`;
        close = [...open].reverse().join("");
        at += open.length;
        continue;
      }
      if (line[at] === "^") { [marks, close] = ["sup", "^"]; at += 1; continue; }
      if (line[at] === "[") { [marks, close, first] = ["a", "](", letters.length]; at += 1; continue; }
    }
    const raw = line[at] === "\\" && /[*_^[\\]/.test(line[at + 1] ?? "") ? line.slice(at, at + 2) : line[at];
    letters.push({ raw, at: offset + at, marks });
    at += raw.length;
  }
  return letters;
}

/** The line of these letters, and where each of them is in it. */
function written(letters: readonly Letter[]) {
  let text = "";
  const places: number[] = [];
  for (let start = 0; start < letters.length;) {
    const { marks, link } = letters[start];
    let end = start + 1;
    while (end < letters.length && letters[end].marks === marks && letters[end].link === link) end += 1;
    const run = letters.slice(start, end);
    const plain = !marks || (marks !== "a" && !run.some(({ raw }) => raw.trim())); // a mark needs words
    const open = plain ? "" : marks === "a" ? "[" : [...(marks === "sup" ? ["sup"] : marks)].map((mark) => OPEN[mark]).join("");
    text += open;
    for (const [index, { raw }] of run.entries()) {
      // A lone \ or _ would become part of what now comes after or before it.
      const edge = index === run.length - 1 && (open || end < letters.length);
      const alone = raw === "\\" ? edge || /^[*_^[\\]/.test(run[index + 1]?.raw ?? "") : raw === "_" && (edge || (index === 0 && text !== "") || run[index - 1]?.raw === "_");
      places.push(text.length);
      text += alone ? `\\${raw}` : raw;
    }
    if (open) text += marks === "a" ? `](${link})` : [...open].reverse().join("");
    start = end;
  }
  return { text, places };
}

const touches = ({ at, raw }: Letter, place: number) => at <= place && at + raw.length >= place;
/** Changes the letters of a selection, line by line; of the word around it when nothing is selected. */
function change({ text, from, to }: Selected, next: (picked: Letter[]) => void): Selected | null {
  if (sideMarksErrors(text, ANY).length) return null; // a mark is open: what it is about is not known yet
  let offset = 0;
  const lines = text.split("\n").map((line) => {
    const prefix = MARKER.exec(line)?.[0] ?? "";
    const letters = lettersOf(line.slice(prefix.length), offset + prefix.length);
    offset += line.length + 1;
    return { prefix, letters };
  });
  const all = lines.flatMap(({ letters }) => letters);
  let picked = all.filter(({ at, raw }) => at < to && at + raw.length > from);
  if (from === to) {
    const own = lines.find(({ letters }) => letters.some((letter) => touches(letter, from)))?.letters ?? [];
    const here = own.findIndex((letter) => touches(letter, from) && letter.raw.trim());
    let [start, end] = [here, here];
    while (start > 0 && own[start - 1].raw.trim()) start -= 1;
    while (end >= 0 && own[end]?.raw.trim()) end += 1;
    picked = here < 0 ? [] : own.slice(start, end);
  }
  if (!picked.some(({ raw }) => raw.trim())) return null;
  next(picked);
  let out = "";
  const moved = new Map<Letter, number>();
  lines.forEach(({ prefix, letters }, index) => {
    if (index) out += "\n";
    out += prefix;
    const line = written(letters);
    letters.forEach((letter, nth) => moved.set(letter, out.length + line.places[nth]));
    out += line.text;
  });
  const last = picked.at(-1)!;
  return out === text ? null : { text: out, from: moved.get(picked[0])!, to: moved.get(last)! + last.raw.length };
}

const takes = (look: Look) => ({ marks }: Letter) => (look === "sup" ? marks !== "a" : marks !== "a" && marks !== "sup");
const has = (look: Look) => ({ marks }: Letter) => (look === "sup" ? marks === "sup" : marks !== "a" && marks !== "sup" && marks.includes(look));
const isOn = (look: Look, letters: Letter[]) => {
  const words = letters.filter((letter) => letter.raw.trim() && takes(look)(letter));
  return words.length > 0 && words.every(has(look));
};
/** With nothing selected a superscript is the number just typed, as in "25 m2". */
const typedNumber = ({ text, from, to }: Selected, look: Look): Selected => ({ text, from: look === "sup" && from === to ? from - /\d*\^?$/.exec(text.slice(0, from))![0].replace("^", "").length : from, to });
/** Bold, italic, underline or superscript, on and off. The words of a link and a superscript stay as they are. */
export const toggleLook = (selected: Selected, look: Look) => change(typedNumber(selected, look), (picked) => {
  const off = isOn(look, picked);
  for (const letter of picked.filter(takes(look))) {
    if (look === "sup") letter.marks = off ? "" : "sup";
    else letter.marks = ORDER.filter((mark) => (mark === look ? !off : letter.marks.includes(mark))).join("");
  }
});
/** The looks that every selected word has: what the buttons show as pressed. */
export function looksOf(selected: Selected): Look[] {
  let on: Look[] = [];
  change(selected, (picked) => { on = (["b", "i", "u", "sup"] as const).filter((look) => isOn(look, picked)); });
  return on;
}
/** A link on the selected words, or none ("" takes it away). Their other marks go. */
export const setLink = (selected: Selected, link: string) => change(selected, (picked) => {
  for (const letter of picked) Object.assign(letter, link ? { marks: "a", link } : letter.marks === "a" ? { marks: "", link: undefined } : {});
});
/** Where the selected words go; "" without a link, or with two. */
export function linkOf(selected: Selected) {
  let links = new Set<string | undefined>();
  if (linksOf(selected.text).length) change(selected, (picked) => { links = new Set(picked.map(({ link }) => link)); });
  return links.size === 1 ? [...links][0] ?? "" : "";
}

const MARKER = /^\t*(?:• |\d+\. )|^\t+/;
/** Where the lines of the paragraphs of a selection begin and end; of a description (`rows`) only its own lines, as each stands for itself. */
function partOf({ text, from, to }: Selected, rows: boolean) {
  const lines = text.split("\n");
  const at = (place: number) => text.slice(0, place).split("\n").length - 1;
  let [first, last] = [at(from), at(Math.max(from, to))];
  while (!rows && first > 0 && lines[first - 1].trim()) first -= 1;
  while (!rows && last < lines.length - 1 && lines[last + 1].trim()) last += 1;
  return { lines, first, last };
}
export function listAt(selected: Selected, rows = false): "ul" | "ol" | null {
  const { lines, first, last } = partOf(selected, rows);
  const parts = lines.slice(first, last + 1).join("\n").split(rows ? /\n+/ : /\n\s*\n/).map((part) => listOf(part)?.tag ?? null);
  return parts.every((tag) => tag === parts[0]) ? parts[0] as "ul" | "ol" | null : null;
}
/** The lines of a selection with another beginning; all of them selected. */
function changeLines(selected: Selected, rows: boolean, begin: (words: string, line: string) => string): Selected | null {
  const { lines, first, last } = partOf(selected, rows);
  const next = lines.map((line, index) => (index < first || index > last ? line : begin(line.replace(MARKER, ""), line)));
  const text = next.join("\n");
  if (text === selected.text) return null;
  const start = next.slice(0, first).reduce((sum, line) => sum + line.length + 1, 0);
  return { text, from: start, to: start + next.slice(first, last + 1).join("\n").length };
}
/** A list of the paragraphs that the selection is in, or plain lines again: a list is a whole paragraph, in a description any lines. */
export function toggleList(selected: Selected, tag: "ul" | "ol", rows = false) {
  const off = listAt(selected, rows) === tag;
  const { lines, first } = partOf(selected, rows);
  let number = rows ? Number(/^(\d+)\. /.exec(lines[first - 1] ?? "")?.[1] ?? 0) : 0; // goes on from the item above
  return changeLines(selected, rows, (words, line) => {
    if (!line.trim()) { number = 0; return line; }
    return off ? words : tag === "ul" ? `• ${words}` : `${number += 1}. ${words}`;
  });
}
const linesOf = (selected: Selected) => {
  const { lines, first, last } = partOf(selected, true);
  return lines.slice(first, last + 1).filter((line) => line.trim());
};
export const isIndented = (selected: Selected) => linesOf(selected).length > 0 && linesOf(selected).every((line) => /^\t(?!• |\d+\. )/.test(line));
/** The first tab of the lines of a description, on and off; null in a list, which has its own indent. */
export const toggleIndent = (selected: Selected) => (listAt(selected, true) || !linesOf(selected).length ? null
  : changeLines(selected, true, isIndented(selected) ? (words) => words : (words, line) => (!line.trim() || listOf(line) ? line : `\t${words}`)));
/** The spaces between the selected words keep them on one line, or may break again. */
export function toggleTied({ text, from, to }: Selected): Selected | null {
  const words = text.slice(from, to);
  const next = /[^\S\n\u00a0]/.test(words) ? words.replace(/[^\S\n\u00a0]/g, "\u00a0") : words.replace(/\u00a0/g, " ");
  return next === words ? null : { text: text.slice(0, from) + next + text.slice(to), from, to };
}
export const isTied = ({ text, from, to }: Selected) => /^[^\n]*\u00a0[^\n]*$/.test(text.slice(from, to)) && !/ /.test(text.slice(from, to));
