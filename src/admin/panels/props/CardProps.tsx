import { useState, type ReactNode } from "react";
import { addCardMedia, frameOf, setCardCrop, setCardFrame, setCardMedia, setCardProducts, swapCardMedia, videoFrame } from "../../../cms/card-model.ts";
import type { CardData, CardMedia, Media } from "../../../cms/contract.ts";
import { CARD_RATIOS, ratioLabel, type Ratio } from "../../../cms/ratios.ts";
import { ADVERTISING_TAG_REGISTRY } from "../../../site/advertising-products/photo-tags.mjs";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../../site/advertising-products/taxonomy.mjs";
import { call } from "../../api.js";
import { openCardPhoto } from "../../canvas/photo.ts";
import { takesPhoto } from "../../media/drop.ts";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { endSwap, nameOfImage, pick, Picker, Row } from "./MediaTab.tsx";
import { edit, inputOf, session, setView, swapNow, type Card } from "./page.ts";

const change = (fn: (data: CardData, mediaById: Card["mediaById"]) => void) => session.mutate((draft) => fn(draft.data as unknown as CardData, draft.mediaById));
type Tag = { id: string; group: string; productId?: string; labelVi: string };
const TAGS: readonly Tag[] = ADVERTISING_TAG_REGISTRY;
const labelOf = (list: readonly { id: string; labelVi: string }[], id: string) => list.find((entry) => entry.id === id)?.labelVi ?? id;

/** The products by cluster, for a select. */
export const ProductOptions = ({ without = [] }: { without?: string[] }) => ADVERTISING_CLUSTERS.map((cluster) => (
  <optgroup key={cluster.id} label={cluster.labelVi}>
    {ADVERTISING_PRODUCTS.filter((product) => product.cluster === cluster.id && !without.includes(product.id)).map((product) => <option key={product.id} value={product.id}>{product.labelVi}</option>)}
  </optgroup>
));

// Thuộc tính panel of an Advertising card (cms-editor-media R6), in the order of the work.
export function CardProps({ card }: { card: Card }) {
  const { data, problems } = card;
  const errorAt = (name: string) => problems.find((problem) => inputOf(problem) === name)?.text;
  const text = (label: string, field: "title" | "description", rows?: number) => (["Vi", "En"] as const).map((side) => {
    const name = side === "En" ? `${field}.en` : field;
    return <Field key={side} label={`${label} (${side.toUpperCase()})`} name={name} rows={rows} value={data[`${field}${side}`] ?? ""} error={errorAt(name)} onInput={(value) => edit([`${field}${side}`], value)} />;
  });
  return (
    <>
      <div className="props__head">
        <h3>Card quảng cáo</h3>
        {problems.length > 0 && <Badge tone="warn" icon="triangle-alert">{`Thiếu ${problems.length}`}</Badge>}
      </div>
      {text("Tên", "title")}
      {text("Mô tả", "description", 6)}
      <Products data={data} error={errorAt("productIds")} />
      <Tags data={data} error={errorAt("tagIds")} />
      <Frame data={data} error={errorAt("frame")} />
      <CardMediaList card={card} error={errorAt("mediaItems")} />
    </>
  );
}

export const Part = ({ title, name, help, error, children }: { title: string; name: string; help?: string; error?: string; children: ReactNode }) => (
  <section className="block-fields" data-field={name}>
    <h3>{title}{help && <Help about={title.toLowerCase()}>{help}</Help>}</h3>
    {children}
    {error && <p className="field__error">{error}</p>}
  </section>
);

// A choice and the button that adds it: a select alone would add on every arrow key.
export function Adder({ label, children, onAdd }: { label: string; children: ReactNode; onAdd: (id: string) => void }) {
  const [chosen, setChosen] = useState("");
  return (
    <form className="adder field" onSubmit={(event) => { event.preventDefault(); if (chosen) onAdd(chosen); setChosen(""); }}>
      <select aria-label={label} value={chosen} onChange={(event) => setChosen(event.target.value)}><option value="">{label}</option>{children}</select>
      <Button type="submit" icon="plus" label="Thêm" disabled={!chosen} />
    </form>
  );
}

function Products({ data, error }: { data: CardData; error?: string }) {
  const ids = data.productIds ?? [];
  const set = (next: string[]) => change((draft) => setCardProducts(draft, next));
  return (
    <Part title="Sản phẩm" name="productIds" help="Sản phẩm chính quyết định cụm của card trên trang Quảng cáo." error={error}>
      <ul className="picks">{ids.map((id, index) => (
        <li key={id}>
          <span>{labelOf(ADVERTISING_PRODUCTS, id)}</span>
          {index === 0 ? <Badge>Chính</Badge> : <Button size="s" kind="ghost" label="Đặt làm chính" onClick={() => set([id, ...ids.filter((other) => other !== id)])} />}
          {ids.length > 1 && <Button size="s" kind="ghost" icon="x" iconOnly label={`Bỏ ${labelOf(ADVERTISING_PRODUCTS, id)}`} onClick={() => set(ids.filter((other) => other !== id))} />}
        </li>
      ))}</ul>
      <Adder label="Thêm sản phẩm" onAdd={(id) => set([...ids, id])}><ProductOptions without={ids} /></Adder>
    </Part>
  );
}

