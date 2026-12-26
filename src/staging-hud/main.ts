// The HUD of the staging site (docs/designs/cms/cms-staging-hud.md R1, R3): says how staging differs from the live site. It reads
// staging-diff.json, written at build time by scripts/cms/staging-diff.mjs, and never calls the CMS. Only a staging build has it (R5).
import css from "./hud.css";

type Diff = {
  baseline: { state: "ok"; snapshotAt: string } | { state: "no-cms" | "unknown" };
  code: { title: string; pr: number | null }[];
};

const CMS_URL = "https://cms.truongthinhads.vn/";
const STORE = "tt-staging-hud";
const TITLE = "Staging khác site chính";

// Text from the data only ever enters the page as a text node.
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

// Outline icons on a 24px grid, from Lucide like the CMS (docs/third-party-notices.md).
function iconButton(label: string, paths: string[]) {
  const button = el("button", { type: "button", class: "icon", "aria-label": label, title: label });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  button.append(svg);
  return button;
}

async function readDiff(): Promise<Diff> {
  try {
    const response = await fetch("/staging-diff.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const diff = await response.json();
    if (!diff?.baseline?.state || !Array.isArray(diff.code)) throw new Error("unknown shape");
    return diff;
  } catch (error) {
    console.warn("[staging-hud] staging-diff.json:", error);
    return { baseline: { state: "unknown" }, code: [] };
  }
}

function baselineText(baseline: Diff["baseline"]) {
  if (baseline.state === "ok") {
    const at = new Date(baseline.snapshotAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
    return `So với nội dung site chính lúc ${at}. Bảng chưa liệt kê thay đổi nội dung.`;
  }
  return baseline.state === "no-cms"
    ? "Site chính chưa dựng từ nội dung CMS, chưa so được nội dung."
    : "Lúc dựng không đọc được dữ liệu so sánh, chưa so được.";
}

// The first visit shows the HUD with the panel folded. Storage can be blocked or hold anything; the defaults then stand.
const saved = { on: true, open: false };
try {
  const { on, open } = JSON.parse(localStorage.getItem(STORE) ?? "{}");
  if (typeof on === "boolean") saved.on = on;
  if (typeof open === "boolean") saved.open = open;
} catch { /* defaults */ }
// ?hud=0 and ?hud=1 set the mode of this load and are never stored.
const view = { ...saved };
const forced = new URLSearchParams(location.search).get("hud");
if (forced === "0" || forced === "1") view.on = forced === "1";

const host = el("div", { lang: "vi", "data-staging-hud": "" });
// The site scrolls by its own code: smooth scroll and the About journey listen on window, partly in the capture phase, and take
// every wheel turn, swipe and scroll key. What starts in the HUD stays with the browser, so the panel scrolls and the page does
// not. The loader tag stands before the scripts of the site, so these listeners run first; hence they also come before the await.
const SCROLL_KEYS = new Set([" ", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);
for (const type of ["wheel", "touchstart", "touchmove", "keydown"]) {
  window.addEventListener(type, (event) => {
    if (event.composedPath().includes(host) && (!(event instanceof KeyboardEvent) || SCROLL_KEYS.has(event.key))) event.stopImmediatePropagation();
  }, { capture: true, passive: true });
}

const { baseline, code } = await readDiff();
const known = baseline.state !== "unknown";

const show = el("button", { type: "button", class: "tag" }, known ? `Hiện HUD · ${code.length} thay đổi so với site chính` : "Hiện HUD");
const fold = iconButton("Mở bảng", ["m6 9 6 6 6-6"]);
const hide = iconButton("Ẩn HUD", [
  "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
  "M14.084 14.158a3 3 0 0 1-4.242-4.242",
  "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
  "m2 2 20 20",
]);
const body = el("div", { class: "body", id: "body", tabindex: "0", role: "group", "aria-label": "Chi tiết" },
  el("p", {}, baselineText(baseline)),
  el("a", { href: CMS_URL, target: "_blank", rel: "noopener" }, "Mở CMS"));
if (known) {
  body.append(el("h3", {}, `Code · ${code.length} thay đổi`),
    el("ul", {}, ...code.map(({ title, pr }) => el("li", {}, el("span", {}, title), ...(pr ? [el("small", {}, `#${pr}`)] : [])))));
}
const panel = el("section", { class: "panel", "aria-label": TITLE },
  el("header", {}, el("h2", {}, TITLE), ...(known ? [el("small", {}, `${code.length} thay đổi code`)] : []), fold, hide), body);
fold.setAttribute("aria-controls", "body");

function render() {
  show.hidden = view.on;
  panel.hidden = !view.on;
  body.hidden = !view.open;
  const label = view.open ? "Thu bảng" : "Mở bảng";
  fold.setAttribute("aria-label", label);
  fold.title = label;
  fold.setAttribute("aria-expanded", String(view.open));
}

function change(next: Partial<typeof view>) {
  Object.assign(view, next);
  Object.assign(saved, next);
  render();
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* the choice lasts for this page */ }
}

// The pressed button disappears, so focus moves to its counterpart.
show.addEventListener("click", () => { change({ on: true }); hide.focus(); });
hide.addEventListener("click", () => { change({ on: false }); show.focus(); });
fold.addEventListener("click", () => change({ open: !view.open }));

const root = host.attachShadow({ mode: "open" });
const sheet = new CSSStyleSheet();
sheet.replaceSync(css);
root.adoptedStyleSheets = [sheet];
root.append(show, panel);
render();
// Outside the Barba container, so the HUD stays through a soft route.
document.body.append(host);
