import { memo, useEffect, useId, useReducer, useRef, useState, useSyncExternalStore, type DragEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { recordKey } from "../../cms/draft-session.ts";
import { EditingMark } from "../app/PresenceSlot.tsx";
import { openRecord } from "../app/record.ts";
import { keepTab, setTree, useTree } from "../dock/controller.ts";
import type { Peek } from "../dock/EdgePeek.tsx";
import { shortTime, time } from "../dom.js";
import { drafts } from "../drafts.js";
import { state } from "../state.js";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, openAtPointer, type MenuEntry } from "../ui/Menu.tsx";
import { More } from "../ui/More.tsx";
import { useLists } from "./content-lists.ts";
import { CREATE_TITLE, FILTERS, fold, isFixed, nameOf, stagingUrl, type Creatable, type Item } from "./content-records.ts";
import { branchesTo, contentTree, countOf, rowsOf, search, TREE_TYPES, type Row } from "./content-tree.ts";
import { CreateDialog, CreateSlide } from "./ContentCreate.tsx";
import { CreateLogo } from "./LogoCreate.tsx";
import { TrashConfirm } from "./TrashConfirm.tsx";

const isOpenRecord = (type: string, id: string) => state.open?.type === type && state.open.id === id;
const flip = (keys: readonly string[], key: string) => (keys.includes(key) ? keys.filter((other) => other !== key) : [...keys, key]);
const MOVABLE = ["project", "advertising-card", "client-logo"]; // the others follow the site, or their dates

// The rows on show in the panel, in its order, for the card of its strip icon (cms-layout R5).
let shown: Peek = { rows: [], empty: "Đang tải" };
const onShown = (listener: () => void) => {
  state.addEventListener("content", listener);
  return () => state.removeEventListener("content", listener);
};
export const useContentRows = () => useSyncExternalStore(onShown, () => shown);

// What the keys do on a row (app/keymap.ts).
type Keys = { move?: (step: number) => void; turn: (into: boolean) => void };
const keys = new WeakMap<EventTarget, Keys>();
/** What Alt + arrow does on a row; undefined where the order cannot change. */
export const rowMove = (target: EventTarget | null) => (target ? keys.get(target)?.move : undefined);
/** What the right and left arrows do on a row: into its branch, or out of it. */
export const rowTurn = (target: EventTarget | null) => (target ? keys.get(target)?.turn : undefined);
/** What the up and down arrows do on a row: go to its neighbour. */
export const rowStep = (target: EventTarget | null) => {
  const row = (target as Partial<Element> | null)?.closest?.<HTMLElement>(".tree .row");
  if (!row) return;
  return (step: number) => {
    const all = [...row.closest(".tree")!.querySelectorAll<HTMLElement>(".row")];
    all[all.indexOf(row) + step]?.focus();
  };
};

