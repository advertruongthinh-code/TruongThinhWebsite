// The D1 columns the Worker reads, as src/db/migrations defines them. Types only: a query names the columns it selects with
// Pick, so a column is typed here once, when a query first reads it.
import type { RecordType } from "../cms/contract.ts";
import type { Role } from "./command.ts";

export type LiveStatus = "draft" | "published";
export interface RecordRow {
  type: RecordType;
  id: string;
  status: LiveStatus | "trashed";
  prev_status: LiveStatus | null;
  version: number;
  live_version: number | null;
  pending: number;
  position: number;
  name: string;
  slug_vi: string | null;
  slug_en: string | null;
  data: string;
  write_id: string;
  updated_at: string;
  updated_by: string;
  trashed_at: string | null;
}
export interface VariantRow {
  key: string;
  media_id: string;
  crop: string;
  status: "pending" | "ready" | "error";
  error: string | null;
  created_at: string;
}
export interface SettingRow { key: string; value: string }
export interface AccountRow { email: string; role: Role; status: "active" | "locked"; updated_at: string }
export interface AccountSessionRow {
  email: string;
  signed_out_before: number | null;
  revoke_pending: number;
  active_client: string | null;
  active_at: number | null;
}
export interface AccountPrefsRow { theme: string; workspace: string | null; layouts: string }
export interface DraftRow { type: RecordType; id: string; email: string; base_version: number; rev: number; changes: number; body: string; updated_at: number }
export interface AuditRow { seq: number; at: string; email: string; command: string; type: string | null; id: string | null; result: string }
