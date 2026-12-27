#!/usr/bin/env node
// Gives every photo of the CMS library a vector for the search by meaning (cms-editor-media R9): only those without one go to Workers AI, and
// the index file goes back to the public bucket. A video is found by its poster, which is a photo of the library too.
// Workflow cms-media-index.yml runs it, one run at a time. A photo that is not ready yet, or that the model failed on, waits for the next run.
import { pathToFileURL } from "node:url";
import { variantKey } from "../../src/cms/media-ref.ts";
import { embedRest, IMAGE_BATCH, mediaInput } from "../../src/search/embed-input.mjs";
import { decodeMedia, encodeMedia, MEDIA_INDEX, mediaItem } from "../../src/search/media-index.mjs";
import { CALL_TIMEOUT_MS, mediaImage, resizedJpeg, RETRY_MS, wait } from "../search/build-index.mjs";
import { putObject } from "./s3-put.mjs";

/** False when the model takes nothing any more. One photo that it refuses does not turn every run red. */
export async function run({ fetch = globalThis.fetch, env = process.env, readImage = resizedJpeg, sleep = wait, put = putObject } = {}) {
  const get = async (url, options) => {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
    if (!response.ok && response.status !== 404) throw new Error(`${url}: HTTP ${response.status}`);
    return response;
  };
  const origin = env.CMS_MEDIA_ORIGIN.replace(/\/+$/, "");
  // No redirect: fetch would send the secret on to its target.
  const listed = await get(`${env.CMS_ADMIN_ORIGIN}/api/admin/snapshot?part=media`, { redirect: "error", headers: { "CF-Access-Client-Id": env.CMS_ACCESS_CLIENT_ID, "CF-Access-Client-Secret": env.CMS_ACCESS_CLIENT_SECRET, "User-Agent": "tt-cms-ci" } });
  if (!listed.ok) throw new Error(`media: HTTP ${listed.status}`);
  const media = new Map((await listed.json()).map((item) => [item.key, item]));
  const file = await get(`${origin}/${MEDIA_INDEX}`);
  const old = file.ok ? decodeMedia(await file.arrayBuffer()) : [];
  const items = old.filter(({ key }) => media.has(key));
  for (const { key } of items) media.delete(key);

  async function imageOf({ hash, source, path, width, height }) {
    if (source !== "r2") return mediaImage(path, width, { fetch, readImage });
    const folder = `${origin}/v/${await variantKey(hash, [0, 0, width, height])}`;
    const manifest = await get(`${folder}/manifest.json`); // written last: without it the files are not all there yet
    // Two media of the same bytes share the files, which carry the id of the first one.
    return manifest.ok ? mediaImage(`${folder}/${(await manifest.json()).mediaId}.webp`, width, { fetch, readImage }) : null;
  }
  const embed = (photos) => embedRest({ fetch, token: env.CLOUDFLARE_API_TOKEN, account: env.CLOUDFLARE_ACCOUNT_ID, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }, photos.map(({ image }) => mediaInput({}, image)))
    .then((vectors) => vectors.map((vec, i) => mediaItem(photos[i].key, vec)));
  async function patiently(photos) {
    for (const ms of RETRY_MS) {
      try {
        return await embed(photos);
      } catch {
        await sleep(ms);
      }
    }
    // One photo the model does not take must not keep the others out.
    return (await Promise.all(photos.map((photo) => embed([photo]).catch(() => [])))).flat();
  }
  const save = () => put({ endpoint: env.R2_ENDPOINT, bucket: env.R2_PUBLIC_BUCKET, key: MEDIA_INDEX, body: encodeMedia(items), contentType: "application/octet-stream", cacheControl: "no-store", env });
  if (items.length < old.length) await save();
  const missing = [...media.values()];
  let down = false;
  let failed = 0;
  let added = 0;
  for (let at = 0; !down && at < missing.length; at += IMAGE_BATCH) {
    const photos = (await Promise.all(missing.slice(at, at + IMAGE_BATCH).map(async (item) => ({
      key: item.key,
      // The log of a run is public: no address in it.
      image: await imageOf(item).catch(() => console.warn(`media index: cannot read photo ${item.key}`) ?? null),
    })))).filter(({ image }) => image !== null);
    const made = photos.length ? await patiently(photos) : [];
    items.push(...made);
    added += made.length;
    failed += photos.length - made.length;
    if (made.length) await save(); // a run that is cut short keeps what it paid for
    down = photos.length > 1 && !made.length;
  }
  console.log(`media index: ${items.length} photos, ${added} new, ${missing.length - added} still missing (${failed} the model did not take)`);
  return !down;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await run() ? 0 : 1;
