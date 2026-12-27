import { useState, type ComponentProps } from "react";
import type { HeroSlideData, LogoData, Media } from "../../../cms/contract.ts";
import { motionOf, PAN_MIN, setMotion, type Motion, type Way } from "../../../cms/site-model.ts";
import { takesPhoto } from "../../media/drop.ts";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { nameOf, pageName } from "../content-records.ts";
import { TrashConfirm } from "../TrashConfirm.tsx";
import { Alt, Part } from "./CardProps.tsx";
import { FocalPoint, Slider } from "./FocalPoint.tsx";
import { Picker, thumbOf } from "./MediaTab.tsx";
import { edit, session, type Open } from "./page.ts";
import { Head } from "./SiteProps.tsx";

const MOVES: [Way, string][] = [["zoom-out", "Lùi ra từ từ"], ["right", "Lia sang phải"], ["left", "Lia sang trái"], ["down", "Lia xuống"], ["up", "Lia lên"]];

function Remove({ label, name, record }: { label: string; name: string; record: ComponentProps<typeof TrashConfirm>["record"] }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button icon="trash-2" label={label} onClick={() => setAsking(true)} />
      {asking && <TrashConfirm record={record} name={name} go={label} onClose={() => setAsking(false)} />}
    </>
  );
}

// Thuộc tính panel of a hero slide (cms-editor R7).
export function SlideProps({ slide: { record, data, mediaById, problems } }: { slide: Open<"hero-slide"> }) {
  const [picking, setPicking] = useState(false);
  const motion = motionOf(data);
  const { point, way, length } = motion;
  const change = (next: Partial<Motion>, group?: string) => session.mutate((draft) => setMotion(draft.data as unknown as HeroSlideData, next), { group });
  const pick = (media: Media) => {
    session.addMediaRecord(media);
    session.mutate((draft) => { draft.data = { id: data.id, page: data.page, focal: data.focal, phoneMove: data.phoneMove, mediaId: media.id } as unknown as typeof draft.data; });
    setPicking(false);
  };
  const media = data.legacySrc ? undefined : mediaById.get(data.mediaId);
  return (
    <>
      <Head title={`Ảnh hero, ${pageName(data.page)}`} missing={problems.length} help="Site xáo thứ tự ảnh hero mỗi lần mở trang. Xem trước chỉ hiện ảnh đang sửa." />
      <Part title="Điểm giữ" name="focal" help="Bấm hoặc kéo tới chỗ quan trọng nhất của ảnh. Khi màn hình cắt bớt ảnh, site giữ chỗ đó trong khung.">
        <div {...takesPhoto(pick)}><FocalPoint image={data} point={point} end={data.phoneMove?.to} onPoint={(next) => change({ point: next }, "point")} /></div>
      </Part>
      <Field label="Chuyển động trên điện thoại" options={MOVES} value={way} onInput={(value) => change({ way: value as Way })} />
      {way !== "zoom-out" && <Slider label="Quãng lia" min={PAN_MIN} value={length} onInput={(value) => change({ length: value }, "length")} />}
      {media ? <Alt media={media} /> : data.page !== "home" && <>
        <Field label="Mô tả ảnh, alt (VI)" value={data.altVi ?? ""} onInput={(value) => edit(["altVi"], value)} />
        <Field label="Mô tả ảnh, alt (EN)" name="en" value={data.altEn ?? ""} error={problems.find(({ field }) => field === "en")?.text} onInput={(value) => edit(["altEn"], value)} />
      </>}
      <div className="slide__actions">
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
  return (
    <>
      <Head title="Logo khách hàng" missing={problems.length} help="Tên là mô tả của logo cho người dùng trình đọc màn hình và máy tìm kiếm. Kéo dòng logo trong panel Nội dung để đổi thứ tự." />
      <img className="logo-thumb" data-field="logo" src={thumbOf(data)} alt="" />
      <Field label="Tên (VI)" name="vi" value={data.name ?? ""} error={errorAt("vi")} onInput={input("name")} />
      <Field label="Tên (EN)" name="en" value={data.nameEn ?? ""} error={errorAt("en")} onInput={input("nameEn")} />
      <Remove label="Gỡ logo này" name={data.name} record={record} />
    </>
  );
}
