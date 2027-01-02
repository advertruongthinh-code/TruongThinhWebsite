import { useEffect, useReducer, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { addCardMedia, frameOf, setCardMedia } from "../../cms/card-model.ts";
import type { CardData, CardMedia, Media, ProjectData, SlotValue, StripData } from "../../cms/contract.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { fitMessage } from "../../cms/errors-vi.ts";
import type { MediaRef } from "../../cms/media-ref.ts";
import type { PageMedia } from "../../cms/page-model.ts";
import { sectionName, sectionOf } from "../../cms/place-names.ts";
import { CARD_RATIOS, RATIOS, type Ratio } from "../../cms/ratios.ts";
import { slotName } from "../../cms/site-model.ts";
import { SLOTS } from "../../cms/slots.generated.ts";
import { everyRecord, sessionOf, useRecord } from "../app/open-records.ts";
import { HAS_PARTS, HOME, idOf } from "../app/page-parts.ts";
import { openRecord } from "../app/record.ts";
import { say, useApp } from "../app/store.ts";
import { takesPhoto } from "../media/drop.ts";
import { loadContext, refreshContext } from "../site-context.js";
import { select, state } from "../state.js";
import { Button } from "../ui/Button.tsx";
import { Fold } from "../ui/Fold.tsx";
import { Loading } from "../ui/Loading.tsx";
import { useLists } from "./content-lists.ts";
import { CREATE_TITLE, heroName, type Item } from "./content-records.ts";
import { CreateSlide } from "./ContentCreate.tsx";
import { CreateLogo } from "./LogoCreate.tsx";
import { nameOfImage, onPage, pick, Picker, thumbOf } from "./props/media-parts.tsx";
import { placeOfRow, rowOf, session, useView, type Page, type View } from "./props/page.ts";

interface Tile { key: string; name: string; image: MediaRef; on: boolean; press: () => void }
type Move = (from: number, to: number) => void;

// The photos and the videos of the page in hand, by where they are on it (cms-editor R4). One that is pressed is selected: the viewport goes there and
// Thuộc tính shows it.
export function Asset() {
  const { page } = useApp();
  const { name } = useRecord(page);
  const [, redraw] = useReducer((turn: number) => turn + 1, 0);
  useEffect(() => { // also of the records that the page holds
    const gone = new AbortController();
    for (const type of ["open", "change"]) everyRecord.addEventListener(type, redraw, { signal: gone.signal });
    return () => gone.abort();
  }, []);
  const view = useView();
  const own = sessionOf(page)?.state;
  const type = own?.record?.type;
  return (
    <>
      <div className="asset__head"><h3>Asset</h3><span className="props__page">{name}</span></div>
      {type === "page-copy" ? <Standard key={page} page={page} view={view} />
        : view.record?.id !== own?.record?.id || !view.data ? null // the view of this page comes a moment after it
          : type === "news" || type === "project" ? <PageAssets page={view as Page} />
            : type === "advertising-card" ? <CardAssets view={view} /> : type && <p className="props__none">Trang này không có ảnh.</p>}
    </>
  );
}

// ---------- A grid of photos ----------

/** `move`: the tiles can change places, by dragging, with Alt + arrow, and with the buttons under the grid. `remove`: what "Gỡ" does with one. */
function Grid({ tiles, move, remove, logo = false }: { tiles: Tile[]; move?: Move; remove?: (index: number) => void; logo?: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const [lifted, setLifted] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const chosen = tiles.findIndex(({ on }) => on);
  const tileAt = (index: number) => list.current?.children[index]?.querySelector("button");
  useEffect(() => { // chosen on the page: its tile comes in sight
    const tile = tileAt(chosen);
    if (!tile) return;
    tile.closest("details")!.open = true;
    tile.scrollIntoView({ block: "nearest" });
  }, [tiles[chosen]?.key]);
  const go = (from: number, to: number) => {
    if (!move || to < 0 || to >= tiles.length || from === to) return;
    flushSync(() => move(from, to));
    say(`${tiles[from].name}, vị trí ${to + 1} trên ${tiles.length}`);
  };
  const onKeyDown = (index: number) => (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!move || !step || !event.altKey || event.ctrlKey) return;
    event.preventDefault(); // Alt + left goes back in the browser
    event.stopPropagation();
    go(index, index + step);
    tileAt(Math.min(Math.max(index + step, 0), tiles.length - 1))?.focus();
  };
  const drag = (index: number) => move && ({
    draggable: true,
    onDragStart: ({ dataTransfer }: DragEvent) => { dataTransfer.effectAllowed = "move"; setLifted(index); },
    onDragEnd: () => { setLifted(null); setOver(null); },
    onDragOver: (event: DragEvent) => { if (lifted !== null) { event.preventDefault(); setOver(index); } },
    onDrop: (event: DragEvent) => { if (lifted !== null) { event.preventDefault(); go(lifted, index); } },
  });
  const drop = () => {
    const { name } = tiles[chosen];
    const title = list.current!.closest("details")!.querySelector("summary")!; // the grid goes with its last tile
    flushSync(() => remove!(chosen));
    say(`Đã gỡ ${name}`);
    (tileAt(Math.min(chosen, tiles.length - 2)) ?? title).focus();
  };
  return (
    <>
      <ul className={logo ? "asset__grid asset__grid--logo" : "asset__grid"} ref={list}>
        {tiles.map(({ key, name, image, on, press }, index) => (
          <li key={key} data-lifted={lifted === index || undefined} data-over={(over === index && lifted !== index) || undefined} {...drag(index)}>
            <button type="button" className="asset__tile" aria-pressed={on} aria-label={name} title={name} onClick={press} onKeyDown={onKeyDown(index)}>
              {image.mediaId || image.src ? <img src={thumbOf(image)} alt="" loading="lazy" draggable={false} /> : <span>Trống</span>}
            </button>
          </li>
        ))}
      </ul>
      {chosen >= 0 && (move || remove) && (
        <div className="asset__does" role="group" aria-label={tiles[chosen].name}>
          {move && <Button size="s" kind="ghost" icon="chevron-up" label="Đưa lên trước" aria-disabled={chosen === 0} onClick={() => go(chosen, chosen - 1)} />}
          {move && <Button size="s" kind="ghost" icon="chevron-down" label="Đưa ra sau" aria-disabled={chosen === tiles.length - 1} onClick={() => go(chosen, chosen + 1)} />}
          {remove && <Button size="s" kind="ghost" icon="x" label="Gỡ" onClick={drop} />}
        </div>
      )}
    </>
  );
}

// ---------- News, project, card ----------

/** A group whose + opens the library, which stays open while media are added one after another. */
function Listed({ title, tiles, offset = 0, move, remove, add, videos, used, children }: { title: string; tiles: Tile[]; offset?: number; move: Move; remove: (index: number) => void; add: (record: Media) => void; videos: readonly Ratio[]; used?: Set<string | undefined>; children?: ReactNode }) {
  const [adding, setAdding] = useState(false);
  const count = useRef(tiles.length);
  useEffect(() => { // the focus stays in the library
    if (adding && tiles.length > count.current) say(`Đã thêm, ${tiles.length} media`);
    count.current = tiles.length;
  }, [tiles.length]);
  return (
    <Fold title={title} count={tiles.length} actions={<Button size="s" kind="ghost" icon={adding ? "x" : "plus"} iconOnly label={adding ? "Xong" : "Thêm media"} aria-expanded={adding} onClick={({ currentTarget }) => {
      currentTarget.closest(".fold")!.querySelector("details")!.open = true;
      setAdding(!adding);
    }} />}>
      <div {...takesPhoto(add, used)}>
        {children}
        {tiles.length ? <Grid tiles={tiles} move={(from, to) => move(from + offset, to + offset)} remove={(index) => remove(index + offset)} /> : <p className="props__none">Chưa có media nào.</p>}
        {adding && <Picker autoFocus videos={videos} onPick={add} used={used} />}
      </div>
    </Fold>
  );
}

// The ordered media of the page; the layout takes them in this order.
function PageAssets({ page }: { page: Page }) {
  const { data, media, mediaById, place } = page;
  const fit = session.fit();
  const chosen = rowOf(page, place);
  const go = (row: number) => select(placeOfRow(session.state as unknown as Page, row));
  const move: Move = (from, to) => {
    session.setMedia(media.toSpliced(from, 1).toSpliced(to, 0, media[from]));
    go(to);
  };
  const remove = (row: number) => {
    select(null);
    session.setMedia(media.toSpliced(row, 1));
  };
  const add = async (record: Media) => {
    if (await pick(record)) session.setMedia([...session.state.media!, record.kind === "video" ? { video: { mediaId: record.id } } : { image: { mediaId: record.id } }]);
  };
  const here = onPage({ data, media });
  const lost = ((data as ProjectData).card?.media ?? []).filter((image) => !image.legacySrc && !here.has(image.mediaId));
  // A medium may be in the list twice: its key also counts the ones before it.
  const mediaOf = ({ image, video }: PageMedia) => image?.mediaId ?? image?.src ?? video?.mediaId;
  const tiles = media.map((item, row): Tile => ({
    key: `${mediaOf(item)} ${media.slice(0, row).filter((other) => mediaOf(other) === mediaOf(item)).length}`,
    name: `${item.video ? "Video: " : ""}${nameOfImage(item.video ?? item.image ?? {}, mediaById)}`,
    image: item.video ? { mediaId: mediaById.get(item.video.mediaId)?.posterId } : item.image ?? {},
    on: row === chosen, press: () => go(row),
  }));
  const first = placeOfRow(page, 0).block;
  const head = media.length > 0 && typeof first === "number" && data.blocks?.[first]?.type === "hero-project" ? 1 : 0;
  return (
    <>
      {head > 0 && <Fold title="Ảnh đầu trang"><Grid tiles={tiles.slice(0, 1)} /></Fold>}
      <Listed title="Ảnh trong bài" tiles={tiles.slice(head)} offset={head} move={move} remove={remove} add={add} videos={RATIOS["media-single"].video}>
        {fit && <p className="warn">{fitMessage(fit)}</p>}
        {lost.length > 0 && <p className="warn">{`Card đang dùng media này: ${lost.map((image) => nameOfImage(image, mediaById)).join("; ")}. Gỡ ở phần "Card ngoài danh sách" của Thuộc tính trước, hoặc thêm lại vào công trình.`}</p>}
      </Listed>
    </>
  );
}

function CardAssets({ view: { data, mediaById, place, problems } }: { view: View }) {
  const items = (data as unknown as CardData).mediaItems ?? [];
  const frame = frameOf(items);
  const change = (fn: (card: CardData) => void) => session.mutate((draft) => fn(draft.data as unknown as CardData));
  const go = (nth: number) => select({ block: "mediaItems", nth });
  const put = (list: CardMedia[]) => change((card) => setCardMedia(card, list));
  const used = new Set(items.map(({ mediaId }) => mediaId));
  const wrong = problems.find(({ field }) => field === "mediaItems")?.text;
  return (
    <Listed title="Ảnh của card" videos={frame ? [frame] : CARD_RATIOS} used={used}
      tiles={items.map((item, nth) => ({
        key: item.id!, name: `${item.kind === "video" ? "Video: " : ""}${mediaById.get(item.mediaId)?.altVi || item.altVi || item.id}`, image: item.kind === "video" ? { mediaId: item.posterId, src: item.posterSrc } : item,
        on: place?.block === "mediaItems" && place.nth === nth, press: () => go(nth),
      }))}
      move={(from, to) => { put(items.toSpliced(from, 1).toSpliced(to, 0, items[from])); go(to); }}
      remove={(nth) => { select(null); put(items.toSpliced(nth, 1)); }}
      add={async (record) => { if (await pick(record)) change((card) => addCardMedia(card, record)); }}>
      {wrong && <p className="field__error">{wrong}</p>}
    </Listed>
  );
}

// ---------- Standard pages ----------

type Context = { projects: { id: string; title: { vi: string }; cover?: MediaRef }[]; shared: Record<string, StripData[]> };
type Slide = Item & MediaRef;

function Standard({ page, view }: { page: string; view: View }) {
  const { at } = useApp();
  const { lists, load, reorder } = useLists();
  const [creating, setCreating] = useState<"hero-slide" | "client-logo" | null>(null);
  const [context, setContext] = useState<Context>();
  const home = page === HOME;
  const id = idOf(page);
  const wanted = [...(HAS_PARTS.includes(page) ? ["hero-slide"] : []), ...(home ? ["client-logo"] : [])];
  useEffect(() => { for (const type of wanted) if (!lists[type]) void load(type, { whole: true }); });
  useEffect(() => { if (home) loadContext().then(setContext, () => {}); }, [at]);

  const { slots } = sessionOf(page)!.state.data as unknown as { slots: Record<string, SlotValue> };
  const mediaById = sessionOf(page)!.state.mediaById as View["mediaById"];
  const block = at === page ? view.place?.block : undefined;
  const open = async (place: string) => { if (await openRecord("page-copy", id)) select({ block: place, nth: 0 }); };
  const sections = Map.groupBy(Object.keys(SLOTS[id]).filter((slot) => SLOTS[id][slot].kind === "media" && slots[slot]), sectionOf);

  const live = (type: string) => (lists[type]?.items as Slide[] | undefined ?? []).filter(({ status }) => status !== "trashed").map((item) => ({ ...item, ...(sessionOf(recordKey(type, item.id))?.state.data as MediaRef | undefined) }));
  const tileOf = (type: string, place: string, nameOf: (item: Slide) => string) => (item: Slide): Tile => {
    const own = recordKey(type, item.id);
    return { key: own, name: `${nameOf(item)}${item.status === "draft" ? ", chưa đăng" : ""}`, image: item, on: at === own, press: () => void openRecord(type, item.id, { block: place }) };
  };
  const heroes = live("hero-slide").filter((item) => item.page === id);
  const logos = live("client-logo");
  const { ids, photos }: StripData = (sessionOf("home-projects:main")?.state.data as unknown as StripData | undefined) ?? context?.shared["home-projects"]?.[0] ?? { ids: [] };
  const sortLogos: Move = async (from, to) => {
    const order = logos.map((logo) => logo.id);
    order.splice(to, 0, ...order.splice(from, 1));
    await reorder("client-logo", order);
    refreshContext();
    state.dispatchEvent(new CustomEvent("shared", { detail: "client-logo" })); // the pages draw it, and the other lists read it again
  };
  const created = (type: "hero-slide" | "client-logo", place: string) => (made: string) => {
    state.dispatchEvent(new CustomEvent("shared", { detail: type }));
    void openRecord(type, made, { block: place });
  };
  const plus = (type: "hero-slide" | "client-logo") => <Button size="s" kind="ghost" icon="plus" iconOnly label={CREATE_TITLE[type]} onClick={() => setCreating(type)} />;
  const noteOf = (type: string) => (lists[type]?.error ? <p className="note">Chưa tải được danh sách. <button type="button" className="link" onClick={() => load(type, { whole: true })}>Thử lại</button></p> : !lists[type]?.done && !lists[type]?.items.length && <Loading rows={2} />);
  return (
    <>
      {HAS_PARTS.includes(page) && <Fold title="Ảnh hero" count={heroes.length} actions={plus("hero-slide")}>{noteOf("hero-slide") || <Grid tiles={heroes.map(tileOf("hero-slide", "focal", heroName))} />}</Fold>}
      {[...sections].map(([section, own]) => (
        <Fold key={section} title={sectionName(id, slots, section)} count={own.length}>
          <Grid tiles={own.map((slot) => ({ key: slot, name: `${slotName(slot)}: ${slots[slot].mediaId || slots[slot].src ? nameOfImage(slots[slot], mediaById) : "chưa có ảnh"}`, image: slots[slot], on: block === slot, press: () => void open(slot) }))} />
        </Fold>
      ))}
      {home && <Fold title="Dải công trình" count={ids.length}>
        <Grid tiles={ids.map((project, index) => {
          const shown = context?.projects.find((entry) => entry.id === project);
          return { key: project, name: shown?.title.vi ?? project, image: photos?.[project] ?? shown?.cover ?? {}, on: at === "home-projects:main" && view.place?.block === `ids.${index}`, press: () => void openRecord("home-projects", "main", { block: `ids.${index}` }) };
        })} />
      </Fold>}
      {home && <Fold title="Logo khách hàng" count={logos.length} actions={plus("client-logo")}>{noteOf("client-logo") || <Grid logo tiles={logos.map(tileOf("client-logo", "logo", (logo) => logo.name ?? logo.id))} move={lists["client-logo"].done ? sortLogos : undefined} />}</Fold>}
      {creating === "hero-slide" ? <CreateSlide page={id} onClose={() => setCreating(null)} onCreated={created("hero-slide", "focal")} /> : creating && <CreateLogo onClose={() => setCreating(null)} onCreated={created("client-logo", "logo")} />}
    </>
  );
}
