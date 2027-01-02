// Shared helpers of the record commands (CMS plan P1, Q3, Q9, Q10): context for the validators, write guard, slug history.
import { IMAGE_SRC, imageFieldErrors } from "../../scripts/site/lib-pure.mjs";
import { ADVERTISING_CLUSTERS } from "../site/advertising-products/taxonomy.mjs";
import { SINGLETON_TYPES } from "../cms/contract.ts";
import { isLegacy, mediaPlaces, mediaRefs } from "../cms/media-ref.ts";
import { placeName } from "../cms/place-names.ts";
import { homeNewsErrors, poolLoss, poolOf } from "../cms/rules.ts";
import { repoTaxonomy, TAXONOMY } from "../cms/taxonomy.ts";
import { HttpError } from "./http.ts";
import type { FullContext, Media, RecordData, RecordType } from "../cms/contract.ts";
import type { PoolRow } from "../cms/rules.ts";
import type { Taxonomy } from "../cms/taxonomy.ts";
import type { Loose, MediaUse } from "../cms/media-ref.ts";
import type { Place } from "../cms/place.ts";
import type { Env } from "./env.ts";
import type { Guard, Target } from "./http.ts";
import type { RecordRow } from "./rows.ts";

// cms.md R4: these types only have get and save, are always published, never trashed or created.
export const FIXED_TYPES: readonly RecordType[] = [...SINGLETON_TYPES, "page-copy"];

export const CATEGORIES = ADVERTISING_CLUSTERS.map(({ id }) => ({ slug: id }));
export const VARIANT_SRC = /^\/v\/[0-9a-f]{32}\/[a-z0-9-]+\.webp$/;
const SLUG_HISTORY_MAX = 1200;

// The validators ask only whether the id exists, so no slug is read.
interface PublishedPage { id: string; slugVi?: string; slugEn?: string }
export async function loadContext(env: Env) {
  const { results } = await env.DB.prepare("SELECT type, id, json_extract(data, '$.homeNews') AS home FROM records WHERE type IN ('news', 'project') AND status = 'published'").all<Pick<RecordRow, "type" | "id"> & { home: number | null }>();
  const projects = new Map<string, PublishedPage>();
  const news = new Map<string, PublishedPage>();
  for (const { type, id } of results) (type === "project" ? projects : news).set(id, { id });
  return { projects, news, homeNews: results.filter(({ type, home }) => type === "news" && home).map(({ id }) => id) };
}

// The media records of these ids, with the poster of each video among them.
export async function loadMedia(env: Env, ids: string[]): Promise<Map<string, Media>> {
  if (!ids.length) return new Map();
  const { results } = await env.DB
    .prepare("WITH ids AS (SELECT value AS id FROM json_each(?)) SELECT id, data FROM records WHERE type = 'media' AND status != 'trashed' AND (id IN ids OR id IN (SELECT json_extract(data, '$.posterId') FROM records WHERE type = 'media' AND id IN ids))")
    .bind(JSON.stringify(ids))
    .all<Pick<RecordRow, "id" | "data">>();
  return new Map(results.map((row) => [row.id, JSON.parse(row.data)]));
}

