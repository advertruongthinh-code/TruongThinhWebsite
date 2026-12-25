import { MESSAGES } from "../api.js";

// The sentence for a failed whoami: no access, an expired Access session, or no connection.
export const gateMessage = (error: string) =>
  error === "forbidden" ? "Tài khoản của bạn chưa được mở trong CMS." : error === "session" ? MESSAGES.session : "Chưa kết nối được CMS. Tải lại trang sau ít phút.";

// A page-wide message in place of the dock.
export const Gate = ({ message }: { message: string }) => (
  <div className="gate" id="gate" role="alert" hidden={!message}>{message && <p>{message}</p>}</div>
);
