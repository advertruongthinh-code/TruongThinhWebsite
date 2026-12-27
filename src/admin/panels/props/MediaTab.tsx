import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Media, PageData, ProjectData } from "../../../cms/contract.ts";
import { fitMessage } from "../../../cms/errors-vi.ts";
import type { MediaRef } from "../../../cms/media-ref.ts";
import { listedAt, type PageMedia } from "../../../cms/page-model.ts";
import { isFrameOf, RATIOS, type Ratio } from "../../../cms/ratios.ts";
import { call } from "../../api.js";
import { drag, replacePhoto, takesPhoto } from "../../media/drop.ts";
import { Button } from "../../ui/Button.tsx";
import { Loading } from "../../ui/Loading.tsx";
import { More } from "../../ui/More.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { toast } from "../../app/store.ts";
import { session, setView, swapNow, type Page } from "./page.ts";

export const fileOf = (id: string) => `/api/admin/media-file?id=${encodeURIComponent(id)}`;
/** For a photo in a list: many originals of 3000px at once make every change of a panel's size stutter. */
export const smallOf = (id: string) => `${fileOf(id)}&small`;
export const thumbOf = (image: MediaRef) => (image.mediaId && !image.legacySrc ? smallOf(image.mediaId) : image.src);
export const nameOfImage = (image: MediaRef, mediaById: Page["mediaById"]) => image.altVi || mediaById.get(image.mediaId)?.altVi || image.mediaId || "Ảnh có sẵn";

/** Ends the choice of another photo: the library had the focus, and its row has it next. */
export function endSwap(field: string) {
  flushSync(() => setView({ swap: null }));
  document.querySelector<HTMLElement>(`.panel--props [data-field="${field}"] button`)?.focus();
}

// What the page holds now: its blocks follow the media list only once a layout takes it.
export const onPage = ({ data, media }: { data: PageData; media: PageMedia[] | null }) => new Set([data.cover, ...(media ?? []).map(({ image }) => image)].map((image) => image?.mediaId));

/** A picked record goes into the draft with the poster of a video, which the page shows too; false when that did not load. */
export async function pick(record: Media) {
  const opened = session.state.record;
  if (record.posterId) {
    const { error, data: poster } = await call("get", { query: { type: "media", id: record.posterId } });
    if (error) toast("Chưa thêm được video. Thử lại sau.");
    if (error || session.state.record !== opened) return false;
    session.addMediaRecord(poster.data);
  }
  session.addMediaRecord(record);
  return true;
}

