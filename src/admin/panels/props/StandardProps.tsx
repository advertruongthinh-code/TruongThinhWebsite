import { useEffect, useRef, useState } from "react";
import type { Media, SlotValue } from "../../../cms/contract.ts";
import { cropTo } from "../../../cms/page-model.ts";
import { slotName } from "../../../cms/site-model.ts";
import { SLOTS } from "../../../cms/slots.generated.ts";
import { usePhoto } from "../../canvas/photo.ts";
import { takesPhoto } from "../../media/drop.ts";
import { selectBlock } from "../../state.js";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { nameOf } from "../content-records.ts";
import { Alt } from "./CardProps.tsx";
import { nameOfImage, Picker, thumbOf } from "./MediaTab.tsx";
import { edit, session, setView, type Open } from "./page.ts";
import { Head } from "./SiteProps.tsx";

type Slots = Record<string, SlotValue>;
const sectionOf = (id: string) => id.split(".")[0];
const isEmpty = (kind: string, value: SlotValue) => (kind === "text" ? !value.vi?.trim() : !value.src && !value.mediaId);
// A section goes by its heading, one without a heading by its first words.
const titleOf = (ids: string[], slots: Slots) => {
  const text = (id?: string) => (id && slots[id].vi) || "";
  return (text(ids.find((id) => /\.title/.test(id))) || ids.map(text).filter(Boolean).join(" ") || "Ảnh lớn").replace(/\*/g, "").replace(/\s+/g, " ");
};

// Thuộc tính panel of a standard page (cms-editor R6): its slots by section, one section open at a time. A slot clicked on the preview opens
// its section and takes the focus, which stays on the crop frame when that opened; a field with the focus shows its slot on the preview.
export function StandardProps({ page: { record, data, mediaById, block, problems, swap } }: { page: Open<"page-copy"> }) {
  const slot = typeof block === "string" ? block : null;
  const [open, setOpen] = useState<string | null>(null);
  const [seen, setSeen] = useState(slot);
  if (slot !== seen) {
    setSeen(slot);
    if (slot) setOpen(sectionOf(slot));
  }
  const [asked, setAsked] = useState(swap);
  if (swap !== asked) {
    setAsked(swap);
    if (swap) setOpen(sectionOf(swap.block as string));
  }
  const root = useRef<HTMLDivElement>(null);
  const cropping = usePhoto() !== null;
  useEffect(() => {
    const at = slot && root.current!.querySelector(`[data-slot-field="${CSS.escape(slot)}"]`);
    if (at && cropping) at.scrollIntoView({ block: "nearest" });
    else if (at && !at.contains(document.activeElement)) at.querySelector<HTMLElement>("textarea, button")?.focus();
  }, [slot]);

  const kinds = SLOTS[record.id];
  const slots: Slots = data.slots;
  const ids = Object.keys(kinds).filter((id) => slots[id]);
  const empty = ids.filter((id) => isEmpty(kinds[id].kind, slots[id]));
  const errorAt = (field: string) => problems.find((problem) => problem.field === field)?.text;
  return (
    <div ref={root}>
      <Head title={nameOf("page-copy", record)} missing={problems.length} help="Bấm một chữ hay một ảnh trên xem trước để tới đúng ô của nó. Chữ nằm giữa hai dấu * là chữ nghiêng." />
      {empty.length > 0 && (
        <div className="warn">
          {`${empty.length} chỗ đang hiện chữ mẫu trên site: `}
          {empty.map((id, index) => <span key={id}>{index > 0 && ", "}<button type="button" className="link" onClick={() => selectBlock(id)}>{slotName(id)}</button></span>)}
        </div>
      )}
      {[...Map.groupBy(ids, sectionOf)].map(([section, own]) => (
        <section key={section} className="slots">
          <button type="button" className="slots__toggle" aria-expanded={open === section} onClick={() => setOpen(open === section ? null : section)}>
            <span className="media-row__name">{section === "hero" ? "Đầu trang" : titleOf(own, slots)}</span>
            {own.some((id) => errorAt(id) || errorAt(`${id}.en`)) && <span className="field__error">Thiếu</span>}
          </button>
          {open === section && own.map((id) => {
            const kind = kinds[id];
            const value = slots[id];
            const rows = kind.kind === "text" && kind.marks === "body" ? 5 : (value.vi ?? "").length > 60 ? 3 : 1;
            return (
              <div key={id} className="slots__slot" data-slot-field={id} onFocus={() => { if (slot !== id) selectBlock(id); }}>
                {kind.kind === "text"
                  ? (["vi", "en"] as const).map((side) => {
                    const name = side === "en" ? `${id}.en` : id;
                    return <Field key={side} name={name} label={`${slotName(id)} (${side.toUpperCase()})`} rows={rows} value={value[side] ?? ""} error={errorAt(name)} onInput={(typed) => edit(["slots", id, side], typed)} />;
                  })
                  : <Photo id={id} label={slotName(id)} value={value} ratio={kind.ratio ?? 1} picking={swap?.block === id} name={nameOfImage(value, mediaById)} media={mediaById.get(value.mediaId)} error={errorAt(id) ?? errorAt(`${id}.en`)} />}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

function Photo({ id, label, value, ratio, picking, name, media, error }: { id: string; label: string; value: SlotValue; ratio: number; picking: boolean; name: string; media?: Media; error?: string }) {
  const setPicking = (on: boolean) => setView({ swap: on ? { block: id, nth: 0 } : null });
  const put = (next: SlotValue) => session.mutate((draft) => { (draft.data as unknown as { slots: Slots }).slots[id] = next; });
  const pick = (record: Media) => {
    session.addMediaRecord(record);
    put({ mediaId: record.id, crop: cropTo(record, ratio) });
    setPicking(false);
  };
  const has = !isEmpty("media", value);
  return (
    <div data-field={id} {...takesPhoto(pick)}>
      <p className="slots__label">{label}</p>
      <div className="media-row media-row--slot">
        {has ? <img className="media-row__thumb" src={thumbOf(value)} alt="" loading="lazy" /> : <span className="media-row__thumb" />}
        <span className="media-row__name" title={name}>{has ? name : "Chưa có ảnh"}</span>
        <Button size="s" kind="ghost" label={picking ? "Thôi" : has ? "Đổi ảnh" : "Chọn ảnh"} aria-expanded={picking} onClick={() => setPicking(!picking)} />
        {has && <Button size="s" kind="ghost" icon="x" iconOnly label={`Gỡ ${label.toLowerCase()}`} onClick={() => put({})} />}
      </div>
      {error && <p className="field__error">{error}</p>}
      {media && !value.legacySrc && <Alt media={media} />}
      {picking && <Picker autoFocus onPick={pick} />}
    </div>
  );
}
