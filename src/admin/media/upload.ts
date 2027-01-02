// What the upload queue takes and how a file goes to the server (cms-editor-media R2, R3).
import { ID } from "../../cms/contract.ts";
import { call } from "../api.js";

const VIDEO = "video/mp4";
const PHOTOS = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const TYPES = [...PHOTOS, VIDEO];
export const isVideo = ({ type }: Pick<File, "type">) => type === VIDEO;
// MAX_UPLOAD_BYTES, MAX_VIDEO_BYTES and the longest video of the Worker.
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_BYTES = 95_000_000;
const MAX_SECONDS = 600;
const BUSY_MS = 10_000;
const TRIES = 8; // longer than the minute that the upload limit counts

/** Why a file stays in the queue; "" for one that can go. */
export function refusalOf(file: Pick<File, "name" | "type" | "size">) {
  const { name, type, size } = file;
  if (/\.hei[cf]$/i.test(name) || /^image\/hei[cf]/.test(type)) return "Chưa nhận HEIC, đổi sang JPEG.";
  if (isVideo(file)) return size > MAX_VIDEO_BYTES ? "Quá 95 MB." : "";
  if (type.startsWith("video/")) return "Chỉ nhận video MP4 (H.264).";
  if (!TYPES.includes(type)) return "Chỉ nhận ảnh JPEG, PNG, WebP, AVIF và video MP4.";
  return size > MAX_BYTES ? "Quá 25 MB." : "";
}

/** The start of the new id: the open record, or the library itself. The file's own name is never used. */
export const slugBaseOf = (recordId?: string) => {
  const base = (recordId ?? "").slice(0, 60).replace(/-+$/, "");
  return ID.test(base) ? base : "thu-vien";
};

/** Width and height as the photo is seen, turned by its EXIF; null when the browser cannot read it. */
async function sizeOf(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    return { width, height };
  } catch {
    return null;
  }
}

export const UNREADABLE = "Không đọc được video này, xuất lại dạng MP4 (H.264).";
/** The size and length of a video, and its frame at `at` seconds as a photo; null when the browser cannot read it. */
async function videoOf(file: File, at: number) {
  const video = document.createElement("video");
  const on = (event: string) => new Promise((resolve, reject) => {
    video.addEventListener(event, resolve, { once: true });
    video.addEventListener("error", reject, { once: true });
  });
  // `seeked` may come before the new frame is there to draw: on a busy PC the poster was then the first frame. No callback comes
  // in a hidden tab or for the frame already shown, hence the half second.
  const shown = () => {
    const frame = new Promise((resolve) => { video.requestVideoFrameCallback(resolve); });
    return () => Promise.race([frame, new Promise((resolve) => setTimeout(resolve, 500))]);
  };
  const url = URL.createObjectURL(file);
  try {
    const first = shown();
    video.muted = true;
    video.preload = "auto";
    video.src = url;
    await on("loadeddata");
    await first();
    const { videoWidth: width, videoHeight: height, duration } = video;
    const next = shown();
    video.currentTime = Math.min(at, duration);
    await on("seeked");
    await next();
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    const frame = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return frame && { size: { width, height }, duration, frame };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const REFUSED: Record<string, string> = {
  bytes: "File không đúng loại ghi ở tên. Xuất lại rồi thử lại.",
  "too-large": "File quá lớn.",
  query: "Khung hình quá lớn hoặc mô tả quá dài.",
  forbidden: "Tài khoản không có quyền này.",
};
interface Words { slugBase: string; altVi: string; altEn: string }
/** One upload, waiting while the server is busy: the new id, or why there is none. */
async function post(upload: Blob, query: object, wait: number): Promise<{ id?: string; why: string }> {
  for (let left = TRIES; ; left -= 1) {
    const { status, error, data } = await call("upload-media", { query, upload });
    if (!error) return { id: data.id, why: "" };
    if (!left || (status !== 429 && error !== "retry")) return { why: REFUSED[error] ?? "Lỗi, thử lại." };
    if (status === 429) await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

const posters = new WeakMap<File, { at: number; id: string }>(); // of a video that did not go through: the next try uses it again

/** Sends one file; "" once it is in the library, else why not. A video goes after its frame at `at` seconds, which becomes its poster. */
export async function send(file: File, words: Words, { at = 0, wait = BUSY_MS } = {}): Promise<string> {
  if (!isVideo(file)) {
    const size = await sizeOf(file);
    return size ? (await post(file, { ...words, ...size }, wait)).why : "Không đọc được ảnh này. Xuất lại rồi thử lại.";
  }
  const video = await videoOf(file, at);
  if (!video) return UNREADABLE;
  const { size, duration, frame } = video;
  if (duration > MAX_SECONDS) return "Video dài quá 10 phút.";
  let poster = posters.get(file);
  if (poster?.at !== at) {
    const { id, why } = await post(frame, { ...words, ...size }, wait);
    if (!id) return why;
    posters.set(file, poster = { at, id });
  }
  return (await post(file, { ...words, ...size, duration, posterId: poster.id }, wait)).why;
}
