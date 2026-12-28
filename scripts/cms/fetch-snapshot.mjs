// Staging build from the CMS snapshot (docs/designs/cms/cms-data.md R6, cms-plan P5): reads the paged snapshot, writes the projected
// content files over a copy of src/site/content/, and tells the workflow whether staging already runs this commit and snapshot,
// compared with the release that is live now (cms-staging-hud.md R4).
// Usage: node scripts/cms/fetch-snapshot.mjs [--out <dir>]. Any failure exits 1; there is no fallback to the repo files.
import { appendFileSync, cpSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { collectSnapshot } from "../../src/cms/collect-snapshot.ts";
import { snapshotId, snapshotToFiles } from "../../src/cms/projection.ts";
import { siteRoot } from "../site/lib.mjs";
import { liveBaseline } from "./live-baseline.mjs";

const env = process.env;
const outArg = process.argv.indexOf("--out");
const out = path.resolve(outArg > 0 ? process.argv[outArg + 1] : ".tmp/snapshot/content");
// Both the admin API and staging sit behind Cloudflare Access; the service token passes their Service Auth policy.
// No redirect is followed: fetch would send the CF-Access-Client-Secret header on to the redirect target.
const headers = { "CF-Access-Client-Id": env.CMS_ACCESS_CLIENT_ID ?? "", "CF-Access-Client-Secret": env.CMS_ACCESS_CLIENT_SECRET ?? "", "User-Agent": "tt-cms-ci" };

async function get(query) {
  const response = await fetch(query ? `${env.CMS_SNAPSHOT_URL}?${query}` : env.CMS_SNAPSHOT_URL, { headers, redirect: "error" });
  if (response.status === 423) throw new Error("publish paused");
  if (response.status !== 200) throw new Error(`snapshot: HTTP ${response.status}`);
  return response.json();
}

// The manifests of the R2 media in these files: the build reads their files, sizes and colors there (content-files.mjs loadVariants).
// The media origin is public: it never gets the Access headers.
async function variantsOf(files, origin) {
  const keys = new Set(Array.from(JSON.stringify(files).matchAll(/\/v\/([0-9a-f]{32})\//g), ([, key]) => key));
  return Object.fromEntries(await Promise.all([...keys].map(async (key) => {
    const response = await fetch(`${origin}/v/${key}/manifest.json`);
    if (response.status !== 200) throw new Error(`variant ${key}: HTTP ${response.status}`);
    return [key, await response.json()];
  })));
}

// The deployed build-info.json; anything but a JSON 200 (404 on a first deploy, an Access login page) means "not the same build".
async function stagingBuild() {
  if (!env.STAGING_ORIGIN) return {};
  const response = await fetch(`${env.STAGING_ORIGIN}/build-info.json`, { headers, redirect: "manual" });
  return response.ok ? response.json().catch(() => ({})) : {};
}

try {
  const snapshot = await collectSnapshot(get);
  // collectSnapshot keeps the key order schema, takenAt, ..., so the takenAt cut in snapshotId applies to this text.
  const id = await snapshotId(JSON.stringify(snapshot));
  rmSync(out, { recursive: true, force: true });
  cpSync(path.join(siteRoot, "content"), out, { recursive: true });
  const mediaOrigin = (env.CMS_MEDIA_ORIGIN ?? "").replace(/\/+$/, "");
  const files = snapshotToFiles(snapshot, { mediaOrigin });
  const variants = mediaOrigin ? await variantsOf(files, mediaOrigin) : {};
  // Two media of the same bytes share the files of one key, which carry the id of the one that they were made for.
  const built = (text) => text.replace(/(\/v\/([0-9a-f]{32})\/)[a-z0-9-]+(\.(?:webp|svg)")/g, (src, folder, key, end) => (variants[key]?.mediaId ? folder + variants[key].mediaId + end : src));
  for (const [name, value] of Object.entries(files)) writeFileSync(path.join(out, name), built(`${JSON.stringify(value, null, 2)}\n`));
  if (mediaOrigin) writeFileSync(path.join(out, "variants.json"), `${JSON.stringify(variants, null, 2)}\n`);
  console.log(`held: ${JSON.stringify(snapshot.held ?? [])}`);
  const deployed = await stagingBuild();
  let skip = Boolean(env.TT_BUILD_COMMIT) && deployed.commit === env.TT_BUILD_COMMIT && deployed.snapshotId === id;
  // After a release the HUD needs a build with the new baseline. A live site that does not answer is no reason to build.
  if (skip) skip = await liveBaseline().then((live) => isDeepStrictEqual(live, deployed.diffBaseline), () => true);
  if (skip) console.log("staging already runs this commit and snapshot: skip");
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `content_dir=${out}\nsnapshot_id=${id}\nsnapshot_at=${snapshot.takenAt}\nskip=${skip}\n`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
