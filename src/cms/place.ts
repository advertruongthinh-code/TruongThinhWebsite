// Where a thing of a record is: on its page, and in Thuộc tính (cms-editor R11). Pure module: the editor and the Worker share it.
import type { RecordType } from "./contract.ts";

/** `block`: what the page is marked with there: the index of a block, a slot of a standard page, or the mark of a record that every page
 * shares (preview-data.ts:markPlaces); without it the page shows nothing of it. `nth`: which photo of the block. `field`: its input
 * (data-field), where the block alone does not say. */
export interface Place { block?: number | string; nth?: number; field?: string }

// A record that is one thing on its page: all its inputs are about that.
const WHOLE: Partial<Record<RecordType, string>> = { "hero-slide": "focal", "client-logo": "logo" };
const OFF_PAGE: readonly RecordType[] = ["news", "project", "advertising-card"]; // their other inputs have no mark on the page

/** The place of an input. The English half of a text ends in ".en", and is at the same place. */
export function placeOf(type: RecordType, field: string): Place {
  const [, block] = /^blocks\.(\d+)/.exec(field) ?? [];
  if (block) return { block: Number(block), field };
  const [, part, nth] = (type === "advertising-card" && /^(title|description|mediaItems)(?:\.(\d+)|\.en)?$/.exec(field)) || [];
  if (part) return { block: part, ...(nth && { nth: Number(nth) }), field };
  const own = (type === "menu" && /^groups\.\d+(\.items\.\d+)?/.exec(field)?.[0]) || field.replace(/\.en$/, "");
  return OFF_PAGE.includes(type) && own !== "title" && own !== "description" ? { field } : { block: WHOLE[type] ?? own, field };
}