// The group and framing tags follow the main product and the frame (deriveCard), so only the others are chosen here. A tag the site does
// not know stops its build: the list has the ones of the card's products.
function Tags({ data, error }: { data: CardData; error?: string }) {
  const tags = data.tagIds ?? [];
  const known = TAGS.filter(({ id, group, productId }) => !tags.includes(id) && (group === "use" || (group === "variant" && data.productIds?.includes(productId!))));
  const set = (next: string[]) => change((draft) => { draft.tagIds = next; });
  return (
    <Part title="Tag" name="tagIds" help="Loại cụ thể của sản phẩm, dùng cho tìm kiếm và card liên quan." error={error}>
      <ul className="picks">{tags.filter((id) => !/^(group|format)-/.test(id)).map((id) => (
        <li key={id}><span>{labelOf(TAGS, id)}</span><Button size="s" kind="ghost" icon="x" iconOnly label={`Bỏ ${labelOf(TAGS, id)}`} onClick={() => set(tags.filter((other) => other !== id))} /></li>
      ))}</ul>
      {known.length > 0 && <Adder label="Thêm tag" onAdd={(id) => set([...tags, id])}>{known.map(({ id, labelVi }) => <option key={id} value={id}>{labelVi}</option>)}</Adder>}
    </Part>
  );
}

export const Frames = ({ current, disabled, onChoose }: { current?: Ratio; disabled?: boolean; onChoose: (ratio: Ratio) => void }) => (
  <div className="frames">{CARD_RATIOS.map((ratio) => (
    <button key={ratioLabel(ratio)} type="button" className="chip" aria-pressed={ratio === current} disabled={disabled} onClick={() => onChoose(ratio)}>{ratioLabel(ratio)}</button>
  ))}</div>
);

function Frame({ data, error }: { data: CardData; error?: string }) {
  const items = data.mediaItems ?? [];
  return (
    <Part title="Khung card" name="frame" help="Mọi media của card dùng chung một khung. Đổi khung thì mọi media về vùng cắt lớn nhất ở giữa." error={error}>
      <Frames current={frameOf(items)} disabled={!items.length || Boolean(videoFrame(items))} onChoose={(ratio) => change((draft, mediaById) => setCardFrame(draft, ratio, mediaById))} />
      {!items.length && <p className="note">Thêm media trước rồi chọn khung.</p>}
      {videoFrame(items) && <p className="note">Video không cắt được, nên card giữ khung của video. Gỡ video để đổi khung.</p>}
    </Part>
  );
}

/** Under a photo of a card. Without `onCrop` it has no original of its own to cut from. */
export const PhotoActions = ({ cover, onCover, onCrop }: { cover: boolean; onCover: () => void; onCrop?: () => void }) => (
  <div className="media-row__does">
    {cover ? <Badge>Bìa</Badge> : <Button size="s" kind="ghost" label="Đặt làm bìa" onClick={onCover} />}
    {onCrop && <Button size="s" kind="ghost" icon="crop" label="Cắt ảnh" onClick={onCrop} />}
  </div>
);

