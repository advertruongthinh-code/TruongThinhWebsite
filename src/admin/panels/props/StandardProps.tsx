import { Fragment } from "react";
<<<<<<< HEAD
import { textKindOf } from "../../../../scripts/site/slots.mjs";
=======
>>>>>>> origin/main
import type { Media, SlotValue } from "../../../cms/contract.ts";
import { sectionName, sectionOf } from "../../../cms/place-names.ts";
import { putMedia } from "../../../cms/replace-media.ts";
import type { MarksKind } from "../../../cms/inline-marks.ts";
import { slotName } from "../../../cms/site-model.ts";
import { SLOTS } from "../../../cms/slots.generated.ts";
import { showPhoto } from "../../canvas/preview.ts";
import { canvasNow } from "../../canvas/store.ts";
import { mainOf } from "../../canvas/views.ts";
import { takesPhoto } from "../../media/drop.ts";
import { select } from "../../state.js";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { Alt, Hint } from "./CardProps.tsx";
import { endSwap, nameOfImage, Picker, thumbOf } from "./media-parts.tsx";
import { edit, session, setView, type Open } from "./page.ts";
<<<<<<< HEAD
import { TextPair } from "./TextTools.tsx";
=======
>>>>>>> origin/main

type Slots = Record<string, SlotValue>;
export const isEmpty = (kind: string, value: SlotValue) => (kind === "text" ? !value.vi?.trim() : !value.src && !value.mediaId);

/** The text or the photo that is selected on a standard page (cms-editor R6). */
export function SlotPicked({ page: { record, data, mediaById, place, problems, swap } }: { page: Open<"page-copy"> }) {
  const id = String((swap ?? place)?.block);
  const kind = SLOTS[record.id][id];
  const value: SlotValue | undefined = (data.slots as Slots)[id];
  if (!kind || !value) return <Hint />;
  const errorAt = (field: string) => problems.find((problem) => problem.field === field)?.text;
  const rows = kind.kind === "text" && kind.marks === "body" ? 5 : (value.vi ?? "").length > 60 ? 3 : 1;
  return (
    <Fragment key={id}>
      <h3>{`${sectionName(record.id, data.slots, sectionOf(id))} · ${slotName(id)}`}</h3>
      {kind.kind === "text"
<<<<<<< HEAD
        ? <TextPair kind={textKindOf(id) as MarksKind} name={id}>{(["vi", "en"] as const).map((side) => {
          const name = side === "en" ? `${id}.en` : id;
          return <Field key={side} name={name} label={`${slotName(id)} (${side.toUpperCase()})`} rows={rows} value={value[side] ?? ""} error={errorAt(name)} onInput={(typed) => edit(["slots", id, side], typed)} />;
        })}</TextPair>
=======
        ? (["vi", "en"] as const).map((side) => {
          const name = side === "en" ? `${id}.en` : id;
          return <Field key={side} name={name} label={`${slotName(id)} (${side.toUpperCase()})`} help={side === "vi" ? "Chữ nằm giữa hai dấu * là chữ nghiêng." : undefined} rows={rows} value={value[side] ?? ""} error={errorAt(name)} onInput={(typed) => edit(["slots", id, side], typed)} />;
        })
>>>>>>> origin/main
        : <Photo id={id} label={slotName(id)} value={value} picking={swap?.block === id} name={nameOfImage(value, mediaById)} media={mediaById.get(value.mediaId)} error={errorAt(id) ?? errorAt(`${id}.en`)} />}
    </Fragment>
  );
}
/** The places of a standard page that still show what the template has. */
export function Samples({ page: { record, data } }: { page: Open<"page-copy"> }) {
  const empty = Object.entries(SLOTS[record.id]).filter(([id, { kind }]) => data.slots[id] && isEmpty(kind, data.slots[id]));
  return empty.length > 0 && (
    <div className="warn">
      {`${empty.length} chỗ đang hiện chữ mẫu trên site: `}
      {empty.map(([id], index) => <span key={id}>{index > 0 && ", "}<button type="button" className="link" onClick={() => select({ block: id }, { focus: true })}>{slotName(id)}</button></span>)}
    </div>
  );
}

function Photo({ id, label, value, picking, name, media, error }: { id: string; label: string; value: SlotValue; picking: boolean; name: string; media?: Media; error?: string }) {
  const setPicking = (on: boolean) => setView({ swap: on ? { block: id, nth: 0 } : null });
  const put = (next: SlotValue) => session.mutate((draft) => { (draft.data as unknown as { slots: Slots }).slots[id] = next; });
  const pick = (record: Media) => {
    session.addMediaRecord(record);
    session.mutate((draft) => putMedia(draft, [{ block: id }], record));
    endSwap(id);
  };
  const has = !isEmpty("media", value);
  return (
    <div data-field={id} {...takesPhoto(pick)}>
      <div className="media-row media-row--slot">
        {has ? <img className="media-row__thumb" src={thumbOf(value)} alt="" loading="lazy" /> : <span className="media-row__thumb" />}
        <span className="media-row__name" title={name}>{has ? name : "Chưa có ảnh"}</span>
        <Button size="s" kind="ghost" label={picking ? "Thôi" : has ? "Đổi ảnh" : "Chọn ảnh"} aria-expanded={picking} onClick={() => setPicking(!picking)} />
        {has && media && media.kind !== "video" && <Button size="s" kind="ghost" icon="crop" iconOnly label={`Cắt ${label.toLowerCase()}`} onClick={() => showPhoto({ view: mainOf(canvasNow()) ?? canvasNow().views[0].id, block: id, nth: 0 })} />}
        {has && <Button size="s" kind="ghost" icon="x" iconOnly label={`Gỡ ${label.toLowerCase()}`} onClick={() => { put({}); endSwap(id); }} />}
      </div>
      {error && <p className="field__error">{error}</p>}
      {media && !value.legacySrc && <Alt key={media.id} media={media} />}
      {picking && <Picker autoFocus onPick={pick} />}
    </div>
  );
}
