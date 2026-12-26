// Deployment marker after a deploy (docs/designs/cms/cms-data.md R6, cms-plan Q6, Q8): reads the Worker version id from the wrangler
// deploy log and writes deploys/<key>.json (staging) or releases/<key>.json (live site) to the public bucket. The key sorts newest first. The upload is a signed
// S3 PUT in node (s3-put.mjs), so the PC runner needs no AWS CLI.
// Usage: node scripts/cms/write-deploy-marker.mjs [releases] <deploy log>
import { readFileSync } from "node:fs";
import { putObject } from "./s3-put.mjs";

const env = process.env;
const log = process.argv.at(-1);
const folder = process.argv[2] === "releases" ? "releases" : "deploys";
const versionId = /Current Version ID: ([0-9a-f-]{36})/.exec(readFileSync(log, "utf8"))?.[1];
if (!versionId) {
  console.error("deploy log has no Current Version ID");
  process.exit(1);
}
const now = Date.now();
const key = `${folder}/${String(9999999999999 - now).padStart(13, "0")}-${env.GITHUB_RUN_ID}.json`;
const marker = { versionId, commit: env.TT_BUILD_COMMIT, snapshotId: env.TT_SNAPSHOT_ID || null, snapshotAt: env.TT_SNAPSHOT_AT || null, runId: env.GITHUB_RUN_ID, at: new Date(now).toISOString() };
try {
  await putObject({ endpoint: env.R2_ENDPOINT, bucket: env.R2_PUBLIC_BUCKET, key, body: `${JSON.stringify(marker)}\n`, cacheControl: "no-store" });
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
console.log(`deploy marker ${key}: ${JSON.stringify(marker)}`);
