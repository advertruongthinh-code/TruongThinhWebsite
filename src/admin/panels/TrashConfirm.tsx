import { recordKey } from "../../cms/draft-session.ts";
import { trashRecord } from "../app/record.ts";
import { drafts } from "../drafts.js";
import { Confirm } from "../ui/Confirm.tsx";

/** Asks before a record goes to the trash (cms-editor-ops R4). `page`: of a hero slide, the page that opens after it. */
export function TrashConfirm({ record, name, go = "Đưa vào thùng rác", onClose }: { record: { type: string; id: string; status: string; page?: string | null }; name: string; go?: string; onClose: () => void }) {
  const text = [
    `"${name}"${record.status === "published" ? " sẽ biến mất khỏi staging ở lần dựng sau, và khỏi site chính ở lần phát hành sau." : " chưa lên site."}`,
    drafts.sync(recordKey(record.type, record.id)) && "Nháp chưa lưu của bạn cũng mất.",
    "Khôi phục được trong 30 ngày.",
  ].filter(Boolean).join(" ");
  return <Confirm text={text} stay="Giữ lại" go={go} onGo={() => trashRecord(record)} onClose={onClose} />;
}