// Content panel (cms-editor R2): the records as the tree of the site. The panel mounts once (Panel.tsx), so its search and filter are plain
// state and outlive every change of the layout. memo: the frame draws again on every key typed into a record, this list only for its own.
export const Content = memo(function Content({ open }: { open: (type: string, id: string) => void }) {
  const { lists, load, reorder, renew } = useLists();
  const opened = useTree();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState(FILTERS[0]);
  const [shut, setShut] = useState<string[]>([]); // branches closed during this search, which opens them all
  const [focused, setFocused] = useState<string>(); // the tree is one stop of Tab: this row, else the open record, else the first
  const [drag, setDrag] = useState<{ row: Row; to: number | null } | null>(null); // to: the gap it would drop into, counted from 0
  const [creating, setCreating] = useState<{ type: Creatable; scope?: string } | null>(null);
  const [menu, setMenu] = useState<{ name: string; items: MenuEntry[]; at: { x: number; y: number } } | null>(null);
  const [trashing, setTrashing] = useState<Row | null>(null);
  const tree = useRef<HTMLUListElement>(null);
  const ids = useId();

  // Another record opened, or a "Chưa lưu" label came or went: rows read both while they draw.
  const [, redraw] = useReducer((turn: number) => turn + 1, 0);
  useEffect(() => {
    const gone = new AbortController();
    for (const type of ["open", "draft"]) state.addEventListener(type, redraw, { signal: gone.signal });
    state.addEventListener("open", () => state.open && renew(state.open.type, state.open as unknown as Item), { signal: gone.signal });
    state.addEventListener("create", () => setCreating({ type: "news" }), { signal: gone.signal }); // "Tạo bài mới" of the empty workspace
    state.addEventListener("trashed", (event) => load((event as CustomEvent<string>).detail, { whole: true, reset: true }), { signal: gone.signal });
    return () => gone.abort();
  }, []);

  const query = fold(text.trim());
  const filtering = query !== "" || filter !== FILTERS[0];
  const nodes = contentTree(lists);
  const rows = filtering
    ? rowsOf(search(nodes, (type, item) => filter.takes(item) && fold(nameOf(type, item)).includes(query)), lists, (key) => !shut.includes(key))
    : rowsOf(nodes, lists, (key) => opened.includes(key));

  // The lists of what is on show; a search looks in all of them. Rows that can change places need their whole list, News loads as it scrolls.
  const wanted = filtering ? TREE_TYPES : [...new Set(rows.flatMap(({ key, of, item, type }) => [...(of && opened.includes(key) ? [of] : []), ...(item ? [type!] : [])]))];
  useEffect(() => {
    for (const type of wanted) {
      const list = lists[type];
      if (!list || (filtering && !list.loading && !list.done && !list.error)) load(type, { whole: filtering || type !== "news" });
    }
  });
  // What no branch says: a list of fixed records that failed, and the state of a search.
  const failed = wanted.filter((type) => lists[type]?.error && (filtering || isFixed(type)));
  const looking = filtering && wanted.some((type) => !lists[type] || lists[type].loading);

  const rowAt = (key?: string) => (key ? tree.current!.querySelector<HTMLElement>(`[data-key=${JSON.stringify(key)}]`) : null);
  // The row that had the focus went to the trash: the branch it was in has it next.
  const leaving = useRef<Row>(null);
  useEffect(() => {
    const row = leaving.current;
    if (!row || lists[row.type!].items.some(({ id }) => id === row.item!.id)) return;
    leaving.current = null;
    if (document.activeElement === document.body) (rowAt(row.parent?.key) ?? rowAt(row.parent?.parent?.key))?.focus();
  }, [lists]);

  useEffect(() => {
    shown = {
      rows: rows.flatMap(({ type, item }) => (item ? [{ text: nameOf(type!, item), current: isOpenRecord(type!, item.id), run: () => open(type!, item.id) }] : [])),
      empty: Object.values(lists).some(({ loading }) => loading) ? "Đang tải" : "Không có dòng nào đang hiện",
    };
    state.dispatchEvent(new Event("content"));
  });

  const toggle = (key: string) => (filtering ? setShut(flip(shut, key)) : setTree(flip(opened, key)));
  const retry = () => failed.forEach((type) => load(type, { whole: true }));
  const press = ({ key, type, item, children, note, of }: Row) => (note ? load(of!, { whole: of !== "news" }) : item ? open(type!, item.id) : children && toggle(key));

  // The place of a row among those it can change places with; nothing where the order cannot change.
  const placeOf = ({ key, type, parent }: Row) => {
    const list = lists[type ?? ""];
    if (filtering || !MOVABLE.includes(type!) || !list.done || list.loading) return;
    const all = parent!.children!;
    return { all, at: all.findIndex((node) => node.key === key) };
  };
  const move = (row: Row, to: number) => {
    const { all, at } = placeOf(row) ?? { all: [], at: -1 };
    if (at < 0 || to < 0 || to >= all.length || at === to) return;
    const order = all.map((node) => node.item!.id);
    order.splice(to, 0, ...order.splice(at, 1));
    flushSync(() => void reorder(row.type!, order, row.parent!.scope));
    const moved = rowAt(row.key)!;
    moved.focus({ preventScroll: true });
    moved.scrollIntoView({ block: "nearest" });
  };
  const over = (event: DragEvent, row: Row) => {
    if (!drag || row.parent?.key !== drag.row.parent!.key) return drag?.to != null && setDrag({ ...drag, to: null });
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const gap = placeOf(row)!.at + (event.clientY > box.top + box.height / 2 ? 1 : 0);
    const from = placeOf(drag.row)!.at;
    const to = gap === from || gap === from + 1 ? null : gap; // its own place
    if (to !== drag.to) setDrag({ ...drag, to });
  };
  const drop = (event: DragEvent) => {
    if (!drag) return;
    event.preventDefault();
    setDrag(null);
    if (drag.to !== null) move(drag.row, drag.to > placeOf(drag.row)!.at ? drag.to - 1 : drag.to);
  };

  const onMenu = (event: MouseEvent, row: Row) => {
    const { type, item } = row;
    const url = item && stagingUrl(type!, item, state.user?.stagingOrigin);
    const place = placeOf(row);
    const items = item ? [
      ...(url ? [{ label: "Mở trên staging", run: () => void window.open(url, "_blank", "noopener") }] : []),
      ...(place && place.at > 0 ? [{ label: "Đưa lên", run: () => move(row, place.at - 1) }] : []),
      ...(place && place.at < place.all.length - 1 ? [{ label: "Đưa xuống", run: () => move(row, place.at + 1) }] : []),
      ...(isFixed(type!) ? [] : [{ label: "Đưa vào thùng rác", run: () => setTrashing(row) }]),
    ] : [];
    if (items.length) openAtPointer(event, (at) => setMenu({ name: nameOf(type!, item!), items, at }));
    else event.preventDefault(); // no entry applies, so there is no menu
  };

  async function created(type: Creatable, id: string, scope?: string) {
    setTree([...new Set([...opened, ...branchesTo(type, scope)])]);
    await load(type, { whole: true, reset: true });
    open(type, id);
  }

  const reach = rows.filter(({ note }) => !note || note === "error");
  const stop = [focused, state.open ? recordKey(state.open.type, state.open.id) : undefined].find((key) => reach.some((row) => row.key === key)) ?? reach[0]?.key;

  return (
    <>
      <div className="content__tools">
        <input type="search" className="search" placeholder="Tìm theo tên" aria-label="Tìm theo tên" value={text} onChange={(event) => { setText(event.target.value); setShut([]); }} />
        <div className="segs" role="group" aria-label="Bộ lọc">
          {FILTERS.map((one) => <button key={one.id} type="button" className="seg" aria-pressed={one === filter} onClick={() => { setFilter(one); setShut([]); }}>{one.label}</button>)}
        </div>
      </div>
      <div className="content__groups">
        <ul className="tree" role="tree" aria-label="Nội dung" ref={tree} onDrop={drop}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) setFocused(undefined); }}
          onDragLeave={(event) => { if (drag?.to != null && !event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) setDrag({ ...drag, to: null }); }}>
          {rows.map((row) => {
            const { key, name, icon, level, parent, type, item, children, create, scope, note, of } = row;
            const base = { role: "treeitem", "aria-level": level, style: { "--level": level - 1 } as object };
            if (note === "more") return <More key={`${key}:${lists[of!]!.next}`} {...base} load={() => load(of!)} />; // a new page is a new end of the list: the key makes it look again whether it is in sight
            if (note && note !== "error") return <li key={key} className="rows__more" {...base} aria-disabled>{name}</li>;
            const isOpen = children && (filtering ? !shut.includes(key) : opened.includes(key));
            const place = placeOf(row);
            const mark = !drag || drag.to === null || !place || parent!.key !== drag.row.parent!.key ? "" : drag.to === place.at ? " is-drop-before" : drag.to === place.all.length && place.at === drag.to - 1 ? " is-drop-after" : "";
            const label = `${ids}${key}`;
            return (
              <li key={key} {...base} data-key={key} data-type={type} className={`row${drag?.row.key === key ? " is-dragging" : ""}${mark}`} tabIndex={key === stop ? 0 : -1} draggable={Boolean(place)}
                aria-labelledby={label} aria-expanded={isOpen} aria-current={item && isOpenRecord(type!, item.id) ? "true" : undefined}
                title={[name, item?.status === "draft" && "Nháp", item?.updatedBy, item?.updatedAt && time(item.updatedAt)].filter(Boolean).join("\n")}
                ref={(node) => {
                  if (!node) return;
                  keys.set(node, {
                    move: place && ((step) => move(row, place.at + step)),
                    turn: (into) => (into ? children && (isOpen ? rowStep(node)!(1) : toggle(key)) : isOpen ? toggle(key) : rowAt(parent?.key)?.focus()),
                  });
                }}
                onFocus={() => setFocused(key)} onClick={() => press(row)} onContextMenu={(event) => onMenu(event, row)}
                onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) press(row); }}
                onDoubleClick={() => { if (item) void openRecord(type!, item.id).then((done) => { if (done) keepTab(recordKey(type!, item.id)); }); }}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", key);
                  setDrag({ row, to: null });
                }}
                onDragOver={(event) => over(event, row)} onDragEnd={() => setDrag(null)}>
                <span className="row__arrow" aria-hidden="true" {...(children && { onClick: (event) => { event.stopPropagation(); toggle(key); }, onDoubleClick: (event) => event.stopPropagation() })}>{children && <Icon name="chevron-right" />}</span>
                <span className="row__body" id={label}>
                  {place && <span className="row__handle" aria-hidden="true" />}
                  {icon && <Icon name={icon} />}
                  <span className="row__name">{name}</span>
                  {item && isOpenRecord(type!, item.id) && <span className="row__mark"><EditingMark at={recordKey(type!, item.id)} /></span>}
                  {/* One thing at the end of the line: what needs the user first, else the day. A draft also has its ring. */}
                  {item?.status === "draft" && <span className="row__draft" role="img" aria-label="Nháp" />}
                  {item ? item.variantError ? <Badge tone="danger">Lỗi media</Badge> : item.pending > 0 ? <Badge>Đang xử lý media</Badge>
                    : drafts.sync(recordKey(type!, item.id)) ? <Badge tone="warn">Chưa lưu</Badge> : item.updatedAt && <span className="row__when">{shortTime(item.updatedAt)}</span>
                    : of && lists[of]?.done && <span className="count">{countOf(children!)}</span>}
                </span>
                {create && <Button size="s" kind="ghost" icon="plus" iconOnly label={CREATE_TITLE[create]} tabIndex={key === stop ? 0 : -1} onDoubleClick={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); setCreating({ type: create, scope }); }} />}
              </li>
            );
          })}
        </ul>
        {looking ? <p className="group__empty">Đang tải</p> : failed.length ? <p className="group__note">Chưa tải được danh sách. <button type="button" className="link" onClick={retry}>Thử lại</button></p>
          : !rows.length && <p className="group__empty">Không có mục nào khớp.</p>}
      </div>
      {menu && <Menu label={menu.name} at={menu.at} onClose={() => setMenu(null)} items={menu.items} />}
      {trashing && <TrashConfirm record={{ ...trashing.item!, type: trashing.type! }} name={nameOf(trashing.type!, trashing.item!)} onClose={() => { leaving.current = trashing; setTrashing(null); }} />}
      {creating?.type === "hero-slide" ? <CreateSlide page={creating.scope} onClose={() => setCreating(null)} onCreated={(id, page) => created("hero-slide", id, page)} />
        : creating?.type === "client-logo" ? <CreateLogo onClose={() => setCreating(null)} onCreated={(id) => created("client-logo", id)} />
          : creating && <CreateDialog type={creating.type} product={creating.scope} onClose={() => setCreating(null)} onCreated={(id, scope) => created(creating.type, id, scope)} />}
    </>
  );
});
