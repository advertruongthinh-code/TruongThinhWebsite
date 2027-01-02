import { useEffect, useId, useState } from "react";
import { MENU_ITEMS, PROJECT_TYPES } from "../../../../scripts/site/block-pages.mjs";
import { HOME_PROJECTS_MAX } from "../../../../scripts/site/home-projects.mjs";
import type { ContactData, Media, MenuData, MenuItem, ProjectData, StripData, Text } from "../../../cms/contract.ts";
import { CHANNEL_NAMES, CTA_NAMES, namesItself, setPair, setPhone } from "../../../cms/site-model.ts";
import { ADVERTISING_CLUSTERS } from "../../../site/advertising-products/taxonomy.mjs";
import { mediaRefs, type MediaRef } from "../../../cms/media-ref.ts";
import type { Place } from "../../../cms/place.ts";
import { STRIP_RATIO } from "../../../cms/ratios.ts";
import { call } from "../../api.js";
import { toast } from "../../app/store.ts";
import { openCardPhoto } from "../../canvas/photo.ts";
import { loadContext } from "../../site-context.js";
import { useTaxonomy } from "../taxonomy-change.ts";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { Adder } from "./CardProps.tsx";
import { Row, Tiles } from "./media-parts.tsx";
import { session, type Open } from "./page.ts";

// Thuộc tính panel of the shared records (cms-editor R7). `group` merges the typing of one field into one undo step.
const changeMenu = (fn: (data: MenuData) => void, group?: string) => session.mutate((draft) => fn(draft.data as unknown as MenuData), { group });
const changeContact = (fn: (data: ContactData) => void, group?: string) => session.mutate((draft) => fn(draft.data as unknown as ContactData), { group });

export const Head = ({ title, help, missing }: { title: string; help: string; missing: number }) => (
  <div className="props__head">
    <h3>{title}<Help about={title.toLowerCase()}>{help}</Help></h3>
    {missing > 0 && <Badge tone="warn" icon="triangle-alert">{`Thiếu ${missing}`}</Badge>}
  </div>
);
export const Pair = ({ name, label, value, help, onInput }: { name?: string; label: string; value?: Text; help?: string; onInput: (side: "vi" | "en", value: string) => void }) => (
  <div className="props__pair">
    <Field name={name} label={`${label} (VI)`} help={help} value={value?.vi ?? ""} onInput={(typed) => onInput("vi", typed)} />
    <Field name={name && `${name}.en`} label={`${label} (EN)`} value={value?.en ?? ""} onInput={(typed) => onInput("en", typed)} />
  </div>
);

type Choices = [group: string, options: [link: string, name: string][]][];
type Entry = { id: string; title: Text; cover?: MediaRef };
const PAGES: Choices[number][1] = [["page:home", "Trang chủ"], ["page:residential", "Nhà ở"], ["page:commercial", "Kinh doanh"], ["page:projects", "Công trình"], ["page:advertising", "Sản phẩm quảng cáo"], ["page:news", "News"], ["page:about", "Giới thiệu"], ["page:about/contact", "Giới thiệu, phần liên hệ"]];
const choicesOf = ({ projects, news }: { projects: Entry[]; news: Entry[] }): Choices => [
  ["Trang", PAGES],
  ["Loại công trình", Object.entries(PROJECT_TYPES as Record<string, { label: Text }>).map(([id, { label }]) => [`page:project-type/${id}`, label.vi])],
  ["Cụm sản phẩm quảng cáo", ADVERTISING_CLUSTERS.map(({ id, labelVi }: { id: string; labelVi: string }) => [`page:advertising/${id}`, labelVi])],
  ["Công trình", projects.map(({ id, title }) => [`page:project/${id}`, title.vi])],
  ["News", news.map(({ id, title }) => [`page:news/${id}`, title.vi])],
  ["Liên hệ", Object.entries(CHANNEL_NAMES).map(([id, name]) => [`contact:${id}`, name])],
];
// What the site has published. Empty until it is here; without an answer the fixed pages stay.
export function usePublished() {
  const [published, setPublished] = useState<{ projects: Entry[]; news: Entry[]; shared: Record<string, unknown[]> }>({ projects: [], news: [], shared: {} });
  useEffect(() => {
    let here = true;
    loadContext().then((context: typeof published) => here && setPublished(context), () => {});
    return () => { here = false; };
  }, []);
  return published;
}

/** Every place of the site that a link can go to. */
export function useLinks() {
  useTaxonomy();
  return choicesOf(usePublished());
}

