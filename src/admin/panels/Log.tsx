// Nhật ký panel (cms-editor-ops R5): who did what, the newest first. The server gives staff their own rows only.
import { useEffect, useRef, useState } from "react";
import { call } from "../api.js";
import { useApp } from "../app/store.ts";
import { time } from "../dom.js";
import { Field } from "../ui/Field.tsx";
import { Loading } from "../ui/Loading.tsx";
import { More } from "../ui/More.tsx";
import { COMMANDS, refusalOf, targetOf, type LogRow } from "./log-words.ts";
import { useShown } from "./shown.ts";

const START = { items: [] as LogRow[], next: null as string | null, done: false, failed: null as { from: string | null } | null };

export function Log({ open, openTrash }: { open: (type: string, id: string) => void; openTrash: () => void }) {
  const owner = useApp().user?.role === "owner";
  const [log, setLog] = useState(START);
  const [filter, setFilter] = useState({ email: "", command: "" });
  const [people, setPeople] = useState<string[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const turn = useRef(0);

  // From the top, or the page after `from`. The rows on screen stay until the answer is here.
  async function load(from: string | null = null) {
    const mine = turn.current += 1;
    const { error, data } = await call("audit-log", { query: { ...filter, cursor: from } });
    if (mine !== turn.current) return;
    setLog((now) => (error ? { ...now, failed: { from } } : { items: from ? [...now.items, ...data.items] : data.items, next: data.next, done: true, failed: null }));
  }
  const shown = useRef(false);
  useShown(panel, () => {
    shown.current = true;
    void load();
    if (owner && !people.length) void call("account-list").then(({ data }) => setPeople((data.items ?? []).map(({ email }: { email: string }) => email)));
  });
  useEffect(() => { if (shown.current) void load(); }, [filter]);

  const { items, next, done, failed } = log;
  return (
    <div className="drafts" ref={panel} role="group" aria-label="Nhật ký">
      {owner && <div className="log__filters">
        <Field label="Người" value={filter.email} options={[["", "Mọi người"], ...people.map((email): [string, string] => [email, email])]} onInput={(email) => setFilter({ ...filter, email })} />
        <Field label="Việc" value={filter.command} options={[["", "Mọi việc"], ...Object.entries(COMMANDS)]} onInput={(command) => setFilter({ ...filter, command })} />
      </div>}
      {!done && !failed && <Loading rows={5} />}
      {done && !items.length && <div className="empty"><p className="empty__title">Chưa có dòng nào</p><p>{filter.email || filter.command ? "Không việc nào khớp bộ lọc." : "Việc bạn làm trong CMS sẽ hiện ở đây."}</p></div>}
      <ul className="log">
        {items.map((row) => {
          const refusal = refusalOf(row);
          const target = targetOf(row);
          return (
            <li key={row.seq} className={refusal ? "is-refused" : undefined}>
              <span title={target}>{COMMANDS[row.command] ?? row.command}{target && ": "}
                {row.status ? <button type="button" className="link" onClick={() => (row.status === "trashed" ? openTrash() : open(row.type!, row.id!))}>{target}</button> : target}</span>
              <small>{time(row.at)} · {row.email === "cron" ? "CMS tự làm" : row.email}</small>
              {refusal && <small>Không được: {refusal}</small>}
            </li>
          );
        })}
        {next && !failed && <More key={next} load={() => load(next)} />}
      </ul>
      {failed && <p className="group__note">Chưa tải được nhật ký. <button type="button" className="link" onClick={() => load(failed.from)}>Thử lại</button></p>}
    </div>
  );
}
