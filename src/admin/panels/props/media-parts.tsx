import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Media, PageData } from "../../../cms/contract.ts";
import type { MediaRef } from "../../../cms/media-ref.ts";
import type { PageMedia } from "../../../cms/page-model.ts";
import { isFrameOf, type Ratio } from "../../../cms/ratios.ts";
import { call } from "../../api.js";
import { Button } from "../../ui/Button.tsx";
import { dragRow } from "../../ui/drag-list.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Loading } from "../../ui/Loading.tsx";
import { More } from "../../ui/More.tsx";
import { say, toast } from "../../app/store.ts";
import { session, setView, type Page } from "./page.ts";

export const fileOf = (id: string) => `/api/admin/media-file?id=${encodeURIComponent(id)}`;
/** For a photo in a list: many originals of 3000px at once make every change of a panel's size stutter. */
export const smallOf = (id: string) => `${fileOf(id)}&small`;
export const thumbOf = (image: MediaRef) => (image.mediaId && !image.legacySrc ? smallOf(image.mediaId) : image.src);
export const nameOfImage = (image: MediaRef, mediaById: Page["mediaById"]) => image.altVi || mediaById.get(image.mediaId)?.altVi || image.mediaId || "Ảnh có sẵn";

/** Ends the choice of another photo: the library had the focus, and the button that opened it has it next. */
export function endSwap(field: string) {
  flushSync(() => setView({ swap: null }));
  document.querySelector<HTMLElement>(`.panel--props [data-field="${field}"] button[aria-expanded]`)?.focus();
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

// One entry of an ordered list, with what the list adds below it. `image`: null for an entry without a picture.
// `from`: what the entry is taken out of; without it the entry stays. `onOpen`: its name shows and hides what is below. `why`: the id of what is wrong with it.
type RowProps<T> = { name: string; image: MediaRef | null; index: number; list: T[]; setList: (list: T[]) => void; from?: string; field?: string; open?: boolean; onOpen?: () => void; why?: string; children?: ReactNode };
export function Row<T>({ name, image, index, list, setList, from: owner, field, open, onOpen, why, children }: RowProps<T>) {
  const move = (from: number, to: number) => setList(list.toSpliced(from, 1).toSpliced(to, 0, list[from]));
  const step = (to: number) => (event: MouseEvent) => {
    const rows = event.currentTarget.closest("ol")!;
    flushSync(() => move(index, to));
    const row = rows.children[to]; // a list with its places as keys keeps the focus at the old one; at an end the button is gone
    (row.querySelector<HTMLElement>(`:scope > .media-row > .media-row__${to < index ? "up" : "down"}`) ?? row.querySelector("button")!).focus();
    say(`${name}, vị trí ${to + 1} trên ${list.length}`);
  };
  const remove = (event: MouseEvent) => {
    const rows = event.currentTarget.closest("ol")!;
    flushSync(() => setList(list.toSpliced(index, 1)));
    // The row that took its place, then the last one; a list that is empty now hands over to the button under it.
    const row = rows.children[Math.min(index, list.length - 2)];
    const next = row?.querySelector(".media-row__remove") ?? row?.querySelector("button") ?? rows.nextElementSibling;
    if (!rows.contains(document.activeElement)) (next as HTMLElement | null)?.focus();
  };
  const drag = (event: PointerEvent) => {
    const row = event.currentTarget.closest("li")!;
    dragRow(event, row, [...row.parentElement!.children] as HTMLElement[], (to) => move(index, to));
  };
  return (
    <li data-field={field}>
      <div className={image === null ? "media-row media-row--text" : "media-row"}>
        <span className="media-row__n">{index + 1}</span>
        {image && <img className="media-row__thumb" src={thumbOf(image)} alt="" loading="lazy" />}
        {onOpen ? <button type="button" className="media-row__name" aria-expanded={open} aria-describedby={why} onClick={onOpen}>{name}</button> : <span className="media-row__name" title={name}>{name}</span>}
        {index > 0 && <Button className="media-row__up" size="s" kind="ghost" icon="chevron-up" iconOnly label="Lên" onClick={step(index - 1)} />}
        {index < list.length - 1 && <Button className="media-row__down" size="s" kind="ghost" icon="chevron-down" iconOnly label="Xuống" onClick={step(index + 1)} />}
        {owner && <Button className="media-row__remove" size="s" kind="ghost" icon="x" iconOnly label={`Gỡ khỏi ${owner}`} onClick={remove} />}
        {list.length > 1 && <span className="drag-handle" aria-hidden="true" onPointerDown={drag}><Icon name="grip-vertical" /></span>}
      </div>
      {children}
    </li>
  );
}

// The library: it stays open while media are added one after another. Upload comes with the library panel (E15).
// `videos`: the frames that a video may have here; without them it lists none.
type Listed = Media & { usedByCount?: number };
const START = { records: [] as Listed[], next: null as string | null, failed: null as { from: string | null } | null, done: false };
export function Picker({ onPick, used, autoFocus, videos = [] }: { videos?: readonly Ratio[]; onPick: (record: Media) => void; used?: Set<string | undefined>; autoFocus?: boolean }) {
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

/** `current`: where one of them is the chosen one. */
export const Tiles = ({ records, used, current, onPick, more }: { records: Listed[]; used?: Set<string | undefined>; current?: string; onPick: (record: Media) => void; more?: ReactNode }) => (
  <ul className="picker__list">
    {records.map((record) => {
      const name = record.altVi || record.id;
      const face = <><img src={smallOf(record.posterId ?? record.id)} alt="" loading="lazy" draggable={false} /><span>{used?.has(record.id) ? "Đã có trong card" : name}</span>{Boolean(record.posterId || record.usedByCount) && <small>{[record.posterId && "Video", record.usedByCount && "Đang dùng"].filter(Boolean).join(" · ")}</small>}</>;
      return (
        <li key={record.id}>
          <button type="button" className="picker__tile" title={name} aria-pressed={current === undefined ? undefined : record.id === current} disabled={used?.has(record.id)} onClick={() => onPick(record)}>{face}</button>
        </li>
      );
    })}
    {more}
  </ul>
);
