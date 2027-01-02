import { useId, useRef, useState, type ComponentProps } from "react";
import { flushSync } from "react-dom";
import { LOGOS_MIN } from "../../../cms/contract.ts";
import type { HeroSlideData, LogoData, Media } from "../../../cms/contract.ts";
import type { MediaRef } from "../../../cms/media-ref.ts";
import { putMedia } from "../../../cms/replace-media.ts";
import { motionOf, PAN_MIN, setMotion, type Motion, type Way } from "../../../cms/site-model.ts";
import { takesPhoto } from "../../media/drop.ts";
import { call } from "../../api.js";
import { toast } from "../../app/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { nameOf, pageName } from "../content-records.ts";
import { ChangeLogo } from "../LogoCreate.tsx";
import { TrashConfirm } from "../TrashConfirm.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { Alt } from "./CardProps.tsx";
import { FocalPoint, Slider } from "./FocalPoint.tsx";
import { Picker, thumbOf } from "./media-parts.tsx";
import { edit, session, type Open } from "./page.ts";
import { Head, usePublished } from "./SiteProps.tsx";

const MOVES: [Way, string][] = [["zoom-out", "Lùi ra từ từ"], ["right", "Lia sang phải"], ["left", "Lia sang trái"], ["down", "Lia xuống"], ["up", "Lia lên"]];

function Remove({ label, name, record, ...button }: { label: string; "aria-disabled"?: boolean; "aria-describedby"?: string; name: string; record: ComponentProps<typeof TrashConfirm>["record"] }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button icon="trash-2" label={label} {...button} onClick={() => button["aria-disabled"] || setAsking(true)} />
      {asking && <TrashConfirm record={record} name={name} go={label} onClose={() => setAsking(false)} />}
    </>
  );
}

/** What a photo that fills the screen keeps in view, and how it moves on a phone: a hero slide, and the photo of a project page. */
export function HeroPhoto({ image, frames, change }: { image: MediaRef; frames?: ComponentProps<typeof FocalPoint>["frames"]; change: (next: Partial<Motion>, group?: string) => void }) {
  const { point, way, length } = motionOf(image);
  return (
    <>
      <h4>Điểm giữ<Help about="điểm giữ">Bấm hoặc kéo tới chỗ quan trọng nhất của ảnh. Khi màn hình cắt bớt ảnh, site giữ chỗ đó trong khung.</Help></h4>
      <FocalPoint frames={frames} image={image} point={point} end={image.phoneMove?.to} onPoint={(next) => change({ point: next }, "point")} />
      <Field label="Chuyển động trên điện thoại" options={MOVES} value={way} onInput={(value) => change({ way: value as Way })} />
      {way !== "zoom-out" && <Slider label="Quãng lia" min={PAN_MIN} value={length} onInput={(value) => change({ length: value }, "length")} />}
    </>
  );
}

// Thuộc tính panel of a hero slide (cms-editor R7).
export function SlideProps({ slide: { record, data, mediaById, problems } }: { slide: Open<"hero-slide"> }) {
  const [picking, setPicking] = useState(false);
  const swap = useRef<HTMLDivElement>(null);
  const change = (next: Partial<Motion>, group?: string) => session.mutate((draft) => setMotion(draft.data as unknown as HeroSlideData, next), { group });
  const pick = (media: Media) => {
    session.addMediaRecord(media);
    session.mutate((draft) => putMedia(draft, [{}], media));
    flushSync(() => setPicking(false)); // the library had the focus
    if (document.activeElement === document.body) swap.current?.querySelector("button")!.focus();
  };
  const media = data.legacySrc ? undefined : mediaById.get(data.mediaId);
  return (
    <>
      <Head title={`Ảnh hero, ${pageName(data.page)}`} missing={problems.length} help="Site xáo thứ tự ảnh hero mỗi lần mở trang. Xem trước chỉ hiện ảnh đang sửa." />
      <div data-field="focal" {...takesPhoto(pick)}><HeroPhoto image={data} change={change} /></div>
      {media ? <Alt media={media} /> : data.page !== "home" && <>
        <Field label="Mô tả ảnh, alt (VI)" value={data.altVi ?? ""} onInput={(value) => edit(["altVi"], value)} />
        <Field label="Mô tả ảnh, alt (EN)" name="en" value={data.altEn ?? ""} error={problems.find(({ field }) => field === "en")?.text} onInput={(value) => edit(["altEn"], value)} />
      </>}
      <div ref={swap} className="slide__actions">
        <Button label={picking ? "Thôi" : "Đổi ảnh"} aria-expanded={picking} onClick={() => setPicking(!picking)} />
        <Remove label="Gỡ ảnh này" name={nameOf(record.type, data)} record={{ ...record, page: data.page }} />
      </div>
      {picking && <Picker onPick={pick} />}
    </>
  );
}

// Thuộc tính panel of a client logo (cms-editor R7). A new one comes from LogoCreate.tsx.
export function LogoProps({ logo: { record, data, problems } }: { logo: Open<"client-logo"> }) {
  const errorAt = (name: string) => problems.find(({ field }) => field === name)?.text;
  const input = (key: keyof LogoData) => (value: string) => edit([key], value);
  const why = useId();
  const count = usePublished().shared["client-logo"]?.length ?? Infinity;
  const last = record.status === "published" && count <= LOGOS_MIN;
  const change = async (id: string) => {
    const opened = session.state.record;
    const { error, data: media } = await call("get", { query: { type: "media", id } });
    if (session.state.record !== opened) return;
    if (error) return toast("Chưa mở được logo mới. Thử lại sau.");
    session.addMediaRecord(media.data);
    session.mutate((draft) => putMedia(draft, [{}], media.data));
    toast("Đã đổi file logo. Bấm Lưu để lên staging.");
  };
  return (
    <>
      <Head title="Logo khách hàng" missing={problems.length} help="Tên là mô tả của logo cho người dùng trình đọc màn hình và máy tìm kiếm. Đổi thứ tự ở panel Asset: kéo logo, hoặc nhấn Alt + mũi tên." />
      <img className="logo-thumb" data-field="logo" src={thumbOf(data)} alt="" />
      <Field label="Tên (VI)" name="vi" value={data.name ?? ""} error={errorAt("vi")} onInput={input("name")} />
      <Field label="Tên (EN)" name="en" value={data.nameEn ?? ""} error={errorAt("en")} onInput={input("nameEn")} />
      <div className="slide__actions">
        <ChangeLogo name={data.name ?? ""} nameEn={data.nameEn ?? ""} onSent={(id) => void change(id)} />
        <Remove label="Gỡ logo này" name={data.name} record={record} aria-disabled={last || undefined} aria-describedby={last ? why : undefined} />
      </div>
      {last && <p className="note" id={why}>{`Dải logo phải còn ít nhất ${LOGOS_MIN} logo. Muốn gỡ logo này thì thêm logo khác trước.`}</p>}
    </>
  );
}
