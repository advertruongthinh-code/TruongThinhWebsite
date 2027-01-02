import { Fragment, useState, type ReactNode } from "react";
import { frameOf, setCardCrop, setCardFrame, setCardMedia, setCardProducts, swapCardMedia, videoFrame } from "../../../cms/card-model.ts";
import type { CardData, Media } from "../../../cms/contract.ts";
import { CARD_RATIOS, ratioLabel, type Ratio } from "../../../cms/ratios.ts";
import { ADVERTISING_TAG_REGISTRY } from "../../../site/advertising-products/photo-tags.mjs";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../../site/advertising-products/taxonomy.mjs";
import { call } from "../../api.js";
import { openCardPhoto } from "../../canvas/photo.ts";
import { takesPhoto } from "../../media/drop.ts";
import { select } from "../../state.js";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { Fold } from "../../ui/Fold.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { endSwap, pick, Picker } from "./media-parts.tsx";
import { TextPair } from "./TextTools.tsx";
import { useTaxonomy } from "../taxonomy-change.ts";
import { edit, inputOf, session, setView, swapNow, type Card } from "./page.ts";

const change = (fn: (data: CardData, mediaById: Card["mediaById"]) => void) => session.mutate((draft) => fn(draft.data as unknown as CardData, draft.mediaById));
type Tag = { id: string; group: string; productId?: string; labelVi: string };
const TAGS: readonly Tag[] = ADVERTISING_TAG_REGISTRY;
const labelOf = (list: readonly { id: string; labelVi: string }[], id: string) => list.find((entry) => entry.id === id)?.labelVi ?? id;

/** The products by cluster, for a select. */
export function ProductOptions({ without = [] }: { without?: string[] }) {
  useTaxonomy();
  return ADVERTISING_CLUSTERS.map((cluster) => (
    <optgroup key={cluster.id} label={cluster.labelVi}>
      {ADVERTISING_PRODUCTS.filter((product) => product.cluster === cluster.id && !without.includes(product.id)).map((product) => <option key={product.id} value={product.id}>{product.labelVi}</option>)}
    </optgroup>
  ));
}

const errorIn = ({ problems }: Card) => (name: string) => problems.find((problem) => inputOf(problem) === name)?.text;

/** What is selected on the page of an Advertising card (cms-editor R4): its name, its description or one of its photos. */
export function CardPicked({ card }: { card: Card }) {
  const { data, place, swap } = card;
  const errorAt = errorIn(card);
  const { block, nth } = swap ?? place ?? {};
  if (block === "mediaItems" && nth !== undefined && data.mediaItems?.[nth]) return <CardPhoto key={data.mediaItems[nth].id} card={card} nth={nth} />;
  if (block !== "title" && block !== "description") return <Hint />;
  const label = block === "title" ? "Tên" : "Mô tả";
  const Texts = block === "title" ? Fragment : Description;
  return (
    <Fragment key={block}>
      <h3>{label}</h3>
      <Texts>
      {(["Vi", "En"] as const).map((side) => {
        const name = side === "En" ? `${block}.en` : block;
        return <Field key={side} label={`${label} (${side.toUpperCase()})`} name={name} rows={block === "description" ? 6 : undefined} value={data[`${block}${side}`] ?? ""} error={errorAt(name)} onInput={(value) => edit([`${block}${side}`], value)} />;
      })}
      </Texts>
    </Fragment>
  );
}
const Description = ({ children }: { children: ReactNode }) => <TextPair kind="card" name="description">{children}</TextPair>;
/** What of a card cannot be pressed on its page (cms-editor-media R6). */
export function CardShared({ card }: { card: Card }) {
  const errorAt = errorIn(card);
  const { titleVi, descriptionVi, mediaItems } = card.data;
  const bare = !mediaItems?.length; // a card without a photo has no page to press on
  return (
    <>
      {(bare || !titleVi) && <Empty field="title" filled={Boolean(titleVi)}>tên</Empty>}
      {(bare || !descriptionVi) && <Empty field="description" filled={Boolean(descriptionVi)}>mô tả</Empty>}
      <Products data={card.data} error={errorAt("productIds")} />
      <Tags data={card.data} error={errorAt("tagIds")} />
      <Frame data={card.data} error={errorAt("frame")} />
    </>
  );
}
export const Hint = () => <p className="props__none">Bấm một chữ hoặc ảnh trên trang để sửa.</p>;
/** A text that nobody can press on the page: it is empty, or the page is not there yet. */
export const Empty = ({ field, filled = false, children }: { field: string; filled?: boolean; children: string }) => (
  <p className="props__line"><button type="button" className="link" onClick={() => select({ block: field, field }, { focus: true })}>{`${filled ? "Sửa" : "Thêm"} ${children}`}</button></p>
);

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
  useTaxonomy();
  const ids = data.productIds ?? [];
  const set = (next: string[]) => change((draft) => setCardProducts(draft, next));
  return (
    <Fold title="Sản phẩm" name="productIds" help="Sản phẩm chính quyết định cụm của card trên trang Sản phẩm quảng cáo." error={error}>
      <ul className="picks">{ids.map((id, index) => (
        <li key={id}>
          <span>{labelOf(ADVERTISING_PRODUCTS, id)}</span>
          {index === 0 ? <Badge>Chính</Badge> : <Button size="s" kind="ghost" label="Đặt làm chính" onClick={() => set([id, ...ids.filter((other) => other !== id)])} />}
          {ids.length > 1 && <Button size="s" kind="ghost" icon="x" iconOnly label={`Bỏ ${labelOf(ADVERTISING_PRODUCTS, id)}`} onClick={() => set(ids.filter((other) => other !== id))} />}
        </li>
      ))}</ul>
      <Adder label="Thêm sản phẩm" onAdd={(id) => set([...ids, id])}><ProductOptions without={ids} /></Adder>
    </Fold>
  );
}

