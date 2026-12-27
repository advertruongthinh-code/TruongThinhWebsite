import { useEffect, useRef } from "react";
import { canvasCommands } from "../canvas/commands.ts";
import { session } from "../drafts.js";
import { closeTab, focusPanel, hasEmptyTab, maximize, maximized, moveTabAt, pinTab, recordInHand, redoLayout, setDockTheme, setPanelTitle, startDock, stepArea, switchEdge, switchEdges, undoLayout, workspaceTab } from "../dock/controller.ts";
import { Dock } from "../dock/Dock.tsx";
import { peekCard, type Peeks } from "../dock/EdgePeek.tsx";
import { Compare } from "../ops/Compare.tsx";
import { Checks } from "../panels/Checks.tsx";
import { Content, rowMove, rowStep, rowTurn, useContentRows } from "../panels/Content.tsx";
import { Drafts, useDraftRows } from "../panels/Drafts.tsx";
import { Log } from "../panels/Log.tsx";
import { keepPage } from "../media/drop.ts";
import { MediaManager } from "../media/MediaManager.tsx";
import { MediaPicker } from "../panels/MediaPicker.tsx";
import { PageProps } from "../panels/props/PageProps.tsx";
import { Records } from "../panels/Record.tsx";
import { Settings } from "../panels/settings/Settings.tsx";
import { Status } from "../panels/Status.tsx";
import { useTrashRows } from "../panels/trash-list.ts";
import { Trash } from "../panels/Trash.tsx";
import { lastOpen, state } from "../state.js";
import { initTheme } from "../theme.mjs";
import { Confirm } from "../ui/Confirm.tsx";
import { Tooltips } from "../ui/Tooltip.tsx";
import { place, prefs, startAccount } from "./account.ts";
import { ConflictDialog } from "./ConflictDialog.tsx";
import { DraftDialog } from "./DraftDialog.tsx";
import { Gate } from "./Gate.tsx";
import { keymap, listenKeys } from "./keymap.ts";
import { Boundary, Panel } from "./Panel.tsx";
import { mountPanels } from "./panel-hosts.ts";
import { goTo, openRecord, saveRecord, startRecord, turnToRecord } from "./record.ts";
import { followSession, store, useApp } from "./store.ts";
import { Shortcuts, ShortcutsDialog } from "./Shortcuts.tsx";
import { Toast } from "./Toast.tsx";
import { TopBar } from "./TopBar.tsx";
import { Warnings } from "./Warnings.tsx";

const open = (type: string, id: string) => void openRecord(type, id);

const showTrash = () => focusPanel("trash");

// What the strip of the left edge shows of a folded panel (cms-layout R5).
const PEEKS: Peeks = {
  content: useContentRows,
  drafts: () => useDraftRows(open),
  trash: () => useTrashRows(showTrash),
};

const dialogOpen = () => document.querySelector("dialog[open]") !== null;
const KEYS = keymap({
  dialogOpen,
  peek: peekCard,
  maximized,
  maximize: () => maximize(),
  switchEdge,
  switchEdges,
  openSettings: () => focusPanel("settings"),
  save: saveRecord,
  undo: () => session.undo(),
  redo: () => session.redo(),
  undoLayout,
  redoLayout,
  pinTab: () => pinTab(),
  closeTab: () => { const tab = workspaceTab(); if (tab) closeTab(tab); },
  findTab: () => store.set({ finding: true }),
  showKeys: () => {
    const open = document.querySelector<HTMLDialogElement>(".keys-dialog");
    if (open) open.close(); // it gives the focus back
    else if (!dialogOpen()) store.set({ shortcuts: true });
  },
  findRecord: () => {
    focusPanel("content");
    document.querySelector<HTMLElement>(".panel--content .search")!.focus();
  },
  stepArea,
  moveTab: moveTabAt,
  rowMove,
  rowStep,
  rowTurn,
  canvas: canvasCommands,
});

