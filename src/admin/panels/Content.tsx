import { memo, useEffect, useId, useReducer, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { recordKey } from "../../cms/draft-session.ts";
import { cardsLeft, pooled, type PooledCard } from "../../cms/taxonomy.ts";
import { EditingMark } from "../app/PresenceSlot.tsx";
import { pageOf } from "../app/page-parts.ts";
import { openRecord } from "../app/record.ts";
import { say, toast } from "../app/store.ts";
import { keepTab, recordsShown, setTree, useDock, useTree } from "../dock/controller.ts";
import type { Peek } from "../dock/EdgePeek.tsx";
import { shortTime, time } from "../dom.js";
import { drafts } from "../drafts.js";
import { loadContext, taxonomyVersion } from "../site-context.js";
import { state } from "../state.js";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { dragRow } from "../ui/drag-list.ts";
import { Icon } from "../ui/Icon.tsx";
import { Menu, openAtPointer, type MenuEntry } from "../ui/Menu.tsx";
import { More } from "../ui/More.tsx";
import { useLists } from "./content-lists.ts";
import { CREATE_TITLE, FILTERS, fold, isFixed, nameOf, stagingUrl, type Named } from "./content-records.ts";
import { branchesTo, contentTree, countOf, rowsOf, search, TREE_TYPES, type Row } from "./content-tree.ts";
import { CreateDialog } from "./ContentCreate.tsx";
import { changeTaxonomy, useTaxonomy } from "./taxonomy-change.ts";
import { TaxonomyDialog, type Asked } from "./TaxonomyDialog.tsx";
import { TrashConfirm } from "./TrashConfirm.tsx";

const isOpenRecord = (type: string, id: string) => state.open !== null && pageOf(recordKey(state.open.type, state.open.id)) === recordKey(type, id);
const flip = (keys: readonly string[], key: string) => (keys.includes(key) ? keys.filter((other) => other !== key) : [...keys, key]);
const MOVABLE = ["project", "advertising-card"]; // the others follow the site, or their dates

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
/** What the up and down arrows do on a row: go to its neighbour; no further than the first and the last one. */
export const rowStep = (target: EventTarget | null) => {
  const row = (target as Partial<Element> | null)?.closest?.<HTMLElement>(".tree .row");
  if (!row) return;
  return (step: number) => {
    const all = [...row.closest(".tree")!.querySelectorAll<HTMLElement>(".row")];
    all[Math.min(Math.max(all.indexOf(row) + step, 0), all.length - 1)].focus();
  };
};

// Content panel (cms-editor R2): the records as the tree of the site. The panel mounts once (Panel.tsx), so its search and filter are plain
// state and outlive every change of the layout. memo: the frame draws again on every key typed into a record, this list only for its own.
export const Content = memo(function Content({ open }: { open: (type: string, id: string) => void }) {
  const { lists, load, reorder } = useLists();
  const opened = useTree();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState(FILTERS[0]);
  const [shut, setShut] = useState<string[]>([]); // branches closed during this search, which opens them all
  const [focused, setFocused] = useState<string>(); // the tree is one stop of Tab: this row, else the open record, else the first
  const [creating, setCreating] = useState<{ type: Named; scope?: string } | null>(null);
  const [menu, setMenu] = useState<{ name: string; items: MenuEntry[]; at: { x: number; y: number } } | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const [trashing, setTrashing] = useState<Row | null>(null);
  const tree = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const ids = useId();

  // Another record opened, or a "Chưa lưu" label came or went: rows read both while they draw.
  const [, redraw] = useReducer((turn: number) => turn + 1, 0);
  useEffect(() => {
    const gone = new AbortController();
    for (const type of ["open", "draft"]) state.addEventListener(type, redraw, { signal: gone.signal });
    state.addEventListener("create", () => setCreating({ type: "news" }), { signal: gone.signal }); // "Tạo bài mới" of the empty workspace
    return () => gone.abort();
  }, []);

  const query = fold(text.trim());
  const filtering = query !== "" || filter !== FILTERS[0];
  // What is published, again after every save: the names of the project strip, and how many cards each product still needs.
  const [{ strip, pool }, setPublished] = useState<{ strip: string[]; pool?: PooledCard[] }>({ strip: [] });
  useTaxonomy();
  useEffect(() => {
    const gone = new AbortController();
    const read = () => void loadContext().then(({ projects, shared, pool: cards }: { projects: { id: string; title: { vi: string } }[]; shared: Record<string, { ids: string[] }[]>; pool: Parameters<typeof pooled>[0] }) => {
      if (!gone.signal.aborted) setPublished({ strip: (shared["home-projects"]?.[0].ids ?? []).map((id) => projects.find((project) => project.id === id)?.title.vi ?? id), pool: pooled(cards) });
    }, () => {});
    state.addEventListener("context", read, { signal: gone.signal });
    read();
    return () => gone.abort();
  }, []);
  const nodes = contentTree(lists, strip);
  const rows = filtering
    ? rowsOf(search(nodes, (type, item) => filter.takes(item) && fold(nameOf(type, item)).includes(query)), lists, (key) => !shut.includes(key))
    : rowsOf(nodes, lists, (key) => opened.includes(key));

  // The lists of what is on show; a search looks in all of them. Rows that can change places need their whole list, News loads as it scrolls.
  const wanted = filtering ? TREE_TYPES : [...new Set([...rows.flatMap(({ key, of, item, type }) => [...(of && opened.includes(key) ? [of] : []), ...(item ? [type!] : [])]), "hero-slide", "client-logo"])];
  useEffect(() => {
    for (const type of wanted) {
      const list = lists[type];
      if (!list || (filtering && !list.loading && !list.done && !list.error)) load(type, { whole: filtering || type !== "news" });
    }
  });
  // What no branch says: a list of fixed records that failed, and the state of a search.
  const failed = wanted.filter((type) => lists[type]?.error && (filtering || isFixed(type)));
  const looking = filtering && wanted.some((type) => !lists[type] || lists[type].loading);

  useDock();
  const withTab = recordsShown();
  const rowAt = (key?: string) => (key ? tree.current!.querySelector<HTMLElement>(`[data-key=${JSON.stringify(key)}]`) : null);
  // The row that had the focus is gone (sent to the trash, or a note whose list came): the branch it was in has it next.
  const last = useRef<Row>(null);
  useEffect(() => {
    const row = last.current;
    if (!row || rows.some(({ key }) => key === row.key) || document.activeElement !== document.body) return;
    last.current = null;
    (rowAt(row.parent?.key) ?? rowAt(row.parent?.parent?.key) ?? rowAt(stop) ?? field.current!).focus();
  });

  useEffect(() => {
    shown = {
      rows: rows.flatMap(({ type, item }) => (item ? [{ text: nameOf(type!, item), current: isOpenRecord(type!, item.id), run: () => open(type!, item.id) }] : [])),
      empty: Object.values(lists).some(({ loading }) => loading) ? "Đang tải" : "Không có dòng nào đang hiện",
    };
    state.dispatchEvent(new Event("content"));
  });

  const toggle = (key: string) => (filtering ? setShut(flip(shut, key)) : setTree(flip(opened, key)));
  const retry = () => {
    field.current!.focus(); // the button goes
    failed.forEach((type) => load(type, { whole: true }));
  };
  const press = ({ key, type, item, children, note, of }: Row) => (note ? note === "error" && load(of!, { whole: of !== "news" }) : item ? open(type!, item.id) : children && toggle(key));

  // The place of a row among those it can change places with; nothing where the order cannot change.
  const placeOf = ({ key, type, parent, taxon }: Row) => {
    const list = lists[type ?? ""];
    if (filtering || (!taxon && (!MOVABLE.includes(type!) || !list.done || list.loading))) return;
    const all = parent!.children!;
    return { all, at: all.findIndex((node) => node.key === key) };
  };
  const move = (row: Row, to: number) => {
    const { all, at } = placeOf(row) ?? { all: [], at: -1 };
    if (at < 0 || to < 0 || to >= all.length || at === to) return;
    if (row.taxon) return void moveTaxon(row, to, all.length);
    const order = all.map((node) => node.item!.id);
    order.splice(to, 0, ...order.splice(at, 1));
    flushSync(() => void reorder(row.type!, order, row.parent!.scope));
    arrived(row, to, all.length);
  };
  const arrived = (row: Row, to: number, count: number) => {
    const moved = rowAt(row.key)!;
    moved.focus({ preventScroll: true });
    moved.scrollIntoView({ block: "nearest" });
    say(`${row.name}, vị trí ${to + 1} trên ${count}`);
  };
  // A cluster or a product goes one place at a time, and only when the server has it: the key held down does not run ahead of the answers.
  const moving = useRef(false);
  const moveTaxon = async (row: Row, to: number, count: number) => {
    if (moving.current) return;
    moving.current = true;
    const refusal = await changeTaxonomy({ op: "move", id: row.taxon!, step: to > placeOf(row)!.at ? 1 : -1 }, taxonomyVersion());
    moving.current = false;
    flushSync(redraw);
    if (refusal) return toast(refusal.text!);
    const at = document.activeElement;
    if (at === document.body || at === rowAt(row.key)) arrived(row, to, count); // the user may be elsewhere by now
  };
  const onMenu = (event: MouseEvent, row: Row) => {
    const { type, item, taxon, parent } = row;
    const url = item && stagingUrl(type!, item, state.user?.stagingOrigin);
    const place = placeOf(row);
    const order = [
      ...(place && place.at > 0 ? [{ label: "Đưa lên", run: () => move(row, place.at - 1) }] : []),
      ...(place && place.at < place.all.length - 1 ? [{ label: "Đưa xuống", run: () => move(row, place.at + 1) }] : []),
    ];
    const items = taxon ? [
      { label: "Đổi tên", run: () => setAsked({ op: "rename", id: taxon }) },
      ...order,
      parent!.taxon ? { label: "Chuyển cụm", run: () => setAsked({ op: "transfer", id: taxon }) } : { label: "Thêm sản phẩm", run: () => setAsked({ op: "add", id: taxon }) },
    ] : item ? [
      ...(url ? [{ label: "Mở trên staging", run: () => void window.open(url, "_blank", "noopener") }] : []),
      ...order,
      ...(isFixed(type!) ? [] : [{ label: "Đưa vào thùng rác", run: () => setTrashing(row) }]),
    ] : [];
    if (items.length) openAtPointer(event, (at) => setMenu({ name: row.name, items, at }));
    else event.preventDefault(); // no entry applies, so there is no menu
  };

  async function created(type: Named, id: string, scope?: string) {
    setTree([...new Set([...opened, ...branchesTo(type, scope)])]);
    await load(type, { whole: true, reset: true });
    open(type, id);
    rowAt(recordKey(type, id))?.focus(); // it may stand last in a long list
  }

  // The product is where it is now, with the focus, in a branch that is open.
  function changedTaxon(id: string, cluster?: string) {
    flushSync(() => { if (cluster) setTree([...new Set([...opened, "cards", `cards:${cluster}`])]); redraw(); });
    const row = rowAt(`cards:${id}`);
    if (row) row.focus();
    else toast("Đã lưu."); // a search leaves out what does not match
  }

  const reach = rows.filter(({ note }) => note !== "more");
  const stop = [focused, state.open ? pageOf(recordKey(state.open.type, state.open.id)) : undefined].find((key) => reach.some((row) => row.key === key)) ?? reach[0]?.key;

  return (
    <>
      <div className="content__tools">
        <input ref={field} type="search" className="search" placeholder="Tìm theo tên" aria-label="Tìm theo tên" value={text} onChange={(event) => { setText(event.target.value); setShut([]); }} />
        <div className="segs" role="group" aria-label="Bộ lọc">
          {FILTERS.map((one) => <button key={one.id} type="button" className="seg" aria-pressed={one === filter} onClick={() => { setFilter(one); setShut([]); }}>{one.label}</button>)}
        </div>
      </div>
      <div className="content__groups">
        <ul className="tree" role="tree" aria-label="Nội dung" ref={tree}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) setFocused(undefined); }}>
          {rows.map((row, index) => {
            const { key, name, icon, level, parent, lines, type, item, parts = [], children, create, scope, note, of } = row;
            const base = { role: "treeitem", "aria-level": level, "aria-setsize": parent?.of && lists[parent.of]?.next ? -1 : undefined, style: { "--level": level - 1 } as object };
            if (note === "more") return <More key={`${key}:${lists[of!]!.next}`} {...base} load={() => load(of!)} />; // a new page is a new end of the list: the key makes it look again whether it is in sight
            const isOpen = children && (filtering ? !shut.includes(key) : opened.includes(key));
            const place = placeOf(row);
            const label = `${ids}${key}`;
            const left = pool && scope && children ? cardsLeft(pool, scope) : 0; // too few cards for a page of its own on the site
            return (
              <li key={key} {...base} data-key={key} data-type={type} className={note ? "row row--note" : "row"} tabIndex={key === stop ? 0 : -1}
                aria-labelledby={label} aria-expanded={isOpen} aria-current={item && isOpenRecord(type!, item.id) ? "true" : undefined}
                title={[name, left > 0 && "Chưa có trang trên site", item?.status === "draft" && "Chưa đăng", item?.updatedBy, item?.updatedAt && time(item.updatedAt)].filter(Boolean).join("\n")}
                ref={(node) => {
                  if (!node) return;
                  keys.set(node, {
                    move: place && ((step) => move(row, place.at + step)),
                    turn: (into) => (into ? children && (!isOpen ? toggle(key) : rows[index + 1]?.parent === row && rowStep(node)!(1)) : isOpen ? toggle(key) : rowAt(parent?.key)?.focus()),
                  });
                }}
                onFocus={() => { last.current = row; setFocused(key); }} onClick={() => press(row)} onContextMenu={(event) => onMenu(event, row)}
                onKeyDown={(event) => {
                  if (!["Enter", " "].includes(event.key) || event.target !== event.currentTarget) return;
                  event.preventDefault(); // Space scrolls
                  press(row);
                }}
                onDoubleClick={() => { if (item) void openRecord(type!, item.id).then((done) => { if (done) keepTab(recordKey(type!, item.id)); }); }}>
                {lines.map((goesOn, depth) => <i key={depth} className="row__line" data-goes-on={goesOn || undefined} data-turn={depth === lines.length - 1 || undefined} style={{ "--depth": depth } as object} />)}
                {/* One place for the icon and the arrow of a branch: closed it shows the arrow, open the icon until the row is pointed at. */}
                <span className="row__slot" aria-hidden="true" {...(children && { onClick: (event) => { event.stopPropagation(); toggle(key); }, onDoubleClick: (event) => event.stopPropagation() })}>{icon && <Icon name={icon} />}{children && <Icon name="chevron-down" />}</span>
                <span className="row__body" id={label}>
                  <span className="row__name">{name}</span>
                  {item && withTab.includes(recordKey(type!, item.id)) && <span className="row__mark"><EditingMark at={recordKey(type!, item.id)} /></span>}
                  {/* One thing at the end of the line: what needs the user first, else the day. A draft also has its ring. */}
                  {item?.status === "draft" && <span className="row__draft" role="img" aria-label="Chưa đăng" />}
                  {item ? [item, ...parts.map((part) => part.item)].some(({ variantError }) => variantError) ? <Badge tone="danger">Lỗi media</Badge> : item.pending > 0 ? <Badge>Đang xử lý media</Badge>
                    : [{ type: type!, item }, ...parts].some((one) => drafts.sync(recordKey(one.type, one.item.id))) ? <Badge tone="warn">Chưa lưu</Badge> : item.updatedAt && <span className="row__when">{shortTime(item.updatedAt)}</span>
                    : left ? <span className="count">còn thiếu {left} card</span> : children && lists[of ?? ""]?.done && <span className="count">{countOf(children)}</span>}
                </span>
                {place && !row.taxon && place.all.length > 1 && <span className="drag-handle" aria-hidden="true" onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
                  onPointerDown={(event) => dragRow(event, rowAt(key)!, place.all.map((node) => rowAt(node.key)!), (to) => move(row, to))}><Icon name="grip-vertical" /></span>}
                {create && <Button size="s" kind="ghost" icon="plus" iconOnly label={CREATE_TITLE[create]} tabIndex={key === stop ? 0 : -1} onDoubleClick={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); setCreating({ type: create, scope }); }} />}
              </li>
            );
          })}
        </ul>
        <div role="status">
          {looking ? <p className="group__empty">Đang tải</p> : failed.length ? <p className="group__note">Chưa tải được danh sách. <button type="button" className="link" onClick={retry}>Thử lại</button></p>
            : !rows.length && <p className="group__empty">Không có mục nào khớp.</p>}
        </div>
      </div>
      {menu && <Menu label={menu.name} at={menu.at} onClose={() => setMenu(null)} items={menu.items} />}
      {trashing && <TrashConfirm record={{ ...trashing.item!, type: trashing.type! }} name={nameOf(trashing.type!, trashing.item!)} onClose={() => setTrashing(null)} />}
      {asked && <TaxonomyDialog {...asked} onClose={() => setAsked(null)} onDone={changedTaxon} />}
      {creating && <CreateDialog type={creating.type} product={creating.scope} onClose={() => setCreating(null)} onCreated={(id, scope) => created(creating.type, id, scope)} />}
    </>
  );
});
