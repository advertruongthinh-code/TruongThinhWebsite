import { useEffect, useRef, useState } from "react";
import { signOutEverywhere } from "../../app/account.ts";
import { listDrafts, session } from "../../drafts.js";
import { toast, type User } from "../../app/store.ts";
import { ThemePicker } from "../../app/TopBar.tsx";
import { mountAccounts, ROLES } from "../../ops/accounts.js";
import { Button } from "../../ui/Button.tsx";
import { Confirm } from "../../ui/Confirm.tsx";
import { Help } from "../../ui/Tooltip.tsx";
import { Layouts } from "./Layouts.tsx";

// The settings panel (cms-account R4): the part "Cá nhân" is for everyone, the part "Tài khoản" is for the owner.
export function Settings({ user, onTheme }: { user: User; onTheme: (pref: string) => void }) {
  const [asking, setAsking] = useState(false);
  const drafts = asking ? listDrafts(localStorage).length : 0;
  const ask = [
    "Mọi máy, kể cả máy này, phải đăng nhập lại. Staging trên các máy đó cũng đăng xuất.",
    drafts > 0 && `${drafts} nháp vẫn ở máy này, người đăng nhập sau trên máy này thấy được.`,
    session.state.storageFull && session.state.changes > 0 && "Bộ nhớ trình duyệt đầy: phần đang sửa chưa ghi được vào nháp sẽ mất.",
  ].filter(Boolean).join(" ");
  const accounts = useRef<HTMLDivElement>(null);
  useEffect(() => { if (accounts.current) void mountAccounts(accounts.current, { toast }); }, []);
  return (
    <>
      <section className="settings-me">
        <h2>Cá nhân</h2>
        <dl>
          <dt>Email</dt>
          <dd>{user.email}</dd>
          <dt>Vai trò</dt>
          <dd>{ROLES[user.role as keyof typeof ROLES]}</dd>
          <dt>Giao diện</dt>
          <dd><ThemePicker onTheme={onTheme} /></dd>
          <dt>Bố cục<Help about="Bố cục">Bố cục giữ chỗ, cỡ và trạng thái mở hay thu của các panel ở ba mép. Áp bố cục không đóng tab nào đang mở.</Help></dt>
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
        <section>
          <h2>Tài khoản<Help about="Tài khoản">Người có trong danh sách đăng nhập CMS bằng email Google. Owner toàn quyền; Nhân viên soạn, lưu, upload, phát hành, không quản lý tài khoản. Khóa thì người đó bị chặn ngay.</Help></h2>
          <div ref={accounts} />
        </section>
      )}
    </>
  );
}
