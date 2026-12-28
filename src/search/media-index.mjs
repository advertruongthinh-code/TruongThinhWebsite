// The vectors of the media library for the search of the CMS (cms-editor-media R9), in one file: the length of the JSON as a uint32, the
// JSON { model, dims, usual, items: [{ key, s }] }, then DIMS int8 per item in the same order (`s` as in index-format.mjs). `usual` is the mean
// vector of sentences about anything (scripts/cms/sample-sentences.mjs), null when the model gave none. The file lies in the public bucket, so
// it names no media: `key` is the first 16 of the hex digits of a photo's hash, too few to make the address of its files.
import { DIMS, MODEL } from "./embed-input.mjs";
import { quantize } from "./index-format.mjs";
import { cosine } from "./score.mjs";

export const MEDIA_INDEX = "search/media-index.bin";
/** A vector of the model as an item of the index. */
export const mediaItem = (key, vec) => ({ key, ...quantize(vec) });

export function encodeMedia(items, usual = null) {
  const head = new TextEncoder().encode(JSON.stringify({ model: MODEL, dims: DIMS, usual, items: items.map(({ key, s }) => ({ key, s })) }));
  const file = new Uint8Array(4 + head.length + items.length * DIMS);
  new DataView(file.buffer).setUint32(0, head.length);
  file.set(head, 4);
  items.forEach(({ q }, i) => file.set(new Uint8Array(q.buffer, q.byteOffset, DIMS), 4 + head.length + i * DIMS));
  return file;
}

/**
 * No items when another model made them.
 * @param {ArrayBuffer} buffer
 * @returns {{ usual: number[] | null, items: { key: string, s: number, q: Int8Array }[] }}
 */
export function decodeMedia(buffer) {
  const start = 4 + new DataView(buffer).getUint32(0);
  const { model, dims, usual = null, items } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, start - 4)));
  if (model !== MODEL || dims !== DIMS) return { usual: null, items: [] };
  return { usual, items: items.map(({ key, s }, i) => ({ key, s, q: new Int8Array(buffer, start + i * DIMS, DIMS) })) };
}

// How far above the other photos one has to be, in standard deviations. A score alone says little: the best photo of one sentence scores less
// than the fortieth of another (552 photos, 2026-12-28). shortcut: a library of fewer than six photos never has one that far above.
const ABOVE = 2;
/**
 * The photos that stand out for a question, nearest first, with their scores.
 * @param {ReturnType<typeof decodeMedia>} index
 * @param {string} kind "text" or "image"
 * @param {number[]} vec of length 1
 * @returns {Map<string, number>}
 */
export function nearMedia({ usual, items }, kind, vec) {
  // Some photos are near every sentence, whatever it says: what all sentences share is taken off first. A photo as the question has no such part.
  const asked = kind === "text" && usual ? vec.map((x, i) => x - usual[i]) : vec;
  const scored = items.map(({ key, q, s }) => /** @type {[string, number]} */ ([key, cosine(asked, q, s)]));
  const mean = scored.reduce((sum, [, score]) => sum + score, 0) / scored.length;
  const spread = Math.sqrt(scored.reduce((sum, [, score]) => sum + (score - mean) ** 2, 0) / scored.length);
  return new Map(scored.filter(([, score]) => score > mean + ABOVE * spread).sort(([, a], [, b]) => b - a));
}
