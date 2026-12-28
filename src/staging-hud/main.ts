// The HUD of the staging site (docs/designs/cms/cms-staging-hud.md R1-R3): says how staging differs from the live site. It reads
// staging-diff.json, written at build time by scripts/cms/staging-diff.mjs, and never calls the CMS. Only a staging build has it (R5).
import css from "./hud.css";
import { KIND, showMarks, type Item } from "./marks.ts";

type Page = { url: string; urlEn: string; name: string | null; items: Item[] };
type Diff = {
  version?: string;
  baseline: { version?: string } & ({ state: "ok"; snapshotAt: string } | { state: "no-cms" | "unknown" });
  truncated: boolean;
  pages: Page[];
  unplaced: Item[];
  code: { title: string; pr: number | null }[];
};

const CMS_URL = "https://cms.truongthinhads.vn/";
const STORE = "tt-staging-hud";
const TITLE = "Staging khác site chính";
const TYPE: Record<string, string> = {
  news: "News", project: "Công trình", "advertising-card": "Card", "page-copy": "Trang", media: "Media", "client-logo": "Logo khách hàng",
  "hero-slide": "Ảnh hero", "home-projects": "Công trình ở trang chủ", menu: "Menu", contact: "Liên hệ",
};
const STANDARD: Record<string, string> = { home: "Trang chủ", residential: "Nhà ở", commercial: "Kinh doanh", about: "Giới thiệu" };
const KINDS = ["new", "edit", "delete"] as const;
const UNPLACED = "Không gắn với một trang";

// Text from the data only ever enters the page as a text node.
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

// Outline icons on a 24px grid, from Lucide like the CMS (docs/third-party-notices.md).
function icon(...paths: string[]) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

const iconButton = (label: string, ...paths: string[]) => el("button", { type: "button", class: "icon", "aria-label": label, title: label }, icon(...paths));

async function readDiff(): Promise<Diff> {
  try {
    const response = await fetch("/staging-diff.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const diff = await response.json();
    if (!diff?.baseline?.state || !Array.isArray(diff.code)) throw new Error("unknown shape");
    return diff;
  } catch (error) {
    console.warn("[staging-hud] staging-diff.json:", error);
    return { baseline: { state: "unknown" }, truncated: false, pages: [], unplaced: [], code: [] };
  }
}

const time = (at: string) => new Date(at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

function baselineText({ baseline, truncated }: Diff) {
  if (baseline.state === "ok") {
    return `So với nội dung site chính lúc ${time(baseline.snapshotAt)}.${truncated ? " Chỉ hiện 1000 thay đổi đầu." : ""}`;
  }
  return baseline.state === "no-cms"
    ? "Site chính chưa dựng từ nội dung CMS, chưa so được nội dung."
    : "Lúc dựng không đọc được dữ liệu so sánh, chưa so được.";
}

// The builds that run (versioning R1); one from before the numbers has none.
const versionText = ({ version = "chưa đánh số", baseline }: Diff) =>
  `Phiên bản: staging ${version}, site chính ${baseline.version ?? (baseline.state === "unknown" ? "chưa đọc được" : "chưa đánh số")}.`;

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

const diff = await readDiff();
const { baseline, pages, unplaced, code } = diff;
const known = baseline.state !== "unknown";
const compared = baseline.state === "ok";
const placed = pages.flatMap(({ items }) => items);
// The grids of advertising and of projects share one component; no project has the id of a card.
const cards = new Map(placed.filter(({ type }) => type === "advertising-card" || type === "project").map((item) => [item.id, item]));

const show = el("button", { type: "button", class: "tag" }, known ? `Hiện HUD · ${placed.length + unplaced.length + code.length} thay đổi so với site chính` : "Hiện HUD");
const fold = iconButton("Mở bảng", "m6 9 6 6 6-6");
const hide = iconButton("Ẩn HUD",
  "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
  "M14.084 14.158a3 3 0 0 1-4.242-4.242",
  "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
  "m2 2 20 20",
);
const LIMITS = "Chưa hiện thay đổi thứ tự. Ở trang lưới, tab Trang này chỉ có card ở gần chỗ đang xem.";
const hint = el("span", { class: "icon hint", tabindex: "0", role: "img", "aria-label": LIMITS, "data-tip": LIMITS }, icon("M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 16v-4", "M12 8h.01"));
// Escape closes the tooltip and stays here: the site also listens, and goes back from a card opened over the grid.
window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !hint.matches(":not(.off):is(:hover, :focus-visible)")) return;
  event.stopImmediatePropagation();
  hint.classList.add("off");
}, true);
for (const type of ["pointerleave", "blur"]) hint.addEventListener(type, () => hint.classList.remove("off"));
const body = el("div", { class: "body", id: "body", tabindex: "0", role: "group", "aria-label": "Chi tiết" },
  el("p", {}, baselineText(diff)),
  el("p", {}, versionText(diff)),
  el("a", { href: CMS_URL, target: "_blank", rel: "noopener" }, "Mở CMS"));

const label = ({ type, id, name }: Item) => {
  const what = type === "page-copy" ? STANDARD[id] ?? id : name ?? id;
  return ["menu", "contact", "home-projects"].includes(type) ? TYPE[type] : `${TYPE[type] ?? type}: ${what}`;
};
const row = (item: Item) => el("li", {},
  el("b", { class: item.kind }, KIND[item.kind]),
  el("span", {}, label(item), el("small", {}, `${item.by} · ${time(item.at)}${item.pending ? " · đang chờ ảnh, trang vẫn hiện bản trước" : ""}`)));
