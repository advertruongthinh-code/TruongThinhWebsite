// The text box that the text buttons work on (cms-editor R5): an input of Thuộc tính, or the words being typed on a page. Both are read and
// written the same way, and through the browser's own typing, so that Ctrl+Z in the box takes back a button too.
import { useSyncExternalStore } from "react";
import { MARKS_BY_KIND, type AllowedMark, type MarksKind } from "../../../cms/inline-marks.ts";
import { toggleLook, type Look, type Selected } from "../../../cms/mark-tools.ts";
import { windowOf } from "../../ui/place.ts";

export type Box = HTMLElement;
const isInput = (box: Box): box is HTMLTextAreaElement => "selectionStart" in box;

/** What is being typed on a page: `at` the page, `view` its viewport, `name` of the text. */
export interface Typing { at: string; view: string; name: string; kind: MarksKind | null; box: Box }
let typing: Typing | null = null;
/** A layer of the buttons is open: the words on the page wait for it. */
let held = false;
const listeners = new Set<() => void>();
export function setTyping(next: Typing | null) {
  if (next === typing) return;
  typing = next;
  held = false;
  listeners.forEach((listener) => listener());
}
export const useTyping = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => void listeners.delete(listener); }, () => typing);
export const holdTyping = (on: boolean) => { held = on; };
export const isHeld = () => held;

/** The marks that a text takes; a line of a hero has one rule of its own (hero-typography R7). */
export const marksOf = (kind: MarksKind | null): readonly AllowedMark[] => (kind ? MARKS_BY_KIND[kind] : ["i"]);
export const KIND_NAMES: Record<MarksKind | "hero", string> = { name: "Tên", title: "Tiêu đề", body: "Đoạn chữ", quote: "Trích dẫn", small: "Nhãn, chữ ngắn", card: "Mô tả", plain: "Chữ thường", hero: "Chữ hero" };

export function read(box: Box): Selected {
  if (isInput(box)) return { text: box.value, from: box.selectionStart, to: box.selectionEnd };
  const text = box.textContent;
  const picked = windowOf(box).getSelection()!;
  if (!picked.rangeCount || !box.contains(picked.anchorNode)) return { text, from: text.length, to: text.length };
  const range = picked.getRangeAt(0);
  const before = range.cloneRange();
  before.selectNodeContents(box);
  before.setEnd(range.startContainer, range.startOffset);
  const from = before.toString().length;
  return { text, from, to: from + range.toString().length };
}
function pick(box: Box, from: number, to: number) {
  if (isInput(box)) return box.setSelectionRange(from, to);
  const { document } = windowOf(box);
  const nodes = document.createTreeWalker(box, 4 /* text */);
  const range = document.createRange();
  range.selectNodeContents(box);
  let place = 0;
  for (let node = nodes.nextNode() as Text | null; node; node = nodes.nextNode() as Text | null) {
    const end = place + node.length;
    if (from >= place && from <= end) range.setStart(node, from - place);
    if (to >= place && to <= end) { range.setEnd(node, to - place); break; }
    place = end;
  }
  const picked = windowOf(box).getSelection()!;
  picked.removeAllRanges();
  picked.addRange(range);
}
/** Types the difference line by line, as Chrome does not keep a line break that is put into the words of a page this way. No button adds or
    takes away a line. */
export function write(box: Box, { text, from, to }: Selected) {
  const old = read(box).text.split("\n");
  const next = text.split("\n");
  box.focus({ preventScroll: true });
  let end = old.join("\n").length;
  for (let index = old.length - 1; index >= 0; index -= 1) {
    const start = end - old[index].length;
    if (old[index] !== next[index]) {
      pick(box, start, end);
      // No standard has come in its place: nothing else keeps the undo of the box.
      box.ownerDocument.execCommand(next[index] ? "insertText" : "delete", false, next[index]);
    }
    end = start - 1;
  }
  pick(box, from, to);
}

const KEYS: Record<string, Look> = { KeyB: "b", KeyI: "i", KeyU: "u" };
/** Ctrl+B, Ctrl+I, Ctrl+U in a text that takes the mark. True: the key was one of these. */
export function lookKey(event: KeyboardEvent, box: Box, kind: MarksKind | null) {
  const look = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey ? KEYS[event.code] : undefined;
  if (!look || !marksOf(kind).includes(look as AllowedMark)) return false;
  const next = toggleLook(read(box), look);
  if (next) write(box, next);
  return true;
}
