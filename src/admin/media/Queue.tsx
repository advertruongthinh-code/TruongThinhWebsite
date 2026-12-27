import { useEffect, useId, useRef, useState } from "react";
import { session } from "../drafts.js";
import { Button } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { isVideo, refusalOf, send, slugBaseOf, UNREADABLE } from "./upload.ts";

export interface Upload {
  key: number;
  file: File;
  /** The photo or video from this computer; "" for a file that cannot go. */
  url: string;
  altVi: string;
  altEn: string;
  /** The second of a video whose frame becomes its poster. */
  at: number;
  state: "new" | "waiting" | "sending" | "failed" | "refused";
  why: string;
}
let made = 0;
const uploadOf = (file: File): Upload => {
  const why = refusalOf(file);
  return { key: made += 1, file, url: why ? "" : URL.createObjectURL(file), altVi: "", altEn: "", at: 0.5, state: why ? "refused" : "new", why };
};

/** The files on their way to the library, one at a time (cms-editor-media R2, R3). `onSent`: one more is there. */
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
    void send(next.file, { slugBase: slugBaseOf(session.state.record?.id), altVi: next.altVi.trim(), altEn: next.altEn.trim() }, { at: next.at }).then((why) => {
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

type RowProps = { one: Upload } & Pick<ReturnType<typeof useQueue>, "change" | "drop">;

function Row({ one, change, drop }: RowProps) {
  const { key, file, url, altVi, altEn, at, state, why } = one;
  const [length, setLength] = useState(0);
  const player = useRef<HTMLVideoElement>(null);
  const id = useId();
  const open = state === "new" || state === "failed";
  const video = isVideo(file);
  const what = video ? "video" : "ảnh";
  const pick = (second: number) => {
    player.current!.currentTime = second;
    change(key, { at: second });
  };
  return (
    <li>
      {url && (video
        ? <video ref={player} src={url} muted playsInline preload="auto" onError={() => change(key, { state: "refused", why: UNREADABLE })}
          onLoadedMetadata={({ currentTarget: { duration } }) => { setLength(duration); pick(Math.min(at, duration)); }} />
        : <img src={url} alt="" />)}
      <div>
        <p className="queue__name" title={file.name}>{file.name}</p>
        {open && video && (
          <div className="field">
            <label htmlFor={id}>{`Ảnh bìa: giây ${at.toFixed(1).replace(".", ",")}`}</label>
            <input id={id} type="range" min={0} max={length} step={0.1} value={at} onChange={({ target }) => pick(Number(target.value))} />
          </div>
        )}
        {open && <Field label={`Mô tả ${what}, alt (VI)`} value={altVi} onInput={(value) => change(key, { altVi: value })} />}
        {open && <Field label={`Mô tả ${what}, alt (EN)`} value={altEn} onInput={(value) => change(key, { altEn: value })} />}
        <p className={why ? "warn" : "note"} role="status">{why || SAYS[state]}</p>
      </div>
      {(open || state === "refused") && <Button size="s" kind="ghost" icon="x" iconOnly label={`Bỏ ${file.name}`} onClick={() => drop(one)} />}
    </li>
  );
}

export function Queue({ list, change, drop, start }: ReturnType<typeof useQueue>) {
  const going = list.filter(({ state, altVi }) => ["new", "failed"].includes(state) && altVi.trim());
  const ready = going.length;
  const blank = list.some(({ state, altVi }) => state === "new" && !altVi.trim());
  if (!list.length) return null;
  return (
    <section className="queue" aria-label="Hàng chờ tải lên">
      <ul>
        {list.map((one) => <Row key={one.key} one={one} change={change} drop={drop} />)}
      </ul>
      {blank && <p className="note">Điền alt (VI) để tải lên. Thiếu alt (EN) thì chưa lên site được.</p>}
      {(ready > 0 || blank) && <Button kind="primary" icon="upload" label={ready ? `Tải lên ${ready} ${going.some(({ file }) => isVideo(file)) ? "file" : "ảnh"}` : "Tải lên"} disabled={!ready} onClick={start} />}
    </section>
  );
}
