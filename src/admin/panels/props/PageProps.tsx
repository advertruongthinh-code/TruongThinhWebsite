import { useEffect, useRef, useState } from "react";
import { NEWS_GROUPS } from "../../../../scripts/site/blocks.mjs";
import { PROJECT_TYPES, SECTOR_LABEL } from "../../../../scripts/site/block-pages.mjs";
import type { NewsData, ProjectData } from "../../../cms/contract.ts";
import { blockTexts, fitCrops, pageMedia, setPhoto } from "../../../cms/page-model.ts";
import { textName } from "../../../cms/errors-vi.ts";
import { COVER_FRAMES } from "../../../cms/ratios.ts";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field, type FieldProps } from "../../ui/Field.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { walk } from "../../ui/walk.ts";
import { LayoutTab } from "./LayoutTab.tsx";
import { MediaTab, nameOfImage, thumbOf } from "./MediaTab.tsx";
import { FocalPoint } from "./FocalPoint.tsx";
import { CardProps } from "./CardProps.tsx";
import { CardTab } from "./CardTab.tsx";
import { ContactProps, HomeProjectsProps, MenuProps } from "./SiteProps.tsx";
import { LogoProps, SlideProps } from "./SlideProps.tsx";
import { StandardProps } from "./StandardProps.tsx";
import { useOnScreen } from "../../dock/controller.ts";
import { panelHost } from "../../app/panel-hosts.ts";
import { edit, fieldAt, inputOf, isPage, lookAt, session, setView, useView, valueAt, type Card, type Open, type Page } from "./page.ts";

const TABS = [
  { id: "info", label: "Thông tin", Body: InfoTab },
  { id: "media", label: "Media của bài", Body: MediaTab },
  { id: "layout", label: "Layout", Body: LayoutTab },
  { id: "card", label: "Card", Body: CardTab },
] as const;
const BLOCK_NAMES: Record<string, string> = { paragraph: "Đoạn chữ", "section-title": "Tiêu đề phần", quote: "Trích dẫn", "facts-grid": "Bảng thông tin", "hero-project": "Đầu bài", "contact-quick": "Liên hệ nhanh", "cta-arrow": "Nút kêu gọi", "media-text": "Ảnh và chữ", "media-single": "Một media", "media-pair": "Hai ảnh", "media-carousel": "Dải ảnh trượt", "project-slider": "Công trình khác", "news-cards": "Tin khác" };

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
    const at = [fieldAt(view, place), fieldAt(view, { block: place?.block })].flatMap((name) => (name ? host.querySelector(`[data-field="${CSS.escape(name)}"]`) ?? [] : []))[0];
    at?.setAttribute("data-here", "");
    if (seen.current === how) return;
    if (shown) seen.current = how;
    if (how.by === "props") return;
    if (how.focus) at?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    at?.scrollIntoView({ block: "nearest" });
  }, [view.how, shown]);
}