// The page frame (cms-editor R1): who is signed in, then the dock and its panels, then the record opened last.
export function Editor() {
  const { user, gate, conflict, clash, losing, shortcuts } = useApp();
  const root = useRef<HTMLElement>(null);
  const theme = useRef<ReturnType<typeof initTheme>>(null);
  const setTheme = (pref: string) => theme.current?.set(pref);

  useEffect(() => void startAccount(), []);

  useEffect(() => {
    if (!user) return;
    mountPanels({ setTitle: setPanelTitle, reveal: focusPanel });
    const stops = [
      followSession(store, session, state),
      startDock(root.current!, {
        workspace: user.prefs?.workspace ?? null,
        firstUse: user.firstUse,
        onLayout: (workspace) => prefs.set("workspace", workspace),
        onRecord: turnToRecord,
        onWindow: (win) => {
          const { TTPreview, TTDrop } = window as unknown as Record<string, unknown>;
          Object.assign(win, { TTPreview, TTDrop }); // for the pages in its frames
          keepPage(win);
          listenKeys(KEYS.filter(({ group, when }) => group !== "Bố cục" && when !== "always"), win.document); // the others work on the main window
        },
      }),
      listenKeys(KEYS),
    ];
    // Colour scheme (R10): the top bar and Cài đặt set light, dark or system; the dock takes its matching theme.
    theme.current = initTheme({
      // Reading `localStorage` itself throws when site data is blocked, so access stays inside the calls initTheme guards.
      storage: { getItem: (key: string) => localStorage.getItem(key), setItem: (key: string, value: string) => localStorage.setItem(key, value) },
      root: document.documentElement,
      media: matchMedia("(prefers-color-scheme: dark)"),
      onChange: (resolved: string, pref: string) => {
        setDockTheme(resolved);
        store.set({ pref });
        prefs.set("theme", pref);
      },
    });
    if (user.prefs) theme.current.set(user.prefs.theme); // the account's choice wins over the one this browser kept for the first paint
    const { type, id } = lastOpen();
    if (hasEmptyTab() || !recordInHand()) void startRecord(type, id);
    return () => {
      theme.current!.stop();
      stops.forEach((stop) => stop());
    };
  }, [user]);

  return (
    <>
      <TopBar onTheme={setTheme} />
      {user && !gate && <Boundary fallback={null}><Warnings owner={user.role === "owner"} reveal={focusPanel} /></Boundary>}
      <Dock ref={root} hidden={gate !== ""} peeks={PEEKS} />
      <Tooltips />
      <Gate message={gate} />
      <p className="narrow">CMS chỉ dùng trên máy tính. Hãy mở lại bằng PC.</p>
      <Toast />
      {(conflict || clash) && (
        <Boundary fallback={<p className="toast" role="alert">Chưa mở được hộp thoại xung đột. Nháp vẫn ở máy này, tải lại trang.</p>}>
          {clash ? <DraftDialog {...clash} /> : <ConflictDialog current={conflict!.current} />}
        </Boundary>
      )}
      {shortcuts && <ShortcutsDialog table={KEYS} />}
      {losing > 0 && (
        <Confirm text={`Còn ${losing} nháp chưa lên server. Đăng xuất bây giờ sẽ mất phần đó.`} stay="Ở lại" go="Vẫn đăng xuất"
          onGo={() => place.leave(false)} onClose={() => store.set({ losing: 0 })} />
      )}
      {user && <>
        <Records />
        <Panel id="content"><Content open={open} /></Panel>
        <Panel id="props"><PageProps /></Panel>
        <Panel id="drafts"><Drafts open={open} /></Panel>
        <Panel id="checks"><Checks go={(place) => void goTo({ ...state.open!, place, focus: true })} /></Panel>
        <Panel id="settings"><Settings user={user} onTheme={setTheme} keys={<Shortcuts table={KEYS} />} /></Panel>
        <Panel id="media-picker"><MediaPicker /></Panel>
        <Panel id="media-manager"><MediaManager /></Panel>
        <Panel id="compare"><Compare open={open} /></Panel>
        <Panel id="status"><Status open={open} /></Panel>
        <Panel id="log"><Log open={open} openTrash={showTrash} /></Panel>
        <Panel id="trash"><Trash /></Panel>
      </>}
    </>
  );
}
