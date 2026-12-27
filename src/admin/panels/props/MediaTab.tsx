import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Media, PageData, ProjectData } from "../../../cms/contract.ts";
import { fitMessage } from "../../../cms/errors-vi.ts";
import type { MediaRef } from "../../../cms/media-ref.ts";
import { fitCrops, listedAt, swapPhoto, type PageMedia } from "../../../cms/page-model.ts";
import { call } from "../../api.js";
import { Button } from "../../ui/Button.tsx";
import { More } from "../../ui/More.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { session, setView, type Page } from "./page.ts";

export const fileOf = (id: string) => `/api/admin/media-file?id=${encodeURIComponent(id)}`;
export const thumbOf = (image: MediaRef) => (image.mediaId && !image.legacySrc ? fileOf(image.mediaId) : image.src);
export const nameOfImage = (image: MediaRef, mediaById: Page["mediaById"]) => image.altVi || mediaById.get(image.mediaId)?.altVi || image.mediaId || "Ảnh có sẵn";

// What the page holds now: its blocks follow the media list only once a layout takes it.
export const onPage = ({ data, media }: { data: PageData; media: PageMedia[] | null }) => new Set([data.cover, ...(media ?? []).map(({ image }) => image)].map((image) => image?.mediaId));

// Media của bài: the ordered media of the page; the layout takes them in this order.
export function MediaTab({ page }: { page: Page }) {
  const { data, media, mediaById, picking, swap } = page;
  const fit = session.fit();
  const add = (record: Media) => {
    session.addMediaRecord(record);
    session.setMedia([...media, { image: { mediaId: record.id } }]);
  };
  // A medium may be in the list twice: its key also counts the ones before it.
  const idOf = ({ image, video }: PageMedia) => image?.mediaId ?? image?.src ?? video?.src;
  const keyOf = (item: PageMedia, index: number) => `${idOf(item)} ${media.slice(0, index).filter((other) => idOf(other) === idOf(item)).length}`;
  const setMedia = (list: PageMedia[]) => session.setMedia(list);
  const here = onPage({ data, media });
  const lost = ((data as ProjectData).card?.media ?? []).filter((image) => !image.legacySrc && !here.has(image.mediaId));
  const swapped = swap ? media[listedAt(page, swap.block, swap.nth)]?.image : undefined; // none: the page has changed since
  if (swapped) {
    const put = (record: Media) => {
      session.addMediaRecord(record);
      session.mutate((draft) => {
        swapPhoto(draft, swap!.block, swap!.nth, record.id);
        fitCrops(draft.record.type, draft.data, draft.mediaById);
      });
      setView({ swap: null });
    };
    return (
      <div {...takesPhoto(put)}>
        <p className="props__line">{`Chọn ảnh thay cho "${nameOfImage(swapped, mediaById)}"`}</p>
        <Button label="Bỏ" icon="x" onClick={() => setView({ swap: null })} />
        <Picker autoFocus onPick={put} />
      </div>
    );
  }
  return (
    <div {...takesPhoto(add)}>
      <p className="props__line">{`${media.length} media`}<Help about="thứ tự media">Thứ tự ở đây là thứ tự layout đặt media vào các khối. Kéo để đổi.</Help></p>
      {fit && <p className="warn">{fitMessage(fit)}</p>}
      {lost.length > 0 && <p className="warn">{`Card đang dùng media này: ${lost.map((image) => nameOfImage(image, mediaById)).join("; ")}. Gỡ ở tab Card trước, hoặc thêm lại vào bài.`}</p>}
      <ol className="media-list">{media.map((item, index) => <Row key={keyOf(item, index)} name={item.video ? "Video" : nameOfImage(item.image ?? {}, mediaById)} image={item.video ? undefined : item.image ?? {}} index={index} list={media} setList={setMedia} from="bài" />)}</ol>
      <Button label={picking ? "Xong" : "Thêm media"} icon={picking ? "x" : "plus"} aria-expanded={picking} onClick={() => setView({ picking: !picking })} />
      {picking && <Picker onPick={add} />}
    </div>
  );
}

