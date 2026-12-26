// Admin commands from the editor (cms-data R7, CMS plan E12): call(command, { query, body, upload }) never throws and
// returns { status, error, data }. Reads are GET; a body is sent as JSON, an upload as the file's bytes.
// This page no longer works for the account: the caller gets "session", and window hears SESSION_EVENT with the reason in `detail`.
// "session": the Access session expired and answers with a redirect to the login page instead of JSON (status 0); "signed-out": the
// account was signed out everywhere (401); "moved": the CMS is in use at another place (409). A `quiet` call does not tell window: what
// the page saves by itself may fail without closing the CMS. `keepalive` lets a request outlive its page; the browser refuses more than
// 64 KiB of them at a time, so one that does not fit beside the others goes without.
// `timeout` in ms: no answer by then is "offline".
export const SESSION_EVENT = "tt-cms-session";
export const MESSAGES = {
  session: "Phiên đăng nhập hết hạn. Tải lại trang.",
  forbidden: "Tài khoản không có quyền này.",
  unavailable: "Chưa lưu được, nháp vẫn ở máy này. Thử lại sau.",
};

// The id of this page as an editing place (cms-account R3), sent with every command once app/session.ts has it.
let client = "";
export const setClient = (id) => { client = id; };

const KEEPALIVE_BYTES = 60_000;
let flying = 0;

export async function call(command, { query, body, upload, quiet, keepalive, timeout } = {}) {
  const search = query ? `?${new URLSearchParams(Object.entries(query).filter(([, value]) => value != null && value !== ""))}` : "";
  const init = { redirect: "manual", keepalive, signal: timeout && AbortSignal.timeout(timeout), headers: client ? { "X-CMS-Client": client } : {} };
  if (upload) Object.assign(init, { method: "POST", body: upload }).headers["Content-Type"] = upload.type || "application/octet-stream";
  else if (body !== undefined) Object.assign(init, { method: "POST", body: JSON.stringify(body) }).headers["Content-Type"] = "application/json";
  const size = keepalive && init.body ? new Blob([init.body]).size : 0;
  init.keepalive = Boolean(keepalive) && flying + size < KEEPALIVE_BYTES;
  const held = init.keepalive ? size : 0;
  flying += held;
  let response;
  try {
    response = await fetch(`/api/admin/${command}${search}`, init);
  } catch {
    return { status: 0, error: "offline", data: {} };
  } finally {
    flying -= held;
  }
  const json = (response.headers.get("Content-Type") ?? "").includes("application/json");
  const data = json ? await response.json().catch(() => ({})) : {};
  if (init.signal?.aborted) return { status: 0, error: "offline", data: {} }; // it ran out while the body came in
  const gone = ["signed-out", "moved"].includes(data?.error);
  if (gone || response.type === "opaqueredirect" || response.status === 401 || (!json && response.status < 500)) {
    if (!quiet) window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: gone ? data.error : "session" }));
    return { status: response.status, error: "session", data: {} };
  }
  if (response.ok) return { status: response.status, error: null, data };
  const error = response.status === 403 ? "forbidden" : response.status === 429 || response.status >= 500 ? "unavailable" : data?.error ?? "error";
  return { status: response.status, error, data: data ?? {} };
}
