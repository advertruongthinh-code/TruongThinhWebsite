/* global addEventListener, document, innerHeight, window */
// Spike input layer for canvas.js: zoom, pan, select, drag and lasso around frames that keep their own events. One rule for every
// gesture that starts inside a frame: the frame's own listener turns it into canvas numbers and calls the same function as the canvas.
const { vps, view, place, root } = window.spike;
const lassoPath = document.querySelector("#lasso path");
const spike = window.spike;
Object.assign(spike, { lasso: [], zooms: 0, inside: vps.map(() => ({ pointerdown: 0, click: 0, wheel: 0 })), last: null });

function zoomAt(x, y, deltaY, mode) {
  const unit = mode === 1 ? 16 : mode === 2 ? innerHeight : 1;
  const z = Math.min(1.5, Math.max(0.08, view.z * Math.exp(-Math.max(-50, Math.min(50, deltaY * unit)) * 0.005)));
  view.x = x - ((x - view.x) * z) / view.z;
  view.y = y - ((y - view.y) * z) / view.z;
  view.z = z;
  spike.zooms += 1;
  place();
}
const pan = (dx, dy) => { view.x += dx; view.y += dy; place(); };
// Client coordinates in the frame's page -> client coordinates of the CMS page.
const toCanvas = (vp, event) => { const box = vp.iframe.getBoundingClientRect(); return { x: box.left + (event.clientX * box.width) / vp.w, y: box.top + (event.clientY * box.height) / vp.h }; };
const busy = (on) => root.classList.toggle("busy", on);
let space = false;
const editable = (node) => node?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(node?.nodeName);
const onSpace = (down) => (event) => {
  if (event.code !== "Space" || editable(event.target)) return;
  event.preventDefault(); // or the page inside scrolls one screen
  space = down;
  busy(down);
};
addEventListener("keydown", onSpace(true));
addEventListener("keyup", onSpace(false));

// ---------- listeners inside a frame ----------
window.onFrame = (vp) => {
  const win = vp.iframe.contentWindow;
  const seen = spike.inside[vps.indexOf(vp)];
  win.addEventListener("wheel", (event) => {
    if (!event.ctrlKey) { seen.wheel += 1; return; } // an ordinary wheel stays with the page
    event.preventDefault(); // stops the browser's own page zoom
    event.stopImmediatePropagation(); // and the site's smooth scroll
    const at = toCanvas(vp, event);
    spike.last = { clientX: event.clientX, clientY: event.clientY, ...at, ctrl: event.ctrlKey, prevented: event.defaultPrevented };
    zoomAt(at.x, at.y, event.deltaY, event.deltaMode);
  }, { passive: false, capture: true });
  for (const name of ["pointerdown", "click"]) win.addEventListener(name, (event) => { seen[name] += 1; spike.last = { clientX: event.clientX, clientY: event.clientY, target: event.target.tagName }; }, true);
  if (window.CONFIG.spaceInFrame) { win.addEventListener("keydown", onSpace(true), true); win.addEventListener("keyup", onSpace(false), true); }
  // Middle-button pan: the press belongs to the frame until release, so the frame reports the moves. The frame itself moves under the
  // pointer, so only screen coordinates are stable.
  let from = null;
  win.addEventListener("mousedown", (event) => { if (event.button === 1) { event.preventDefault(); from = [event.screenX, event.screenY]; } }, true);
  win.addEventListener("pointermove", (event) => { if (from) { pan(event.screenX - from[0], event.screenY - from[1]); from = [event.screenX, event.screenY]; } }, true);
  win.addEventListener("pointerup", () => { from = null; }, true);
};
vps.forEach(window.onFrame);

// ---------- canvas ----------
root.addEventListener("wheel", (event) => {
  event.preventDefault();
  if (event.ctrlKey) zoomAt(event.clientX, event.clientY, event.deltaY, event.deltaMode);
  else pan(-event.deltaX, -event.deltaY);
}, { passive: false });

const choose = (list) => { for (const vp of vps) vp.box.classList.toggle("selected", list.includes(vp)); };
const makeMain = (vp) => { for (const other of vps) other.box.classList.toggle("main", other === vp); choose([vp]); };
root.addEventListener("pointerdown", (event) => {
  const vp = vps.find(({ box }) => box.contains(event.target));
  const start = [event.clientX, event.clientY];
  let last = start;
  let moved = false;
  const gesture = space || event.button === 1 ? "pan" : vp ? "move" : "lasso";
  if (event.button === 1) event.preventDefault();
  root.setPointerCapture(event.pointerId);
  if (window.CONFIG.shield !== false) busy(true);
  spike.lasso = [start];
  const move = (e) => {
    if (!moved && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 4) return;
    moved = true;
    const [dx, dy] = [e.clientX - last[0], e.clientY - last[1]];
    last = [e.clientX, e.clientY];
    if (gesture === "pan") pan(dx, dy);
    else if (gesture === "move") { vp.x += dx / view.z; vp.y += dy / view.z; vp.box.style.left = `${vp.x}px`; vp.box.style.top = `${vp.y}px`; }
    else { spike.lasso.push(last); lassoPath.setAttribute("d", `M${spike.lasso.join("L")}Z`); }
  };
  const up = () => {
    root.removeEventListener("pointermove", move);
    busy(space);
    lassoPath.removeAttribute("d");
    if (gesture === "move" && !moved) makeMain(vp);
    else if (gesture === "lasso") choose(moved ? vps.filter((item) => crosses(spike.lasso, item.box.querySelector("iframe").getBoundingClientRect())) : []);
  };
  root.addEventListener("pointermove", move);
  root.addEventListener("pointerup", up, { once: true });
});
// Crossing lasso: a corner of the frame in the lasso, a lasso point in the frame, or two edges that cross (cms-viewports R4).
function crosses(points, box) {
  const corners = [[box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom]];
  const inside = ([x, y]) => points.reduce((odd, [x1, y1], i) => { const [x2, y2] = points[(i + 1) % points.length]; return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !odd : odd; }, false);
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const cut = (a, b, c, d) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
  return corners.some(inside) || points.some(([x, y]) => x > box.left && x < box.right && y > box.top && y < box.bottom)
    || points.some((p, i) => corners.some((c, j) => cut(p, points[(i + 1) % points.length], c, corners[(j + 1) % 4])));
}
