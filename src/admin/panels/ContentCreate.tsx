import { nounOf } from "../../cms/nouns.ts";
import { useEffect, useId, useRef, useState, type ComponentProps, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { HERO_PAGES, ID, type Media } from "../../cms/contract.ts";
import { escapeMarks } from "../../cms/inline-marks.ts";
import { recordKey } from "../../cms/draft-session.ts";
import { NEWS_GROUPS } from "../../../scripts/site/blocks.mjs";
import { call, MESSAGES } from "../api.js";
import { drafts } from "../drafts.js";
import { slugOf } from "../slug.mjs";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { ProductOptions } from "./props/CardProps.tsx";
import { Picker } from "./props/media-parts.tsx";
import { CREATE_TITLE, newRecord, pageName, projectTypes, SECTORS, type Named } from "./content-records.ts";

const RULE = "chỉ gồm chữ thường không dấu, số và gạch ngang, tối đa 80 ký tự.";

// The Create dialog (cms-editor R2). The id and the VI slug follow the name until the author types their own. A refused record keeps all
// that was typed and says why under its field. `product`: the row in Nội dung whose + was pressed; `scope`: where the record is in there.
export function CreateDialog({ type, product, onClose, onCreated }: { type: Named; product?: string; onClose: () => void; onCreated: (id: string, scope?: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [name, setName] = useState<string>(); // undefined: nothing typed yet, so nothing is wrong yet
  const [ownId, setOwnId] = useState<string>();
  const [ownSlug, setOwnSlug] = useState<string>();
  const [sector, setSector] = useState(SECTORS[0].id);
  const [refused, setRefused] = useState<{ id?: string; slug?: string; other?: string }>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => dialog.current!.showModal(), []);

  const page = type !== "advertising-card";
  const id = ownId ?? slugOf(name);
  const slug = ownSlug ?? slugOf(name);
  const wrong = (value: string, own?: string) => (own !== undefined || name?.trim() ? !ID.test(value) : false);
  const ready = Boolean(name?.trim()) && ID.test(id) && (!page || ID.test(slug));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    const result = await call("create", { body: { type, id, data: newRecord(type, { id, name: page ? escapeMarks(name!.trim()) : name!.trim(), slug, chosen }) } });
    setBusy(false);
    if (!result.error) {
      dialog.current?.close(); // gives the focus back; its event then takes the dialog off the page
      return onCreated(id, chosen.product ?? chosen.sector);
    }
    if (result.status !== 409) return setRefused({ other: result.error === "forbidden" ? MESSAGES.forbidden : "Chưa tạo được. Thử lại sau." });
    setRefused(result.error === "slug" ? { slug: `Link này đã có ${nounOf(type)} khác dùng.` } : { id: "Tên định danh này đã có, đổi tên khác." });
  }

  return createPortal(
    <dialog className="dialog" ref={dialog} aria-labelledby={title} onClose={onClose}>
      <form className="dialog__form" onSubmit={submit} onInput={() => setRefused({})}>
        <h2 id={title}>{CREATE_TITLE[type]}</h2>
        <Field alert label="Tên tiếng Việt" autoComplete="off" required value={name ?? ""} onInput={setName} error={name !== undefined && !name.trim() ? "Nhập tên tiếng Việt." : undefined} />
        {type === "news" && <Select label="Nhóm tin" name="group">{Object.entries(NEWS_GROUPS).map(([key, group]) => <option key={key} value={key}>{group.vi}</option>)}</Select>}
        {type === "project" && <>
          <Select label="Mảng" name="sector" value={sector} onChange={(event) => setSector(event.target.value)}>{SECTORS.map(({ id: key, label }) => <option key={key} value={key}>{label}</option>)}</Select>
          <Select label="Loại" name="type" key={sector}>{projectTypes(sector).map(({ id: key, label }) => <option key={key} value={key}>{label}</option>)}</Select>
        </>}
        {!page && (
          <Select label="Sản phẩm chính" name="product" defaultValue={product}>
            <ProductOptions />
          </Select>
        )}
        <Field alert label="Định danh" help="Tự sinh từ tên, không đổi được sau khi tạo." autoComplete="off" spellCheck={false} value={id} onInput={setOwnId}
          error={wrong(id, ownId) ? `Định danh ${RULE}` : refused.id} />
        {page && <Field alert label="Link tiếng Việt" autoComplete="off" spellCheck={false} value={slug} onInput={setOwnSlug} error={wrong(slug, ownSlug) ? `Link ${RULE}` : refused.slug} />}
        {refused.other && <p className="dialog__error" role="alert">{refused.other}</p>}
        <div className="dialog__actions">
          <Button label="Hủy" onClick={() => dialog.current!.close()} />
          <Button type="submit" kind="primary" label="Tạo" busy={busy} disabled={!ready} />
        </div>
      </form>
    </dialog>,
    document.body,
  );
}

// A hero slide is its photo: choosing one creates the slide. It is complete at once, so it opens with a draft for Lưu to publish.
export function CreateSlide({ page: first = HERO_PAGES[0], onClose, onCreated }: { page?: string; onClose: () => void; onCreated: (id: string, page: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [page, setPage] = useState(first);
  const [refused, setRefused] = useState(false);
  const busy = useRef(false);
  useEffect(() => dialog.current!.showModal(), []);
  async function create({ id: mediaId }: Media) {
    if (busy.current) return;
    busy.current = true;
    // The same photo may come back after its slide went to the trash, which keeps the id.
    const id = `${page}-hero-${mediaId.slice(0, 50)}-${crypto.randomUUID().slice(0, 4)}`;
    const data = { id, page, mediaId, focal: { x: 50, y: 50 }, phoneMove: { kind: "zoom-out" } };
    const { error } = await call("create", { body: { type: "hero-slide", id, data } });
    busy.current = false;
    if (error) return setRefused(true);
    drafts.write(recordKey("hero-slide", id), { baseVersion: 1, data: data as never, changes: 1 });
    dialog.current?.close();
    onCreated(id, page);
  }
  return createPortal(
    <dialog className="dialog" ref={dialog} aria-labelledby={title} onClose={onClose}>
      <div className="dialog__form">
        <h2 id={title}>{CREATE_TITLE["hero-slide"]}</h2>
        <Select label="Trang" value={page} onChange={(event) => setPage(event.target.value)}>{HERO_PAGES.map((id) => <option key={id} value={id}>{pageName(id)}</option>)}</Select>
        <Picker onPick={create} />
        {refused && <p className="dialog__error" role="alert">Chưa thêm được. Thử lại sau.</p>}
        <div className="dialog__actions"><Button label="Hủy" onClick={() => dialog.current!.close()} /></div>
      </div>
    </dialog>,
    document.body,
  );
}

const Select = ({ label, ...select }: ComponentProps<"select"> & { label: string }) => <label className="field"><span>{label}</span><select {...select} /></label>;