// Thuộc tính panel of a News post or project page (cms-editor R4).
export function PageProps() {
  usePlace();
  const view = useView();
  if (!view.record) return null;
  if (view.record.type === "advertising-card") return <CardProps key={view.record.id} card={view as unknown as Card} />;
  if (view.record.type === "menu") return <MenuProps menu={view as unknown as Open<"menu">} />;
  if (view.record.type === "contact") return <ContactProps contact={view as unknown as Open<"contact">} />;
  if (view.record.type === "home-projects") return <HomeProjectsProps strip={view as unknown as Open<"home-projects">} />;
  if (view.record.type === "page-copy") return <StandardProps key={view.record.id} page={view as unknown as Open<"page-copy">} />;
  if (view.record.type === "hero-slide") return <SlideProps key={view.record.id} slide={view as unknown as Open<"hero-slide">} />;
  if (view.record.type === "client-logo") return <LogoProps key={view.record.id} logo={view as unknown as Open<"client-logo">} />;
  if (!isPage(view)) return <div className="empty"><p className="empty__title">Thuộc tính</p><p>Các trường của loại này có ở bản sau.</p></div>;
  const tabs = view.record.type === "project" ? TABS : TABS.filter(({ id }) => id !== "card");
  const { id: now, label, Body } = tabs.find(({ id }) => id === view.tab) ?? tabs[0];
  return (
    <>
      <div className="props__head">
        <div className="segs props__tabs" role="tablist" aria-label="Phần của bài" onKeyDown={(event) => { if (walk([...event.currentTarget.children] as HTMLElement[], event, "ArrowLeft", "ArrowRight")) (document.activeElement as HTMLElement).click(); }}>
          {tabs.map((tab) => <button key={tab.id} type="button" className="seg" role="tab" aria-selected={tab.id === now} tabIndex={tab.id === now ? 0 : -1} onClick={() => setView({ tab: tab.id })}>{tab.label}</button>)}
        </div>
        {view.problems.length > 0 && <Badge tone="warn" icon="triangle-alert">{`Thiếu ${view.problems.length}`}</Badge>}
      </div>
      {/* New inputs for another record: Ctrl+Z in a field must not bring back the text of the one before. */}
      <div key={`${view.record.type}:${view.record.id}`} role="tabpanel" aria-label={label}><Body page={view} /></div>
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

function InfoTab({ page }: { page: Page }) {
  const { record, data } = page;
  const slug = { page, spellCheck: false, help: record.status === "published" ? "Bài đã đăng mà đổi link thì link cũ sẽ tự chuyển sang link mới." : undefined };
  return (
    <>
      <Both page={page} label="Tên" path={["title"]} />
      <Both page={page} label="Mô tả" path={["description"]} rows={3} />
      {record.type === "project" && <Both page={page} label="Tiêu đề SEO" path={["seoTitle"]} />}
      <div className="props__pair">
        <Value {...slug} label="Link tiếng Việt" path={["slugVi"]} />
        <Value {...slug} label="Link tiếng Anh" path={["slugEn"]} />
      </div>
      <div className="props__pair">
        {record.type === "news" ? <>
          <Value page={page} label="Nhóm" path={["group"]} options={[["", "Chọn nhóm"], ...Object.entries(NEWS_GROUPS).map(([id, { vi }]): [string, string] => [id, vi])]} />
          <Value page={page} label="Ngày đăng" path={["published"]} type="date" />
        </> : <>
          <Value page={page} label="Mảng" path={["sector"]} options={[["", "Chọn mảng"], ...Object.entries(SECTOR_LABEL).map(([id, { vi }]): [string, string] => [id, vi])]} onInput={changeSector} />
          <Value page={page} label="Loại công trình" path={["type"]} options={[["", "Chọn loại"], ...typesOf((data as ProjectData).sector).map((id): [string, string] => [id, TYPES[id].label.vi])]} />
        </>}
      </div>
      {record.type === "news" && <HomeNews page={page} />}
      <Cover page={page} />
      <BlockTexts page={page} />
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
      <Field label="Ảnh bìa" name="cover" help="Chọn trong media của bài." value={current < 0 ? "" : String(current)} error={problems.find(({ field }) => field === "cover")?.text} onInput={choose}
        options={[...(current < 0 ? [["", "Ảnh bìa riêng (chưa nằm trong media của bài)"] as [string, string]] : []), ...images.map((image, index): [string, string] => [String(index), `${index + 1}. ${nameOfImage(image, mediaById)}`])]} />
      {cover && <div className="props__focal">
        <Button size="s" kind="ghost" label="Điểm giữ của ảnh bìa" aria-expanded={open} onClick={() => setOpen(!open)} />
        {open && <FocalPoint image={cover} point={cover.focal} onPoint={(focal) => session.mutate((draft) => { draft.data.cover!.focal = focal; }, { group: "cover.focal" })} />}
      </div>}
    </div>
  );
}

// The texts of the block selected on the preview.
function BlockTexts({ page }: { page: Page }) {
  const { data } = page;
  const index = Number(page.place?.block);
  const block = data.blocks?.[index];
  const help = <Help about="cách sửa chữ của một khối">Bấm một khối trên xem trước để sửa chữ của khối đó.</Help>;
  if (!block) return <p className="props__none note">Chưa chọn khối nào{help}</p>;
  const texts = blockTexts(block);
  return (
    <section key={index} className="block-fields" data-field={`blocks.${index}`}>
      <h3>{`Khối ${index + 1}: ${BLOCK_NAMES[block.type] ?? block.type}`}{help}</h3>
      {texts.map(({ path }) => <Both key={path.join(".")} page={page} label={textName(path)} path={["blocks", index, ...path]} rows={3} />)}
      {!texts.length && <p className="note">Khối này không có chữ để sửa.</p>}
      {block.type === "hero-project" && block.image && <div data-field={`blocks.${index}.image`}>
        <h4>Điểm giữ của ảnh<Help about="điểm giữ của ảnh">Ảnh này phủ kín màn hình. Bấm hoặc kéo tới chỗ quan trọng nhất: màn hình cắt bớt ảnh thì site giữ chỗ đó trong khung.</Help></h4>
        <FocalPoint frames={COVER_FRAMES[block.type]} image={block.image} point={block.image.focal} onPoint={(focal) => session.mutate((draft) => setPhoto(draft, index, 0, { focal }), { group: `focal.${index}` })} />
      </div>}
    </section>
  );
}
