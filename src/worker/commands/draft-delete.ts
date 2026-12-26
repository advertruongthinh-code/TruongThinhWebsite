// POST /api/admin/draft-delete { type, id, draft? } (docs/designs/cms/cms-account.md R5): drops the caller's draft; no draft is still ok.
import { HttpError, isPlainObject, json, readJson } from "../http.ts";
import { draftTarget } from "./draft-put.ts";
import type { Command } from "../command.ts";
import type { RecordType } from "../../cms/contract.ts";
import type { Env } from "../env.ts";
import type { Guard } from "../http.ts";

const PUTS_MAX = 20;

/** The delete statement of one draft, for save too. `draft` { rev, puts } is the one the page knows: a request that arrives late then never
    drops a newer draft. `puts` are the marks of its puts without an answer. Without `draft` any draft of the record goes. */
export function dropDraft(env: Env, email: string, { type, id, draft }: { type: RecordType; id: string; draft?: unknown }, G: Guard = { sql: "TRUE", args: [] }) {
  const known = draft !== undefined;
  if (known && !(isPlainObject(draft) && Number.isInteger(draft.rev) && Array.isArray(draft.puts) && draft.puts.length <= PUTS_MAX && draft.puts.every((put) => typeof put === "string"))) throw new HttpError(400, { error: "shape" });
  return env.DB.prepare(`DELETE FROM drafts WHERE email = ? AND type = ? AND id = ? AND ${known ? "(rev = ? OR json_extract(body, '$.put') IN (SELECT value FROM json_each(?)))" : "TRUE"} AND ${G.sql}`)
    .bind(email, type, id, ...(known ? [draft.rev, JSON.stringify(draft.puts)] : []), ...G.args);
}

export default {
  method: "POST",
  quiet: true,
  async run(request, env, _ctx, actor) {
    const { type, id, draft } = await readJson<{ type: RecordType; id: unknown; draft?: unknown }>(request);
    if (!draftTarget(type, id)) throw new HttpError(400, { error: "shape" });
    await dropDraft(env, actor.email, { type, id, draft }).run();
    return json({ ok: true });
  },
} satisfies Command;
