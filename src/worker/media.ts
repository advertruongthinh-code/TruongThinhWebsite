// Media helpers of the admin Worker (CMS plan P2, Q6, Q9): upload limits, ids, byte sniffing, alt patching, original delivery.
import { ID } from "../cms/contract.ts";
import { isLegacy, mediaRefs } from "../cms/media-ref.ts";
import { HttpError } from "./http.ts";
import type { Media, RecordData, RecordType } from "../cms/contract.ts";
import type { Env } from "./env.ts";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 95_000_000;
export const IMAGE_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

/** SQL: what the vector of a media in the search index is found by (src/search/media-index.mjs), from the hash "<algorithm>:<hex>" in its data. */
export const LOOK = "substr(data ->> 'hash', instr(data ->> 'hash', ':') + 1, 16)";

export const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const ascii = (head: Uint8Array, from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
const startsWith = (head: Uint8Array, bytes: number[]) => bytes.every((byte, index) => head[index] === byte);

// Checks the first 32 bytes against the declared type (cms-content R3).
export function sniff(head: Uint8Array, ext: string) {
  if (ext === "jpg") return startsWith(head, [0xff, 0xd8, 0xff]);
  if (ext === "png") return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (ext === "webp") return ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 12) === "WEBP";
  if (ext === "avif") return ascii(head, 4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(head, 8, 12));
  // Any other ftyp brand (HEIC, QuickTime, AVIF) is refused; the real check is the ffprobe of the variants job.
  if (ext === "mp4") return ascii(head, 4, 8) === "ftyp" && !["avif", "avis", "heic", "heix", "hevc", "mif1", "msf1", "qt  "].includes(ascii(head, 8, 12));
  return false;
}

// Smallest two-digit number from 01 not yet used by `<slugBase>-NN`; trashed records keep their id.
export async function nextMediaId(env: Env, slugBase: string) {
  // instr, not LIKE: D1 refuses a pattern over 50 bytes.
  // The id of a purged media stays taken (its rows in variants outlive it; one that shared its bytes has none, and the log names it for a year): an old version of a post that names it never shows another photo.
  const { results } = await env.DB.prepare("SELECT id FROM records WHERE type = 'media' AND instr(id, ?1) = 1 UNION SELECT media_id FROM variants WHERE instr(media_id, ?1) = 1 UNION SELECT id FROM audit_log WHERE command = 'purge' AND type = 'media' AND result = 'ok' AND instr(id, ?1) = 1").bind(`${slugBase}-`).all<{ id: string }>();
  const taken = new Set(results.map((row) => row.id));
  for (let n = 1; n <= 999; n++) {
    const id = `${slugBase}-${String(n).padStart(2, "0")}`;
    if (!taken.has(id)) return id;
  }
  throw new HttpError(409, { error: "ids-full" });
}

// Copy of a record's data with the alts of every placement of `mediaId` replaced; seeded legacySrc placements keep theirs.
export function patchAlt(type: RecordType, data: RecordData, mediaId: string, altVi: string, altEn: string) {
  const copy = structuredClone(data);
  for (const ref of mediaRefs(type, copy)) if (ref.mediaId === mediaId && !isLegacy(ref)) Object.assign(ref, { altVi, altEn });
  return copy;
}

export const readId = (url: URL) => {
  const id = url.searchParams.get("id") ?? "";
  if (!ID.test(id)) throw new HttpError(400, { error: "query" });
  return id;
};

// Serves the private original of an `r2` media (honours Range), unless `instead(data)` answers; it has to for a `repo` media. Only `originals/`
// keys are read.
export async function originalResponse(request: Request, env: Env, id: string, extraHeaders: Record<string, string>, instead: (data: Media) => Promise<Response | null> | null) {
  const row = await env.DB.prepare("SELECT data FROM records WHERE type = 'media' AND id = ?").bind(id).first<{ data: string }>();
  if (!row) throw new HttpError(404, { error: "not-found" });
  const data: Media = JSON.parse(row.data);
  const other = await instead(data);
  if (other) return other;
  if (typeof data.originalKey !== "string" || !data.originalKey.startsWith("originals/")) throw new HttpError(404, { error: "not-found" });
  const head = await env.MEDIA_ORIGINALS.head(data.originalKey);
  if (!head) throw new HttpError(404, { error: "not-found" });
  const headers = {
    "Content-Type": data.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox", "Cross-Origin-Resource-Policy": "same-origin", "Accept-Ranges": "bytes", ...extraHeaders,
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") ?? "");
  if (!range || (!range[1] && !range[2])) {
    const object = await env.MEDIA_ORIGINALS.get(data.originalKey);
    if (!object) throw new HttpError(404, { error: "not-found" });
    return new Response(object.body, { headers: { ...headers, "Content-Length": String(head.size) } });
  }
  const start = range[1] ? Number(range[1]) : Math.max(0, head.size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), head.size - 1) : head.size - 1;
  if (start >= head.size || start > end) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${head.size}` } });
  const object = await env.MEDIA_ORIGINALS.get(data.originalKey, { range: { offset: start, length: end - start + 1 } });
  if (!object) throw new HttpError(404, { error: "not-found" });
  return new Response(object.body, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${head.size}`, "Content-Length": String(end - start + 1) } });
}
