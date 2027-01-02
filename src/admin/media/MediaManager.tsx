// Media panel (cms-editor-media R1, R2, R3, R8): the whole library, one media of it, and the files on their way in.
import { useRef, useState, type CSSProperties, type DragEvent } from "react";
import { flushSync } from "react-dom";
import { prepareImage } from "../../site/search/images.mjs";
import { setThumb, useThumb } from "../dock/controller.ts";
import { THUMB } from "../dock/layout.ts";
import { pagesWithMedia } from "../panels/content-tree.ts";
import { useTaxonomy } from "../panels/taxonomy-change.ts";
import { smallOf } from "../panels/props/media-parts.tsx";
import { useShown } from "../panels/shown.ts";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Loading } from "../ui/Loading.tsx";
import { More } from "../ui/More.tsx";
import { Detail } from "./Detail.tsx";
import { givesPhoto } from "./drop.ts";
import { FILTERS, labelsOf, titleOf, useLibrary, type Item } from "./library.ts";
import { Queue, useQueue } from "./Queue.tsx";
import { endSwap, finishSwap, refusalOf, startSwap, type Swap } from "./replace.ts";
import { useSearch, type Ask } from "./search.ts";
import { TYPES } from "./upload.ts";

const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/** `refusal`: why it cannot be picked now, null when it can; it keeps the keyboard, which reads that. */
function Tile({ item, open, refusal, onOpen }: { item: Item; open: boolean; refusal?: string | null; onOpen: () => void }) {
  const { id, data, usedByCount, variant } = item;
  const video = data.kind === "video";
  // The site has no small copy of it before its files are made: an original in a tile makes the panel stutter while its size changes.
  const face = variant && variant.status !== "ready" ? undefined : video ? data.posterId : id;
  const photo = !video && data.mime !== "image/svg+xml";
  return (
    <li>
      <button type="button" className="picker__tile" title={data.altVi || id} aria-pressed={refusal === undefined ? open : undefined} aria-disabled={Boolean(refusal)} onClick={refusal ? undefined : onOpen}
        {...(photo && givesPhoto({ ...data, id }))}>
        {face ? <img src={smallOf(face)} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="library__blank">{video && "Video"}</span>}
        <span>{data.altVi || id}</span>
        {refusal && <small>{refusal}</small>}
        <small>{[video && `Video${data.duration ? ` ${Math.round(data.duration)} giây` : ""}`, usedByCount ? `${usedByCount} chỗ dùng` : "Chưa dùng"].filter(Boolean).join(" · ")}</small>
        {labelsOf(item).map(({ text, tone }) => <Badge key={text} tone={tone}>{text}</Badge>)}
      </button>
    </li>
  );
}

