import { useEffect, useId, useState } from "react";
import { MENU_ITEMS, PROJECT_TYPES } from "../../../../scripts/site/block-pages.mjs";
import { HOME_PROJECTS_MAX, HOME_PROJECTS_MIN } from "../../../../scripts/site/home-projects.mjs";
import type { ContactData, MenuData, MenuItem, Text } from "../../../cms/contract.ts";
import { CHANNEL_NAMES, CTA_NAMES, namesItself, setPair, setPhone } from "../../../cms/site-model.ts";
import { ADVERTISING_CLUSTERS } from "../../../site/advertising-products/taxonomy.mjs";
import type { MediaRef } from "../../../cms/media-ref.ts";
import { loadContext } from "../../site-context.js";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { Adder } from "./CardProps.tsx";
import { Row } from "./media-parts.tsx";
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
export const Pair = ({ label, value, help, onInput }: { label: string; value?: Text; help?: string; onInput: (side: "vi" | "en", value: string) => void }) => (
  <div className="props__pair">
    <Field label={`${label} (VI)`} help={help} value={value?.vi ?? ""} onInput={(typed) => onInput("vi", typed)} />
    <Field label={`${label} (EN)`} value={value?.en ?? ""} onInput={(typed) => onInput("en", typed)} />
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
function usePublished() {
  const [published, setPublished] = useState<{ projects: Entry[]; news: Entry[] }>({ projects: [], news: [] });
  useEffect(() => {
    let here = true;
    loadContext().then((context: typeof published) => here && setPublished(context), () => {});
    return () => { here = false; };
  }, []);
  return published;
}

/** Every place of the site that a link can go to. */
export const useLinks = () => choicesOf(usePublished());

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

export function MenuProps({ menu: { data, problems } }: { menu: Open<"menu"> }) {
  const choices = useLinks();
  const [open, setOpen] = useState<number | null>(null);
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
                <Pair label="Tên" value={group.title} onInput={(side, value) => edit(`title.${side}`, (draft) => { draft.title[side] = value; })} />
                <Pair label="Tên đầy đủ" value={group.aria} help="Hiện trên thanh menu máy tính. Để trống thì dùng tên ở trên." onInput={(side, value) => edit(`aria.${side}`, (draft) => setPair(draft, "aria", side, value))} />
                <LinkField link={group.link} choices={choices} onInput={(link) => edit("link", (draft) => { draft.link = link; })} />
                <Items items={group.items} choices={choices} edit={(key, fn) => edit(key, (draft) => fn(draft.items))} setItems={(items) => changeMenu((draft) => { draft.groups[index].items = items; })} />
              </div>
            )}
          </Row>
        );
      })}</ol>
    </>
  );
}

function Items({ items, choices, edit, setItems }: { items: MenuItem[]; choices: Choices; edit: (key: string, fn: (items: MenuItem[]) => void) => void; setItems: (items: MenuItem[]) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const pageName = (link: string) => choices.flatMap(([, options]) => options).find(([value]) => value === link)?.[1];
  return (
    <>
      <h4>{`Mục con · ${items.length}`}</h4>
      <ol className="media-list">{items.map((item, index) => (
        <Row key={index} name={item.label?.vi || pageName(item.link) || "Mục mới"} image={null} index={index} list={items} from="menu" setList={(list) => { setOpen(null); setItems(list); }}
          open={open === index} onOpen={() => setOpen(open === index ? null : index)}>
          {open === index && (
            <div className="media-row__more">
              <LinkField link={item.link} choices={choices} onInput={(link) => edit(`items.${index}.link`, (draft) => { draft[index].link = link; })} />
              <Pair label="Tên" value={item.label} help={namesItself(item) ? "Để trống thì hiện tên của trang đó." : undefined} onInput={(side, value) => edit(`items.${index}.label.${side}`, (draft) => setPair(draft[index], "label", side, value))} />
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

export function HomeProjectsProps({ strip: { data: { ids }, problems } }: { strip: Open<"home-projects"> }) {
  const { projects } = usePublished();
  const setIds = (next: string[]) => session.mutate((draft) => { draft.data = { ids: next } as unknown as typeof draft.data; });
  return (
    <>
      <Head title="Dải công trình trang chủ" missing={problems.length} help={`Dải có từ ${HOME_PROJECTS_MIN} tới ${HOME_PROJECTS_MAX} công trình đã đăng. Kéo để đổi thứ tự.`} />
      <ol className="media-list">{ids.map((id, index) => {
        const project = projects.find((entry) => entry.id === id);
        return <Row key={id} name={project?.title.vi ?? id} image={project?.cover ?? {}} index={index} list={ids} setList={setIds} field={`ids.${index}`} from={ids.length > HOME_PROJECTS_MIN ? "dải" : undefined} />;
      })}</ol>
      {problems.map(({ text }) => <p key={text} className="field__error">{text}</p>)}
      {ids.length < HOME_PROJECTS_MAX && <Adder label="Thêm công trình" onAdd={(id) => setIds([...ids, id])}>{projects.filter(({ id }) => !ids.includes(id)).map(({ id, title }) => <option key={id} value={id}>{title.vi}</option>)}</Adder>}
    </>
  );
}
