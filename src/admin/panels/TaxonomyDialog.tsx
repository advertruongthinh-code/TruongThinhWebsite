import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { ID } from "../../cms/contract.ts";
import { CLUSTER_WORDS, lengthOf, linksOf, NEW_WORDS, PRODUCT_WORDS, type Cluster, type Product, type TaxonomyChange } from "../../cms/taxonomy.ts";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCT_THRESHOLD, ADVERTISING_PRODUCTS } from "../../site/advertising-products/taxonomy.mjs";
import { taxonomyVersion } from "../site-context.js";
import { slugOf } from "../slug.mjs";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { changeTaxonomy, useTaxonomy, type Refusal } from "./taxonomy-change.ts";

/** What is asked about a cluster or a product; `id` of "add" is the cluster that gets the product. */
export type Asked = { op: "rename" | "add" | "transfer"; id: string };

const LABELS: Record<string, string> = { label: "Tên", rail: "Tên ngắn trên thanh lọc", intro: "Câu giới thiệu", slug: "Link" };
const SIDES = { Vi: "VI", En: "EN" } as const;

// The dialogs of a cluster or a product (advertising-taxonomy R2): a new name, a new product, another cluster. A refused change keeps all
// that was typed; the next try is about the taxonomy of then.
export function TaxonomyDialog({ op, id, onClose, onDone }: Asked & { onClose: () => void; onDone: (id: string, cluster?: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useTaxonomy();
  const [version, setVersion] = useState(taxonomyVersion);
  const cluster: Cluster | undefined = ADVERTISING_CLUSTERS.find((one) => one.id === id);
  const product: Product | undefined = ADVERTISING_PRODUCTS.find((one) => one.id === id);
  const at = (cluster ?? product)!;
  const names: readonly string[] = op === "add" ? NEW_WORDS : cluster ? CLUSTER_WORDS : PRODUCT_WORDS;
  const [typed, setTyped] = useState<Record<string, string>>({});
  const others = ADVERTISING_CLUSTERS.filter((one) => one.id !== product?.cluster);
  const [into, setInto] = useState(others[0].id);
  const [refused, setRefused] = useState<Refusal>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => dialog.current!.showModal(), []);

  // Until the author types a link of their own, it follows the name.
  const valueOf = (name: string): string => typed[name] ?? (op !== "add" ? (at as Record<string, unknown>)[name] as string : name.startsWith("slug") ? slugOf(typed[name.replace("slug", "label")]) : "");
  const words = Object.fromEntries(names.map((name) => [name, valueOf(name).trim()]));
  const wrong = (name: string) => {
    const label = `${LABELS[name.slice(0, -2)]} (${SIDES[name.slice(-2) as keyof typeof SIDES]})`;
    if (!words[name]) return `Nhập ${label.replace(/^./u, (first) => first.toLowerCase())}.`;
    if (words[name].length > lengthOf(name)) return `Tối đa ${lengthOf(name)} ký tự.`;
    return name.startsWith("slug") && !ID.test(words[name]) ? "Link chỉ gồm chữ thường không dấu, số và gạch ngang." : undefined;
  };
  const ready = op === "transfer" || names.every((name) => !wrong(name));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setRefused({}); // the same refusal again is read out again
    const change: TaxonomyChange = op === "transfer" ? { op, id, cluster: into } : op === "add" ? { op, cluster: id, words } : { op, id, words };
    const refusal = await changeTaxonomy(change, version);
    setBusy(false);
    if (refusal) {
      setVersion(taxonomyVersion());
      return setRefused(refusal);
    }
    dialog.current?.close(); // gives the focus back; its event then takes the dialog off the page
    onDone(op === "add" ? ADVERTISING_PRODUCTS.at(-1)!.id : id, op === "add" ? id : op === "transfer" ? into : undefined);
  }

  const links = op === "transfer" && { from: linksOf(product!, ADVERTISING_CLUSTERS.find((one) => one.id === product!.cluster)!), to: linksOf(product!, others.find((one) => one.id === into) ?? others[0]) };
  return createPortal(
    <dialog className="dialog" ref={dialog} aria-labelledby={title} onClose={onClose}>
      <form className="dialog__form" onSubmit={submit} onInput={() => setRefused({})}>
        <h2 id={title}>{op === "add" ? `Thêm sản phẩm vào "${at.labelVi}"` : op === "transfer" ? `Chuyển "${at.labelVi}" sang cụm khác` : `Đổi tên "${at.labelVi}"`}</h2>
        {op === "transfer" ? <Field label="Cụm mới" value={into} options={others.map((one) => [one.id, one.labelVi])} onInput={setInto} />
          : names.map((name) => (
            <Field key={name} alert required name={name} label={`${LABELS[name.slice(0, -2)]} (${SIDES[name.slice(-2) as keyof typeof SIDES]})`} autoComplete="off" spellCheck={name.startsWith("slug") ? false : undefined}
              rows={name.startsWith("intro") ? 3 : undefined} value={valueOf(name)} onInput={(value) => setTyped((before) => ({ ...before, [name]: value }))}
              error={typed[name] !== undefined || (name.startsWith("slug") && words[name]) ? wrong(name) ?? (refused.slug && name === (refused.slug === "vi" ? "slugVi" : "slugEn") ? "Link này đã có cụm hoặc sản phẩm khác dùng." : undefined) : undefined} />
          ))}
        {links && (["vi", "en"] as const).map((side) => <p key={side} className="dialog__links">Link {side.toUpperCase()} cũ <code>{links.from[side]}</code> tự chuyển tới <code>{links.to[side]}</code></p>)}
        {op === "rename" && <p className="dialog__note">Link trên site giữ nguyên.</p>}
        {op === "add" && <p className="dialog__note">Nhập đủ tất cả các ô. Sản phẩm có trang và nút lọc trên site khi đủ {ADVERTISING_PRODUCT_THRESHOLD} card.</p>}
        <p className="dialog__note">Thay đổi lên staging ngay, không qua bản nháp. Site chính đổi ở lần phát hành sau.</p>
        {refused.text && <p className="dialog__error" role="alert">{refused.text}</p>}
        <div className="dialog__actions">
          <Button label="Hủy" onClick={() => dialog.current!.close()} />
          <Button type="submit" kind="primary" label={op === "add" ? "Thêm" : op === "transfer" ? "Chuyển" : "Lưu"} busy={busy} disabled={!ready} />
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
