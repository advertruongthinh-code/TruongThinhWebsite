// Media panel (cms-editor-media R1, R2, R8): the whole library, one media of it, and the files on their way in.
import { useRef, useState, type DragEvent } from "react";
import { fileOf } from "../panels/props/MediaTab.tsx";
import { useShown } from "../panels/shown.ts";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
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
        {face ? <img src={fileOf(face)} alt="" loading="lazy" draggable={false} /> : <span className="library__blank">Video</span>}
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
  const [openId, setOpenId] = useState("");
  const [seen, setSeen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { items, next, done, failed, turn, read } = useLibrary(query, seen, () => panel.current!.checkVisibility({ visibilityProperty: true }));
  const queue = useQueue(() => void read("start"));
  useShown(panel, () => (seen ? void read("refresh") : setSeen(true)));
  const close = () => {
    panel.current!.querySelector<HTMLElement>(".library__list [aria-pressed=true]")?.focus(); // back to where the user was in the grid
    setOpenId("");
  };
  const open = items.find(({ id }) => id === openId);
  const shown = items.filter(FILTERS[filter][1]);
  return (
    <div className="library" ref={panel} role="group" aria-label="Media"
      onDragOver={(event) => { if (hasFiles(event)) event.preventDefault(); }}
      onDrop={(event) => { if (hasFiles(event)) { event.preventDefault(); queue.add(event.dataTransfer.files); } }}>
      <div className="library__bar">
        <input className="search" type="search" placeholder="Tìm media" aria-label="Tìm media" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Lọc media" value={filter} onChange={(event) => setFilter(event.target.value)}>
          {Object.entries(FILTERS).map(([id, [label]]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <Button kind="primary" icon="upload" label="Chọn ảnh từ máy" onClick={() => picker.current!.click()} />
        <input ref={picker} type="file" multiple hidden accept={TYPES.join()} aria-label="File ảnh" onChange={({ target }) => { queue.add(target.files!); target.value = ""; }} />
      </div>
      <Queue {...queue} />
      {open && <Detail key={open.id} item={open} onChange={() => read("refresh")} onClose={close} />}
      {failed && <p className="note">Chưa tải được thư viện. <button type="button" className="link" onClick={() => read("start")}>Thử lại</button></p>}
      {!done && !failed && <p className="note">Đang tải</p>}
      {done && !failed && !shown.length && !next && <p className="note">Không có media phù hợp. Kéo ảnh từ máy vào đây để tải lên.</p>}
      <ul className="library__list">
        {shown.map((item) => <Tile key={item.id} item={item} open={item.id === openId} onOpen={() => (item.id === openId ? close() : setOpenId(item.id))} />)}
        {next && !failed && <More key={`${next} ${filter} ${turn}`} load={() => read("more", next)} />}
      </ul>
    </div>
  );
}
