import { useEffect, useRef, useState } from "react";
import { session } from "../drafts.js";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { refusalOf, send, slugBaseOf } from "./upload.ts";

export interface Upload {
  key: number;
  file: File;
  /** The photo from this computer; "" for a file that cannot go. */
  url: string;
  altVi: string;
  altEn: string;
  state: "new" | "waiting" | "sending" | "failed" | "refused";
  why: string;
}
let made = 0;
const uploadOf = (file: File): Upload => {
  const why = refusalOf(file);
  return { key: made += 1, file, url: why ? "" : URL.createObjectURL(file), altVi: "", altEn: "", state: why ? "refused" : "new", why };
};

/** The files on their way to the library, one at a time (cms-editor-media R2). `onSent`: one more is there. */
export function useQueue(onSent: () => void) {
  const [list, setList] = useState<Upload[]>([]);
  const change = (key: number, part: Partial<Upload>) => setList((now) => now.map((one) => (one.key === key ? { ...one, ...part } : one)));
  const drop = ({ key, url }: Upload) => {
    if (url) URL.revokeObjectURL(url);
    setList((now) => now.filter((one) => one.key !== key));
  };
  const sent = useRef(onSent);
  useEffect(() => { sent.current = onSent; });
  const busy = list.some(({ state }) => state === "sending");
  const next = busy ? undefined : list.find(({ state }) => state === "waiting");
  useEffect(() => {
    if (!next) return;
    change(next.key, { state: "sending" });
    void send(next.file, { slugBase: slugBaseOf(session.state.record?.id), altVi: next.altVi.trim(), altEn: next.altEn.trim() }).then((why) => {
      if (why) return change(next.key, { state: "failed", why });
      drop(next);
      sent.current();
    });
  }, [next]);
  return {
    list, change, drop,
    add(files: Iterable<File>) {
      const more = [...files].map(uploadOf); // now: the input is emptied next
      setList((now) => [...now, ...more]);
    },
    start: () => setList((now) => now.map((one) => (["new", "failed"].includes(one.state) && one.altVi.trim() ? { ...one, state: "waiting", why: "" } : one))),
  };
}

const SAYS: Partial<Record<Upload["state"], string>> = { waiting: "Đang chờ", sending: "Đang gửi" };

export function Queue({ list, change, drop, start }: ReturnType<typeof useQueue>) {
  const ready = list.filter(({ state, altVi }) => ["new", "failed"].includes(state) && altVi.trim()).length;
  const blank = list.some(({ state, altVi }) => state === "new" && !altVi.trim());
  if (!list.length) return null;
  return (
    <section className="queue" aria-label="Hàng chờ tải lên">
      <ul>
        {list.map((one) => {
          const { key, file, url, altVi, altEn, state, why } = one;
          const open = state === "new" || state === "failed";
          return (
            <li key={key}>
              {url && <img src={url} alt="" />}
              <div>
                <p className="queue__name" title={file.name}>{file.name}</p>
                {open && <Field label="Mô tả ảnh, alt (VI)" value={altVi} onInput={(value) => change(key, { altVi: value })} />}
                {open && <Field label="Mô tả ảnh, alt (EN)" value={altEn} onInput={(value) => change(key, { altEn: value })} />}
                <p className={why ? "warn" : "note"} role="status">{why || SAYS[state]}</p>
              </div>
              {(open || state === "refused") && <Button size="s" kind="ghost" icon="x" iconOnly label={`Bỏ ${file.name}`} onClick={() => drop(one)} />}
            </li>
          );
        })}
      </ul>
      {blank && <p className="note">Điền alt (VI) để tải ảnh lên. Thiếu alt (EN) thì ảnh chưa lên site được.</p>}
      {(ready > 0 || blank) && <Button kind="primary" icon="upload" label={ready ? `Tải lên ${ready} ảnh` : "Tải lên"} disabled={!ready} onClick={start} />}
    </section>
  );
}