const samePath = (url: string) => new URL(url, location.origin).pathname === location.pathname;
const isHere = (page: Page) => samePath(page.url) || samePath(page.urlEn);

// The two tabs (R3), only when the content was compared.
const here = el("div");
const table = el("tbody");
const TABS = ["here", "pages"] as const;
const tabs = TABS.map((id) => el("button", { type: "button", role: "tab", id: `tab-${id}`, "aria-controls": `panel-${id}` }));
const views = [here, el("div", {},
  el("table", {}, el("thead", {}, el("tr", {}, ...["Trang", ...KINDS.map((kind) => KIND[kind]), "Mở"].map((name) => el("th", { scope: "col" }, name)))), table),
  ...(unplaced.length ? [el("ul", { "aria-label": UNPLACED }, ...unplaced.map(row))] : []))]
  .map((content, at) => el("div", { role: "tabpanel", id: `panel-${TABS[at]}`, "aria-labelledby": `tab-${TABS[at]}` }, content));

function pick(at: number, focus = false) {
  tabs.forEach((tab, index) => {
    tab.setAttribute("aria-selected", String(index === at));
    tab.tabIndex = index === at ? 0 : -1;
    views[index].hidden = index !== at;
  });
  if (focus) tabs[at].focus();
}
tabs.forEach((tab, at) => {
  tab.addEventListener("click", () => pick(at));
  tab.addEventListener("keydown", ({ key }) => { if (key === "ArrowLeft" || key === "ArrowRight") pick(1 - at, true); });
});

const counts = (items: Item[]) => KINDS.map((kind) => el("td", {}, String(items.filter((item) => item.kind === kind).length || "")));
function drawPages() {
  const english = /^\/en(\/|$)/.test(location.pathname);
  table.replaceChildren(...pages.map((page) => {
    const name = label(page.items[0]);
    const open = el("a", { class: "icon", href: english ? page.urlEn : page.url, "aria-label": `Mở trang ${name}`, title: "Mở trang này" }, icon("M5 12h14", "m12 5 7 7-7 7"));
    return el("tr", isHere(page) ? { "aria-current": "page" } : {}, el("th", { scope: "row" }, name), ...counts(page.items), el("td", {}, open));
  }), ...(unplaced.length ? [el("tr", {}, el("th", { scope: "row" }, UNPLACED), ...counts(unplaced), el("td"))] : []));
}

// What the page shows now. The card grids mount only the cards near the screen.
let path = "";
let own: Item[] = [];
let listed = "";
function sync() {
  if (path !== location.pathname) {
    path = location.pathname;
    own = pages.filter(isHere).flatMap(({ items }) => items);
    drawPages();
    pick(0);
  }
  // During a soft route the page being left still stands before the new one; a card opened over the grid leaves the grid hidden.
  const container = [...document.querySelectorAll("[data-barba='container']")].at(-1);
  const shown = [...container?.querySelectorAll<HTMLElement>("[data-masonry-card], [data-masonry-related-card]") ?? []]
    .filter((node) => node.checkVisibility()).flatMap(({ dataset }) => cards.get(dataset.masonryCard ?? dataset.masonryRelatedCard ?? "") ?? []);
  const items = [...new Set([...own, ...shown])];
  const next = `${path} ${items.map(({ id }) => id)}`;
  if (next !== listed) {
    listed = next;
    tabs[0].textContent = `Trang này · ${items.length}`;
    here.replaceChildren(items.length ? el("ul", {}, ...items.map(row)) : el("p", {}, "Trang này không có thay đổi nội dung."));
  }
  showMarks(view.on ? [...cards.values()] : [], view.on ? own[0] : undefined);
}

if (compared) {
  tabs[1].textContent = `Các trang có thay đổi · ${pages.length}`;
  body.append(el("div", { role: "tablist", "aria-label": "Phạm vi thay đổi" }, ...tabs), ...views);
}
if (known) {
  body.append(el("h3", {}, `Code · ${code.length} thay đổi`),
    el("ul", {}, ...code.map(({ title, pr }) => el("li", {}, el("span", {}, title), ...(pr ? [el("small", {}, `#${pr}`)] : [])))));
}
const summary = [...(diff.version ? [`Bản ${diff.version}`] : []), ...(compared ? [`${pages.length} trang`] : []), ...(known ? [`${code.length} thay đổi code`] : [])].join(" · ");
const panel = el("section", { class: "panel", "aria-label": TITLE },
  el("header", {}, el("div", {}, el("h2", {}, TITLE), ...(summary ? [el("small", {}, summary)] : [])), ...(compared ? [hint] : []), fold, hide), body);
fold.setAttribute("aria-controls", "body");

function render() {
  show.hidden = view.on;
  panel.hidden = !view.on;
  body.hidden = !view.open;
  if (compared) sync();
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

if (compared) {
  // Soft routes, cards opened over the grid (history.pushState sends no event) and grid mounts all change the DOM. The HUD's own
  // changes stay in its shadow root, out of sight of this observer.
  let timer = 0;
  new MutationObserver(() => { timer ||= window.setTimeout(() => { timer = 0; if (view.on) sync(); }, 100); }).observe(document.body, { childList: true, subtree: true, attributeFilter: ["hidden"] });
}
