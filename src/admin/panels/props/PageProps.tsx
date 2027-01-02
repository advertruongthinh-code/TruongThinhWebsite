import { Fragment, useEffect, useRef, useState } from "react";
import { NEWS_GROUPS } from "../../../../scripts/site/blocks.mjs";
import { PROJECT_TYPES, SECTOR_LABEL } from "../../../../scripts/site/block-pages.mjs";
import type { Media, NewsData, ProjectData } from "../../../cms/contract.ts";
import { blockTexts, fitCrops, pageMedia, photoAt, setPhoto } from "../../../cms/page-model.ts";
import { setMotion } from "../../../cms/site-model.ts";
import { textName } from "../../../cms/errors-vi.ts";
import { BLOCK_NAMES } from "../../../cms/place-names.ts";
import { COVER_FRAMES, RATIOS } from "../../../cms/ratios.ts";
import { textsOf } from "../../../cms/texts.ts";
import { useRecord } from "../../app/open-records.ts";
import { panelHost } from "../../app/panel-hosts.ts";
import { useApp } from "../../app/store.ts";
import { showPhoto } from "../../canvas/preview.ts";
import { canvasNow } from "../../canvas/store.ts";
import { mainOf } from "../../canvas/views.ts";
import { useOnScreen } from "../../dock/controller.ts";
import { replacePhoto, takesPhoto } from "../../media/drop.ts";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field, type FieldProps } from "../../ui/Field.tsx";
import { Fold } from "../../ui/Fold.tsx";
import { Split } from "../../ui/Split.tsx";
import { windowOf } from "../../ui/place.ts";
import { LayoutTab } from "./LayoutTab.tsx";
import { endSwap, nameOfImage, pick, Picker, thumbOf } from "./media-parts.tsx";
import { FocalPoint } from "./FocalPoint.tsx";
import { Alt, CardPicked, CardShared, Empty, Hint } from "./CardProps.tsx";
import { CardTab } from "./CardTab.tsx";
import { ContactProps, HomeProjectsProps, MenuProps } from "./SiteProps.tsx";
import { HeroPhoto, LogoProps, SlideProps } from "./SlideProps.tsx";
import { Samples, SlotPicked } from "./StandardProps.tsx";
import { TextPair } from "./TextTools.tsx";
import { edit, fieldAt, inputOf, isPage, lookAt, placeOfRow, rowOf, session, setView, swapNow, useView, valueAt, type Card, type Open, type Page, type View } from "./page.ts";

