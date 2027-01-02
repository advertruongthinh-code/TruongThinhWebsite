import { Confirm } from "./Confirm.tsx";

/** Asks before "Bỏ thay đổi" (cms-editor R8): what goes cannot come back. */
export const DropConfirm = ({ name, onGo, onClose }: { name: string; onGo: () => void; onClose: () => void }) => (
  <Confirm text={`Bỏ mọi thay đổi chưa lưu của "${name}"? Trang về bản đã lưu gần nhất, phần vừa sửa không lấy lại được.`} stay="Giữ lại" go="Bỏ thay đổi" onGo={onGo} onClose={onClose} />
);
