// What the panels do with the clusters and products of Advertising (advertising-taxonomy R2): the command `taxonomy`, and drawing again when
// they changed here or in another tab of the CMS.
import { useSyncExternalStore } from "react";
import type { TaxonomyChange } from "../../cms/taxonomy.ts";
import { ADVERTISING_CLUSTERS, ADVERTISING_PRODUCTS } from "../../site/advertising-products/taxonomy.mjs";
import { call, MESSAGES } from "../api.js";
import { adoptTaxonomy, loadContext, refreshContext, taxonomyVersion } from "../site-context.js";
import { state } from "../state.js";

const onChange = (listener: () => void) => {
  state.addEventListener("taxonomy", listener);
  return () => state.removeEventListener("taxonomy", listener);
};
/** A component that reads the clusters and products calls this to follow them. */
export const useTaxonomy = () => useSyncExternalStore(onChange, taxonomyVersion);

const FRAMES: Record<string, string> = { portrait: "đứng", "near-square": "gần vuông", landscape: "ngang", extreme: "rất dài" };
/** Why a change was not made: `slug` names the language whose link is taken; `text` says anything else. */
export type Refusal = { slug?: "vi" | "en"; text?: string };

/** Changes the clusters or the products at once: there is no draft. `version`: what the person was looking at. */
export async function changeTaxonomy(change: TaxonomyChange, version: number): Promise<Refusal | null> {
  const { error, data } = await call("taxonomy", { body: { version, change } });
  if (!error) {
    adoptTaxonomy(data);
    return null;
  }
  if (error === "slug") return { slug: data.locale };
  if (error === "pool-min") {
    const product = ADVERTISING_PRODUCTS.find(({ id }) => id === (change as { id: string }).id);
    const cluster = ADVERTISING_CLUSTERS.find(({ id }) => id === product?.cluster)?.labelVi;
    return { text: `Chưa chuyển được: cụm "${cluster}" sẽ thiếu khung ${data.missing.map((name: string) => FRAMES[name]).join(", ")}. Thêm vào cụm đó một card có khung này trước.` };
  }
  if (error === "version" || error === "not-found") {
    refreshContext();
    await loadContext().catch(() => {}); // without an answer the next try says the same again
    return { text: "Phân loại vừa được người khác sửa. Hãy làm lại." };
  }
  return { text: error === "forbidden" ? MESSAGES.forbidden : error === "session" ? MESSAGES.session : "Chưa lưu được. Thử lại sau." };
}
