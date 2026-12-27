// What the upload queue takes and how a file goes to the server (cms-editor-media R2).
import { ID } from "../../cms/contract.ts";
import { call } from "../api.js";

export const TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const MAX_BYTES = 25 * 1024 * 1024; // MAX_UPLOAD_BYTES of the Worker
const BUSY_MS = 10_000;
const TRIES = 8; // longer than the minute that the upload limit counts

/** Why a file stays in the queue; "" for one that can go. */
export function refusalOf({ name, type, size }: Pick<File, "name" | "type" | "size">) {
  if (/\.hei[cf]$/i.test(name) || /^image\/hei[cf]/.test(type)) return "Chưa nhận HEIC, đổi sang JPEG.";
  if (type.startsWith("video/")) return "Chưa tải được video ở đây.";
  if (!TYPES.includes(type)) return "Chỉ nhận JPEG, PNG, WebP, AVIF.";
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

const REFUSED: Record<string, string> = {
  bytes: "File không đúng loại ghi ở tên. Xuất lại rồi thử lại.",
  "too-large": "Quá 25 MB.",
  query: "Ảnh quá lớn hoặc mô tả quá dài.",
  forbidden: "Tài khoản không có quyền này.",
};
/** Sends one file, waiting while the server is busy; "" once it is in the library, else why not. */
export async function send(file: File, words: { slugBase: string; altVi: string; altEn: string }, wait = BUSY_MS): Promise<string> {
  const size = await sizeOf(file);
  if (!size) return "Không đọc được ảnh này. Xuất lại rồi thử lại.";
  for (let left = TRIES; ; left -= 1) {
    const { status, error } = await call("upload-media", { query: { ...words, ...size }, upload: file });
    if (!error) return "";
    if (!left || (status !== 429 && error !== "retry")) return REFUSED[error] ?? "Lỗi, thử lại.";
    if (status === 429) await new Promise((resolve) => setTimeout(resolve, wait));
  }
}
