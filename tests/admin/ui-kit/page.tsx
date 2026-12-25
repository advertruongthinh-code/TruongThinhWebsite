import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Badge } from "../../../src/admin/ui/Badge.tsx";
import { Button } from "../../../src/admin/ui/Button.tsx";
import { Icon } from "../../../src/admin/ui/Icon.tsx";
import { ICONS, type IconName } from "../../../src/admin/ui/icons.ts";
import { Menu, MenuButton, openAtPointer, type MenuEntry } from "../../../src/admin/ui/Menu.tsx";
import { Segmented } from "../../../src/admin/ui/Segmented.tsx";
import { Help, Tooltips } from "../../../src/admin/ui/Tooltip.tsx";

// Every shared part of the CMS in every state, for tests/admin/ui-kit.e2e.mjs and for a look by eye (KIT_SHOTS). Never shipped.
const log = (text: string) => { document.getElementById("log")!.textContent = text; };
const run = (text: string) => () => log(text);
const TAB_MENU: MenuEntry[] = [
  { label: "Đóng tab", keys: "Ctrl+W", run: run("Đóng tab") },
  { label: "Đóng các tab khác", run: run("Đóng các tab khác") },
  null,
  { label: "Làm mới", keys: "L", run: run("Làm mới") },
  null,
  { label: "Ghim tab", run: run("Ghim tab") },
  { label: "Thêm vào nhóm tab", keys: "N", items: [{ label: "Nhóm mới", run: run("Nhóm mới") }, { label: "Tin tức", run: run("Tin tức") }] },
  { label: "Chuyển tới", items: [{ label: "Trái", run: run("Trái") }, { label: "Phải", run: run("Phải") }, null, { label: "Group khác", items: [{ label: "Group 2", run: run("Group 2") }] }] },
];
const KINDS = ["primary", "secondary", "ghost", "danger"] as const;
const SIZES = ["l", "m", "s"] as const;
const LOOKS: Record<(typeof KINDS)[number], { label: string; icon: IconName }> = {
  primary: { label: "Phát hành", icon: "upload" },
  secondary: { label: "Lưu", icon: "save" },
  ghost: { label: "Hoàn tác", icon: "undo-2" },
  danger: { label: "Xóa hẳn", icon: "trash-2" },
};

function Kit() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [scheme, setScheme] = useState("dark");
  return (
    <main>
      <h1>Bộ phận dùng chung của CMS</h1>
      <section id="buttons">
        {KINDS.map((kind) => (
          <div className="line" key={kind}>
            {SIZES.map((size) => (
              <span className="line" key={size}>
                <Button {...LOOKS[kind]} kind={kind} size={size} iconOnly />
                <Button label={LOOKS[kind].label} kind={kind} size={size} />
                <Button {...LOOKS[kind]} kind={kind} size={size} />
              </span>
            ))}
          </div>
        ))}
        <div className="line" id="states">
          {KINDS.map((kind) => <Button key={kind} {...LOOKS[kind]} kind={kind} disabled />)}
          {KINDS.map((kind) => <Button key={kind} {...LOOKS[kind]} kind={kind} busy onClick={run("busy")} />)}
          <Button label="Lưu" busy /><Button label="Hoàn tác" icon="undo-2" kind="ghost" iconOnly aria-pressed />
        </div>
        <div className="line">
          <div className="slot" id="wide" style={{ width: 160 }}><Button label="Lưu bài" icon="save" keys="Ctrl+S" onClick={run("Lưu bài")} /></div>
          <div className="slot" id="narrow" style={{ width: 90 }}><Button label="Phát hành" icon="upload" kind="primary" onClick={run("Phát hành")} /></div>
          <Button label="Chỉ có chữ" id="plain" />
          <MenuButton label="Bảng" items={TAB_MENU} id="menu-button" />
          <MenuButton label="Thêm thao tác" icon="settings" iconOnly kind="ghost" items={TAB_MENU} />
          <MenuButton label="Đang chạy" items={TAB_MENU} id="busy-menu" busy />
          <MenuButton label="Tên dài" id="long-menu" items={[{ label: "Chuyển sang nhóm tab Công trình nhà ở và kinh doanh đang làm dở", run: run("dài") }, { label: "Ngắn", run: run("Ngắn") }]} />
        </div>
      </section>
      <section className="line">
        <div className="segs"><button type="button" className="seg" aria-pressed="true">Tất cả</button><button type="button" className="seg" aria-pressed="false">Nháp</button></div>
        <div className="theme-pill">{(["sun", "moon"] as const).map((icon) => <button key={icon} type="button" aria-label={icon} aria-pressed={icon === "sun"}><Icon name={icon} /></button>)}</div>
        <div className="props__tabs" role="tablist"><button type="button" role="tab" aria-selected="true">Thông tin</button><button type="button" role="tab" aria-selected="false">Layout</button></div>
        <div className="dock" style={{ position: "static" }}><div className="dv-groupview"><button type="button" className="dv-tab dv-active-tab">Tab dock</button></div></div>
        <div id="scroller"><button type="button" id="before">Trước</button><Button label="Ở dưới" icon="search" iconOnly /></div>
      </section>
      <dialog id="dialog"><Button label="Tìm trong hộp thoại" icon="search" iconOnly /></dialog>
      <section className="line" id="badges">
        <Badge>Nháp</Badge><Badge tone="ok" icon="upload">Đã lên staging</Badge><Badge tone="warn" icon="triangle-alert">Thiếu 2</Badge><Badge tone="danger" icon="x">Dựng lỗi</Badge>
        <Segmented label="Giao diện" value={scheme} onChange={setScheme} options={[{ id: "light", label: "Sáng", icon: "sun" }, { id: "dark", label: "Tối", icon: "moon" }, { id: "system", label: "Theo hệ thống", icon: "monitor" }]} />
      </section>
      <section className="line">{(Object.keys(ICONS) as IconName[]).map((name) => <span key={name} title={name} data-icon={name}><Icon name={name} /></span>)}</section>
      <section className="card">
        <div className="line" id="help-row"><strong>Tên định danh</strong><Help about="tên định danh">Tên định danh nằm trong đường link của bài. Đổi tên thì link cũ tự chuyển sang link mới.</Help></div>
        <label className="field"><span>Tiêu đề</span><input placeholder="Nhập tiêu đề" /></label>
        <label className="field field--error"><span>Đường link</span><input defaultValue="bang-hieu" /><small className="field__error">Đường link này đã có, đổi tên khác.</small></label>
        <button type="button" className="row" id="row" onContextMenu={(event) => openAtPointer(event, setAt)}><span className="row__name">Dòng danh sách</span></button>
        <button type="button" className="row" aria-current="true"><span className="row__name">Dòng đang chọn</span></button>
        <a href="#log" className="link">Một link trên nền panel</a>
      </section>
      <output id="log" />
      {at && <Menu label="Thao tác với dòng" items={TAB_MENU} at={at} onClose={() => setAt(null)} />}
      <Tooltips />
    </main>
  );
}

createRoot(document.getElementById("app")!).render(<Kit />);
