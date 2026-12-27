import { GROUP_NAMES, MAX_VIEWPORTS, type DeviceGroup } from "../../cms/viewport-profiles.ts";
import { CANVAS_KEYS } from "../app/keymap.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { MenuButton } from "../ui/Menu.tsx";
import { ContextGroup } from "./ContextGroup.tsx";
import { canvasCommands } from "./commands.ts";
import { rebuild } from "./preview.ts";
import { change } from "./store.ts";
import { mayRemove, nameOf, pickedViews, profiles, setProfile, type Canvas } from "./views.ts";

const LOCALES = [["vi", "Tiếng Việt"], ["en", "English"]] as const;
const MODES = [[true, "Sửa", "Chế độ sửa: bấm vào trang để chọn chỗ sửa"], [false, "Xem", "Chế độ xem: dùng trang như khách"]] as const;

// The bar over the canvas (cms-viewports R7): the selection, the canvas, what is picked on the page, and on the right what holds for the whole record.
export function ViewportBar({ canvas, staging }: { canvas: Canvas; staging: string | null }) {
  const picked = pickedViews(canvas);
  const [one] = picked;
  const full = canvas.views.length >= MAX_VIEWPORTS;
  const groups = (Object.keys(GROUP_NAMES) as DeviceGroup[]).filter((name) => profiles.some(({ group }) => group === name)).map((name) => ({
    label: GROUP_NAMES[name],
    items: profiles.filter(({ group }) => group === name).map((profile) => ({
      label: `${profile.name} ${profile.width} x ${profile.height}`, checked: picked.every((view) => view.profile === profile.id), run: () => change((now) => setProfile(now, profile)),
    })),
  }));
  return (
    <div className="canvas-bar" role="toolbar" aria-label="Khung xem trước">
      <MenuButton size="s" label={picked.length === 1 ? nameOf(one) : picked.length ? `${picked.length} viewport` : "Chưa chọn viewport"} disabled={!picked.length} items={groups} />
      {picked.length === 1 && <span className="canvas-bar__size">{one.width} x {one.height}</span>}
      <Button kind="ghost" size="s" icon="rotate-cw" iconOnly label="Xoay ngang hoặc dọc" keys={CANVAS_KEYS.rotate} disabled={!picked.length} onClick={canvasCommands.rotate} />
      <Button kind="ghost" size="s" icon="trash-2" iconOnly label="Bỏ viewport đang chọn" keys={CANVAS_KEYS.remove} disabled={!mayRemove(canvas)} onClick={canvasCommands.remove} />
      <hr />
      <Button kind="ghost" size="s" icon="plus" iconOnly label={full ? `Tối đa ${MAX_VIEWPORTS} viewport` : "Thêm viewport"} keys={CANVAS_KEYS.add} aria-disabled={full || undefined} onClick={canvasCommands.add} />
      <MenuButton kind="ghost" size="s" icon="layout-grid" label="Tự xếp" items={[
        { label: "Xếp ngang theo nhóm thiết bị", keys: CANVAS_KEYS.rows, run: canvasCommands.rows },
        { label: "Xếp dọc theo nhóm thiết bị", keys: CANVAS_KEYS.columns, run: canvasCommands.columns },
      ]} />
      <ContextGroup />
      <div className="canvas-bar__record">
        <div className="segs" role="group" aria-label="Ngôn ngữ xem trước">
          {LOCALES.map(([id, name]) => <button key={id} type="button" className="seg" aria-pressed={canvas.locale === id} onClick={() => { change((now) => ({ ...now, locale: id })); rebuild(); }}>{name}</button>)}
        </div>
        <div className="segs" role="group" aria-label="Chế độ">
          {MODES.map(([editing, name, tip]) => <button key={name} type="button" className="seg" aria-label={`Chế độ ${name.toLowerCase()}`} data-tip={tip} aria-pressed={canvas.editing === editing} onClick={() => change((now) => ({ ...now, editing }))}>{name}</button>)}
        </div>
        <a className="ui-btn ui-btn--ghost ui-btn--s ui-btn--icon" aria-label="Mở trên staging" data-tip={staging ? "Mở trên staging" : "Bài chưa đăng nên chưa có trên staging"} target="_blank" rel="noopener" {...(staging ? { href: staging } : { "aria-disabled": true })}><Icon name="external-link" /></a>
      </div>
    </div>
  );
}
