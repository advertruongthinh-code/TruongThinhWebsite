#!/usr/bin/env node
// What the search by meaning of the CMS library (cms-editor-media R9) finds for a few sentences, nearest first, to see that its rule still
// holds (src/search/media-index.mjs:nearMedia). It prints the keys of the index and no names: the log of a run is public.
import { embedRest, queryText } from "../../src/search/embed-input.mjs";
import { unit } from "../../src/search/index-format.mjs";
import { decodeMedia, MEDIA_INDEX, nearMedia } from "../../src/search/media-index.mjs";
import { SENTENCES } from "./sample-sentences.mjs";

const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, CMS_MEDIA_ORIGIN: origin } = process.env;
const response = await fetch(`${origin}/${MEDIA_INDEX}`);
if (!response.ok) throw new Error(`index: HTTP ${response.status}`);
const index = decodeMedia(await response.arrayBuffer());
const vectors = await embedRest({ token, account }, SENTENCES.map(queryText));
SENTENCES.forEach((sentence, i) => {
  const near = [...nearMedia(index, "text", unit(vectors[i]))];
  console.log(`${sentence}: ${near.length}\n  ${near.map(([key, score]) => `${key}:${score.toFixed(3)}`).join(" ")}`);
});
