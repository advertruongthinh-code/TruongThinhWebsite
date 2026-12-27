import { memo, useEffect, useReducer, useRef, useState, useSyncExternalStore, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../site/advertising-products/taxonomy.mjs";
import { recordKey } from "../../cms/draft-session.ts";
import { EditingMark } from "../app/PresenceSlot.tsx";
import { openRecord } from "../app/record.ts";
import { keepTab } from "../dock/controller.ts";
import type { Peek } from "../dock/EdgePeek.tsx";
import { shortTime, time } from "../dom.js";
import { drafts } from "../drafts.js";
import { state } from "../state.js";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, openAtPointer, type MenuEntry } from "../ui/Menu.tsx";
import { More } from "../ui/More.tsx";
import { Help } from "../ui/Tooltip.tsx";
import { NOTHING, useLists } from "./content-lists.ts";
import { CREATE_TITLE, FILTERS, fold, GROUPS, inOrder, isFixed, nameOf, stagingUrl, type Creatable, type Group, type Item } from "./content-records.ts";
import { CreateDialog, CreateSlide } from "./ContentCreate.tsx";
import { CreateLogo } from "./LogoCreate.tsx";
import { TrashConfirm } from "./TrashConfirm.tsx";

type Open = (type: string, id: string) => void;
const isOpenRecord = (type: string, id: string) => state.open?.type === type && state.open.id === id;
const flip = (set: Set<string>, key: string) => new Set(set.has(key) ? [...set].filter((other) => other !== key) : [...set, key]);

// The rows on show in the panel, in its order, for the card of its strip icon (cms-layout R5).
let shown: Peek = { rows: [], empty: "Đang tải" };
const onShown = (listener: () => void) => {
  state.addEventListener("content", listener);
  return () => state.removeEventListener("content", listener);
};
export const useContentRows = () => useSyncExternalStore(onShown, () => shown);