const WEB = "https://";
export function LinkField({ link, choices, onInput }: { link: string; choices: Choices; onInput: (link: string) => void }) {
  const id = useId();
  const web = link.startsWith(WEB);
  const known = web || choices.some(([, options]) => options.some(([value]) => value === link));
  return (
    <>
      <div className="field">
        <label htmlFor={id}>Link tới</label>
        <select id={id} value={web ? WEB : link} onChange={(event) => onInput(event.target.value)}>
          {!known && <option value={link}>{link ? `Không còn trên site (${link})` : "Chọn nơi tới"}</option>}
          {choices.map(([group, options]) => options.length > 0 && <optgroup key={group} label={group}>{options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</optgroup>)}
          <option value={WEB}>Trang web khác…</option>
        </select>
      </div>
      {web && <Field label="Địa chỉ trang web" value={link} spellCheck={false} onInput={onInput} />}
    </>
  );
}

/** The entry that is open in the form: a big one, and one of its own. */
type Entered = { group: number | null; item: number | null };
const SHUT: Entered = { group: null, item: null };
function enteredAt(place: Place | null): Entered | null {
  const [, group, item] = /^groups\.(\d+)(?:\.items\.(\d+))?/.exec(String(place?.block)) ?? [];
  return group ? { group: Number(group), item: item ? Number(item) : null } : null;
}
export function MenuProps({ menu: { data, problems, place, how } }: { menu: Open<"menu"> }) {
  const choices = useLinks();
  // An entry pressed on a page opens here in the same render, as the panel then goes to its input.
  const [{ group: open, item, seen }, setState] = useState<Entered & { seen: object | null }>({ ...SHUT, seen: null });
  const enter = (next: Entered) => setState({ ...next, seen: how });
  const setOpen = (group: number | null) => enter({ group, item: null });
  if (how !== seen) enter((how.by !== "props" && enteredAt(place)) || { group: open, item });
  return (
    <>
      <Head title="Menu" missing={problems.length} help="Menu luôn có đúng 6 mục lớn. Thanh menu trên máy tính hiện bốn mục đầu. Kéo để đổi thứ tự." />
      <ol className="media-list">{data.groups.map((group, index) => {
        const field = `groups.${index}`;
        const errors = problems.filter((problem) => problem.field === field);
        const edit = (key: string, fn: (draft: MenuData["groups"][number]) => void) => changeMenu((draft) => fn(draft.groups[index]), `${field}.${key}`);
        return (
          <Row key={index} name={`${group.title.vi || "Chưa có tên"} · ${group.items.length} mục con`} image={null} index={index} list={data.groups} field={field}
            setList={(groups) => { setOpen(null); changeMenu((draft) => { draft.groups = groups; }); }} open={open === index} onOpen={() => setOpen(open === index ? null : index)}>
            {errors.map(({ text }) => <p key={text} className="field__error">{text}</p>)}
            {open === index && (
              <div className="media-row__more">
                <Pair name={`${field}.title`} label="Tên" value={group.title} onInput={(side, value) => edit(`title.${side}`, (draft) => { draft.title[side] = value; })} />
                <Pair name={`${field}.aria`} label="Tên đầy đủ" value={group.aria} help="Hiện trên thanh menu máy tính. Để trống thì dùng tên ở trên." onInput={(side, value) => edit(`aria.${side}`, (draft) => setPair(draft, "aria", side, value))} />
                <LinkField link={group.link} choices={choices} onInput={(link) => edit("link", (draft) => { draft.link = link; })} />
                <Items at={field} open={item} setOpen={(next) => enter({ group: index, item: next })} items={group.items} choices={choices} edit={(key, fn) => edit(key, (draft) => fn(draft.items))} setItems={(items) => changeMenu((draft) => { draft.groups[index].items = items; })} />
              </div>
            )}
          </Row>
        );
      })}</ol>
    </>
  );
}

function Items({ at, open, setOpen, items, choices, edit, setItems }: { at: string; open: number | null; setOpen: (item: number | null) => void; items: MenuItem[]; choices: Choices; edit: (key: string, fn: (items: MenuItem[]) => void) => void; setItems: (items: MenuItem[]) => void }) {
  const pageName = (link: string) => choices.flatMap(([, options]) => options).find(([value]) => value === link)?.[1];
  return (
    <>
      <h4>{`Mục con · ${items.length}`}</h4>
      <ol className="media-list">{items.map((item, index) => (
        <Row key={index} name={item.label?.vi || pageName(item.link) || "Mục mới"} image={null} index={index} list={items} field={`${at}.items.${index}`} from="menu" setList={(list) => { setOpen(null); setItems(list); }}
          open={open === index} onOpen={() => setOpen(open === index ? null : index)}>
          {open === index && (
            <div className="media-row__more">
              <LinkField link={item.link} choices={choices} onInput={(link) => edit(`items.${index}.link`, (draft) => { draft[index].link = link; })} />
              <Pair name={`${at}.items.${index}.label`} label="Tên" value={item.label} help={namesItself(item) ? "Để trống thì hiện tên của trang đó." : undefined} onInput={(side, value) => edit(`items.${index}.label.${side}`, (draft) => setPair(draft[index], "label", side, value))} />
            </div>
          )}
        </Row>
      ))}</ol>
      <Button size="s" icon="plus" label="Thêm mục con" disabled={items.length >= MENU_ITEMS} onClick={() => { setItems([...items, { link: "" }]); setOpen(items.length); }} />
    </>
  );
}

const PHONES = ["hotline", "office"];
export function ContactProps({ contact: { data, problems } }: { contact: Open<"contact"> }) {
  const errorAt = (field: string) => problems.find((problem) => problem.field === field)?.text;
  return (
    <>
      <Head title="Liên hệ" missing={problems.length} help="Mọi nút và link liên hệ trên site đọc từ đây. Kênh để trống thì nút dùng kênh đó hiện mờ." />
      {Object.entries(data.channels).map(([id, channel]) => {
        const name = `channels.${id}`;
        return PHONES.includes(id)
          ? <Field key={id} name={name} label={`${CHANNEL_NAMES[id]}, số điện thoại`} value={channel.text ?? channel.href.replace(/^tel:/, "")} error={errorAt(name)} onInput={(value) => changeContact((draft) => setPhone(draft.channels[id], value), name)} />
          : <Field key={id} name={name} label={`${CHANNEL_NAMES[id]}, link`} value={channel.href} spellCheck={false} error={errorAt(name)} onInput={(value) => changeContact((draft) => { draft.channels[id].href = value.trim(); }, name)} />;
      })}
      {Object.entries(data.cta).map(([id, cta]) => {
        const name = `cta.${id}`;
        const edit = (key: string, fn: (draft: ContactData["cta"][string]) => void) => changeContact((draft) => fn(draft.cta[id]), `${name}.${key}`);
        return (
          <section key={id} className="block-fields" data-field={name}>
            <h3>{CTA_NAMES[id]}</h3>
            <Field label="Nút dẫn tới" options={Object.entries(CHANNEL_NAMES)} value={cta.channel} error={errorAt(name)} onInput={(channel) => edit("channel", (draft) => { draft.channel = channel; })} />
            <Pair label="Chữ trên nút" value={cta} onInput={(side, value) => edit(side, (draft) => { draft[side] = value; })} />
            {cta.aria && <Pair label="Lời đọc màn hình" value={cta.aria} help="Trình đọc màn hình đọc câu này thay cho chữ trên nút. Để trống cả hai thì đọc chữ trên nút." onInput={(side, value) => edit(`aria.${side}`, (draft) => setPair(draft, "aria", side, value))} />}
          </section>
        );
      })}
    </>
  );
}

const changeStrip = (fn: (data: StripData) => StripData) => session.mutate((draft) => { draft.data = fn(draft.data as unknown as StripData) as unknown as typeof draft.data; });
/** The strip with other projects: the photos of those that left it go too. */
const withIds = ({ photos = {} }: StripData, ids: string[]): StripData => {
  const kept = Object.entries(photos).filter(([id]) => ids.includes(id));
  return { ids, ...(kept.length && { photos: Object.fromEntries(kept) }) };
};
/** `ref`: the photo of the card of a project; without one the card shows the cover. */
const withPhoto = ({ ids, photos = {} }: StripData, id: string, ref?: MediaRef) => {
  const { [id]: _was, ...others } = photos;
  return withIds({ ids, photos: ref ? { ...others, [id]: ref } : others }, ids);
};

export function HomeProjectsProps({ strip: { data, problems, place, how } }: { strip: Open<"home-projects"> }) {
  const { projects } = usePublished();
  const [open, setOpen] = useState<number | null>(null);
  const list = useId();
  const { ids, photos } = data;
  useEffect(() => { // a card pressed on the page, or its tile in Asset
    const [, index] = /^ids\.(\d+)$/.exec(String(place?.block)) ?? [];
    if (index && how.by !== "props") setOpen(Number(index));
  }, [how]);
  return (
    <>
      <Head title="Dải công trình trang chủ" missing={problems.length} help={`Dải luôn có ${HOME_PROJECTS_MAX} công trình đã đăng. Bấm tên để đổi công trình, chọn ảnh, cắt ảnh. Kéo để đổi thứ tự.`} />
      <ol className="media-list">{ids.map((id, index) => {
        const project = projects.find((entry) => entry.id === id);
        const field = `ids.${index}`;
        const wrong = problems.filter((problem) => problem.field === field);
        const why = wrong.length ? `${list}-${index}` : undefined;
        return (
          <Row key={index} name={project?.title.vi ?? id} image={photos?.[id] ?? project?.cover ?? {}} index={index} list={ids} field={field} open={open === index} onOpen={() => setOpen(open === index ? null : index)} why={why}
            setList={(next) => { setOpen(null); changeStrip((now) => withIds(now, next)); }}>
            {why && <p id={why} className="field__error">{wrong.map(({ text }) => text).join(" ")}</p>}
            {open === index && <StripCard why={why} index={index} ids={ids} photo={photos?.[id]} projects={projects} />}
          </Row>
        );
      })}</ol>
      {problems.filter(({ field }) => !field?.startsWith("ids.")).map(({ text }) => <p key={text} className="field__error">{text}</p>)}
      {ids.length < HOME_PROJECTS_MAX && <Adder label="Thêm công trình" onAdd={(id) => changeStrip((now) => withIds(now, [...ids, id]))}>{projects.filter(({ id }) => !ids.includes(id)).map(({ id, title }) => <option key={id} value={id}>{title.vi}</option>)}</Adder>}
    </>
  );
}

function StripCard({ why, index, ids, photo, projects }: { why?: string; index: number; ids: string[]; photo?: MediaRef; projects: Entry[] }) {
  const field = useId();
  const id = ids[index];
  const project = projects.find((entry) => entry.id === id);
  const cover = project?.cover?.mediaId;
  const shown = photo?.mediaId ?? cover;
  const own = new Map((project ? mediaRefs("project", project as unknown as ProjectData) : []).filter(({ mediaId, hlsSrc }) => mediaId && !hlsSrc).map((ref) => [ref.mediaId!, ref]));
  const tiles = [...own].map(([mediaId, { altVi }]) => ({ id: mediaId, altVi: mediaId === cover ? "Ảnh bìa" : altVi }) as Media);
  // The record of a photo that no page here has open yet; the page and the crop frame read its size.
  const withMedia = async (mediaId: string, then: (media: Media) => void) => {
    const opened = session.state.record;
    const known = session.state.mediaById.get(mediaId);
    const { error, data } = known ? { error: null, data: { data: known } } : await call("get", { query: { type: "media", id: mediaId } });
    if (session.state.record !== opened) return;
    if (error) return toast("Chưa mở được ảnh. Thử lại sau.");
    session.addMediaRecord(data.data);
    then(data.data);
  };
  const put = (ref?: MediaRef) => changeStrip((now) => (now.ids.includes(id) ? withPhoto(now, id, ref) : now));
  return (
    <div className="media-row__more">
      <div className="field">
        <label htmlFor={field}>Công trình</label>
        <select id={field} value={id} aria-invalid={why ? true : undefined} aria-describedby={why} onChange={({ target }) => changeStrip((now) => withIds(now, ids.with(index, target.value)))}>
          {!project && <option value={id}>{`Không còn trên site (${id})`}</option>}
          {projects.filter((entry) => entry.id === id || !ids.includes(entry.id)).map((entry) => <option key={entry.id} value={entry.id}>{entry.title.vi}</option>)}
        </select>
      </div>
      {tiles.length > 0 && <>
        <h4>Ảnh trên dải</h4>
        <Tiles records={tiles} current={shown} onPick={({ id: mediaId }) => (mediaId === cover ? put() : void withMedia(mediaId, () => put({ mediaId })))} />
      </>}
      {shown && <Button size="s" kind="ghost" icon="crop" label="Cắt ảnh" onClick={() => void withMedia(shown, (media) => openCardPhoto(photo ?? { mediaId: shown }, media, STRIP_RATIO, (crop) => put({ mediaId: shown, crop })))} />}
    </div>
  );
}
