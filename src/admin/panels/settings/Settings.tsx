import { useState, type ReactNode } from "react";
import { signOutEverywhere } from "../../app/account.ts";
import { drafts, session } from "../../drafts.js";
import type { User } from "../../app/store.ts";
import { ThemePicker } from "../../app/TopBar.tsx";
import { Accounts, ROLES } from "../../ops/Accounts.tsx";
import { Button } from "../../ui/Button.tsx";
import { Confirm } from "../../ui/Confirm.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { About } from "./About.tsx";
import { Layouts } from "./Layouts.tsx";
import { Profiles } from "./Profiles.tsx";

// The settings panel (cms-account R4): the part "Cá nhân" is for everyone, the part "Tài khoản" is for the owner,
// and only the owner changes "Profile màn hình" (cms-viewports R8).
export function Settings({ user, onTheme, keys }: { user: User; onTheme: (pref: string) => void; keys: ReactNode }) {
  const [asking, setAsking] = useState(false);
  const waiting = asking ? drafts.unsynced() : 0;
  const ask = [
    "Mọi máy, kể cả máy này, phải đăng nhập lại. Staging trên các máy đó cũng đăng xuất.",
    waiting > 0 && `${waiting} nháp chưa lên server vẫn ở máy này, chỉ thấy lại khi đăng nhập đúng tài khoản này trên máy này.`,
    waiting > 0 && session.state.storageFull && "Bộ nhớ trình duyệt đầy: phần đang sửa chưa lên server sẽ mất.",
  ].filter(Boolean).join(" ");
  return (
    <>
      <section className="settings-me">
        <h2>Cá nhân</h2>
        <dl>
          <dt>Email</dt>
          <dd>{user.email}</dd>
          <dt>Vai trò</dt>
          <dd>{ROLES[user.role]}</dd>
          <dt>Giao diện</dt>
          <dd><ThemePicker onTheme={onTheme} /></dd>
          <dt>Bố cục<Help about="Bố cục">Bố cục giữ chỗ, cỡ và trạng thái mở hay thu của các panel ở hai mép. Áp bố cục không đóng tab nào đang mở.</Help></dt>
          <dd><Layouts saved={user.prefs?.layouts ?? []} /></dd>
          <dt>Phiên đăng nhập</dt>
          <dd><Button label="Đăng xuất khỏi mọi máy" onClick={() => setAsking(true)} /></dd>
        </dl>
        {asking && (
          <Confirm text={ask} stay="Ở lại" go="Đăng xuất khỏi mọi máy"
            onGo={() => void signOutEverywhere(user.email)} onClose={() => setAsking(false)} />
        )}
      </section>
      {user.role === "owner" && (
        <section aria-label="Tài khoản">
          <h2>Tài khoản<Help about="Tài khoản">Người có trong danh sách đăng nhập CMS bằng email Google. Owner toàn quyền; Nhân viên soạn, lưu, upload, phát hành, không quản lý tài khoản. Người thêm mới là Nhân viên. Khóa thì người đó bị chặn ngay.</Help></h2>
          <Accounts />
        </section>
      )}
      <Profiles owner={user.role === "owner"} />
      <section aria-label="Phím tắt">
        <h2>Phím tắt</h2>
        {keys}
      </section>
      <About />
    </>
  );
}
