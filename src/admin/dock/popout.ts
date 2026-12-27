// The windows of panels that left the workspace (cms-layout R12). Each starts as the empty shell of the preview: the panel's own element moves
// into it, and React goes on drawing there. Which panels are out, and where they go back to, is in controller.ts.
const windows = new Map<string, { win: Window; gone: () => void }>(); // by panel id

/** Opens an empty window. `ready` gets it when its page is there, with the stylesheets of the CMS. False: the browser blocked it. */
export function openWindow({ width, height }: { width: number; height: number }, ready: (win: Window) => void): boolean {
  const win = window.open("/admin/preview.html", "", `popup,width=${Math.round(width)},height=${Math.round(height)}`);
  win?.addEventListener("load", async () => {
    win.document.body.className = "popout";
    await Promise.all([...document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet]")].map(({ href }) => new Promise((done) => {
      win.document.head.append(Object.assign(win.document.createElement("link"), { rel: "stylesheet", href, onload: done, onerror: done }));
    })));
    ready(win);
  }, { once: true });
  return win !== null;
}
/** The window is the one of this panel. `gone` runs when the user closes it or loads it again. */
export function keepWindow(id: string, win: Window, gone: () => void) {
  windows.set(id, { win, gone });
  win.addEventListener("pagehide", gone, { once: true });
  themeWindows();
}
export function closeWindow(id: string) {
  const { win, gone } = windows.get(id)!;
  windows.delete(id);
  win.removeEventListener("pagehide", gone);
  win.close();
}
export const closeWindows = () => [...windows.keys()].forEach(closeWindow);
export const showWindow = (id: string) => windows.get(id)!.win.focus();
export const nameWindow = (id: string, title: string) => { windows.get(id)!.win.document.title = title; };
/** The page of the CMS and those of its windows. */
export const pages = () => [document, ...[...windows.values()].map(({ win }) => win.document)];
/** The windows look like the CMS does. */
export const themeWindows = () => pages().forEach(({ documentElement: { dataset } }) => { dataset.theme = document.documentElement.dataset.theme; });