export type UsedBy = Pick<RecordRow, "type" | "id" | "name" | "status"> & { page?: string; sector?: string; product?: string; places: (Place & { name: string })[] };
// Every record that places one of these media, and where in it (cms-editor-media R1): Map mediaId -> uses, by type and id. A video that has
// it as its poster shows it at no place of a page: one place without a name, so the places are what a count of uses counts.
// The cover of a card is there as a copy, beside the media it is one of.
export async function usedByOf(env: Env, ids: string[]): Promise<Map<string, UsedBy[]>> {
  const [pairs, records] = await env.DB.batch([
    env.DB.prepare("SELECT DISTINCT media_id, type, id FROM record_media WHERE media_id IN (SELECT value FROM json_each(?)) ORDER BY type, id").bind(JSON.stringify(ids)),
    env.DB.prepare("SELECT type, id, name, status, data FROM records WHERE (type, id) IN (SELECT type, id FROM record_media WHERE media_id IN (SELECT value FROM json_each(?)))").bind(JSON.stringify(ids)),
  ]) as [D1Result<{ media_id: string; type: RecordType; id: string }>, D1Result<Pick<RecordRow, "type" | "id" | "name" | "status" | "data">>];
  const byKey = new Map(records.results.map(({ data, ...row }) => [`${row.type}/${row.id}`, { row, data: JSON.parse(data) }]));
  const uses = new Map<string, UsedBy[]>(ids.map((id) => [id, []]));
  for (const { media_id: mediaId, type, id } of pairs.results) {
    const { row, data } = byKey.get(`${type}/${id}`) ?? {};
    if (!row) continue;
    const places = mediaPlaces(type, data).filter(({ ref }) => ref.mediaId === mediaId && (ref !== data.media || !data.mediaItems?.length)).map(({ place }) => ({ ...place, name: placeName(type, id, data, place) }));
    uses.get(mediaId)!.push({ ...row, page: data.page, sector: data.sector, product: data.productIds?.[0], places: places.length ? places : [{ name: "" }] });
  }
  return uses;
}

// The Worker reads no file: sizes were written by materialize from the media record.
export const mediaRowCheck: (mediaById?: unknown) => NonNullable<FullContext["checkImage"]> = () => async (image, where) => imageFieldErrors(image, where, (src) => IMAGE_SRC.test(src) || VARIANT_SRC.test(src));

// Other published records that place one of these media (K10 media-reuse; a draft holds no photo, so it never blocks a published page): Map mediaId -> [{ type, id }].
export async function loadUsage(env: Env, ids: string[], type: RecordType, id: string): Promise<Map<string, Pick<RecordRow, "type" | "id">[]>> {
  if (!ids.length) return new Map();
  const { results } = await env.DB
    .prepare("SELECT DISTINCT m.media_id, m.type, m.id FROM record_media m JOIN records r ON r.type = m.type AND r.id = m.id WHERE m.media_id IN (SELECT value FROM json_each(?)) AND r.status = 'published' AND NOT (m.type = ? AND m.id = ?)")
    .bind(JSON.stringify(ids), type, id)
    .all<Pick<RecordRow, "type" | "id"> & { media_id: string }>();
  const usage = new Map<string, Pick<RecordRow, "type" | "id">[]>();
  for (const row of results) usage.set(row.media_id, [...(usage.get(row.media_id) ?? []), { type: row.type, id: row.id }]);
  return usage;
}

// Published Advertising cards as pool entries (K10 pool-dup, pool-min): only the fields the rules read, no full JSON.parse.
export const POOL_SQL = `SELECT id, json_extract(data, '$.productIds') AS products,
      coalesce(json_extract(data, '$.media.width'), json_extract(data, '$.mediaItems[0].width')) AS width,
      coalesce(json_extract(data, '$.media.height'), json_extract(data, '$.mediaItems[0].height')) AS height,
      -- One 2-term compound (media + each mediaItem) x 3 fields: D1 caps compound SELECT terms, see tests/worker/d1-fake.mjs.
      (SELECT json_group_array(DISTINCT k.value) FROM (
        SELECT CASE f.value WHEN 'mediaId' THEN 'm:' || json_extract(o.value, '$.mediaId') ELSE json_extract(o.value, '$.' || f.value) END AS value
        FROM (SELECT json_extract(data, '$.media') AS value WHERE json_type(data, '$.media') = 'object'
          UNION ALL SELECT i.value FROM json_each(data, '$.mediaItems') i WHERE i.type = 'object') o,
          json_each('["src","sourceId","mediaId"]') f) k WHERE k.value IS NOT NULL) AS keys
    FROM records WHERE type = 'advertising-card' AND status = 'published'`;
/** The clusters and products as the CMS has them: those of the repo, version 0, until the first change of them (advertising-taxonomy R2). */
export const taxonomyOf = (row?: Pick<RecordRow, "version" | "data"> | null): { version: number; data: Taxonomy } => (row ? { version: row.version, data: JSON.parse(row.data) } : { version: 0, data: repoTaxonomy });
export const TAXONOMY_SQL = `SELECT version, data FROM records WHERE type = '${TAXONOMY}' AND id = 'main'`;
// A write that was checked against the clusters happens only while they are the same: one parameter, the version, or null for no such check.
const TAXONOMY_VERSION = `COALESCE((SELECT version FROM records WHERE type = '${TAXONOMY}' AND id = 'main'), 0)`;
export const SAME_TAXONOMY = `COALESCE(?, ${TAXONOMY_VERSION}) = ${TAXONOMY_VERSION}`;

