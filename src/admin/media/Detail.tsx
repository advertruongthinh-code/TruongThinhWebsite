import { useEffect, useRef, useState } from "react";
import type { Media, RecordType } from "../../cms/contract.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { mediaPlaces } from "../../cms/media-ref.ts";
import { call } from "../api.js";
import { goTo, trashRecord } from "../app/record.ts";
import { toast } from "../app/store.ts";
import { drafts } from "../drafts.js";
import { whereabouts } from "../panels/content-tree.ts";
import { Alt } from "../panels/props/CardProps.tsx";
import { fileOf } from "../panels/props/media-parts.tsx";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Loading } from "../ui/Loading.tsx";
import { labelsOf, titleOf, type Item, type Use } from "./library.ts";
import { isOpen, mayShareAll } from "./replace.ts";

const bytes = (size: number) => (size < 1e6 ? `${Math.ceil(size / 1000)} KB` : `${(size / 1e6).toFixed(1).replace(".", ",")} MB`);

/** Opens a record at one place of the media. The user's own draft may show another one there. */
const goToUse = ({ type, id }: Use, { name: _, ...to }: Use["places"][number], mediaId: string) => goTo({ type, id, place: (data) => {
  const there = mediaPlaces(type as RecordType, data).find(({ place }) => place.block === to.block && place.nth === to.nth && place.field === to.field);
  if (there?.ref.mediaId !== mediaId) toast("Ảnh ở đây đã đổi trong nháp.");
  return to;
} });

type Replace = (uses: Use[], only?: Use["places"][number]) => void;
function UseOf({ use, mediaId, onReplace }: { use: Use; mediaId: string; onReplace: Replace }) {
  const { type, id, places, status } = use;
  const opens = type !== "media" && status !== "trashed";
  return (
    <li>
      <p>
        {type === "media" ? `Ảnh bìa của video ${use.name || id}` : titleOf(use)}{" "}
        {status === "trashed" && <Badge>Trong thùng rác</Badge>}
        {drafts.sync(recordKey(type, id)) && <Badge tone="warn">Có nháp</Badge>}
      </p>
      {opens && (
        <ul>
          {places.map((place, index) => (
            <li key={index}>
              <button type="button" className="link" aria-label={place.name ? undefined : `Mở ${titleOf(use)}`} onClick={() => void goToUse(use, place, mediaId)}>{place.name || "Mở"}</button>
              {isOpen(use, place) && <Button size="s" kind="ghost" label={`Thay ở chỗ này: ${[titleOf(use), place.name].filter(Boolean).join(", ")}`} short="Thay ở chỗ này" onClick={() => onReplace([use], place)} />}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** One media of the library (cms-editor-media R1). `onChange`: the library has to be read again, `saved` is what it says now. */
export function Detail({ item, onChange, onReplace, onClose }: { item: Item; onReplace: Replace; onChange: (saved?: Media) => void; onClose: (trashed?: boolean) => void }) {
  const { id, data, usedByCount, variant } = item;
  const [uses, setUses] = useState<Use[]>();
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [trashing, setTrashing] = useState(false);
  const node = useRef<HTMLElement>(null);
  useEffect(() => node.current!.focus(), []); // it is over the grid, maybe far from the tile
  useEffect(() => {
    let gone = false;
    void call("get", { query: { type: "media", id } }).then(({ error, data: { usedBy } }) => {
      if (gone) return;
      setFailed(Boolean(error));
      setUses(error ? undefined : (usedBy as Use[]).toSorted((a, b) => whereabouts(a.type, a).turn - whereabouts(b.type, b).turn));
    });
    return () => { gone = true; };
  }, [id, usedByCount, tries]);
  const name = data.altVi || id;
  const open = (uses ?? []).filter((use) => use.places.some((place) => isOpen(use, place)));
  const count = open.reduce((sum, use) => sum + use.places.filter((place) => isOpen(use, place)).length, 0);
  const why = labelsOf(item).find((label) => label.why)?.why;
  async function retry() {
    node.current!.focus(); // the button goes
    const { error } = await call("retry-variant", { body: { key: variant!.key } });
    if (error && error !== "not-error") return toast("Chưa thử lại được. Thử lại sau.");
    onChange();
  }
  function saved(now: Media) {
    const { activeElement } = document;
    if (node.current!.contains(activeElement) && !activeElement!.matches("input, textarea")) node.current!.focus(); // the button goes
    onChange(now);
  }
  return (
    <section ref={node} tabIndex={-1} className="media-detail" aria-label={`Chi tiết ${name}`}>
      {data.kind === "video" ? <video src={fileOf(id)} controls preload="metadata" /> : <img src={fileOf(id)} alt={data.altVi} />}
      <div>
        <p className="media-detail__name">{id}</p>
        <p className="note">{`${data.width} × ${data.height} px · ${bytes(data.bytes)}`}</p>
        {why && <p className="warn" role="status">{`${why}. `}<button type="button" className="link" onClick={retry}>Thử lại</button></p>}
        <h3>Đang dùng ở</h3>
        {uses?.length === 0 && <p className="note">Chưa chỗ nào dùng.</p>}
        {!uses && (failed ? <p className="note"><span role="alert">Chưa đọc được chỗ dùng.</span> <button type="button" className="link" onClick={() => { node.current!.focus(); setFailed(false); setTries(tries + 1); }}>Thử lại</button></p> : <Loading rows={1} />)}
        {count > 1 && mayShareAll(open) && <Button size="s" label={`Thay ở mọi chỗ đang dùng (${count})`} onClick={() => onReplace(open)} />}
        <ul className="media-detail__uses">
          {uses?.map((use) => <UseOf key={`${use.type}/${use.id}`} use={use} mediaId={id} onReplace={onReplace} />)}
        </ul>
        {uses && uses.length > 0 && <p className="note">Gỡ media khỏi các chỗ này trước khi xóa.</p>}
        <Alt key={id} tagged media={{ ...data, id }} onSaved={saved} />
        <div className="media-detail__does">
          <Button label="Đóng" onClick={() => onClose()} />
          <Button kind="danger" icon="trash-2" label="Đưa vào thùng rác" disabled={!uses || uses.length > 0} onClick={() => setTrashing(true)} />
        </div>
      </div>
      {trashing && <Confirm text={`"${name}" vào thùng rác, khôi phục được trong 30 ngày.`} stay="Giữ lại" go="Đưa vào thùng rác" onGo={async () => { if (await trashRecord({ type: "media", id })) onClose(true); }} onClose={() => setTrashing(false)} />}
    </section>
  );
}