// One entry of an ordered list, with what the list adds below it. `image`: undefined for a video, null for an entry without a picture.
// `from`: what the entry is taken out of; without it the entry stays. `onOpen`: its name shows and hides what is below.
type RowProps<T> = { name: string; image?: MediaRef | null; index: number; list: T[]; setList: (list: T[]) => void; from?: string; field?: string; open?: boolean; onOpen?: () => void; children?: ReactNode };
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
        {image === null ? null : image ? <img className="media-row__thumb" src={thumbOf(image)} alt="" loading="lazy" /> : <span className="media-row__thumb">Video</span>}
        {onOpen ? <button type="button" className="media-row__name" aria-expanded={open} onClick={onOpen}>{name}</button> : <span className="media-row__name" title={name}>{name}</span>}
        {index > 0 && <Button className="media-row__up" size="s" kind="ghost" icon="chevron-up" iconOnly label="Lên" onClick={step(index - 1)} />}
        {index < list.length - 1 && <Button className="media-row__down" size="s" kind="ghost" icon="chevron-down" iconOnly label="Xuống" onClick={step(index + 1)} />}
        {owner && <Button className="media-row__remove" size="s" kind="ghost" icon="x" iconOnly label={`Gỡ khỏi ${owner}`} onClick={remove} />}
      </div>
      {children}
    </li>
  );
}

// The photo on its way from the library to a photo field; page-editor.css marks the fields that take it.
let dragged: Media | null = null;
export const drag = (record: Media | null) => {
  dragged = record;
  document.documentElement.classList.toggle("is-dragging-photo", record !== null);
};
/** For a photo field: a photo dropped on it counts as picked. */
export const takesPhoto = (onPick: (record: Media) => void, used?: Set<string | undefined>) => ({
  "data-takes-photo": "",
  onDragOver(event: DragEvent) {
    if (dragged && !used?.has(dragged.id)) event.preventDefault();
  },
  onDrop(event: DragEvent) {
    if (!dragged || used?.has(dragged.id)) return;
    event.preventDefault();
    onPick(dragged);
  },
});

// The library: it stays open while media are added one after another. Upload comes with the library panel (E15).
// Without `onPick` its photos are there to be dragged to a field.
const START = { records: [] as Media[], next: null as string | null, failed: null as { from: string | null } | null, done: false };
export function Picker({ onPick, used, autoFocus }: { onPick?: (record: Media) => void; used?: Set<string | undefined>; autoFocus?: boolean }) {
  const [query, setQuery] = useState("");
  const [{ records, next, failed, done }, setFound] = useState(START);
  const turn = useRef(0);
  // From the top, or the page after `from`.
  async function load(from: string | null = null) {
    const mine = turn.current += 1;
    const { error, data } = await call("media-list", { query: { q: query, cursor: from } });
    if (mine !== turn.current) return;
    const items: { id: string; data: Media }[] = data.items ?? [];
    const photos = items.filter(({ data: { kind, mime } }) => kind !== "video" && mime !== "image/svg+xml").map(({ id, data: record }) => ({ ...record, id }));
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
      {done && !failed && !records.length && !next && <p className="note">Không có media phù hợp.</p>}
      <Tiles records={records} used={used} onPick={onPick} more={next && !failed && <More key={next} load={() => load(next)} />} />
    </div>
  );
}

export const Tiles = ({ records, used, onPick, more }: { records: Media[]; used?: Set<string | undefined>; onPick?: (record: Media) => void; more?: ReactNode }) => (
  <ul className="picker__list">
    {records.map((record) => {
      const name = record.altVi || record.id;
      const face = <><img src={fileOf(record.id)} alt="" loading="lazy" draggable={false} /><span>{used?.has(record.id) ? "Đã có trong card" : name}</span></>;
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