// Content panel (cms-editor R2): records by group. The panel mounts once (Panel.tsx), so its search, filter and open groups are plain
// state and outlive every change of the layout. memo: the frame draws again on every key typed into a record, this list only for its own.
export const Content = memo(function Content({ open }: { open: Open }) {
  const { lists, load, reorder, renew } = useLists();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState(FILTERS[0]);
  const [expanded, setExpanded] = useState(() => new Set(GROUPS.filter((group) => !group.closed).map((group) => group.key)));
  const [products, setProducts] = useState(() => new Set<string>());
  const [creating, setCreating] = useState<Creatable | null>(null);
  const [menu, setMenu] = useState<{ name: string; items: MenuEntry[]; at: { x: number; y: number } } | null>(null);
  const [trashing, setTrashing] = useState<{ type: string; item: Item } | null>(null);

  // Another record opened, or a "Chưa lưu" label came or went: rows read both while they draw.
  const [, redraw] = useReducer((turn: number) => turn + 1, 0);
  useEffect(() => {
    const gone = new AbortController();
    for (const type of ["open", "draft"]) state.addEventListener(type, redraw, { signal: gone.signal });
    state.addEventListener("open", () => state.open && renew(state.open.type, state.open as unknown as Item), { signal: gone.signal });
    state.addEventListener("create", () => setCreating("news"), { signal: gone.signal }); // "Tạo bài mới" of the empty workspace
    state.addEventListener("trashed", (event) => load((event as CustomEvent<string>).detail, { whole: true, reset: true }), { signal: gone.signal });
    return () => gone.abort();
  }, []);

  // The row that had the focus went to the trash: the heading of its group has it next.
  const leaving = useRef<typeof trashing>(null);
  useEffect(() => {
    const row = leaving.current;
    if (!row || lists[row.type].items.some(({ id }) => id === row.item.id)) return;
    leaving.current = null;
    if (document.activeElement === document.body) groups.current!.querySelector<HTMLElement>(`[data-group="${GROUPS.find(({ types }) => types.includes(row.type))!.key}"] .group__toggle`)!.focus();
  }, [lists]);
  const groups = useRef<HTMLDivElement>(null);

  const loadGroup = ({ types, whole }: Group) => types.forEach((type) => load(type, { whole }));
  useEffect(() => GROUPS.filter((group) => expanded.has(group.key)).forEach(loadGroup), []);

  const query = fold(text.trim());
  const filtering = query !== "" || filter !== FILTERS[0];
  const live = (type: string) => inOrder(type, (lists[type] ?? NOTHING).items.filter((item) => item.status !== "trashed"));
  const matching = (type: string, items: Item[]) => items.filter((item) => filter.takes(item) && fold(nameOf(type, item)).includes(query));
  const share = (shown: number, total: number) => (filtering && total ? `${shown}/${total}` : String(total));

  const drawn: Peek["rows"] = [];
  useEffect(() => {
    shown = { rows: drawn, empty: Object.values(lists).some(({ loading }) => loading) ? "Đang tải" : "Không có dòng nào đang hiện" };
    state.dispatchEvent(new Event("content"));
  });
  const rows = (type: string, items: Item[], { order, more }: { order?: (ids: string[]) => void; more?: ReactNode } = {}) => {
    const matched = matching(type, items);
    drawn.push(...matched.map((item) => ({ text: nameOf(type, item), current: isOpenRecord(type, item.id), run: () => open(type, item.id) })));
    return (
      <Rows type={type} items={matched} order={filtering ? undefined : order} open={open} more={more}
        onMenu={(event, item) => {
          const url = stagingUrl(type, item, state.user?.stagingOrigin);
          const items = [
            ...(url ? [{ label: "Mở trên staging", run: () => void window.open(url, "_blank", "noopener") }] : []),
            ...(isFixed(type) ? [] : [{ label: "Đưa vào thùng rác", run: () => setTrashing({ type, item }) }]),
          ];
          if (items.length) openAtPointer(event, (at) => setMenu({ name: nameOf(type, item), items, at }));
          else event.preventDefault(); // no entry applies, so there is no menu
        }} />
    );
  };
  const problem = (type: string, whole?: true) => {
    const { error, done, items } = lists[type] ?? NOTHING;
    if (error) return <p className="group__note">Chưa tải được danh sách. <button type="button" className="link" onClick={() => load(type, { whole })}>Thử lại</button></p>;
    return !done && !items.length && <p className="group__note">Đang tải</p>;
  };
  const empty = (total: number) => <p className="group__empty">{total ? "Không có mục nào khớp." : "Chưa có mục nào"}</p>;

  function plain({ types, whole }: Group) {
    const all = types.map((type) => ({ type, items: live(type), list: lists[type] ?? NOTHING }));
    const total = all.reduce((sum, { items }) => sum + items.length, 0);
    const shown = all.reduce((sum, { type, items }) => sum + matching(type, items).length, 0);
    return {
      count: total ? share(shown, total) : "",
      body: () => <>
        {all.map(({ type, items, list }) => (
          <div key={type}>
            {rows(type, items, {
              order: whole && list.done && !list.loading ? (ids) => reorder(type, ids) : undefined,
              // A new page is a new end of the list: the key makes it look again whether it is in sight.
              more: list.next && !whole && !list.error && <More key={list.next} load={() => load(type)} />,
            })}
            {problem(type, whole)}
          </div>
        ))}
        {!shown && all.every(({ list }) => list.done) && empty(total)}
      </>,
    };
  }

  // Cards by cluster then product: every page loads first, then each product shows its own cards.
  function cards({ types: [type], whole }: Group) {
    const { done, loading } = lists[type] ?? NOTHING;
    const all = live(type);
    const byProduct = Map.groupBy(all, (card) => card.product);
    return {
      count: done ? String(all.length) : "",
      body: () => {
        if (!done) return problem(type, whole) || <p className="group__note">Đang tải</p>;
        const clusters = ADVERTISING_CLUSTERS.map((cluster) => ({ ...cluster, products: ADVERTISING_PRODUCTS.filter((product) => product.cluster === cluster.id).map((product) => {
          const items = byProduct.get(product.id) ?? [];
          return { ...product, items, shown: matching(type, items).length };
        }).filter(({ shown }) => shown || !filtering) })).filter((cluster) => cluster.products.length);
        if (!clusters.length) return empty(all.length);
        return clusters.map((cluster) => (
          <div className="sub" key={cluster.id}>
            <p className="sub__cluster">{cluster.labelVi}</p>
            {cluster.products.map(({ id, labelVi, items, shown }) => {
              const isOpen = products.has(id) || (query !== "" && shown > 0);
              return (
                <div className="sub sub--product" key={id}>
                  <button type="button" className="sub__toggle" aria-expanded={isOpen} onClick={() => setProducts(flip(products, id))}>
                    <Icon name="chevron-right" /><span className="sub__title" title={labelVi}>{labelVi}</span><span className="count">{share(shown, items.length)}</span>
                  </button>
                  {isOpen && (items.length ? rows(type, items, { order: loading ? undefined : (ids) => reorder(type, ids, id) }) : empty(0))}
                </div>
              );
            })}
          </div>
        ));
      },
    };
  }

  async function created(type: Creatable, id: string, product?: string) {
    setExpanded((now) => new Set(now).add(GROUPS.find((group) => group.create === type)!.key));
    if (product) setProducts((now) => new Set(now).add(product));
    await load(type, { whole: true, reset: true });
    open(type, id);
  }

  return (
    <>
      <div className="content__tools">
        <input type="search" className="search" placeholder="Tìm theo tên" aria-label="Tìm theo tên" value={text} onChange={(event) => setText(event.target.value)} />
        <div className="segs" role="group" aria-label="Bộ lọc">
          {FILTERS.map((one) => <button key={one.id} type="button" className="seg" aria-pressed={one === filter} onClick={() => setFilter(one)}>{one.label}</button>)}
        </div>
      </div>
      <div className="content__groups" ref={groups}>
        {GROUPS.map((group) => {
          const { key, title, create, whole } = group;
          const { count, body } = key === "cards" ? cards(group) : plain(group);
          const isOpen = expanded.has(key);
          return (
            <section className="group" key={key} data-group={key}>
              <div className="group__head">
                <button type="button" className="group__toggle" aria-expanded={isOpen} onClick={() => { setExpanded(flip(expanded, key)); if (!isOpen) loadGroup(group); }}>
                  <Icon name="chevron-right" /><span className="group__title">{title}</span><span className="count">{count}</span>
                </button>
                {whole && isOpen && <Help about={`xếp thứ tự ${title}`}>{filtering ? "Bỏ lọc và ô tìm để kéo thả xếp thứ tự." : "Kéo một dòng để xếp thứ tự, hoặc chọn dòng rồi bấm Alt + mũi tên lên, xuống."}</Help>}
                {create && <Button size="s" icon="plus" label="Tạo" data-tip={CREATE_TITLE[create]} aria-description={CREATE_TITLE[create]} onClick={() => setCreating(create)} />}
              </div>
              {isOpen && <div className="group__body">{body()}</div>}
            </section>
          );
        })}
      </div>
      {menu && <Menu label={menu.name} at={menu.at} onClose={() => setMenu(null)} items={menu.items} />}
      {trashing && <TrashConfirm record={{ ...trashing.item, type: trashing.type }} name={nameOf(trashing.type, trashing.item)} onClose={() => { leaving.current = trashing; setTrashing(null); }} />}
      {creating === "hero-slide" && <CreateSlide onClose={() => setCreating(null)} onCreated={(id) => created(creating, id)} />}
      {creating === "client-logo" && <CreateLogo onClose={() => setCreating(null)} onCreated={(id) => created(creating, id)} />}
      {creating && creating !== "hero-slide" && creating !== "client-logo" && <CreateDialog type={creating} onClose={() => setCreating(null)} onCreated={(id, product) => created(creating, id, product)} />}
    </>
  );
});

