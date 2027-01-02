// The part "Tài khoản" of the settings panel (cms-editor-ops R6, cms-account R2, R7): who may use the CMS. Only for the owner.
// Emails stay in this part: nothing of them goes to localStorage or to the layout of the dock.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { call } from "../api.js";
import { toast } from "../app/store.ts";
import { time } from "../dom.js";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Field } from "../ui/Field.tsx";

export const ROLES: Record<string, string> = { owner: "Owner", staff: "Nhân viên" };
interface Account { email: string; role: string; status: "active" | "locked"; updated_at: string; revokePending: boolean; revokeGivenUp: boolean; drafts: number }
interface Listed { items: Account[]; me: string; accessDrift: { onlyAccess: string[]; onlyAccounts: string[] } | null }
type Ask = "lock" | "signout" | "delete";

const ERRORS: Record<string, string> = {
  access: "Chưa đổi được quyền đăng nhập, thử lại sau.",
  "last-owner": "Phải còn ít nhất một owner đang mở.",
  exists: "Email này đã có trong danh sách.",
  shape: "Email chưa đúng dạng.",
  "not-found": "Tài khoản này đã bị xóa ở nơi khác.",
};
const said = ({ status, data }: { status: number; data: { error?: string } }) => (status === 0 ? "Mất kết nối, thử lại sau." : ERRORS[data.error ?? ""] ?? `Lỗi ${status}.`);

const GO: Record<Ask, string> = { lock: "Khóa", signout: "Đăng xuất", delete: "Xóa" };
const question = (ask: Ask, { email, drafts }: Account, mine: boolean) => ({
  lock: mine ? "Khóa chính tài khoản của bạn? Bạn sẽ bị đăng xuất khỏi CMS ngay." : `Khóa ${email}? Người này không vào được CMS nữa cho tới khi mở lại.`,
  signout: `Đăng xuất ${email} khỏi mọi máy? Người này đăng nhập lại được ngay. Phần đang gõ dở chưa kịp lưu nháp có thể mất.`,
  delete: `Xóa tài khoản ${email}? Không hoàn tác được.${drafts ? ` Còn ${drafts} nháp chưa lưu của người này sẽ mất.` : ""}`,
})[ask];

