import { useEffect, useRef, useState } from "react";
import type { Media } from "../../cms/contract.ts";
import { call } from "../api.js";
import { openRecord, trashRecord } from "../app/record.ts";
import { toast } from "../app/store.ts";
import { focusPanel } from "../dock/controller.ts";
import { session } from "../drafts.js";
import { kindOf, nameOf } from "../panels/content-records.ts";
import { Alt } from "../panels/props/CardProps.tsx";
import { fileOf } from "../panels/props/MediaTab.tsx";
import { selectBlock } from "../state.js";
import { Button } from "../ui/Button.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Loading } from "../ui/Loading.tsx";
import { labelsOf, type Item } from "./library.ts";

interface Use { type: string; id: string; name: string | null; page: string | null }

const bytes = (size: number) => (size < 1e6 ? `${Math.ceil(size / 1000)} KB` : `${(size / 1e6).toFixed(1).replace(".", ",")} MB`);

/** Opens a record that shows the media, at the block with it. */
async function goToUse({ type, id }: Use, mediaId: string) {
  if (!await openRecord(type, id)) return;
  focusPanel("record");
  const blocks: unknown[] = session.state.data?.blocks ?? [];
  const at = blocks.findIndex((block) => JSON.stringify(block).includes(`"mediaId":${JSON.stringify(mediaId)}`));
  if (at >= 0) selectBlock(at);
}

/** One media of the library (cms-editor-media R1). `onChange`: the library has to be read again, `saved` is what it says now. */
export function Detail({ item, onChange, onClose }: { item: Item; onChange: (saved?: Media) => void; onClose: (trashed?: boolean) => void }) {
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
      setUses(error ? undefined : usedBy);
    });
    return () => { gone = true; };
  }, [id, usedByCount, tries]);
  const name = data.altVi || id;
  const why = labelsOf(item).find((label) => label.why)?.why;
  async function retry() {
    const { error } = await call("retry-variant", { body: { key: variant!.key } });
    if (error && error !== "not-error") return toast("Chưa thử lại được. Thử lại sau.");
    onChange();
  }
  return (
    <section ref={node} tabIndex={-1} className="media-detail" aria-label={`Chi tiết ${name}`}>
      {data.kind === "video" ? <video src={fileOf(id)} controls preload="metadata" /> : <img src={fileOf(id)} alt={data.altVi} />}
      <div>
        <p className="media-detail__name">{id}</p>
        <p className="note">{`${data.width} × ${data.height} px · ${bytes(data.bytes)}`}</p>
        {why && <p className="warn" role="status">{`${why}. `}<button type="button" className="link" onClick={retry}>Thử lại</button></p>}
        <Alt key={id} tagged media={{ ...data, id }} onSaved={onChange} />
        <h3>Đang dùng ở</h3>
        {uses?.length === 0 && <p className="note">Chưa chỗ nào dùng.</p>}
        {!uses && (failed ? <p className="note">Chưa đọc được chỗ dùng. <button type="button" className="link" onClick={() => { setFailed(false); setTries(tries + 1); }}>Thử lại</button></p> : <Loading rows={1} />)}
        <ul className="media-detail__uses">
          {uses?.map((use) => (
            <li key={`${use.type}/${use.id}`}>
              {use.type === "media" ? `Video ${use.id}` : <button type="button" className="link" onClick={() => goToUse(use, id)}>{nameOf(use.type, use)}</button>}
              <small>{kindOf(use.type)}</small>
            </li>
          ))}
        </ul>
        {uses && uses.length > 0 && <p className="note">Gỡ media khỏi các chỗ này trước khi xóa.</p>}
        <div className="media-detail__does">
          <Button label="Đóng" onClick={() => onClose()} />
          <Button kind="danger" icon="trash-2" label="Đưa vào thùng rác" disabled={!uses || uses.length > 0} onClick={() => setTrashing(true)} />
        </div>
      </div>
      {trashing && <Confirm text={`"${name}" vào thùng rác, khôi phục được trong 30 ngày.`} stay="Giữ lại" go="Đưa vào thùng rác" onGo={async () => { if (await trashRecord({ type: "media", id })) onClose(true); }} onClose={() => setTrashing(false)} />}
    </section>
  );
}