// The group and framing tags follow the main product and the frame (deriveCard), so only the others are chosen here. A tag the site does
// not know stops its build: the list has the ones of the card's products.
function Tags({ data, error }: { data: CardData; error?: string }) {
  const tags = data.tagIds ?? [];
  const known = TAGS.filter(({ id, group, productId }) => !tags.includes(id) && (group === "use" || (group === "variant" && data.productIds?.includes(productId!))));
  const set = (next: string[]) => change((draft) => { draft.tagIds = next; });
  return (
    <Fold title="Tag" name="tagIds" help="Loại cụ thể của sản phẩm, dùng cho tìm kiếm và card liên quan." error={error}>
      <ul className="picks">{tags.filter((id) => !/^(group|format)-/.test(id)).map((id) => (
        <li key={id}><span>{labelOf(TAGS, id)}</span><Button size="s" kind="ghost" icon="x" iconOnly label={`Bỏ ${labelOf(TAGS, id)}`} onClick={() => set(tags.filter((other) => other !== id))} /></li>
      ))}</ul>
      {known.length > 0 && <Adder label="Thêm tag" onAdd={(id) => set([...tags, id])}>{known.map(({ id, labelVi }) => <option key={id} value={id}>{labelVi}</option>)}</Adder>}
    </Fold>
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
    <Fold title="Khung card" name="frame" help="Mọi media của card dùng chung một khung. Đổi khung thì mọi media về vùng cắt lớn nhất ở giữa." error={error}>
      <Frames current={frameOf(items)} disabled={!items.length || Boolean(videoFrame(items))} onChoose={(ratio) => change((draft, mediaById) => setCardFrame(draft, ratio, mediaById))} />
      {!items.length && <p className="note">Thêm media trước rồi chọn khung.</p>}
      {videoFrame(items) && <p className="note">Video không cắt được, nên card giữ khung của video. Gỡ video để đổi khung.</p>}
    </Fold>
  );
}

/** Under a photo of a card. Without `onCrop` it has no original of its own to cut from. */
export const PhotoActions = ({ cover, onCover, onCrop, children }: { cover: boolean; onCover: () => void; onCrop?: () => void; children?: ReactNode }) => (
  <div className="media-row__does">
    {children}
    {cover ? <Badge>Bìa</Badge> : <Button size="s" kind="ghost" label="Đặt làm bìa" onClick={onCover} />}
    {onCrop && <Button size="s" kind="ghost" icon="crop" label="Cắt ảnh" onClick={onCrop} />}
  </div>
);

function CardPhoto({ card: { data, mediaById, swap }, nth }: { card: Card; nth: number }) {
  const items = data.mediaItems!;
  const item = items[nth];
  const media = mediaById.get(item.mediaId);
  const frame = frameOf(items);
  const used = new Set(items.map(({ mediaId }) => mediaId));
  const field = `mediaItems.${nth}`;
  const put = async (record: Media) => {
    const asked = swapNow();
    if (!await pick(record) || swapNow() !== asked) return;
    change((draft) => swapCardMedia(draft, nth, record));
    endSwap(field);
  };
  return (
    <div data-field={field} {...takesPhoto(put, used)}>
      <h3>{`${item.kind === "video" ? "Video" : "Ảnh"} ${nth + 1} của card`}</h3>
      <p className="props__line">{media?.altVi || item.altVi || item.id}</p>
      <PhotoActions cover={item.id === data.coverMediaId} onCover={() => change((draft) => setCardMedia(draft, items, item.id))}
        onCrop={media && media.kind !== "video" && frame ? () => openCardPhoto(item, media, frame, (crop) => change((draft) => setCardCrop(draft, item.id!, crop))) : undefined}>
        <Button size="s" label={swap ? "Thôi" : "Đổi media"} icon={swap ? "x" : "replace"} aria-expanded={swap !== null} onClick={() => setView({ swap: swap ? null : { block: "mediaItems", nth } })} />
      </PhotoActions>
      {swap && <Picker autoFocus videos={frame && [frame]} onPick={put} used={used} />}
      {media && <Alt key={media.id} media={media} />}
    </div>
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
