import { useEffect, useState, type DragEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import type { Media } from "../../../cms/contract.ts";
import { fitMessage } from "../../../cms/errors-vi.ts";
import type { MediaRef } from "../../../cms/media-ref.ts";
import type { PageMedia } from "../../../cms/page-model.ts";
import { call } from "../../api.js";
import { Button } from "../../ui/Button.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { session, setView, type Page } from "./page.ts";

const fileOf = (id: string) => `/api/admin/media-file?id=${encodeURIComponent(id)}`;
export const thumbOf = (image: MediaRef) => (image.mediaId && !image.legacySrc ? fileOf(image.mediaId) : image.src);
export const nameOfImage = (image: MediaRef, mediaById: Page["mediaById"]) => image.altVi || mediaById.get(image.mediaId)?.altVi || image.mediaId || "Ảnh có sẵn";

// Media của bài: the ordered media of the page; the layout takes them in this order.
export function MediaTab({ page: { media, mediaById, picking } }: { page: Page }) {
  const fit = session.fit();
  const add = (record: Media) => {
    session.addMediaRecord(record);
    session.setMedia([...media, { image: { mediaId: record.id } }]);
  };
  // A medium may be in the list twice: its key also counts the ones before it.
  const idOf = ({ image, video }: PageMedia) => image?.mediaId ?? image?.src ?? video?.src;
  const keyOf = (item: PageMedia, index: number) => `${idOf(item)} ${media.slice(0, index).filter((other) => idOf(other) === idOf(item)).length}`;
  return (
    <>
      <p className="props__line">{`${media.length} media`}<Help about="thứ tự media">Thứ tự ở đây là thứ tự layout đặt media vào các khối. Kéo để đổi.</Help></p>
      {fit && <p className="warn">{fitMessage(fit)}</p>}
      <ol className="media-list">{media.map((item, index) => <Row key={keyOf(item, index)} item={item} index={index} list={media} mediaById={mediaById} />)}</ol>
      <Button label={picking ? "Xong" : "Thêm media"} icon={picking ? "x" : "plus"} aria-expanded={picking} onClick={() => setView({ picking: !picking })} />
      {picking && <Picker onPick={add} />}
    </>
  );
}

function Row({ item, index, list, mediaById }: { item: PageMedia; index: number; list: PageMedia[]; mediaById: Page["mediaById"] }) {
  const image = item.image ?? {};
  const name = item.video ? "Video" : nameOfImage(image, mediaById);
  const move = (from: number, to: number) => session.setMedia(list.toSpliced(from, 1).toSpliced(to, 0, list[from]));
  const step = (to: number) => (event: MouseEvent) => {
    const row = event.currentTarget.closest("li")!;
    flushSync(() => move(index, to));
    if (!row.contains(document.activeElement)) row.querySelector("button")!.focus(); // the button that moved it to an end is gone
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    const text = event.dataTransfer.getData("text/plain"); // a Content row carries its record id, which may start with a digit
    if (/^\d+$/.test(text) && Number(text) < list.length) move(Number(text), index);
  };
  return (
    <li className="media-row" draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))} onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      <span className="media-row__n">{index + 1}</span>
      {item.video ? <span className="media-row__thumb">Video</span> : <img className="media-row__thumb" src={thumbOf(image)} alt="" loading="lazy" />}
      <span className="media-row__name" title={name}>{name}</span>
      {index > 0 && <Button className="media-row__up" size="s" kind="ghost" icon="chevron-up" iconOnly label="Lên" onClick={step(index - 1)} />}
      {index < list.length - 1 && <Button className="media-row__down" size="s" kind="ghost" icon="chevron-down" iconOnly label="Xuống" onClick={step(index + 1)} />}
      <Button className="media-row__remove" size="s" kind="ghost" icon="x" iconOnly label="Gỡ khỏi bài" onClick={() => session.setMedia(list.toSpliced(index, 1))} />
    </li>
  );
}

// The library: it stays open while media are added one after another. Upload comes with the library panel (E15).
function Picker({ onPick }: { onPick: (record: Media) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Media[] | null>([]); // null: the library did not answer
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let here = true;
    const timer = setTimeout(async () => {
      const { error, data } = await call("media-list", { query: { q: query } });
      if (!here) return;
      const items: { id: string; data: Media }[] = data.items ?? [];
      setFound(error ? null : items.filter(({ data: { kind, mime } }) => kind !== "video" && mime !== "image/svg+xml").map(({ id, data: record }) => ({ ...record, id })));
      setLoading(false);
    }, query ? 250 : 0);
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [query]);
  return (
    <div className="picker">
      <input className="search" type="search" placeholder="Tìm media" aria-label="Tìm media" value={query} onChange={(event) => setQuery(event.target.value)} />
      {!found && <p className="note">Chưa tải được thư viện. Thử lại sau.</p>}
      {found?.length === 0 && !loading && <p className="note">Không có media phù hợp.</p>}
      <div className="picker__list">
        {found?.map((record) => (
          <button key={record.id} type="button" className="picker__tile" title={record.altVi || record.id} onClick={() => onPick(record)}>
            <img src={fileOf(record.id)} alt="" loading="lazy" /><span>{record.altVi || record.id}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
