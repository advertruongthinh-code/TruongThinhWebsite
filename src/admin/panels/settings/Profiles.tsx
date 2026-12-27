import { useRef, useState, type FormEvent } from "react";
import { GROUP_NAMES, MAX_PROFILES, MAX_VIEWPORTS, profilesProblem, SIDE, type DeviceGroup, type Profile } from "../../../cms/viewport-profiles.ts";
import { fold } from "../../../cms/fold.ts";
import { call } from "../../api.js";
import { changeProfiles } from "../../canvas/store.ts";
import { profiles } from "../../canvas/views.ts";
import { Button } from "../../ui/Button.tsx";
import { Help } from "../../ui/Tooltip.tsx";

const COLUMNS = { name: "Tên", group: "Nhóm", width: "Rộng", height: "Cao" } as const;
type Column = keyof typeof COLUMNS;
const GROUPS = Object.entries(GROUP_NAMES) as [DeviceGroup, string][];
const PROBLEMS = {
  profiles: "Danh sách profile sai dạng.",
  name: "Có profile chưa có tên.",
  side: `Rộng và cao từ ${SIDE.min} tới ${SIDE.max} px.`,
  open: `Tối đa ${MAX_VIEWPORTS} profile mở sẵn`,
  "none-open": "Cần ít nhất 1 profile mở sẵn.",
};
const shown = (profile: Profile, column: Column) => (column === "group" ? GROUP_NAMES[profile.group] : profile[column]);

// The screen profiles of the CMS (cms-viewports R8). Changes stay in the table until "Lưu danh sách" sends the whole list.
export function Profiles({ owner }: { owner: boolean }) {
  const [saved, setSaved] = useState(profiles);
  const [rows, setRows] = useState(profiles);
  /** The row whose fields are open, as typed: the table keeps its order until the row is done. */
  const [typing, setTyping] = useState<Profile | null>(null);
  const [sort, setSort] = useState<{ by: Column; turn: 1 | -1 }>({ by: "width", turn: 1 });
  const [text, setText] = useState("");
  const [group, setGroup] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const add = useRef<HTMLButtonElement>(null);

  const now = rows.map((row) => (row.id === typing?.id ? typing : row));
  const problem = profilesProblem(now);
  const same = JSON.stringify(now) === JSON.stringify(saved);
  const list = rows
    .filter((row) => row.id === typing?.id || ((!group || row.group === group) && fold(row.name).includes(fold(text.trim()))))
    .sort((a, b) => {
      const [left, right] = [shown(a, sort.by), shown(b, sort.by)];
      return sort.turn * (typeof left === "number" ? left - (right as number) : left.localeCompare(right as string, "vi"));
    });

  /** Takes what was typed into the table, then opens the fields of `next`. */
  function edit(next: Profile | null, before = now) {
    setRows(next && !before.some(({ id }) => id === next.id) ? [...before, next] : before);
    setTyping(next);
  }
  const put = (row: Profile) => { if (row.id === typing?.id) setTyping(row); else setRows(rows.map((other) => (other.id === row.id ? row : other))); };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || same || problem) return;
    setBusy(true);
    const { error, data } = await call("viewport-profiles-set", { body: { profiles: now } });
    setBusy(false);
    setFailed(Boolean(error));
    if (error) return;
    changeProfiles(data.profiles);
    setSaved(data.profiles);
    edit(null, data.profiles);
  }

  return (
    <section className="profiles">
      <h2>Profile màn hình<Help about="Profile màn hình">{`Owner thêm, sửa, xóa; nhân viên chỉ chọn. Tối đa ${MAX_VIEWPORTS} profile Mở sẵn: chúng tự hiện trong Xem trước khi mở một bài chưa có bố cục riêng.`}</Help></h2>
      <div className="profiles__tools">
        <input type="search" className="search" aria-label="Tìm profile" placeholder="Tìm theo tên" value={text} onChange={({ target }) => setText(target.value)} />
        <select aria-label="Lọc theo nhóm" value={group} onChange={({ target }) => setGroup(target.value)}>
          <option value="">Mọi nhóm</option>
          {GROUPS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        {owner && <Button ref={add} icon="plus" label="Thêm profile" disabled={rows.length >= MAX_PROFILES}
          onClick={() => edit({ id: crypto.randomUUID(), name: "", group: "mobile", width: 390, height: 844, open: false })} />}
      </div>
      <form noValidate onSubmit={(event) => void save(event)}>
        <div className="data-scroll">
          <table className="data-table">
            <thead>
              <tr>
                {(Object.keys(COLUMNS) as Column[]).map((column) => (
                  <th key={column} scope="col" className={column === "width" || column === "height" ? "is-number" : undefined} aria-sort={sort.by !== column ? undefined : sort.turn > 0 ? "ascending" : "descending"}>
                    <button type="button" onClick={() => setSort({ by: column, turn: sort.by === column && sort.turn > 0 ? -1 : 1 })}>{COLUMNS[column]}</button>
                  </th>
                ))}
                <th scope="col" className="profiles__open">Mở sẵn</th>
                {owner && <th scope="col" className="data-table__do">Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {list.map((row) => {
                const open = row.id === typing?.id ? typing : null;
                const called = (open ?? row).name || "profile mới";
                const side = (column: "width" | "height") => (
                  <td className="is-number">{open ? <input type="number" aria-label={COLUMNS[column]} min={SIDE.min} max={SIDE.max} defaultValue={row[column]} onChange={({ target }) => put({ ...open, [column]: target.valueAsNumber })} /> : row[column]}</td>
                );
                return (
                  <tr key={row.id}>
                    <th scope="row">{open ? <input type="text" autoFocus aria-label="Tên profile" maxLength={40} autoComplete="off" value={open.name} onChange={({ target }) => put({ ...open, name: target.value })} /> : row.name}</th>
                    <td>{open ? <select aria-label="Nhóm" value={open.group} onChange={({ target }) => put({ ...open, group: target.value as DeviceGroup })}>{GROUPS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select> : GROUP_NAMES[row.group]}</td>
                    {side("width")}
                    {side("height")}
                    <td className="profiles__open"><input type="checkbox" aria-label={`Mở sẵn ${called}`} checked={(open ?? row).open} disabled={!owner} onChange={({ target }) => put({ ...(open ?? row), open: target.checked })} /></td>
                    {owner && (
                      <td className="data-table__do">
                        <Button kind="ghost" size="s" icon={open ? "check" : "pencil"} iconOnly label={open ? "Xong" : `Sửa ${called}`} onClick={() => edit(open ? null : row)} />
                        <Button kind="ghost" size="s" icon="trash-2" iconOnly label={`Xóa ${called}`} onClick={() => {
                          edit(open ? null : typing, now.filter(({ id }) => id !== row.id));
                          add.current?.focus(); // the button that had the focus goes with its row
                        }} />
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="profiles__foot">
          <p className="note">{`Hiện ${list.length} trên ${rows.length} profile, ${now.filter(({ open }) => open).length} trên ${MAX_VIEWPORTS} mở sẵn`}</p>
          {owner && <p className="warn" role="alert">{problem ? PROBLEMS[problem] : failed ? "Chưa lưu được danh sách. Thử lại sau." : ""}</p>}
          {owner && <Button type="submit" kind="primary" label="Lưu danh sách" busy={busy} aria-disabled={same || problem !== "" || undefined} />}
        </div>
      </form>
    </section>
  );
}
