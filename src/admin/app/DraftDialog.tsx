import type { Drafts } from "../../cms/draft-session.ts";
import { NounOf } from "../../cms/nouns.ts";
import { time } from "../dom.js";
import { Choice } from "./Choice.tsx";
import { resolveDraft } from "./record.ts";
import { store } from "./store.ts";

export type Clash = NonNullable<ReturnType<Drafts["clash"]>>;

const about = (seconds: number, changes: number) => `sửa lúc ${time(new Date(seconds * 1000).toISOString())}, ${changes} thay đổi`;

// cms-account R5: the account has a draft on the server that this machine has not seen. Neither one is written over before the choice.
export const DraftDialog = ({ server, edited, changes }: Clash) => (
  <Choice title={`${NounOf(store.get().at)} này có hai bản nháp`}
    text={`"${store.get().name}": bản trên máy này ${about(edited / 1000, changes)}. Bản trên server ${about(server.updatedAt, server.body.changes ?? 1)}. Bản không chọn sẽ mất.`}
    take="Lấy bản trên server" keep="Giữ bản trên máy này" choose={resolveDraft} onClose={() => store.set({ clash: null })} />
);
