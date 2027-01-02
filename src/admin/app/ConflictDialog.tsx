import { NounOf } from "../../cms/nouns.ts";
import { time } from "../dom.js";
import { Choice } from "./Choice.tsx";
import { resolveConflict } from "./record.ts";
import { store, type Conflict } from "./store.ts";

// R8: the other version's author and time, then "Lấy bản mới" or "Giữ bản của tôi".
export const ConflictDialog = ({ current }: Conflict) => (
  <Choice title={`${NounOf(store.get().at)} này đã có bản mới hơn`}
    text={`"${store.get().name}": ${current.updatedBy ?? "Một người khác"} đã lưu bản mới lúc ${time(current.updatedAt)}. Nháp của bạn chưa mất.`}
    take="Lấy bản mới" keep="Giữ bản của tôi" choose={resolveConflict} onClose={() => store.set({ conflict: null })} />
);
