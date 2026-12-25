// Puts the paged admin snapshot (src/worker/commands/snapshot.mjs) back into one { schema, takenAt, records, redirects, held }
// for snapshotToFiles. get(query) returns the parsed JSON of /api/admin/snapshot?<query> and throws on a non-2xx answer.
// A write between two calls changes
// the stamp; then every page is read again, at most `tries` times.
// The parsed answers stay unchecked beyond what the code below tests, and so does the result.
type Answer = { [field: string]: unknown } | null | undefined;
export async function collectSnapshot(get: (query: string) => Promise<Answer>, tries = 3) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const index = await get("");
    if (typeof index?.stamp !== "string" || !((index.pageSize as number) > 0) || typeof index.types !== "object" || !index.types) throw new Error("snapshot index has no stamp, pageSize or types");
    const records: Record<string, unknown[]> = {};
    let changed = false;
    for (const [type, count] of Object.entries(index.types as Record<string, number>)) {
      records[type] = [];
      for (let page = 0; page * (index.pageSize as number) < count && !changed; page += 1) {
        const part = await get(`type=${encodeURIComponent(type)}&page=${page}`) as { stamp?: unknown; records: unknown[] };
        changed = part.stamp !== index.stamp;
        records[type].push(...part.records);
      }
      if (changed) break;
      if (records[type].length !== count) throw new Error(`snapshot type ${type}: ${records[type].length} records, index says ${count}`);
    }
    // A write to a type read earlier shows only in a fresh index.
    if (!changed && (await get("") as { stamp?: unknown }).stamp === index.stamp) {
      return { schema: index.schema, takenAt: index.takenAt, records, redirects: index.redirects, held: index.held };
    }
  }
  throw new Error(`snapshot kept changing while it was read (${tries} tries)`);
}
