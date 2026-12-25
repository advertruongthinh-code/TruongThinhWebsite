/* global CSS, DOMParser, document, requestAnimationFrame, window */
// Spike canvas: up to four same-origin iframes of the real preview page on one scaled plane. Runs inside the local CMS origin.
import { call } from "/admin/api.js";
import { loadContact, loadContext, loadFrame, loadHeadInline, loadRepoFiles, validationContext } from "/admin/site-context.js";
import { shapeErrors } from "/admin/lib/src/cms/contract.mjs";
import { kindOf } from "/admin/lib/src/cms/page-model.mjs";
import { previewContext, previewPath, renderPreview, unsafeFields, viewData } from "/admin/lib/src/cms/preview-data.mjs";
import { KINDS } from "/admin/lib/scripts/site/block-pages.mjs";

const { frames: COUNT, type: TYPE } = window.CONFIG;
const SIZES = [[1440, 900, 0, 0], [1024, 768, 1560, 0], [390, 844, 0, 1040], [844, 390, 510, 1040]];
document.head.insertAdjacentHTML("beforeend", `<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: #e8eaee; font: 12px system-ui }
  #canvas { position: fixed; inset: 0; overflow: hidden }
  #world { position: absolute; transform-origin: 0 0 }
  .vp { position: absolute; background: #fff }
  .vp iframe { border: 0; display: block; width: 100%; height: 100% }
  .vp label { position: absolute; bottom: 100%; left: 0; height: 40px; width: 100%; font-size: 28px; background: #cdd3dd }
  .vp.main label { background: #7fb0ff } .vp.selected { outline: 6px solid #1a5fd0 }
  .shield { position: absolute; inset: 0 }
  .vp.main .shield { display: none } .busy .vp .shield { display: block }
  #lasso { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none }
</style>`);
document.body.innerHTML = '<div id="canvas" tabindex="0"><div id="world"></div></div><svg id="lasso"><path fill="#1a5fd033" stroke="#1a5fd0"/></svg>';
const root = document.querySelector("#canvas");
const world = document.querySelector("#world");
const view = { x: 30, y: 40, z: 0.45 };
const place = () => { world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`; };
place();

// ---------- data, the same steps as build() of src/admin/panels/preview.js ----------
const list = await call("list", { query: { type: TYPE } });
const got = (await call("get", { query: { type: TYPE, id: window.CONFIG.id ?? list.data.items[0].id } })).data;
const { data, media, ...record } = got;
const mediaById = new Map(Object.entries(media ?? {}));
const shared = await Promise.all([loadContext(), loadContact(), loadRepoFiles(), loadHeadInline()]);
async function render(locale = "vi") {
  const [news, contact, files, headInline] = shared;
  const page = await viewData(TYPE, data, mediaById);
  if (unsafeFields(page).length || (await shapeErrors(TYPE, page, await validationContext(record, mediaById))).length) throw new Error("invalid record");
  const frameHtml = await loadFrame(KINDS[kindOf(TYPE)].frame(page));
  const html = renderPreview(TYPE, frameHtml, page, previewContext(news, contact, TYPE, page, { editor: true }), { locale, finish: { hasFile: (url) => files.has(url), mediaOrigin: "", headInline } }).replaceAll("<h1", '<h1 elementtiming="probe"');
  return { html, path: previewPath(TYPE, page, locale) };
}
let current = await render();
let parsed = new DOMParser().parseFromString(current.html, "text/html");

// ---------- frames ----------
const waiting = new Map(); // iframe window -> resolve
window.TTPreview = { html: () => current.html, editMode: () => window.CONFIG.edit ?? true, select() {}, undo() {}, blocked() {}, ready: (win) => { waiting.get(win.frameElement)?.(); waiting.delete(win.frameElement); } };
const vps = [];
let serial = 0;
function load(vp) {
  const done = new Promise((resolve) => waiting.set(vp.iframe, resolve));
  vp.iframe.src = `/admin/preview.html?path=${encodeURIComponent(current.path)}&n=${++serial}`;
  return done;
}
function addFrame([w, h, x, y] = SIZES[vps.length]) {
  const box = document.createElement("div");
  box.className = "vp" + (vps.length ? "" : " main");
  box.style.cssText = `width:${w}px;height:${h}px;left:${x}px;top:${y}px`;
  box.innerHTML = `<label>${w} x ${h}</label><iframe></iframe><div class="shield"></div>`;
  const vp = { box, iframe: box.querySelector("iframe"), w, h, x, y };
  vp.iframe.addEventListener("load", () => {
    const doc = vp.iframe.contentDocument;
    if (!doc?.body || doc.URL === "about:blank") return;
    window.onFrame?.(vp);
    const css = doc.createElement("link");
    css.rel = "stylesheet";
    css.href = "/admin/overlay.css";
    const script = doc.createElement("script");
    script.src = "/admin/overlay.js";
    doc.head.append(css);
    doc.body.append(script);
  });
  world.append(box);
  vps.push(vp);
  return load(vp);
}

// ---------- update by patch: one parse and one diff per push, then only the changed nodes are written into each live page ----------
function diff(a, b, out) {
  if (a.isEqualNode(b)) return;
  const sameShape = a.nodeName === b.nodeName && a.childNodes.length === b.childNodes.length && [...a.childNodes].every((node, i) => node.nodeName === b.childNodes[i].nodeName);
  if (!sameShape || (a.children.length === 0 && a.textContent !== b.textContent)) return void out.push({ from: a, to: b, kind: "html" });
  for (const { name } of b.attributes) if (a.getAttribute(name) !== b.getAttribute(name)) out.push({ from: a, to: b, kind: "attr", name });
  [...a.childNodes].forEach((node, i) => {
    if (node.nodeType === 1) diff(node, b.childNodes[i], out);
    else if (node.nodeType === 3 && node.data !== b.childNodes[i].data) out.push({ from: a, to: b, kind: "html" });
  });
}
// Selector from the nearest ancestor with an id or a block index: scripts add nodes to <body>, so a path from the root would miss.
function selectorOf(node) {
  const steps = [];
  for (let at = node; at; at = at.parentElement) {
    if (at.id) { steps.unshift(`#${CSS.escape(at.id)}`); break; }
    if (at.dataset?.blockIndex) { steps.unshift(`[data-block-index="${at.dataset.blockIndex}"]`); break; }
    const same = [...(at.parentElement?.children ?? [])].filter((other) => other.localName === at.localName);
    steps.unshift(at.localName + (same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ""));
  }
  return steps.join(" > ");
}
const squash = (text) => text.replace(/\s+/g, " ").trim();
function patch(vp, changes) {
  const doc = vp.iframe.contentDocument;
  let missed = 0;
  for (const { from, to, kind, name, selector } of changes) {
    if (from.localName === "script" || from.closest("head")) continue; // metadata is not visible in the preview
    const hits = doc.querySelectorAll(selector);
    if (hits.length !== 1 || (kind === "html" && squash(hits[0].textContent) !== squash(from.textContent))) { missed += 1; window.misses?.push({ selector, hits: hits.length, live: hits[0]?.textContent.slice(0, 60), from: from.textContent.slice(0, 60) }); }
    else if (kind === "attr") hits[0].setAttribute(name, to.getAttribute(name));
    else if (hits[0].localName === "h1") { // a fresh node, because Element Timing reports each node once
      const fresh = hits[0].cloneNode(false);
      fresh.innerHTML = to.innerHTML;
      hits[0].replaceWith(fresh);
    } else hits[0].innerHTML = to.innerHTML;
  }
  return missed;
}

