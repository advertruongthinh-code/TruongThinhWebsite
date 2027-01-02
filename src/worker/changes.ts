// Content changes between two snapshots (docs/designs/cms/cms-staging-hud.md R4), from the audit log: the list of the release
// dialog, and later of the staging HUD and the compare panel. Reorders and records that a finished variant let through are not in it.
import type { Env } from "./env.ts";
import type { RecordType } from "../cms/contract.ts";

const MAX_ITEMS = 1000;
// upload-media is left out: a new file reaches the site only through a record that uses it.
const COMMANDS = ["create", "save", "trash", "restore", "purge", "update-media", "taxonomy"];
const ADDS = "('create', 'restore')";
const REMOVES = "('trash', 'purge')";
// Live = the row is in the snapshot (commands/snapshot.ts LIVE); media records never are, so they only follow the commands.
const SQL = `WITH touched AS (
  SELECT type, id, MIN(seq) AS first_seq, MAX(seq) AS last_seq FROM audit_log
  WHERE at > ? AND at <= ? AND result = 'ok' AND command IN (SELECT value FROM json_each(?)) GROUP BY type, id)
SELECT t.type, t.id, r.name, a.command AS first, z.command AS last, COALESCE(r.pending, 0) AS pending, z.email, z.at
FROM touched t JOIN audit_log a ON a.seq = t.first_seq JOIN audit_log z ON z.seq = t.last_seq
LEFT JOIN records r ON r.type = t.type AND r.id = t.id
WHERE CASE WHEN z.command IN ${REMOVES} THEN a.command NOT IN ${ADDS}
  ELSE t.type = 'media' OR (r.status = 'published' AND (r.pending = 0 OR r.live_version IS NOT NULL)) END
ORDER BY t.last_seq DESC LIMIT ${MAX_ITEMS + 1}`;

export interface Change {
  type: RecordType;
  id: string;
  name: string | null; // null once the record is purged
  kind: "new" | "edit" | "delete";
  pending: boolean; // the site still shows the version before, until the variants are ready
  by: string;
  at: string;
}

// Changes after `since` and not later than `until` (snapshotAt values), newest first.
export async function changesSince(env: Env, since: string, until: string): Promise<{ items: Change[]; truncated: boolean }> {
  type Row = Pick<Change, "type" | "id" | "name" | "at"> & { first: string; last: string; pending: number; email: string };
  const { results } = await env.DB.prepare(SQL).bind(since, until, JSON.stringify(COMMANDS)).all<Row>();
  const items = results.slice(0, MAX_ITEMS).map(({ type, id, name, first, last, pending, email, at }): Change => ({
    type,
    id,
    name,
    kind: last === "trash" || last === "purge" ? "delete" : first === "create" || first === "restore" ? "new" : "edit",
    pending: pending > 0,
    by: email.split("@")[0],
    at,
  }));
  return { items, truncated: results.length > MAX_ITEMS };
}
