// Media panel (cms-editor-media R1, R2, R3, R8): the whole library, one media of it, and the files on their way in.
import { useRef, useState, type CSSProperties, type DragEvent } from "react";
import { setThumb, useThumb } from "../dock/controller.ts";
import { THUMB } from "../dock/layout.ts";
import { PAGES } from "../panels/content-tree.ts";
import { smallOf } from "../panels/props/MediaTab.tsx";
import { useShown } from "../panels/shown.ts";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Loading } from "../ui/Loading.tsx";
import { More } from "../ui/More.tsx";
import { Detail } from "./Detail.tsx";
import { givesPhoto } from "./drop.ts";
import { FILTERS, labelsOf, useLibrary, type Item } from "./library.ts";
import { Queue, useQueue } from "./Queue.tsx";
import { TYPES } from "./upload.ts";

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

function Tile({ item, open, onOpen }: { item: Item; open: boolean; onOpen: () => void }) {
  const { id, data, usedByCount, variant } = item;
  const video = data.kind === "video";
  // The site has no small copy of it before its files are made: an original in a tile makes the panel stutter while its size changes.
  const face = variant && variant.status !== "ready" ? undefined : video ? data.posterId : id;
  const photo = !video && data.mime !== "image/svg+xml";
  return (
    <li>
      <button type="button" className="picker__tile" title={data.altVi || id} aria-pressed={open} onClick={onOpen}
        {...(photo && givesPhoto({ ...data, id }))}>
        {face ? <img src={smallOf(face)} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="library__blank">{video && "Video"}</span>}
        <span>{data.altVi || id}</span>
        <small>{[video && `Video${data.duration ? ` ${Math.round(data.duration)} giây` : ""}`, usedByCount ? `${usedByCount} chỗ dùng` : "Chưa dùng"].filter(Boolean).join(" · ")}</small>
        {labelsOf(item).map(({ text, tone }) => <Badge key={text} tone={tone}>{text}</Badge>)}
      </button>
    </li>
  );
}

export function MediaManager() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [within, setWithin] = useState("");
  const thumb = useThumb();
  const [open, setOpen] = useState<Item>();
  const [seen, setSeen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { items, next, done, failed, turn, read, put } = useLibrary(query, filter, within, seen, () => panel.current!.checkVisibility({ visibilityProperty: true }));
  const queue = useQueue(() => void read("refresh"));
  useShown("media", () => (seen ? void read("refresh") : setSeen(true)));
  // The open one stays when a search or a new first page leaves it out: what is typed in it is not saved yet.
  const now = open && items.find(({ id }) => id === open.id);
  if (now && now !== open) setOpen(now);
  const close = (trashed = false) => {
    const tile = trashed ? null : panel.current!.querySelector<HTMLElement>(".library__list [aria-pressed=true]"); // where the user was in the grid
    (tile ?? search.current!).focus();
    setOpen(undefined);
  };
  return (
    <div className="library" ref={panel} role="group" aria-label="Media"
      onDragOver={(event) => { if (hasFiles(event)) event.preventDefault(); }}
      onDrop={(event) => { if (hasFiles(event)) { event.preventDefault(); queue.add(event.dataTransfer.files); } }}>
      <div className="library__bar">
        <input ref={search} className="search" type="search" placeholder="Tìm media" aria-label="Tìm media" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Lọc media" value={filter} onChange={(event) => setFilter(event.target.value)}>
          {Object.entries(FILTERS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select aria-label="Theo trang" value={within} onChange={(event) => setWithin(event.target.value)}>
          <option value="">Mọi trang</option>
          {PAGES.map(({ key, name, level, at }) => <option key={key} value={at}>{"\u2003".repeat(level) + name}</option>)}
        </select>
        <Button kind="primary" icon="upload" label="Chọn từ máy" onClick={() => picker.current!.click()} />
        <input ref={picker} type="file" multiple hidden accept={TYPES.join()} aria-label="File ảnh, video" onChange={({ target }) => { queue.add(target.files!); target.value = ""; }} />
        <input type="range" min={THUMB.min} max={THUMB.max} step={4} value={thumb} aria-label="Cỡ ảnh nhỏ" onChange={({ target }) => setThumb(target.valueAsNumber)} />
      </div>
      <Queue {...queue} />
      {open && <Detail key={open.id} item={open} onChange={(data) => {
        if (data) {
          put(open.id, data);
          setOpen({ ...open, data });
        }
        void read("refresh");
      }} onClose={close} />}
      {failed && <p className="note">Chưa tải được thư viện. <button type="button" className="link" onClick={() => read("start")}>Thử lại</button></p>}
      {!done && !failed && <Loading rows={12} className="library__list" />}
      {done && !failed && !items.length && !next && <p className="note">Không có media phù hợp. Kéo ảnh hoặc video từ máy vào đây để tải lên.</p>}
      <ul className="library__list" style={{ "--thumb": `${thumb}px` } as CSSProperties}>
        {items.map((item) => <Tile key={item.id} item={item} open={item.id === open?.id} onOpen={() => (item.id === open?.id ? close() : setOpen(item))} />)}
        {next && !failed && <More key={`${next} ${turn}`} load={() => read("more", next)} />}
      </ul>
    </div>
  );
}
