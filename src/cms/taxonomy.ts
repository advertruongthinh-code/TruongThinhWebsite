// Changes of the clusters and products of Advertising (advertising-taxonomy R2): one record `ad-taxonomy` / `main`, which no other command
// reads or writes. A change is an intent (`TaxonomyChange`); the Worker applies it to the newest taxonomy. Pure module.
import { validateAdvertisingTaxonomy } from "../site/advertising-products/media-contract.mjs";
import { ADVERTISING_PRODUCT_THRESHOLD, ADVERTISING_RETIRED_PRODUCTS, REPO_TAXONOMY } from "../site/advertising-products/taxonomy.mjs";
import { ID } from "./contract.ts";
import { missingRatioClasses, type PoolRow } from "./rules.ts";

export const TAXONOMY = "ad-taxonomy";

type Words = { labelVi: string; labelEn: string };
export type Cluster = Words & { id: string; slugVi: string; slugEn: string; railVi: string; railEn: string; legacySlug?: string; [field: string]: string | undefined };
/** `was`: the clusters it was in before, where its old links still lead to it. */
export type Product = Words & { id: string; cluster: string; slugVi: string; slugEn: string; introVi: string; introEn: string; titleVi?: string; titleEn?: string; was?: string[] };
export interface Taxonomy { clusters: readonly Cluster[]; products: readonly Product[] }
export const repoTaxonomy = REPO_TAXONOMY as Taxonomy;

export type TaxonomyChange =
  | { op: "rename"; id: string; words: Record<string, string> }
  | { op: "move"; id: string; step: 1 | -1 }
  | { op: "add"; cluster: string; words: Record<string, string> }
  | { op: "transfer"; id: string; cluster: string };

/** The words of each dialog: a new name of a cluster or a product, and a new product. */
export const CLUSTER_WORDS = ["labelVi", "labelEn", "railVi", "railEn"] as const;
export const PRODUCT_WORDS = ["labelVi", "labelEn"] as const;
export const NEW_WORDS = [...PRODUCT_WORDS, "introVi", "introEn", "slugVi", "slugEn"] as const;
// One line each, and no longer than a name or a description for search engines can be.
const MAX: Record<string, number> = { label: 80, rail: 30, intro: 300, slug: 80 };
/** The longest a word of a dialog can be, by its name. */
export const lengthOf = (name: string) => MAX[name.slice(0, -2)];

/** Why a change cannot be made. `missing`: the ratio classes that the old cluster would lose. */
export class TaxonomyError extends Error {
  code: string;
  missing?: string[];
  constructor(code: string, missing?: string[]) {
    super(code);
    this.code = code;
    this.missing = missing;
  }
}

/** A published card as the rules here read it: its products, and the ratio of its cover. */
export interface PooledCard { products: readonly string[]; ratio: number }
export const pooled = (rows: readonly Pick<PoolRow, "products" | "width" | "height">[]): PooledCard[] => rows.map(({ products, width, height }) => ({ products: JSON.parse(products ?? "[]"), ratio: width / height }));

/** Exactly these words, trimmed; each has a letter or a digit and nothing that cannot be seen. */
function wordsOf(words: unknown, names: readonly string[]): Record<string, string> {
  const given = words as Record<string, unknown> | null;
  if (typeof given !== "object" || given === null || Object.keys(given).length !== names.length) throw new TaxonomyError("shape");
  return Object.fromEntries(names.map((name) => {
    const value = given[name];
    const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    if (!/[\p{L}\p{N}]/u.test(text) || /\p{C}/u.test(text) || text.length > lengthOf(name)) throw new TaxonomyError("shape");
    return [name, text];
  }));
}

const swap = <T>(list: readonly T[], from: number, to: number) => list.with(from, list[to]).with(to, list[from]);

/** The order is the array order; a product changes places among those of its cluster. Undefined at the end of the line. */
function moved<T extends { id: string }>(list: readonly T[], id: string, step: number, mates: (one: T) => boolean = () => true) {
  const line = list.filter(mates);
  const other = line[line.findIndex((one) => one.id === id) + step];
  return other && swap(list, list.findIndex((one) => one.id === id), list.indexOf(other));
}