// Media của bài: the ordered media of the page; the layout takes them in this order.
export function MediaTab({ page }: { page: Page }) {
  const { data, media, mediaById, picking, swap } = page;
  const fit = session.fit();
  const add = async (record: Media) => {
    if (await pick(record)) session.setMedia([...session.state.media!, record.kind === "video" ? { video: { mediaId: record.id } } : { image: { mediaId: record.id } }]);
  };
  // A medium may be in the list twice: its key also counts the ones before it.
  const idOf = ({ image, video }: PageMedia) => image?.mediaId ?? image?.src ?? video?.mediaId;
  const keyOf = (item: PageMedia, index: number) => `${idOf(item)} ${media.slice(0, index).filter((other) => idOf(other) === idOf(item)).length}`;
  const setMedia = (list: PageMedia[]) => session.setMedia(list);
  const here = onPage({ data, media });
  const lost = ((data as ProjectData).card?.media ?? []).filter((image) => !image.legacySrc && !here.has(image.mediaId));
  const at = swap ? listedAt(page, swap.block, swap.nth) : -1;
  const swapped = media[at]; // none: the page has changed since
  if (swapped) {
    const { type, position } = data.blocks![swap!.block as number];
    const videos = type === "media-single" && position === "wide" ? RATIOS["media-single"].video : undefined;
    const put = async (record: Media) => {
      if (!await pick(record) || swapNow() !== swap) return;
      replacePhoto(swap!.block as number, swap!.nth, record);
      endSwap(`media.${at}`);
    };
    return (
      <div {...takesPhoto(put)}>
        <p className="props__line">{`Chọn ${videos ? "media" : "ảnh"} thay cho "${nameOfImage(swapped.video ?? swapped.image ?? {}, mediaById)}"`}</p>
        <Button label="Bỏ" icon="x" onClick={() => endSwap(`media.${at}`)} />
        <Picker autoFocus videos={videos} onPick={put} />
      </div>
    );
  }
  return (
    <div {...takesPhoto(add)}>
      <p className="props__line">{`${media.length} media`}<Help about="thứ tự media">Thứ tự ở đây là thứ tự layout đặt media vào các khối. Kéo để đổi.</Help></p>
      {fit && <p className="warn">{fitMessage(fit)}</p>}
      {lost.length > 0 && <p className="warn">{`Card đang dùng media này: ${lost.map((image) => nameOfImage(image, mediaById)).join("; ")}. Gỡ ở tab Card trước, hoặc thêm lại vào bài.`}</p>}
      <ol className="media-list">{media.map((item, index) => <Row key={keyOf(item, index)} name={`${item.video ? "Video: " : ""}${nameOfImage(item.video ?? item.image ?? {}, mediaById)}`} image={item.video ? { mediaId: mediaById.get(item.video.mediaId)?.posterId } : item.image ?? {}} index={index} list={media} setList={setMedia} field={`media.${index}`} from="bài" />)}</ol>
      <Button label={picking ? "Xong" : "Thêm media"} icon={picking ? "x" : "plus"} aria-expanded={picking} onClick={() => setView({ picking: !picking })} />
      {picking && <Picker videos={RATIOS["media-single"].video} onPick={add} />}
    </div>
  );
}

// One entry of an ordered list, with what the list adds below it. `image`: null for an entry without a picture.
// `from`: what the entry is taken out of; without it the entry stays. `onOpen`: its name shows and hides what is below.
type RowProps<T> = { name: string; image: MediaRef | null; index: number; list: T[]; setList: (list: T[]) => void; from?: string; field?: string; open?: boolean; onOpen?: () => void; children?: ReactNode };
let dragging: Element | null = null; // the list the row on its way comes from
export function Row<T>({ name, image, index, list, setList, from: owner, field, open, onOpen, children }: RowProps<T>) {
  const move = (from: number, to: number) => setList(list.toSpliced(from, 1).toSpliced(to, 0, list[from]));
  const step = (to: number) => (event: MouseEvent) => {
    const row = event.currentTarget.closest("li")!;
    flushSync(() => move(index, to));
    if (!row.contains(document.activeElement)) row.querySelector("button")!.focus(); // the button that moved it to an end is gone
  };
  const remove = (event: MouseEvent) => {
    const rows = event.currentTarget.closest("ol")!;
    flushSync(() => setList(list.toSpliced(index, 1)));
    // The row that took its place, then the last one; a list that is empty now hands over to the button under it.
    const row = rows.children[Math.min(index, list.length - 2)];
    const next = row?.querySelector(".media-row__remove") ?? row?.querySelector("button") ?? rows.nextElementSibling;
    if (!rows.contains(document.activeElement)) (next as HTMLElement | null)?.focus();
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    // An entry of the menu holds a list of its own: the inner row takes its drop first, and a row moves only within its list.
    if (dragging && dragging !== event.currentTarget.parentElement) return;
    const text = event.dataTransfer.getData("text/plain"); // a Content row carries its record id, which may start with a digit
    if (/^\d+$/.test(text) && Number(text) < list.length) {
      event.stopPropagation();
      move(Number(text), index);
    }
  };
  return (
    <li data-field={field} onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      <div className={image === null ? "media-row media-row--text" : "media-row"} draggable onDragEnd={() => { dragging = null; }} onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", String(index));
        dragging = event.currentTarget.parentElement!.parentElement;
      }}>
        <span className="media-row__n">{index + 1}</span>
        {image && <img className="media-row__thumb" src={thumbOf(image)} alt="" loading="lazy" />}
        {onOpen ? <button type="button" className="media-row__name" aria-expanded={open} onClick={onOpen}>{name}</button> : <span className="media-row__name" title={name}>{name}</span>}
        {index > 0 && <Button className="media-row__up" size="s" kind="ghost" icon="chevron-up" iconOnly label="Lên" onClick={step(index - 1)} />}
        {index < list.length - 1 && <Button className="media-row__down" size="s" kind="ghost" icon="chevron-down" iconOnly label="Xuống" onClick={step(index + 1)} />}
        {owner && <Button className="media-row__remove" size="s" kind="ghost" icon="x" iconOnly label={`Gỡ khỏi ${owner}`} onClick={remove} />}
      </div>
      {children}
    </li>
  );
}