export function MediaManager() {
  useTaxonomy(); // the names in "Theo trang"
  const [ask, setAsk] = useState<Ask>({ text: "" });
  const { ids, busy, problem, now: searchNow } = useSearch(ask);
  const [filter, setFilter] = useState("");
  const [within, setWithin] = useState("");
  const thumb = useThumb();
  const [open, setOpen] = useState<Item>();
  const [seen, setSeen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const { items, next, done, late, failed, turn, read, put } = useLibrary(ids, filter, within, seen, () => panel.current!.checkVisibility({ visibilityProperty: true }));
  const queue = useQueue(() => void read("refresh"));
  useShown("media", () => (seen ? void read("refresh") : setSeen(true)));
  // The open one stays when a search or a new first page leaves it out: what is typed in it is not saved yet.
  const now = open && items.find(({ id }) => id === open.id);
  if (now && now !== open) setOpen(now);
  // Another media for the open one: the whole library to choose from, then the grid as it was.
  const [swap, setSwap] = useState<Swap & { back: () => void }>();
  const replace = async (uses: Swap["uses"], only?: Swap["only"]) => {
    const from = document.activeElement as HTMLElement;
    const started = await startSwap({ old: open!, uses, only });
    if (!started) return;
    if (!from.isConnected) return endSwap(uses); // the user went on meanwhile
    const show = (words: Ask, by: string, page: string, now?: typeof swap) => flushSync(() => { setAsk(words); setFilter(by); setWithin(page); setSwap(now); });
    show({ text: "" }, "", "", { ...started, back: () => { endSwap(uses); show(ask, filter, within); (from.isConnected ? from : search.current!).focus(); } });
    search.current!.focus();
  };
  const take = async (item: Item) => { if (await finishSwap(swap!, item)) swap!.back(); };
  // A photo to look for, in place of the words; what was typed while it was read stays.
  const look = async (file: File) => {
    const { base64 } = await prepareImage(file);
    setAsk((later) => (later === ask ? base64 ? { text: "", shot: base64 } : { ...ask, problem: "Không đọc được ảnh này, dùng JPEG, PNG hoặc WebP dưới 25 MB." } : later));
  };
  const close = (trashed = false) => {
    const tile = trashed ? null : panel.current!.querySelector<HTMLElement>(".library__list [aria-pressed=true]"); // where the user was in the grid
    (tile ?? search.current!).focus();
    setOpen(undefined);
  };
  return (
    <div className="library" ref={panel} role="group" aria-label="Thư viện media"
      onDragOver={(event) => { if (hasFiles(event)) event.preventDefault(); }}
      onDrop={(event) => { if (hasFiles(event)) { event.preventDefault(); queue.add(event.dataTransfer.files); } }}>
      <div className="library__bar">
        <p className="library__swap" role="status">{swap && `Chọn media thay cho "${swap.old.data.altVi || swap.old.id}"${!swap.only && swap.uses.length > 1 ? ` ở ${swap.uses.length} bản ghi` : ` ở ${titleOf(swap.uses[0])}`}`}</p>
        {swap && <Button size="s" icon="x" label="Thôi" onClick={swap.back} />}
        {ask.shot && <span className="library__shot"><img src={`data:image/jpeg;base64,${ask.shot}`} alt="Ảnh đang dùng để tìm" /><Button kind="ghost" size="s" icon="x" iconOnly label="Bỏ ảnh tìm" onClick={() => { setAsk({ text: "" }); search.current!.focus(); }} /></span>}
        <input ref={search} className="search" type="search" placeholder="Tên, mô tả, hoặc dán ảnh" aria-label="Tìm media" value={ask.text} onChange={({ target }) => setAsk({ text: target.value })}
          onKeyDown={({ key, repeat, nativeEvent }) => { if (key === "Enter" && !repeat && !nativeEvent.isComposing) searchNow(); }}
          onPaste={(event) => { if (event.clipboardData.files.length && !event.clipboardData.getData("text/plain")) { event.preventDefault(); void look(event.clipboardData.files[0]); } }}
          onDrop={(event) => { if (hasFiles(event)) { event.preventDefault(); event.stopPropagation(); void look(event.dataTransfer.files[0]); } }} />
        <Button icon="image" iconOnly label="Tìm bằng ảnh" onClick={() => camera.current!.click()} />
        <input ref={camera} type="file" hidden accept="image/*" aria-label="Ảnh để tìm" onChange={({ target }) => { void look(target.files![0]); target.value = ""; }} />
        <select aria-label="Lọc media" value={filter} onChange={(event) => setFilter(event.target.value)}>
          {Object.entries(FILTERS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <select aria-label="Theo trang" value={within} onChange={(event) => setWithin(event.target.value)}>
          <option value="">Mọi trang</option>
          {pagesWithMedia().map(({ key, name, level, at }) => <option key={key} value={at}>{"\u2003".repeat(level) + name}</option>)}
        </select>
        <Button kind="primary" icon="upload" label="Chọn từ máy" onClick={() => picker.current!.click()} />
        <input ref={picker} type="file" multiple hidden accept={TYPES.join()} aria-label="File ảnh, video" onChange={({ target }) => { queue.add(target.files!); target.value = ""; }} />
        <label>Cỡ ảnh nhỏ<input type="range" min={THUMB.min} max={THUMB.max} step={4} value={thumb} onChange={({ target }) => setThumb(target.valueAsNumber)} /></label>
      </div>
      <div className="library__scroll">
        <Queue {...queue} drop={(one) => { search.current!.focus(); queue.drop(one); }} />
        <div hidden={Boolean(swap)}>{open && <Detail key={open.id} item={open} onChange={(data) => {
          if (data) {
            put(open.id, data);
            setOpen({ ...open, data });
          }
          void read("refresh");
        }} onReplace={(uses, only) => void replace(uses, only)} onClose={close} />}</div>
        <p className="library__says note" role="status">{failed ? "Chưa tải được thư viện." : [ask.problem ?? problem, busy ? "Đang tìm theo nghĩa." : !late && (items.length ? ids !== null && `${items.length}${next ? "+" : ""} media phù hợp.` : !next && "Không có media phù hợp. Kéo ảnh hoặc video từ máy vào đây để tải lên.")].filter(Boolean).join(" ")}</p>
        {failed && <button type="button" className="link" onClick={() => { search.current!.focus(); void read("start"); }}>Thử lại</button>}
        {!done && !failed && <Loading rows={12} className="library__list" />}
        <ul className="library__list" style={{ "--thumb": `${thumb}px` } as CSSProperties}>
          {items.map((item) => <Tile key={item.id} item={item} open={!swap && item.id === open?.id} refusal={swap && refusalOf(item, swap)} onOpen={() => (swap ? void take(item) : item.id === open?.id ? close() : setOpen(item))} />)}
          {next && !failed && <More key={`${next} ${turn}`} load={() => read("more", next)} />}
        </ul>
      </div>
    </div>
  );
}
