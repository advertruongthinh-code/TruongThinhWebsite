// Media panel (cms-editor-media R1, R2, R3, R8): the whole library, one media of it, and the files on their way in.
import { useEffect, useRef, useState, type DragEvent } from "react";
import { smallOf } from "../panels/props/MediaTab.tsx";
import { useShown } from "../panels/shown.ts";
import { state } from "../state.js";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Loading } from "../ui/Loading.tsx";
import { More } from "../ui/More.tsx";
import { Detail } from "./Detail.tsx";
import { drag } from "./drop.ts";
import { FILTERS, labelsOf, useLibrary, type Item } from "./library.ts";
import { Queue, useQueue } from "./Queue.tsx";
import { TYPES } from "./upload.ts";

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

function Tile({ item, open, onOpen }: { item: Item; open: boolean; onOpen: () => void }) {
  const { id, data, usedByCount } = item;
  const video = data.kind === "video";
  const face = video ? data.posterId : id;
  const photo = !video && data.mime !== "image/svg+xml";
  return (
    <li>
      <button type="button" className="picker__tile" title={data.altVi || id} aria-pressed={open} onClick={onOpen}
        draggable={photo} onDragStart={() => drag({ ...data, id })} onDragEnd={() => drag(null)}>
        {face ? <img src={smallOf(face)} alt="" loading="lazy" draggable={false} /> : <span className="library__blank">Video</span>}
        <span>{data.altVi || id}</span>
        <small>{[video && `Video${data.duration ? ` ${Math.round(data.duration)} giây` : ""}`, usedByCount ? `${usedByCount} chỗ dùng` : "Chưa dùng"].filter(Boolean).join(" · ")}</small>
        {labelsOf(item).map(({ text, tone }) => <Badge key={text} tone={tone}>{text}</Badge>)}
      </button>
    </li>
  );
}

export function MediaManager() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<Item>();
  const [seen, setSeen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { items, next, done, failed, turn, read, put } = useLibrary(query, seen, () => panel.current!.checkVisibility({ visibilityProperty: true }));
  const queue = useQueue(() => void read("refresh"));
  useShown("media-manager", () => (seen ? void read("refresh") : setSeen(true)));
  useEffect(() => { // "Làm mới" of its tab
    const load = () => void read("refresh");
    state.addEventListener("library", load);
    return () => state.removeEventListener("library", load);
  });
  // The open one stays when a search or a new first page leaves it out: what is typed in it is not saved yet.
  const now = open && items.find(({ id }) => id === open.id);
  if (now && now !== open) setOpen(now);
  const close = (trashed = false) => {
    const tile = trashed ? null : panel.current!.querySelector<HTMLElement>(".library__list [aria-pressed=true]"); // where the user was in the grid
    (tile ?? search.current!).focus();
    setOpen(undefined);
  };
  const shown = items.filter(FILTERS[filter][1]);
  return (
    <div className="library" ref={panel} role="group" aria-label="Media"
      onDragOver={(event) => { if (hasFiles(event)) event.preventDefault(); }}
      onDrop={(event) => { if (hasFiles(event)) { event.preventDefault(); queue.add(event.dataTransfer.files); } }}>
      <div className="library__bar">
        <input ref={search} className="search" type="search" placeholder="Tìm media" aria-label="Tìm media" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Lọc media" value={filter} onChange={(event) => setFilter(event.target.value)}>
          {Object.entries(FILTERS).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <Button kind="primary" icon="upload" label="Chọn ảnh, video từ máy" onClick={() => picker.current!.click()} />
        <input ref={picker} type="file" multiple hidden accept={TYPES.join()} aria-label="File ảnh, video" onChange={({ target }) => { queue.add(target.files!); target.value = ""; }} />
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
      {done && !failed && !shown.length && !next && <p className="note">Không có media phù hợp. Kéo ảnh hoặc video từ máy vào đây để tải lên.</p>}
      <ul className="library__list">
        {shown.map((item) => <Tile key={item.id} item={item} open={item.id === open?.id} onOpen={() => (item.id === open?.id ? close() : setOpen(item))} />)}
        {next && !failed && <More key={`${next} ${filter} ${turn}`} load={() => read("more", next)} />}
      </ul>
    </div>
  );
}