// ---------- measuring ----------
const frameTick = () => new Promise((resolve) => requestAnimationFrame(resolve));
// Resolves in the first task after the frame that is being produced now has been painted by the main thread.
const afterPaint = () => new Promise((resolve) => requestAnimationFrame(() => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => resolve(performance.now()); port2.postMessage(0); }));
function shown(vp, token) {
  const doc = vp.iframe.contentDocument;
  const heading = [...(doc?.querySelectorAll("h1") ?? [])].find((node) => node.textContent.includes(token));
  if (!heading) return { text: false, visible: false };
  let opacity = 1;
  for (let at = heading; at; at = at.parentElement) { const style = doc.defaultView.getComputedStyle(at); opacity *= style.visibility === "hidden" ? 0 : Number(style.opacity); }
  return { text: true, visible: opacity > 0.9 };
}
async function until(vp, token, key, limit = 10000) {
  const start = performance.now();
  while (performance.now() - start < limit) {
    await frameTick();
    if (shown(vp, token)[key]) return performance.now();
  }
  return null;
}
// Time the browser presented the frame that first shows `token` in an <h1> (Element Timing renderTime), on this page's clock.
// Text under opacity 0 or behind a render-blocking stylesheet has no entry yet, so this is what the eye gets, not what the DOM has.
async function presented(vp, token, limit = 10000) {
  const start = performance.now();
  while (performance.now() - start < limit) {
    if (shown(vp, token).text) break;
    await frameTick();
  }
  const win = vp.iframe.contentWindow;
  return new Promise((resolve) => {
    setTimeout(() => resolve(null), limit);
    new win.PerformanceObserver((entries, observer) => {
      const entry = entries.getEntries().find((item) => item.element?.textContent.includes(token));
      if (!entry) return;
      observer.disconnect();
      resolve(win.performance.timeOrigin + entry.startTime - performance.timeOrigin);
    }).observe({ type: "element", buffered: true });
  });
}
const since = (t0, at) => (at === null ? null : at - t0);
let long = [];
new PerformanceObserver((entries) => long.push(...entries.getEntries().map((entry) => entry.duration))).observe({ type: "longtask" });