// Goes to the input of the selected place and marks it; the focus stays where it is unless it was asked for (cms-editor R11). A panel that is out
// of sight goes there once it is back.
function usePlace() {
  const view = useView();
  const shown = useOnScreen("props");
  const seen = useRef<object>(null);
  useEffect(() => {
    const host = panelHost("props");
    const look = ({ target }: Event) => {
      const field = (target as Element).closest<HTMLElement>("[data-field]")?.dataset.field;
      if (field) lookAt(field);
    };
    host.addEventListener("focusin", look);
    return () => host.removeEventListener("focusin", look);
  }, []);
  useEffect(() => {
    const host = panelHost("props");
    const { place, how } = view;
    host.querySelector("[data-here]")?.removeAttribute("data-here");
    const at = [fieldAt(view, place), fieldAt(view, { block: place?.block })].flatMap((name) => (name ? host.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`) ?? [] : []))[0];
    at?.setAttribute("data-here", "");
    for (let fold = at?.closest("details") ?? null; fold; fold = fold.parentElement!.closest("details")) fold.open = true;
    if (!at || how.by === "props") return;
    if (seen.current !== how && how.focus) at.querySelector<HTMLElement>("input, select, textarea, button:not(.ui-help)")?.focus();
    if (shown) seen.current = how;
    const look = new (windowOf(host).ResizeObserver)(() => at.scrollIntoView({ block: at.offsetHeight > at.closest(".split__part, .props__body")!.clientHeight ? "start" : "nearest" })); // at once, and when the panel gets another size, as while its edge opens
    look.observe(host);
    return () => look.disconnect();
  }, [view.how, shown]);
}

// Thuộc tính panel (cms-editor R4): what is selected on the page, over what belongs to the page and cannot be pressed there.
export function PageProps() {
  usePlace();
  const view = useView();
  if (!view.record) return null;
  const { type, id } = view.record;
  if (type === "menu") return <div className="props__body"><MenuProps menu={view as unknown as Open<"menu">} /></div>;
  if (type === "contact") return <div className="props__body"><ContactProps contact={view as unknown as Open<"contact">} /></div>;
  // New inputs for another record: Ctrl+Z in a field must not bring back the text of the one before.
  return <Split key={`${type}:${id}`} keep="tt-cms-props-split" label="Chia đôi Thuộc tính" names={["Đối tượng đang chọn", "Chung của trang"]} top={<Picked view={view} />} bottom={<Shared view={view} />} />;
}
function Picked({ view }: { view: View }) {
  if (isPage(view)) return <PagePicked page={view} />;
  switch (view.record!.type) {
    case "advertising-card": return <CardPicked card={view as unknown as Card} />;
    case "home-projects": return <HomeProjectsProps strip={view as unknown as Open<"home-projects">} />;
    case "page-copy": return <SlotPicked page={view as unknown as Open<"page-copy">} />;
    case "hero-slide": return <SlideProps slide={view as unknown as Open<"hero-slide">} />;
    case "client-logo": return <LogoProps logo={view as unknown as Open<"client-logo">} />;
    default: return null;
  }
}
function Shared({ view }: { view: View }) {
  const app = useApp();
  const { name } = useRecord(app.page);
  return (
    <>
      <div className="props__head">
        <h3>Chung của trang</h3>
        {view.problems.length > 0 && <Badge tone="warn" icon="triangle-alert">{`Thiếu ${view.problems.length}`}</Badge>}
        <span className="props__page">{name || app.name}</span>
      </div>
      {isPage(view) ? <PageShared page={view} /> : view.record!.type === "advertising-card" ? <CardShared card={view as unknown as Card} /> : (
        <>
          {view.record!.type === "page-copy" && <Samples page={view as unknown as Open<"page-copy">} />}
          <p className="props__none">Trang này không có thuộc tính chung: mọi chữ và ảnh đều sửa trên viewport.</p>
        </>
      )}
    </>
  );
}

type Path = Parameters<typeof edit>[0];
type ValueProps = Omit<FieldProps, "name" | "value" | "error" | "onInput"> & { page: Page; path: Path; onInput?: FieldProps["onInput"] };

// One value of the page's data.
function Value({ page, path, onInput = (value) => edit(path, value), ...field }: ValueProps) {
  const name = path.join(".").replace(/\.vi$/, "");
  return <Field {...field} name={name} value={valueAt(page.data, path)} error={page.problems.find((problem) => inputOf(problem) === name)?.text} onInput={onInput} />;
}
const Both = ({ label, path, ...props }: ValueProps) => <><Value {...props} label={`${label} (VI)`} path={[...path, "vi"]} /><Value {...props} label={`${label} (EN)`} path={[...path, "en"]} /></>;

function PagePicked({ page }: { page: Page }) {
  const place = page.swap ?? page.place;
  const row = rowOf(page, place);
  const index = Number(place?.block ?? NaN);
  if (page.media[row]) return <PagePhoto key={row} page={page} row={row} />;
  if (page.data.blocks?.[index]) return <BlockTexts key={index} page={page} index={index} />;
  const own = textsOf(page.record.type, { title: { vi: "", en: "" }, description: { vi: "", en: "" }, ...page.data }).find(({ name }) => name === place?.block);
  if (!own) return <Hint />;
  const label = own.name === "title" ? "Tên" : "Mô tả";
  return <Fragment key={own.name}><h3>{label}</h3><TextPair kind={own.kind} name={own.name}><Both page={page} label={label} path={[own.name]} rows={own.lines ? 6 : undefined} /></TextPair></Fragment>;
}

function PageShared({ page }: { page: Page }) {
  const { record, data } = page;
  const slug = { page, spellCheck: false, help: record.status === "published" ? "Đã đăng mà đổi link thì link cũ sẽ tự chuyển sang link mới." : undefined };
  return (
    <>
      {!data.title?.vi && <Empty field="title">tên</Empty>}
      {!data.description?.vi && <Empty field="description">mô tả</Empty>}
      <Fold title="Phân loại và link">
        <div className="props__pair">
          {record.type === "news" ? <>
            <Value page={page} label="Nhóm tin" path={["group"]} options={[["", "Chọn nhóm tin"], ...Object.entries(NEWS_GROUPS).map(([id, { vi }]): [string, string] => [id, vi])]} />
            <Value page={page} label="Ngày đăng" path={["published"]} type="date" />
          </> : <>
            <Value page={page} label="Mảng" path={["sector"]} options={[["", "Chọn mảng"], ...Object.entries(SECTOR_LABEL).map(([id, { vi }]): [string, string] => [id, vi])]} onInput={changeSector} />
            <Value page={page} label="Loại công trình" path={["type"]} options={[["", "Chọn loại"], ...typesOf((data as ProjectData).sector).map((id): [string, string] => [id, TYPES[id].label.vi])]} />
          </>}
        </div>
        {record.type === "news" && <HomeNews page={page} />}
        <div className="props__pair">
          <Value {...slug} label="Link tiếng Việt" path={["slugVi"]} />
          <Value {...slug} label="Link tiếng Anh" path={["slugEn"]} />
        </div>
      </Fold>
      {record.type === "project" && <Fold title="Google" open={false}><Both page={page} label="Tiêu đề SEO" path={["seoTitle"]} /></Fold>}
      <Fold title="Ảnh bìa" open={false}><Cover page={page} /></Fold>
      <Fold title="Layout" open={false}><LayoutTab page={page} /></Fold>
      {record.type === "project" && <Fold title="Card ngoài danh sách" open={false}><CardTab page={page} /></Fold>}
    </>
  );
}

// The set of the News block on the home page (news R4).
function HomeNews({ page: { data, problems } }: { page: Page }) {
  const error = problems.find(({ field }) => field === "homeNews")?.text;
  return (
    <div className="switch-field" data-field="homeNews">
      <label className="switch"><input type="checkbox" checked={(data as NewsData).homeNews === true} onChange={(event) => edit(["homeNews"], event.target.checked)} />Hiện ở trang chủ</label>
      {error && <small className="field__error">{error}</small>}
    </div>
  );
}

const TYPES: Record<string, { sector: string; label: { vi: string } }> = PROJECT_TYPES;
const typesOf = (sector: string | undefined) => Object.keys(TYPES).filter((id) => TYPES[id].sector === sector);
// A new sector keeps the type only if it belongs there, else takes the first type of the sector.
const changeSector = (sector: string) => session.mutate((draft) => {
  const data = draft.data as ProjectData;
  data.sector = sector;
  if (!typesOf(sector).includes(data.type!)) data.type = typesOf(sector)[0];
});

function Cover({ page: { data, mediaById, problems } }: { page: Page }) {
  const [open, setOpen] = useState(false);
  const images = pageMedia(data).flatMap(({ image }) => image ?? []);
  const { cover } = data;
  const current = images.findIndex((image) => cover && (image.mediaId ?? image.src) === (cover.mediaId ?? cover.src));
  const choose = (index: string) => session.mutate((draft) => {
    draft.data.cover = structuredClone(images[Number(index)]);
    fitCrops(draft.record.type, draft.data, draft.mediaById);
  });
  return (
    <div className="props__cover">
      {cover ? <img className="media-row__thumb" src={thumbOf(cover)} alt="" /> : <span className="media-row__thumb" />}
      <Field label="Ảnh bìa" name="cover" help="Chọn trong media của trang." value={current < 0 ? "" : String(current)} error={problems.find(({ field }) => field === "cover")?.text} onInput={choose}
        options={[...(current < 0 ? [["", "Ảnh bìa riêng (chưa nằm trong media của trang)"] as [string, string]] : []), ...images.map((image, index): [string, string] => [String(index), `${index + 1}. ${nameOfImage(image, mediaById)}`])]} />
      {cover && <div className="props__focal">
        <Button size="s" kind="ghost" label="Điểm giữ của ảnh bìa" aria-expanded={open} onClick={() => setOpen(!open)} />
        {open && <FocalPoint image={cover} point={cover.focal} onPoint={(focal) => session.mutate((draft) => { draft.data.cover!.focal = focal; }, { group: "cover.focal" })} />}
      </div>}
    </div>
  );
}

// The texts of the block selected on the page.
function BlockTexts({ page, index }: { page: Page; index: number }) {
  const block = page.data.blocks![index];
  const texts = blockTexts(block);
  const kinds = new Map(textsOf(page.record.type, page.data).map(({ name, kind }) => [name, kind]));
  return (
    <div data-field={`blocks.${index}`}>
      <h3>{BLOCK_NAMES[block.type] ?? block.type}</h3>
      {texts.map(({ path }) => {
        const name = ["blocks", index, ...path].join(".");
        const both = <Both key={name} page={page} label={textName(path)} path={["blocks", index, ...path]} rows={3} />;
        const kind = kinds.get(name);
        return kind === undefined || kind === "plain" ? both : <TextPair key={name} kind={kind} name={name}>{both}</TextPair>;
      })}
      {!texts.length && <p className="note">Khối này không có chữ để sửa. Bấm vào ảnh để sửa ảnh.</p>}
    </div>
  );
}

// A photo or a video of the page, by its row in the list of media.
function PagePhoto({ page, row }: { page: Page; row: number }) {
  const { data, media, mediaById, swap } = page;
  const ref = media[row].video ?? media[row].image!;
  const held = mediaById.get(ref.mediaId);
  const { block, nth } = placeOfRow(page, row);
  const placed = typeof block === "number" && nth !== undefined ? { block, nth } : null; // null: the layout has not taken it yet
  const { type, position } = (placed && data.blocks![placed.block]) ?? {};
  const field = `media.${row}`;
  const videos = type === "media-single" && position === "wide" ? RATIOS["media-single"].video : undefined;
  const put = async (record: Media) => {
    const asked = swapNow();
    if (!placed || !await pick(record) || swapNow() !== asked) return;
    replacePhoto(placed.block, placed.nth, record);
    endSwap(field);
  };
  const focal = type === "hero-project" && ref.src ? data.blocks![placed!.block].image : undefined;
  return (
    <div data-field={field} {...takesPhoto(put)}>
      <h3>{`${media[row].video ? "Video" : "Ảnh"} ${row + 1} trên ${media.length}`}</h3>
      <p className="props__line">{nameOfImage(ref, mediaById)}</p>
      {placed ? (
        <div className="media-row__does">
          <Button size="s" label={swap ? "Thôi" : "Đổi media"} icon={swap ? "x" : "replace"} aria-expanded={swap !== null} onClick={() => setView({ swap: swap ? null : placed })} />
          {held && held.kind !== "video" && type !== "hero-project" && <Button size="s" kind="ghost" icon="crop" label="Cắt ảnh" onClick={() => showPhoto({ view: mainOf(canvasNow()) ?? canvasNow().views[0].id, ...placed })} />}
        </div>
      ) : <p className="note">Layout đang dùng chưa có chỗ cho media này.</p>}
      {swap && <Picker autoFocus videos={videos} onPick={put} />}
      {focal && <div data-field={`blocks.${block}.image`}>
        <HeroPhoto frames={COVER_FRAMES["hero-project"]} image={focal} change={(next, group) => session.mutate((draft) => { // without a pan the site zooms it out, as it does a photo that says nothing
          const moved = { ...photoAt(draft.data, block!, nth!) };
          setMotion(moved, next);
          setPhoto(draft, block!, nth!, { focal: moved.focal, phoneMove: moved.phoneMove?.kind === "pan" ? moved.phoneMove : undefined });
        }, { group })} />
      </div>}
      {held && !ref.legacySrc && <Alt key={held.id} media={held} />}
    </div>
  );
}