export async function loadPool(env: Env) {
  const [cards, taxonomy] = await env.DB.batch([env.DB.prepare(POOL_SQL), env.DB.prepare(TAXONOMY_SQL)]) as [D1Result<PoolRow>, D1Result<Pick<RecordRow, "version" | "data">>];
  const { version, data: { products } } = taxonomyOf(taxonomy.results[0]);
  return { taxonomy: version, products, pool: cards.results.map((row) => poolOf(row, products)) };
}

export async function validationContext(env: Env, type: RecordType, data: Loose, id: string) {
  const ids = [...new Set(mediaRefs(type, data).map((place) => place.mediaId).filter((mediaId) => typeof mediaId === "string"))];
  const [mediaById, context, usage, cards] = await Promise.all([
    loadMedia(env, ids), loadContext(env), loadUsage(env, ids, type, id), type === "advertising-card" ? loadPool(env) : undefined,
  ]);
  return { id, mediaById, ...context, usage, ...cards, categories: CATEGORIES, checkImage: mediaRowCheck(mediaById) };
}

// Every statement after the conditional UPDATE of a batch appends this, so it writes only when that UPDATE wrote.
export const guard = (type: string, id: string, writeId: string): Guard => ({
  sql: "EXISTS (SELECT 1 FROM records WHERE type = ? AND id = ? AND write_id = ?)",
  args: [type, id, writeId],
});

// cms-data R2: every batch that writes records or slug_history raises content_rev (snapshot stamp).
export const contentRevStatement = (env: Env, G: Guard) => env.DB
  .prepare(`INSERT INTO settings (key, value) SELECT 'content_rev', '1' WHERE ${G.sql} ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT)`)
  .bind(...G.args);

// record_media rows of a saved record: materialize uses plus seeded legacySrc placements (S3 review), deduplicated.
export function mediaUses(type: RecordType, data: RecordData, uses: MediaUse[]) {
  const rows = new Map(uses.map((use) => [`${use.mediaId}|${use.key}`, { m: use.mediaId, k: use.key, c: use.crop }]));
  for (const ref of mediaRefs(type, data)) {
    if (isLegacy(ref) && typeof ref.mediaId === "string" && !rows.has(`${ref.mediaId}|`)) rows.set(`${ref.mediaId}|`, { m: ref.mediaId, k: "", c: "" });
  }
  return [...rows.values()];
}

interface Slugs { vi: string | null; en: string | null }
// Q3: old slug into history when it changes on a record that was ever published; the live slug never stays in history.
export async function slugStatements(
  env: Env,
  { type, id, old, next, wasPublished, published, now, G }: { type: RecordType; id: string; old: Slugs; next: Slugs; wasPublished: boolean; published: boolean; now: string; G: Guard },
) {
  const statements: D1PreparedStatement[] = [];
  const changed = (["vi", "en"] as const).filter((locale) => old[locale] && old[locale] !== next[locale] && wasPublished);
  if (changed.length) {
    const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM slug_history").first<{ n: number }>())!;
    if (n >= SLUG_HISTORY_MAX) return null;
  }
  for (const locale of changed) {
    statements.push(env.DB
      .prepare(`INSERT OR REPLACE INTO slug_history (type, locale, slug, id, changed_at) SELECT ?, ?, ?, ?, ? WHERE ${G.sql}`)
      .bind(type, locale, old[locale], id, now, ...G.args));
  }
  if (published) {
    for (const locale of (["vi", "en"] as const).filter((locale) => next[locale])) {
      statements.push(env.DB.prepare(`DELETE FROM slug_history WHERE type = ? AND locale = ? AND slug = ? AND ${G.sql}`).bind(type, locale, next[locale], ...G.args));
    }
  }
  return statements;
}