// The library: it stays open while media are added one after another. Upload comes with the library panel (E15).
// Without `onPick` its photos are there to be dragged to a field. `videos`: the frames that a video may have here; without them it lists none.
type Listed = Media & { usedByCount?: number };
const START = { records: [] as Listed[], next: null as string | null, failed: null as { from: string | null } | null, done: false };
export function Picker({ onPick, used, autoFocus, videos = [] }: { videos?: readonly Ratio[]; onPick?: (record: Media) => void; used?: Set<string | undefined>; autoFocus?: boolean }) {
  const [query, setQuery] = useState("");
  const [{ records, next, failed, done }, setFound] = useState(START);
  const turn = useRef(0);
  // From the top, or the page after `from`.
  async function load(from: string | null = null) {
    const mine = turn.current += 1;
    const { error, data } = await call("media-list", { query: { q: query, cursor: from } });
    if (mine !== turn.current) return;
    const items: { id: string; usedByCount: number; data: Media }[] = data.items ?? [];
    const photos = items.filter(({ data: record }) => (record.kind !== "video" || isFrameOf(record, videos)) && record.mime !== "image/svg+xml").map(({ id, usedByCount, data: record }) => ({ ...record, id, usedByCount }));
    setFound((now) => (error ? { ...now, failed: { from } } : { records: from ? [...now.records, ...photos] : photos, next: data.next, failed: null, done: true }));
  }
  useEffect(() => {
    const timer = setTimeout(() => load(), query ? 250 : 0);
    return () => {
      turn.current += 1;
      clearTimeout(timer);
    };
  }, [query]);
  return (
    <div className="picker">
      <input className="search" type="search" autoFocus={autoFocus} placeholder="Tìm media" aria-label="Tìm media" value={query} onChange={(event) => setQuery(event.target.value)} />
      {failed && <p className="note">Chưa tải được thư viện. <button type="button" className="link" onClick={() => load(failed.from)}>Thử lại</button></p>}
      {!done && !failed && <Loading rows={6} className="picker__list" />}
      {done && !failed && !records.length && !next && <p className="note">Không có media phù hợp.</p>}
      <Tiles records={records} used={used} onPick={onPick} more={next && !failed && <More key={next} load={() => load(next)} />} />
    </div>
  );
}

export const Tiles = ({ records, used, onPick, more }: { records: Listed[]; used?: Set<string | undefined>; onPick?: (record: Media) => void; more?: ReactNode }) => (
  <ul className="picker__list">
    {records.map((record) => {
      const name = record.altVi || record.id;
      const face = <><img src={smallOf(record.posterId ?? record.id)} alt="" loading="lazy" draggable={false} /><span>{used?.has(record.id) ? "Đã có trong card" : name}</span>{Boolean(record.posterId || record.usedByCount) && <small>{[record.posterId && "Video", record.usedByCount && "Đang dùng"].filter(Boolean).join(" · ")}</small>}</>;
      return (
        <li key={record.id}>
          {onPick ? <button type="button" className="picker__tile" title={name} disabled={used?.has(record.id)} onClick={() => onPick(record)}>{face}</button>
            : <div className="picker__tile" title={name} draggable onDragStart={() => drag(record)} onDragEnd={() => drag(null)}>{face}</div>}
        </li>
      );
    })}
    {more}
  </ul>
);
