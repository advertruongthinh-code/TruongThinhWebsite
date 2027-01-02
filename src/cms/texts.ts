// The texts of a record that are typed on its page (cms-editor R5). Pure module: the preview names their elements by it, and the editor finds them.
import { blockTextFields } from "../../scripts/site/blocks.mjs";
import { textKindOf } from "../../scripts/site/slots.mjs";
import type { CardData, MenuData, PageData, RecordData, RecordType, Text } from "./contract.ts";
import { MARKS_BY_KIND, marksErrors, paragraphs, type MarksKind } from "./inline-marks.ts";

/** `name`: what its element has as data-text or data-slot, and its input as data-field. `path`: of each language in the record. `kind`: the marks it
 * takes; null for a line of a hero, which has a rule of its own. `lines`: Enter is a new line. */
export interface PageText { name: string; path: Record<keyof Text, string[]>; text: Text; kind: MarksKind | null; lines: boolean }

export function textsOf(type: RecordType, data: RecordData): PageText[] {
  const one = (name: string, path: string[], text: Text, kind: MarksKind | null) => ({ name, path: { vi: [...path, "vi"], en: [...path, "en"] }, text, kind, lines: Boolean(kind && MARKS_BY_KIND[kind].includes("br")) });
  if (type === "page-copy") {
    return Object.entries((data as { slots?: Record<string, Partial<Text>> }).slots ?? {})
      .flatMap(([id, text]) => (typeof text?.vi === "string" ? [one(id, ["slots", id], text as Text, textKindOf(id) as MarksKind)] : []));
  }
  if (type === "advertising-card") {
    const card = data as CardData;
    return (["title", "description"] as const).map((name) => ({ name, path: { vi: [`${name}Vi`], en: [`${name}En`] }, text: { vi: card[`${name}Vi`] ?? "", en: card[`${name}En`] ?? "" }, kind: name === "title" ? "plain" : "card", lines: name === "description" }));
  }
  if (type === "menu") {
    return (data as MenuData).groups.flatMap(({ title, items }, nth) => [one(`groups.${nth}.title`, ["groups", `${nth}`, "title"], title, "plain"),
      ...items.flatMap(({ label }, index) => (label ? [one(`groups.${nth}.items.${index}.label`, ["groups", `${nth}`, "items", `${index}`, "label"], label, "plain")] : []))]);
  }
  if (type !== "news" && type !== "project") return [];
  const page = data as PageData;
  const blocks = (blockTextFields(page) as [string, Text, MarksKind | null][]).map(([at, text, kind]) => {
    const name = at.replace(/\[(\d+)\]/g, ".$1");
    return one(name, name.split("."), text, kind);
  });
  return [...(["title", "description"] as const).flatMap((name) => (page[name] ? [one(name, [name], page[name], name === "title" ? "name" : "card")] : [])), ...blocks];
}

/** Errors of a text whose two sides cannot be paired. The site cannot be built from it, the preview can (evenSides). */
export const MISMATCH: ReadonlySet<string | undefined> = new Set(["marks-mismatch", "list-mismatch"]);
/** What was just typed in one language stays on the page before the other language has the same marks and paragraphs: both sides of such a text are
 * the one on show, with its marks. Changes `data`. */
export function evenSides(type: RecordType, data: RecordData, locale: string) {
  for (const { text, kind } of textsOf(type, data)) {
    if (!kind || !text?.vi?.trim() || !text.en?.trim()) continue;
    if (paragraphs(text.vi).length !== paragraphs(text.en).length || marksErrors(text.vi, text.en, kind).some(({ code }) => MISMATCH.has(code))) text.vi = text.en = text[locale as keyof Text];
  }
}