// Singletons that still list a project id (trash reply, not a block).
export async function referencedBy(env: Env, type: RecordType, id: string) {
  if (type !== "project" && type !== "news") return [];
  const { results } = await env.DB.prepare("SELECT type, data FROM records WHERE type IN ('menu', 'home-projects') AND id = 'main'").all<Pick<RecordRow, "type" | "data">>();
  // id matches ID (no quote or backslash), so a quoted text appears in the stored JSON only as a string value: the menu links to a page
  // by "page:<type>/<id>", the home page strip has ids of projects.
  const places = [`"page:${type}/${id}"`, ...(type === "project" ? [`"${id}"`] : [])];
  return results.filter((row) => places.some((place) => row.data.includes(place))).map((row) => row.type).sort();
}

// Records that use a media: latest version (record_media) and the live version of records still waiting on variants.
export async function mediaInUse(env: Env, id: string) {
  const [latest, live] = await env.DB.batch<Pick<RecordRow, "type" | "id">>([
    env.DB.prepare("SELECT DISTINCT type, id FROM record_media WHERE media_id = ? LIMIT 20").bind(id),
    env.DB.prepare("SELECT r.type, r.id FROM records r JOIN versions v ON v.type = r.type AND v.id = r.id AND v.version = r.live_version WHERE r.status = 'published' AND r.pending > 0 AND instr(v.data, ?) > 0 LIMIT 20")
      .bind(`"mediaId":${JSON.stringify(id)}`),
  ]);
  const seen = new Map([...latest.results, ...live.results].map((row) => [`${row.type}|${row.id}`, { type: row.type, id: row.id }]));
  return [...seen.values()].slice(0, 20);
}

export async function lastSlide(env: Env, page: string | null, id: string) {
  const { n } = (await env.DB
    .prepare("SELECT COUNT(*) AS n FROM records WHERE type = 'hero-slide' AND status = 'published' AND json_extract(data, '$.page') = ? AND id != ?")
    .bind(page, id)
    .first<{ n: number }>())!;
  return n === 0;
}

const message = (error: unknown) => String((error as Error | undefined)?.message ?? error);
/** The language of the link that another record has, when that is why a write failed. */
export const takenSlug = (error: unknown) => /UNIQUE constraint failed: records\.type, records\.slug_(vi|en)/.exec(message(error))?.[1];
export const isUniqueId = (error: unknown) => /UNIQUE constraint failed: records\.type, records\.id/.test(message(error));

// Cross-record rules (Q10) checked before a record leaves the site by trash or purge. row: { status, page }. Returns the version of the
// taxonomy that it was checked against, which the write then asks for (SAME_TAXONOMY); null for a record that has no cluster.
export async function trashRefusal(env: Env, type: RecordType, id: string, row: Pick<RecordRow, "status"> & { page: string | null }, target: Target) {
  if (type === "media") {
    const usedBy = await mediaInUse(env, id);
    if (usedBy.length) throw new HttpError(409, { error: "in-use", usedBy }, target);
  }
  // The strip has exactly five projects (owner 2026-12-28). The menu keeps the id of a trashed page, and the build leaves it out.
  if (type === "project" && row.status === "published") {
    const listed = await env.DB.prepare("SELECT 1 FROM records h, json_each(h.data, '$.ids') i WHERE h.type = 'home-projects' AND h.id = 'main' AND i.value = ?").bind(id).first();
    if (listed) throw new HttpError(409, { error: "in-strip" }, target);
  }
  if (type === "news" && row.status === "published" && homeNewsErrors(id, false, (await loadContext(env)).homeNews).length) throw new HttpError(409, { error: "home-news-min" }, target);
  if (type === "advertising-card" && row.status === "published") {
    const { pool, taxonomy } = await loadPool(env);
    const loss = poolLoss(pool, id, null);
    if (loss.length) throw new HttpError(409, { error: "pool-min", missing: loss }, target);
    return taxonomy;
  }
  if (type === "hero-slide" && row.status === "published" && await lastSlide(env, row.page, id)) throw new HttpError(409, { error: "last-slide" }, target);
  return null;
}