/** The taxonomy after the change, or a TaxonomyError. `pool`: the published cards, which a transfer needs. */
export function changed(taxonomy: Taxonomy, change: TaxonomyChange, pool: readonly PooledCard[] = []): Taxonomy {
  const next = apply(taxonomy, change, pool);
  const titled = next.products.map((product) => ({ ...product, titleVi: product.titleVi ?? product.labelVi, titleEn: product.titleEn ?? product.labelEn }));
  if (validateAdvertisingTaxonomy(next.clusters, titled).length) throw new TaxonomyError("shape");
  return next;
}

function apply({ clusters, products }: Taxonomy, change: TaxonomyChange, pool: readonly PooledCard[]): Taxonomy {
  const cluster = clusters.find(({ id }) => id === (change as { id?: string }).id);
  const product = products.find(({ id }) => id === (change as { id?: string }).id);
  const into = clusters.find(({ id }) => id === (change as { cluster?: string }).cluster);
  if (change.op === "add") {
    if (!into) throw new TaxonomyError("not-found");
    const words = wordsOf(change.words, NEW_WORDS) as Pick<Product, (typeof NEW_WORDS)[number]>;
    if (!ID.test(words.slugVi) || !ID.test(words.slugEn)) throw new TaxonomyError("shape");
    for (const slug of ["slugVi", "slugEn"] as const) {
      if ([...clusters, ...products, ...ADVERTISING_RETIRED_PRODUCTS].some((other) => other[slug] === words[slug])) throw new TaxonomyError(slug);
    }
    return { clusters, products: [...products, { id: `${into.id}/${words.slugEn}`, cluster: into.id, ...words }] };
  }
  if (!cluster && !product) throw new TaxonomyError("not-found");
  if (change.op === "rename") {
    return cluster
      ? { clusters: clusters.with(clusters.indexOf(cluster), { ...cluster, ...wordsOf(change.words, CLUSTER_WORDS) }), products }
      : { clusters, products: products.with(products.indexOf(product!), { ...product!, ...wordsOf(change.words, PRODUCT_WORDS) }) };
  }
  if (change.op === "move") {
    if (Math.abs(change.step) !== 1) throw new TaxonomyError("shape");
    const order = cluster ? { clusters: moved(clusters, cluster.id, change.step), products } : { clusters, products: moved(products, product!.id, change.step, (one) => one.cluster === product!.cluster) };
    if (!order.clusters || !order.products) throw new TaxonomyError("shape");
    return order as Taxonomy;
  }
  if (change.op !== "transfer" || !product || !into || into.id === product.cluster) throw new TaxonomyError("shape");
  const was = [...new Set([...(product.was ?? []), product.cluster])].filter((id) => id !== into.id);
  const after = [...products.filter((one) => one !== product), { ...product, cluster: into.id, was }];
  // The old cluster keeps a card of every ratio class (R2).
  const stay = new Set(after.filter((one) => one.cluster === product.cluster).map(({ id }) => id));
  const missing = missingRatioClasses(pool.filter((card) => card.products.some((id) => stay.has(id))).map(({ ratio }) => ratio));
  if (missing.length) throw new TaxonomyError("pool-min", missing);
  return { clusters, products: after };
}

/** The cards that a product still needs for a page and a chip of its own (R5). */
export const cardsLeft = (pool: readonly PooledCard[], id: string) => Math.max(0, ADVERTISING_PRODUCT_THRESHOLD - pool.filter(({ products }) => products.includes(id)).length);
/** The links of a product in a cluster, VI and EN. */
export const linksOf = ({ slugVi, slugEn }: Pick<Product, "slugVi" | "slugEn">, cluster: Pick<Cluster, "slugVi" | "slugEn">) => ({
  vi: `/advertising-products/${cluster.slugVi}/${slugVi}/`, en: `/en/advertising-products/${cluster.slugEn}/${slugEn}/`,
});