// One push. mode: patch | reload; order: main (others after the main frame painted) | all (same moment).
const original = structuredClone(data.title);
async function push({ mode, order, run }) {
  long = [];
  const token = `R${run}Z`;
  const t0 = performance.now(); // the 300 ms debounce ends here
  data.title.vi = `${original.vi} ${token}`;
  current = await render();
  const rendered = performance.now();
  const [main, ...others] = vps;
  const result = { render: rendered - t0 };
  if (mode === "patch") {
    const next = new DOMParser().parseFromString(current.html, "text/html");
    const changes = [];
    diff(parsed.documentElement, next.documentElement, changes);
    for (const change of changes) change.selector = selectorOf(change.from);
    result.diff = performance.now() - rendered;
    result.changes = changes.length;
    result.missed = patch(main, changes);
    if (order === "all") for (const vp of others) result.missed += patch(vp, changes);
    const seen = presented(main, token);
    result.scripted = (await afterPaint()) - t0;
    if (order === "main") for (const vp of others) result.missed += patch(vp, changes);
    result.allPainted = (await afterPaint()) - t0;
    result.painted = since(t0, await seen);
    result.ok = vps.every((vp) => shown(vp, token).text) && shown(main, token).visible;
    parsed = next;
  } else {
    const loads = [load(main)];
    if (order === "all") loads.push(...others.map(load));
    const opaque = until(main, token, "visible");
    result.painted = since(t0, await presented(main, token));
    if (order === "main") loads.push(...others.map(load));
    const rest = others.map((vp) => until(vp, token, "text"));
    result.opaque = since(t0, await opaque);
    result.allPainted = Math.max(result.painted, ...(await Promise.all(rest)).map((at) => since(t0, at)));
    await Promise.all(loads);
    result.loaded = performance.now() - t0;
    parsed = new DOMParser().parseFromString(current.html, "text/html");
    result.ok = true;
  }
  result.longest = Math.max(0, ...long);
  return result;
}

// Limits of the patch: change the HTML's own document the way an edit would, patch frame 0, load frame 1 fresh, compare block by block.
async function edit(kind) {
  const start = await render(kind === "English" ? "en" : "vi");
  const next = new DOMParser().parseFromString(start.html, "text/html");
  const blocks = [...next.querySelectorAll("[data-block-index]")];
  const swap = (a, b) => { const mark = next.createComment(""); a.replaceWith(mark); b.replaceWith(a); mark.replaceWith(b); };
  if (kind === "title") next.querySelector("h1").append(" thử");
  if (kind === "paragraph") [...next.querySelectorAll("[data-block-index] p")].find((p) => p.textContent.length > 40).append(" Câu thêm.");
  if (kind === "image swap") { const images = [...next.querySelectorAll("[data-block-index] img")]; for (const name of ["src", "srcset", "data-src", "data-srcset"]) if (images[1].hasAttribute(name)) images[0].setAttribute(name, images[1].getAttribute(name)); }
  if (kind === "two blocks swapped") swap(blocks[0], blocks[1]);
  if (kind === "block removed") blocks.at(-1).remove();
  current = { ...start, html: `<!doctype html>${next.documentElement.outerHTML}` };
  const [patched, fresh] = vps;
  const before = new DOMParser().parseFromString((await render()).html, "text/html");
  current = await render(); // the patched frame starts from the unedited page
  await load(patched);
  await new Promise((resolve) => setTimeout(resolve, 600));
  current = { ...start, html: `<!doctype html>${next.documentElement.outerHTML}` };
  const after = new DOMParser().parseFromString(current.html, "text/html");
  const from = performance.now();
  const changes = [];
  diff(before.documentElement, after.documentElement, changes);
  for (const change of changes) change.selector = selectorOf(change.from);
  const missed = patch(patched, changes);
  const ms = performance.now() - from;
  await load(fresh);
  await new Promise((resolve) => setTimeout(resolve, 600));
  const text = (vp) => [...vp.iframe.contentDocument.querySelectorAll("[data-block-index], h1")].map((node) => squash(node.textContent));
  const [a, b] = [text(patched), text(fresh)];
  return { edit: kind, changes: changes.length, "largest replaced": [...changes].filter((c) => c.kind === "html" && !c.from.closest("head")).map((c) => c.from.localName + (c.from.className ? "." + String(c.from.className).split(" ")[0] : "")).slice(0, 3).join(" "), missed, ms: Math.round(ms), "blocks equal": `${a.filter((t, i) => t === b[i]).length}/${b.length}` };
}

const t0 = performance.now();
const firstLoads = SIZES.slice(0, COUNT).map((size) => addFrame(size));
const firstText = await Promise.all(vps.map((vp) => presented(vp, squash(original.vi).slice(0, 12)).then((at) => since(t0, at))));
await Promise.all(firstLoads);
window.spike = { vps, view, place, push, addFrame, load, root, world, shown, render, record, edit, title: original.vi, htmlBytes: current.html.length, firstLoad: performance.now() - t0, firstText };
