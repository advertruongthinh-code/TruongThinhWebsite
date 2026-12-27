import { GROUP_NAMES, MAX_VIEWPORTS, type DeviceGroup } from "../../cms/viewport-profiles.ts";
import { CANVAS_KEYS } from "../app/keymap.ts";
import { sessionOf, useRecord } from "../app/open-records.ts";
import { closeViewports, focusPanel } from "../dock/controller.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { MenuButton } from "../ui/Menu.tsx";
import { ContextGroup } from "./ContextGroup.tsx";
import { canvasCommands } from "./commands.ts";
import { pathOf, rebuild } from "./preview.ts";
import { change } from "./store.ts";
import { isFull, mayRemove, nameOf, pickedViews, profiles, rotate, setProfile, type Canvas, type Viewport } from "./views.ts";

const STAGING = "https://staging.truongthinhads.vn";
const LOCALES = [["vi", "Tiếng Việt"], ["en", "English"]] as const;
const MODES = [[true, "Sửa", "Chế độ sửa: bấm vào trang để chọn chỗ sửa"], [false, "Xem", "Chế độ xem: dùng trang như khách"]] as const;

// The bar over the canvas (cms-viewports R7): the selection, the canvas, what is picked on the page, and on the right what holds for the whole
// record. `apart`: over a viewport in a panel of its own, for that one.
export function ViewportBar({ at, canvas, apart }: { at: string; canvas: Canvas; apart?: Viewport }) {
  const { status } = useRecord(at);
  const { record, data } = (sessionOf(at)?.state ?? {}) as { record?: { type: string }; data?: unknown };
  const staging = record && status === "published" ? `${STAGING}${pathOf(record.type, data, canvas.locale)}` : null;
  const picked = apart ? [apart] : pickedViews(canvas);
  const ids = picked.map(({ id }) => id);
  const [one] = picked;
  const full = isFull(canvas);
  const groups = (Object.keys(GROUP_NAMES) as DeviceGroup[]).filter((name) => profiles.some(({ group }) => group === name)).map((name) => ({
    label: GROUP_NAMES[name],
    items: profiles.filter(({ group }) => group === name).map((profile) => ({
      label: `${profile.name} ${profile.width} x ${profile.height}`, checked: picked.every((view) => view.profile === profile.id), run: () => change((now) => setProfile(now, profile, ids)),
    })),
  }));
  return (
    <div className="canvas-bar" role="toolbar" aria-label="Khung xem trước">
      <MenuButton size="s" label={picked.length === 1 ? nameOf(one) : picked.length ? `${picked.length} viewport` : "Chưa chọn viewport"} disabled={!picked.length} items={groups} />
      {picked.length === 1 && <span className="canvas-bar__size">{one.width} x {one.height}</span>}
      <Button kind="ghost" size="s" icon="rotate-cw" iconOnly label="Xoay ngang hoặc dọc" keys={apart ? undefined : CANVAS_KEYS.rotate} disabled={!picked.length} onClick={() => change((now) => rotate(now, ids))} />
      {apart ? <Button kind="ghost" size="s" label="Đưa về canvas" onClick={() => {
        closeViewports(at, canvas.apart.filter(({ id }) => id !== apart.id).map(({ id }) => id));
        focusPanel("record");
      }} /> : <>
        <Button kind="ghost" size="s" icon="monitor" iconOnly label="Mở thành panel" keys={CANVAS_KEYS.open} disabled={!picked.length || canvas.views.length < 2} onClick={canvasCommands.open} />
        <Button kind="ghost" size="s" icon="trash-2" iconOnly label="Bỏ viewport đang chọn" keys={CANVAS_KEYS.remove} disabled={!mayRemove(canvas)} onClick={canvasCommands.remove} />
        <hr />
        <Button kind="ghost" size="s" icon="plus" iconOnly label={full ? `Tối đa ${MAX_VIEWPORTS} viewport` : "Thêm viewport"} keys={CANVAS_KEYS.add} aria-disabled={full || undefined} onClick={canvasCommands.add} />
        <MenuButton kind="ghost" size="s" icon="layout-grid" label="Tự xếp" items={[
          { label: "Xếp ngang theo nhóm thiết bị", keys: CANVAS_KEYS.rows, run: canvasCommands.rows },
          { label: "Xếp dọc theo nhóm thiết bị", keys: CANVAS_KEYS.columns, run: canvasCommands.columns },
        ]} />
      </>}
      <ContextGroup of={at} apart={apart?.id} />
      <div className="canvas-bar__record">
        <div className="segs" role="group" aria-label="Ngôn ngữ xem trước">
          {LOCALES.map(([id, name]) => <button key={id} type="button" className="seg" aria-pressed={canvas.locale === id} onClick={() => { change((now) => ({ ...now, locale: id })); rebuild(at); }}>{name}</button>)}
        </div>
        <div className="segs" role="group" aria-label="Chế độ">
          {MODES.map(([editing, name, tip]) => <button key={name} type="button" className="seg" aria-label={`Chế độ ${name.toLowerCase()}`} data-tip={tip} aria-pressed={canvas.editing === editing} onClick={() => change((now) => ({ ...now, editing }))}>{name}</button>)}
        </div>
        <a className="ui-btn ui-btn--ghost ui-btn--s ui-btn--icon" aria-label="Mở trên staging" data-tip={staging ? "Mở trên staging" : "Bài chưa đăng nên chưa có trên staging"} target="_blank" rel="noopener" {...(staging ? { href: staging } : { "aria-disabled": true })}><Icon name="external-link" /></a>
      </div>
    </div>
  );
}
