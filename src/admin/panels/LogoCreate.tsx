import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { recordKey } from "../../cms/draft-session.ts";
import { MAX_SVG_BYTES } from "../../cms/svg.ts";
import { call, MESSAGES } from "../api.js";
import { drafts } from "../drafts.js";
import { slugBaseOf } from "../media/upload.ts";
import { slugOf } from "../slug.mjs";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { CREATE_TITLE } from "./content-records.ts";

const TYPE = "image/svg+xml";
const REFUSED: Record<string, string> = {
  svg: "File SVG có phần không nhận được (script, link ngoài, dữ liệu riêng của phần mềm vẽ) hoặc thiếu viewBox. Xuất lại dạng Plain SVG.",
  "too-large": "Quá 200 KB.",
  forbidden: MESSAGES.forbidden,
};
/** Why a file is no logo; empty for one that may be sent. */
const refusalOf = ({ name, size }: File) => (!/\.svg$/i.test(name) ? "Chỉ nhận file SVG." : size > MAX_SVG_BYTES ? REFUSED["too-large"] : "");

/** A drawing of a logo into the library: its media id, or the words that say why not. */
async function send(file: File, vi: string, en: string): Promise<{ id: string; refused?: undefined } | { id?: undefined; refused: string }> {
  const { error, data } = await call("upload-media", { query: { slugBase: slugBaseOf(`logo-${slugOf(vi)}`), altVi: vi, altEn: en }, upload: new File([file], file.name, { type: TYPE }) }); // Windows may not know the type
  return error ? { refused: REFUSED[error] ?? "Chưa gửi được file. Thử lại sau." } : { id: data.id };
}

/** Another drawing for a logo that is there (cms-editor R7); `onSent` gets its media id. */
export function ChangeLogo({ name, nameEn, onSent }: { name: string; nameEn: string; onSent: (mediaId: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState("");
  const [busy, setBusy] = useState(false);
  const unnamed = !name.trim() || !nameEn.trim();
  const note = useId();
  async function pick(file?: File) {
    if (!file) return;
    const why = refusalOf(file);
    setRefused(why);
    if (why) return;
    setBusy(true);
    const sent = await send(file, name, nameEn);
    setBusy(false);
    if (sent.refused !== undefined) setRefused(sent.refused);
    else onSent(sent.id);
  }
  return (
    <>
      <Button icon="replace" label="Đổi file logo" busy={busy} aria-disabled={unnamed || undefined} aria-describedby={unnamed ? note : undefined} onClick={() => unnamed || picker.current!.click()} />
      {unnamed && <span id={note} className="note">Nhập đủ hai tên trước khi đổi file.</span>}
      <input ref={picker} type="file" hidden accept=".svg,image/svg+xml" aria-label="File logo" onChange={({ target }) => { void pick(target.files![0]); target.value = ""; }} />
      {refused && <p className="field__error" role="alert">{refused}</p>}
    </>
  );
}

/** A new client logo (cms-editor R7): its SVG and its two names. It is complete at once, so it opens with a draft for Lưu to publish. */
export function CreateLogo({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const title = useId();
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [refused, setRefused] = useState("");
  const [busy, setBusy] = useState(false);
  const mediaId = useRef(""); // of this file, once it is in the library: a second try sends only the logo
  useEffect(() => dialog.current!.showModal(), []);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  function pick(chosen?: File) {
    if (!chosen) return;
    const why = refusalOf(chosen);
    mediaId.current = "";
    setRefused(why);
    setFile(why ? undefined : chosen);
    setUrl(why ? "" : URL.createObjectURL(new Blob([chosen], { type: TYPE })));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const [vi, en] = [name.trim(), nameEn.trim()];
    setRefused("");
    setBusy(true);
    if (!mediaId.current) {
      const sent = await send(file!, vi, en);
      if (sent.refused !== undefined) {
        setBusy(false);
        return setRefused(sent.refused);
      }
      mediaId.current = sent.id;
    }
    const id = `${slugBaseOf(slugOf(vi))}-${crypto.randomUUID().slice(0, 4)}`;
    const data = { id, name: vi, nameEn: en, mediaId: mediaId.current };
    const { error } = await call("create", { body: { type: "client-logo", id, data } });
    setBusy(false);
    if (error) return setRefused("Chưa thêm được. Thử lại sau.");
    drafts.write(recordKey("client-logo", id), { baseVersion: 1, data: data as never, changes: 1 });
    dialog.current?.close();
    onCreated(id);
  }
  return createPortal(
    <dialog className="dialog" ref={dialog} aria-labelledby={title} onClose={onClose}>
      <form className="dialog__form" onSubmit={submit}>
        <h2 id={title}>{CREATE_TITLE["client-logo"]}</h2>
        {url && <img className="logo-thumb" src={url} alt="Logo vừa chọn" />}
        <Button icon="upload" label={file ? "Chọn file khác" : "Chọn file SVG"} onClick={() => picker.current!.click()} />
        <input ref={picker} type="file" hidden accept=".svg,image/svg+xml" aria-label="File logo" onChange={({ target }) => { pick(target.files![0]); target.value = ""; }} />
        <Field label="Tên (VI)" autoComplete="off" required value={name} onInput={setName} />
        <Field label="Tên (EN)" help="Tên tiếng Anh chính thức của khách hàng; không có thì ghi lại tên tiếng Việt." autoComplete="off" required value={nameEn} onInput={setNameEn} />
        {refused && <p className="dialog__error" role="alert">{refused}</p>}
        <div className="dialog__actions">
          <Button label="Hủy" onClick={() => dialog.current!.close()} />
          <Button type="submit" kind="primary" label="Thêm logo" busy={busy} disabled={!file || !name.trim() || !nameEn.trim()} />
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