export function Accounts() {
  const [list, setList] = useState<Listed | null>(null);
  const [email, setEmail] = useState("");
  const [refused, setRefused] = useState(""); // the email that was typed
  const [failed, setFailed] = useState(""); // what was asked of a row
  const [adding, setAdding] = useState(false);
  const [asking, setAsking] = useState<{ ask: Ask; account: Account } | null>(null);
  /** Locked in the CMS while Cloudflare still lets them sign in. */
  const [unsynced, setUnsynced] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);

  async function load() {
    const answer = await call("account-list");
    if (answer.error) setFailed(said(answer));
    else setList(answer.data);
  }
  useEffect(() => void load(), []);

  async function add(event: FormEvent) {
    event.preventDefault();
    setAdding(true);
    const answer = await call("account-add", { body: { email, role: "staff" } });
    setAdding(false);
    setRefused(answer.error ? said(answer) : "");
    if (answer.error) return;
    setEmail("");
    toast(`Đã thêm ${answer.data.email}.`);
    await load();
  }

  /** One command on one account; undefined: it was refused, and the part says why. */
  async function run(command: string, account: Account, change = {}) {
    setFailed("");
    const answer = await call(command, { body: { email: account.email, ...change } });
    await load();
    if (answer.error) return setFailed(said(answer));
    return answer.data as { accessSynced: boolean };
  }
  async function setStatus(account: Account, status: Account["status"]) {
    const done = await run("account-update", account, { status });
    if (done) setUnsynced((now) => [...now.filter((other) => other !== account.email), ...(done.accessSynced ? [] : [account.email])]);
  }
  async function signOut(account: Account) {
    if (await run("account-signout", account)) toast(`Đã đăng xuất ${account.email} khỏi mọi máy.`);
  }
  async function remove(account: Account) {
    form.current!.querySelector("input")!.focus(); // the button that had the focus goes with its row
    const done = await run("account-delete", account);
    if (done) toast(done.accessSynced ? `Đã xóa ${account.email}.` : `Đã xóa ${account.email}. CMS chặn người này rồi, nhưng chưa thu hồi được phiên ở Cloudflare.`);
  }
  const DO: Record<Ask, (account: Account) => Promise<void>> = { lock: (account) => setStatus(account, "locked"), signout: signOut, delete: remove };

  const drift = list?.accessDrift ? list.accessDrift.onlyAccess.length + list.accessDrift.onlyAccounts.length : 0;
  return (
    <div className="accounts">
      {drift > 0 && <p className="warn">{`Danh sách đăng nhập lệch với bảng tài khoản: ${drift} email.`}</p>}
      <form ref={form} noValidate className="accounts__add" onSubmit={(event) => void add(event)}>
        <Field label="Email Google" type="email" value={email} error={refused} alert autoComplete="off" onInput={(typed) => { setEmail(typed); setRefused(""); }} />
        <Button type="submit" icon="plus" label="Thêm tài khoản" busy={adding} />
      </form>
      <p className="warn" role="alert">{failed}</p>
      {list && (
        <div className="data-scroll">
          <table className="data-table">
            <thead>
              <tr>{["Email", "Vai trò", "Trạng thái", "Lần sửa cuối"].map((name) => <th key={name} scope="col">{name}</th>)}<th scope="col" className="data-table__do">Thao tác</th></tr>
            </thead>
            <tbody>
              {list.items.map((account) => {
                const { email: who, role, status, updated_at: at, revokePending, revokeGivenUp } = account;
                const [locked, mine] = [status === "locked", who === list.me];
                return (
                  <tr key={who}>
                    <th scope="row">
                      {who}{mine && " (bạn)"}
                      {locked && (unsynced.includes(who) || list.accessDrift?.onlyAccess.includes(who)) && <small className="warn">Đã khóa trong CMS, chưa gỡ được khỏi đăng nhập. <button type="button" className="link" onClick={() => void setStatus(account, "locked")}>Thử lại</button></small>}
                      {revokePending && <small className="warn">{revokeGivenUp ? <>Chưa thu hồi được ở Cloudflare. {!mine && <button type="button" className="link" onClick={() => setAsking({ ask: "signout", account })}>Thử lại</button>}</> : "Chưa thu hồi ở Cloudflare, đang thử lại. Khi thu hồi xong, mọi máy phải đăng nhập lại"}</small>}
                    </th>
                    <td>{ROLES[role]}</td>
                    <td><Badge tone={locked ? "danger" : "ok"}>{locked ? "Đã khóa" : "Đang mở"}</Badge></td>
                    <td>{time(at)}</td>
                    <td className="data-table__do">
                      <Button size="s" label={locked ? "Mở lại" : "Khóa"} aria-label={`${locked ? "Mở lại" : "Khóa"} ${who}`} onClick={() => (locked ? void setStatus(account, "active") : setAsking({ ask: "lock", account }))} />
                      {/* The person's own sign-out is in "Cá nhân", which looks after the drafts of this page first. */}
                      {!mine && <Button kind="ghost" size="s" icon="log-out" iconOnly label={`Đăng xuất ${who} khỏi mọi máy`} onClick={() => setAsking({ ask: "signout", account })} />}
                      {role === "staff" && <Button kind="ghost" size="s" icon="trash-2" iconOnly label={`Xóa ${who}`} onClick={() => setAsking({ ask: "delete", account })} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {asking && <Confirm text={question(asking.ask, asking.account, asking.account.email === list?.me)} stay="Hủy" go={GO[asking.ask]} onGo={() => void DO[asking.ask](asking.account)} onClose={() => setAsking(null)} />}
    </div>
  );
}
