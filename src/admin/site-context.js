// What the preview and the Kiểm tra hiển thị panel read once per session (cms-editor R3): published News, projects and shared records
// (`context`), the frame pages, the files the repo build has and the shared scripts. Cached; `refreshContext` after a save.
import { call } from "./api.js";
import { state } from "./state.js";
import { REPO_TAXONOMY, setTaxonomy } from "../site/advertising-products/taxonomy.mjs";
import { poolOf } from "../cms/rules.ts";
import { plainPage } from "../../scripts/site/description.mjs";
import { IMAGE_SRC, imageFieldErrors } from "../../scripts/site/lib-pure.mjs";

const VARIANT_SRC = /^\/v\/[0-9a-f]{32}\/[a-z0-9-]+\.webp$/;

const cache = new Map();
const once = (key, load) => {
  if (!cache.has(key)) cache.set(key, load().catch((error) => { cache.delete(key); throw error; }));
  return cache.get(key);
};
// `cause`: the error of the command, or the status of the file ("offline" without an answer).
export class LoadError extends Error {}
const text = async (url) => {
  const response = await fetch(url).catch(() => ({ ok: false, status: "offline" }));
  if (!response.ok) throw new LoadError(`${url} ${response.status}`, { cause: response.status });
  return response;
};

// The clusters and products of Advertising as this page has them (advertising-taxonomy R2); 0 is those of the repo. "taxonomy" says that
// they changed. An answer that was overtaken by a change of this page is older than it.
let version = 0;
export const taxonomyVersion = () => version;
export function adoptTaxonomy(taxonomy) {
  if (!taxonomy || taxonomy.version <= version) return;
  version = taxonomy.version;
  setTaxonomy(taxonomy.data ?? REPO_TAXONOMY);
  state.dispatchEvent(new Event("taxonomy"));
}

export const loadContext = () => once("context", async () => {
  const result = await call("context");
  if (result.error) throw new LoadError(`context ${result.error}`, { cause: result.error });
  const { news, projects, taxonomy } = result.data;
  adoptTaxonomy(taxonomy);
  return { ...result.data, news: news.map(plainPage), projects: projects.map(plainPage) }; // lists name them by plain words
});
export function refreshContext() {
  cache.delete("context");
  state.dispatchEvent(new Event("context"));
}
export const loadFrame = (name) => once(`frame:${name}`, async () => (await text(`/admin/pages/frames/${name}.html`)).text());
export const loadStandardPage = (id) => once(`standard:${id}`, async () => (await text(`/admin/pages/standard/${id}.html`)).text());
export const loadAdvertising = () => once("advertising", async () => (await text("/admin/pages/advertising.json")).json());
export const loadHeroOrder = () => once("hero-order", async () => (await text("/admin/pages/hero-order-inline.js")).text());
export const loadHeadInline = () => once("head", async () => `<script>\n${await (await text("/admin/head-inline.js")).text()}</script>`);
export const loadBuildInfo = () => once("build", async () => (await text("/build-info.json")).json());
export const loadRepoFiles = () => once("files", async () => new Set(await (await text("/admin/repo-files.json")).json()));

const usageOf = (uses) => {
  const usage = new Map();
  for (const [media, type, id] of uses) usage.set(media, [...(usage.get(media) ?? []), { type, id }]);
  return usage;
};

// ctx of shapeErrors and fullErrors for the open record (the Kiểm tra hiển thị panel and the preview gate read the same one).
export async function validationContext(record, mediaById) {
  const context = await loadContext();
  const byId = (rows) => new Map(rows.map((entry) => [entry.id, entry]));
  return { id: record.id, mediaById, projects: byId(context.projects), news: byId(context.news), homeNews: context.news.filter(({ homeNews }) => homeNews).map(({ id }) => id), usage: usageOf(context.uses), pool: context.pool.map((row) => poolOf(row)),
    checkImage: async (image, where) => imageFieldErrors(image, where, (src) => IMAGE_SRC.test(src) || VARIANT_SRC.test(src)) };
}
