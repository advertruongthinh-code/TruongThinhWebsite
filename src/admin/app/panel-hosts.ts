// One host element per panel, made once and never recreated: an old panel mounts into it once, a React panel portals into it
// (Panel.tsx), the dock only borrows it, so a layout change never rebuilds a panel.
import { mountDrafts } from "../panels/drafts.js";
import { mountPreview } from "../panels/preview.js";
import { startPageProps } from "../panels/props/page.ts";
import { panelOf } from "../dock/panels.ts";

const hosts = new Map<string, HTMLElement>();
export function panelHost(id: string) {
  let host = hosts.get(id);
  if (!host) {
    host = document.createElement("section");
    host.className = `panel panel--${id}`;
    hosts.set(id, host);
  }
  return host;
}

export let pageProps: ReturnType<typeof startPageProps> | undefined;

// setTitle(id, title) and reveal(id) come from the dock.
export function mountPanels({ open, setTitle, reveal }: {
  open: (type: string, id: string) => void;
  setTitle: (id: string, title: string) => void;
  reveal: (id: string) => void;
}) {
  if (pageProps) return;
  mountPreview(panelHost("record"));
  pageProps = startPageProps({
    onCount: (count: number) => setTitle("checks", `${panelOf("checks")!.title}${count ? ` (${count})` : ""}`),
    reveal,
  });
  mountDrafts(panelHost("drafts"), { open });
}