function CardMediaList({ card: { data, mediaById, picking, swap }, error }: { card: Card; error?: string }) {
  const items = data.mediaItems ?? [];
  const frame = frameOf(items);
  const setList = (list: CardMedia[]) => change((draft) => setCardMedia(draft, list));
  const add = async (record: Media) => {
    if (await pick(record)) change((draft) => addCardMedia(draft, record));
  };
  const used = new Set(items.map(({ mediaId }) => mediaId));
  const swapped = swap && items[swap.nth];
  if (swapped) {
    const put = async (record: Media) => {
      if (!await pick(record) || swapNow() !== swap) return;
      change((draft) => swapCardMedia(draft, swap.nth, record));
      endSwap(`mediaItems.${swap.nth}`);
    };
    return (
      <Part title="Media của card" name={`mediaItems.${swap.nth}`}>
        <div {...takesPhoto(put, used)}>
          <p className="props__line">{`Chọn media thay cho "${nameOfImage(swapped, mediaById)}"`}</p>
          <Button label="Bỏ" icon="x" onClick={() => endSwap(`mediaItems.${swap.nth}`)} />
          <Picker autoFocus videos={frame && [frame]} onPick={put} used={used} />
        </div>
      </Part>
    );
  }
  return (
    <Part title={`Media của card · ${items.length}`} name="mediaItems" help="Kéo để đổi thứ tự. Video chỉ có trong danh sách chọn khi đúng khung của card." error={error}>
      <div {...takesPhoto(add, used)}>
        <ol className="media-list">{items.map((item, index) => {
          const media = mediaById.get(item.mediaId);
          return (
            <Row key={item.id} name={`${item.kind === "video" ? "Video: " : ""}${media?.altVi || item.altVi || item.id}`} image={item.kind === "video" ? { mediaId: item.posterId, src: item.posterSrc } : item} field={`mediaItems.${index}`} index={index} list={items} setList={setList} from="card">
              <div className="media-row__more">
                <PhotoActions cover={item.id === data.coverMediaId} onCover={() => change((draft) => setCardMedia(draft, items, item.id))}
                  onCrop={media && media.kind !== "video" && frame ? () => openCardPhoto(item, media, frame, (crop) => change((draft) => setCardCrop(draft, item.id!, crop))) : undefined} />
                {media && <Alt media={media} />}
              </div>
            </Row>
          );
        })}</ol>
        <Button label={picking ? "Xong" : "Thêm media"} icon={picking ? "x" : "plus"} aria-expanded={picking} onClick={() => setView({ picking: !picking })} />
        {picking && <Picker videos={frame ? [frame] : CARD_RATIOS} onPick={add} used={used} />}
      </div>
    </Part>
  );
}

const REFUSED: Record<string, string> = {
  "alt-dup": "Trùng mô tả với media khác trong một card đang dùng ảnh này.",
  "in-use": "Ảnh đang dùng phải có mô tả cả hai tiếng.",
  "too-many-uses": "Ảnh dùng ở quá nhiều chỗ nên không sửa một lần được. Tải ảnh lên lại thành ảnh mới rồi sửa mô tả ở đó.",
  version: "Ảnh vừa được sửa ở nơi khác. Bấm lưu lần nữa.",
  forbidden: "Tài khoản không có quyền này.",
};
const libraryRow = async (id: string): Promise<{ id: string; version: number; usedByCount: number; data: Media } | undefined> =>
  (await call("media-list", { query: { q: id } })).data?.items?.find((row: { id: string }) => row.id === id);

const tagsOf = (text: string) => [...new Set(text.split(",").map((tag) => tag.trim()).filter(Boolean))];

// The alt belongs to the media, not to the draft of the card: saving it changes every place that shows the media (R1).
// `tagged`: its tags too, which only the library shows.
export function Alt({ media, tagged = false, onSaved }: { media: Media; tagged?: boolean; onSaved?: (media: Media) => void }) {
  const [typed, setTyped] = useState<Partial<Pick<Media, "altVi" | "altEn">>>({});
  const [tagText, setTagText] = useState<string>();
  const [uses, setUses] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const alts = { altVi: typed.altVi ?? media.altVi, altEn: typed.altEn ?? media.altEn };
  const tags = tagText === undefined ? undefined : tagsOf(tagText);
  const changed = alts.altVi !== media.altVi || alts.altEn !== media.altEn || (tags !== undefined && tags.join() !== media.tags.join());
  const typing = () => {
    if (!changed) libraryRow(media.id).then((row) => setUses(row?.usedByCount));
    setRefused("");
  };
  const input = (side: "altVi" | "altEn") => (value: string) => {
    typing();
    setTyped({ ...typed, [side]: value });
  };
  async function save() {
    if (tags && (tags.length > 20 || tags.some((tag) => tag.length > 40))) return setRefused("Tối đa 20 tag, mỗi tag 40 ký tự.");
    setBusy(true);
    const row = await libraryRow(media.id); // its version now, also after a refusal
    const result = row && await call("update-media", { body: { id: media.id, version: row.version, ...alts, tags: tags ?? row.data.tags } });
    setBusy(false);
    if (!result || result.error) return setRefused(REFUSED[result?.error ?? ""] ?? "Chưa lưu được. Thử lại sau.");
    setTyped({});
    setTagText(undefined);
    const saved = { ...media, ...alts, ...(tags && { tags }) };
    session.mediaSaved(saved);
    onSaved?.(saved);
  }
  return (
    <>
      <Field label="Mô tả ảnh, alt (VI)" value={alts.altVi} onInput={input("altVi")} />
      <Field label="Mô tả ảnh, alt (EN)" value={alts.altEn} error={refused} alert onInput={input("altEn")} />
      {tagged && <Field label="Tag, cách nhau bằng dấu phẩy" value={tagText ?? media.tags.join(", ")} onInput={(value) => { typing(); setTagText(value); }} />}
      {changed && <Button size="s" kind="primary" busy={busy} label={uses ? `Lưu alt cho ${uses} chỗ dùng` : "Lưu alt"} onClick={save} />}
    </>
  );
}
