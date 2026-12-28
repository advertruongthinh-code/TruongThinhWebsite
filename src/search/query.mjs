// A search request as both Workers take it (the site and the CMS): read, checked, and turned into vectors. No console.*, no storage: a query
// and its image live only in memory for the request (advertising-search R4).
import { MODEL, mediaInput, modelRequest, queryText, readVectors } from "./embed-input.mjs";
import { unit } from "./index-format.mjs";
import { jpegSize } from "./jpeg.mjs";

// One customer image (owner 2026-11-21): 300 KB JPEG is about 410 KB as base64, plus text and JSON.
const MAX_BODY = 450_000;
const MAX_IMAGES = 1;
const MAX_IMAGE_BYTES = 300 * 1024;
const MAX_SIDE = 768;
const MAX_TEXT = 300;
// Only this many leading base64 chars (6 KB) are decoded, for the CPU budget: the SOF segment must sit there, as it does in
// canvas JPEGs. The rest is not validated here; it reaches the model as is (a model error is 503).
const HEAD_CHARS = 8192;

const validImage = (b64) => {
  if (typeof b64 !== "string" || b64.length % 4 !== 0) return false;
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  if ((b64.length / 4) * 3 - padding > MAX_IMAGE_BYTES) return false;
  let head;
  try {
    head = atob(b64.slice(0, HEAD_CHARS));
  } catch {
    return false;
  }
  const bytes = new Uint8Array(head.length);
  for (let i = 0; i < head.length; i++) bytes[i] = head.charCodeAt(i);
  const size = jpegSize(bytes);
  return Boolean(size && size.width > 0 && size.height > 0 && Math.max(size.width, size.height) <= MAX_SIDE);
};

// Returns { text, images } or null when the body is malformed.
function parse(raw) {
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { text = "", images = [] } = body;
  if (typeof text !== "string" || !Array.isArray(images) || images.length > MAX_IMAGES) return null;
  if (!images.every(validImage)) return null;
  const query = text.trim().slice(0, MAX_TEXT);
  return query || images.length ? { text: query, images } : null;
}

// Counts bytes while reading, so a body without Content-Length stops at the cap instead of buffering in full.
async function readBody(request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

// Text goes through `input` and images through `messages` (see modelRequest), so both kinds mean two parallel calls.
const embed = (env, inputs) => env.AI.run(MODEL, modelRequest(inputs)).then((result) => readVectors(result, inputs.length));

// Text query vectors are kept in this isolate for 5 minutes, keyed by a SHA-256 of the query (the text itself is not kept),
// so a repeated query skips the model and always gets the same scores (owner choice B, 2026-11-18). Images are never cached.
const TEXT_TTL_MS = 5 * 60_000;
const TEXT_CACHE_MAX = 500;
const textCache = new Map();
async function embedText(env, text) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const key = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
  const hit = textCache.get(key);
  if (hit && Date.now() - hit.at < TEXT_TTL_MS) return hit.vectors;
  const vectors = await embed(env, [queryText(text)]);
  textCache.delete(key);
  textCache.set(key, { at: Date.now(), vectors });
  if (textCache.size > TEXT_CACHE_MAX) textCache.delete(textCache.keys().next().value);
  return vectors;
}

/** { text, images } of a request, or { status, code } of why it is refused. */
export async function readQuery(request) {
  const tooLarge = { status: "too_large", code: 413 };
  if (Number(request.headers.get("content-length") || 0) > MAX_BODY) return tooLarge;
  const raw = await readBody(request);
  if (raw === null) return tooLarge;
  return parse(raw) ?? { status: "bad_request", code: 400 };
}

/**
 * The unit vectors of a query. Throws when the model does.
 * @returns {Promise<{ kind: "text" | "image", vec: number[] }[]>}
 */
export async function embedQuery(env, { text, images }) {
  const [texts, photos] = await Promise.all([
    text ? embedText(env, text) : [],
    images.length ? embed(env, images.map((b64) => mediaInput({}, b64))) : [],
  ]);
  return [...texts.map((vec) => ({ kind: "text", vec: unit(vec) })), ...photos.map((vec) => ({ kind: "image", vec: unit(vec) }))];
}
