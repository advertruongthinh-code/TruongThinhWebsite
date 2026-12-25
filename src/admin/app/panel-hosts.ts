// One host element per panel, made once and never recreated: an old panel mounts into it once, a React panel portals into it
// (Panel.tsx), the dock only borrows it, so a layout change never rebuilds a panel.
import { mountAccounts } from "../ops/accounts.js";
import { mountContent } from "../panels/content.js";
import { mountDrafts } from "../panels/drafts.js";
import { mountPreview } from "../panels/preview.js";
import { mountPageProps } from "../panels/props/page.js";

const PANELS: Record<string, string> = {
  content: "Nội dung", preview: "Xem trước", props: "Thuộc tính", media: "Media", drafts: "Nháp",
  missing: "Còn thiếu", status: "Trạng thái", log: "Nhật ký", trash: "Thùng rác",
};
// Panels this account may see, id to title.
export const panelTitles = (role: string) => (role === "owner" ? { ...PANELS, accounts: "Tài khoản" } : PANELS);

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

export let content: ReturnType<typeof mountContent> | undefined;
export let pageProps: ReturnType<typeof mountPageProps> | undefined;

// setTitle(id, title) and reveal(id) come from the dock.
export function mountPanels({ role, open, toast, setTitle, reveal }: {
  role: string;
  open: (type: string, id: string) => void;
  toast: (text: string) => void;
  setTitle: (id: string, title: string) => void;
  reveal: (id: string) => void;
}) {
  if (content) return;
  content = mountContent(panelHost("content"), { open, toast });
  mountPreview(panelHost("preview"));
  pageProps = mountPageProps(panelHost("props"), {
    missingRoot: panelHost("missing"),
    onCount: (count: number) => setTitle("missing", `${PANELS.missing}${count ? ` (${count})` : ""}`),
    reveal,
  });
  mountDrafts(panelHost("drafts"), { open });
  if (role === "owner") mountAccounts(panelHost("accounts"), { toast });
}
