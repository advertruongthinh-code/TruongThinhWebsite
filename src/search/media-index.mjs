// The vectors of the media library for the search of the CMS (cms-editor-media R9), in one file: the length of the JSON as a uint32, the
// JSON { model, dims, items: [{ key, s }] }, then DIMS int8 per item in the same order (`s` as in index-format.mjs). It lies in the public
// bucket, so it names no media: `key` is the first 16 of the hex digits of a photo's hash, too few to make the address of its files.
import { DIMS, MODEL } from "./embed-input.mjs";
import { quantize } from "./index-format.mjs";

export const MEDIA_INDEX = "search/media-index.bin";
/** A vector of the model as an item of the index. */
export const mediaItem = (key, vec) => ({ key, ...quantize(vec) });

export function encodeMedia(items) {
  const head = new TextEncoder().encode(JSON.stringify({ model: MODEL, dims: DIMS, items: items.map(({ key, s }) => ({ key, s })) }));
  const file = new Uint8Array(4 + head.length + items.length * DIMS);
  new DataView(file.buffer).setUint32(0, head.length);
  file.set(head, 4);
  items.forEach(({ q }, i) => file.set(new Uint8Array(q.buffer, q.byteOffset, DIMS), 4 + head.length + i * DIMS));
  return file;
}

/**
 * The items; none when another model made them.
 * @param {ArrayBuffer} buffer
 * @returns {{ key: string, s: number, q: Int8Array }[]}
 */
export function decodeMedia(buffer) {
  const start = 4 + new DataView(buffer).getUint32(0);
  const { model, dims, items } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, start - 4)));
  return model === MODEL && dims === DIMS ? items.map(({ key, s }, i) => ({ key, s, q: new Int8Array(buffer, start + i * DIMS, DIMS) })) : [];
}
