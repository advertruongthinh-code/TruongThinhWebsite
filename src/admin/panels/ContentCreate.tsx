import { useEffect, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ID } from "../../cms/contract.ts";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../site/advertising-products/taxonomy.mjs";
import { NEWS_GROUPS } from "../../../scripts/site/blocks.mjs";
import { call, MESSAGES } from "../api.js";
import { slugOf } from "../slug.mjs";
import { Button } from "../ui/Button.tsx";
import { Help } from "../ui/Tooltip.tsx";
import { CREATE_TITLE, newRecord, projectTypes, SECTORS, type Creatable } from "./content-records.ts";

const RULE = "chỉ gồm chữ thường không dấu, số và gạch ngang, tối đa 80 ký tự.";

// The Create dialog (cms-editor R2). The id and the VI slug follow the name until the author types their own. A refused record keeps all
// that was typed and says why under its field.
export function CreateDialog({ type, onClose, onCreated }: { type: Creatable; onClose: () => void; onCreated: (id: string, product?: string) => void }) {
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
    const result = await call("create", { body: { type, id, data: newRecord(type, { id, name: name!.trim(), slug, chosen }) } });
    setBusy(false);
    if (!result.error) {
      dialog.current?.close(); // gives the focus back; its event then takes the dialog off the page
      return onCreated(id, chosen.product);
    }
    if (result.status !== 409) return setRefused({ other: result.error === "forbidden" ? MESSAGES.forbidden : "Chưa tạo được. Thử lại sau." });
    setRefused(result.error === "slug" ? { slug: "Link này đã có bài khác dùng." } : { id: "Tên định danh này đã có, đổi tên khác." });
  }

  return createPortal(
    <dialog className="dialog" ref={dialog} aria-labelledby={title} onClose={onClose}>
      <form className="dialog__form" onSubmit={submit} onInput={() => setRefused({})}>
        <h2 id={title}>{CREATE_TITLE[type]}</h2>
        <TextField label="Tên tiếng Việt" required value={name ?? ""} onChange={(event) => setName(event.target.value)} error={name !== undefined && !name.trim() && "Nhập tên tiếng Việt."} />
        {type === "news" && <Select label="Nhóm" name="group">{Object.entries(NEWS_GROUPS).map(([key, group]) => <option key={key} value={key}>{group.vi}</option>)}</Select>}
        {type === "project" && <>
          <Select label="Mảng" name="sector" value={sector} onChange={(event) => setSector(event.target.value)}>{SECTORS.map(({ id: key, label }) => <option key={key} value={key}>{label}</option>)}</Select>
          <Select label="Loại" name="type" key={sector}>{projectTypes(sector).map(({ id: key, label }) => <option key={key} value={key}>{label}</option>)}</Select>
        </>}
        {!page && (
          <Select label="Sản phẩm chính" name="product">
            {ADVERTISING_CLUSTERS.map((cluster) => (
              <optgroup key={cluster.id} label={cluster.labelVi}>
                {ADVERTISING_PRODUCTS.filter((product) => product.cluster === cluster.id).map((product) => <option key={product.id} value={product.id}>{product.labelVi}</option>)}
              </optgroup>
            ))}
          </Select>
        )}
        <TextField label="Định danh" help={<Help about="định danh">Tự sinh từ tên, không đổi được sau khi tạo.</Help>} spellCheck={false} value={id} onChange={(event) => setOwnId(event.target.value)}
          error={wrong(id, ownId) ? `Định danh ${RULE}` : refused.id} />
        {page && <TextField label="Link tiếng Việt" spellCheck={false} value={slug} onChange={(event) => setOwnSlug(event.target.value)} error={wrong(slug, ownSlug) ? `Link ${RULE}` : refused.slug} />}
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

const Select = ({ label, ...select }: ComponentProps<"select"> & { label: string }) => <label className="field"><span>{label}</span><select {...select} /></label>;

function TextField({ label, help, error, ...input }: ComponentProps<"input"> & { label: string; help?: ReactNode; error?: string | false }) {
  const id = useId();
  return (
    <div className={error ? "field field--error" : "field"}>
      <span><label htmlFor={id}>{label}</label>{help}</span>
      <input id={id} type="text" autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...input} />
      {error && <small id={`${id}-error`} className="field__error" role="alert">{error}</small>}
    </div>
  );
}