const moves = new WeakMap<EventTarget, (step: number) => void>();
/** What Alt + arrow (app/keymap.ts) does on a row; undefined where the order cannot change. */
export const rowMove = (target: EventTarget | null) => (target ? moves.get(target) : undefined);

/** What an arrow does on a row: goes to its neighbour, also of the next group that is open (cms-keymap R1). */
export const rowStep = (target: EventTarget | null) => {
  const row = (target as Partial<Element> | null)?.closest?.<HTMLElement>(".rows .row");
  if (!row) return;
  return (step: number) => {
    const all = [...row.closest(".content__groups")!.querySelectorAll<HTMLElement>(".rows .row")];
    all[all.indexOf(row) + step]?.focus();
  };
};

// `order` takes the ids in their new order; without it the rows do not move. It is there only while `items` is the whole list.
function Rows({ type, items, order, open, onMenu, more }: { type: string; items: Item[]; order?: (ids: string[]) => void; open: Open; onMenu: (event: MouseEvent, item: Item) => void; more?: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [focused, setFocused] = useState<string>(); // one stop of Tab for the whole list: this row, else the open one, else the first
  const stop = [focused, state.open?.type === type ? state.open.id : undefined].find((id) => items.some((item) => item.id === id)) ?? items[0]?.id;
  const [drag, setDrag] = useState<{ id: string; to: number | null } | null>(null); // to: the gap it would drop into, counted from 0

  const move = (from: number, to: number) => {
    if (!order || from < 0 || to < 0 || to >= items.length || from === to) return;
    const ids = items.map((item) => item.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    flushSync(() => order(ids));
    const row = list.current!.children[to].querySelector<HTMLElement>(".row")!;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  };
  const over = (event: DragEvent, index: number) => {
    if (!drag) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const gap = index + (event.clientY > box.top + box.height / 2 ? 1 : 0);
    const from = items.findIndex((item) => item.id === drag.id);
    const to = gap === from || gap === from + 1 ? null : gap; // its own place
    if (to !== drag.to) setDrag({ ...drag, to });
  };
  const drop = (event: DragEvent) => {
    if (!drag) return;
    event.preventDefault();
    setDrag(null);
    const from = items.findIndex((item) => item.id === drag.id);
    if (drag.to !== null) move(from, drag.to > from ? drag.to - 1 : drag.to);
  };

  return (
    <ul className="rows" ref={list} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(undefined); }} onDrop={drop} onDragLeave={(event) => { if (drag?.to != null && !event.currentTarget.contains(event.relatedTarget as Node | null)) setDrag({ ...drag, to: null }); }}>
      {items.map((item, index) => {
        const name = nameOf(type, item);
        const { updatedBy, updatedAt } = item;
        const mark = !drag || drag.to === null ? "" : drag.to === index ? " is-drop-before" : drag.to === items.length && index === items.length - 1 ? " is-drop-after" : "";
        return (
          <li key={item.id} onDragOver={(event) => over(event, index)}>
            <button type="button" tabIndex={item.id === stop ? 0 : -1} onFocus={() => setFocused(item.id)} title={[name, item.status === "draft" && "Nháp", updatedBy, time(updatedAt)].filter(Boolean).join("\n")} className={`row${drag?.id === item.id ? " is-dragging" : ""}${mark}`} draggable={Boolean(order)}
              aria-current={isOpenRecord(type, item.id) ? "true" : undefined}
              ref={(node) => {
                if (!node || !order) return;
                moves.set(node, (step) => move(index, index + step));
                return () => { moves.delete(node); };
              }}
              onClick={() => open(type, item.id)} onDoubleClick={() => void openRecord(type, item.id).then((opened) => { if (opened) keepTab(recordKey(type, item.id)); })} onContextMenu={(event) => onMenu(event, item)}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", item.id);
                setDrag({ id: item.id, to: null });
              }}
              onDragEnd={() => setDrag(null)}>
              {order && <span className="row__handle" aria-hidden="true" />}
              <span className="row__name">{name}</span>
              {isOpenRecord(type, item.id) && <span className="row__mark"><EditingMark at={recordKey(type, item.id)} /></span>}
              {/* One thing at the end of the line: what needs the user first, else the day. A draft also has its ring. */}
              {item.status === "draft" && <span className="row__draft" role="img" aria-label="Nháp" />}
              {item.variantError ? <Badge tone="danger">Lỗi media</Badge> : item.pending > 0 ? <Badge>Đang xử lý media</Badge>
                : drafts.sync(recordKey(type, item.id)) ? <Badge tone="warn">Chưa lưu</Badge> : <span className="row__when">{shortTime(updatedAt)}</span>}
            </button>
          </li>
        );
      })}
      {more}
    </ul>
  );
}
