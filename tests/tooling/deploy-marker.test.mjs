// scripts/cms/write-deploy-marker.mjs (docs/designs/cms/cms-data.md R6, cms-plan Q6) against a fake S3 endpoint, and the SigV4
// signer of scripts/cms/s3-put.mjs against AWS's published example.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { authorization } from "../../scripts/cms/s3-put.mjs";

const SCRIPT = fileURLToPath(new URL("../../scripts/cms/write-deploy-marker.mjs", import.meta.url));
const VERSION = "0123abcd-0123-4567-89ab-0123456789ab";

// AWS's Signature Version 4 test suite, case "get-vanilla" (credential AKIDEXAMPLE): same inputs, same signature, so the
// canonical request, the string to sign and the key derivation all match AWS.
test("the signer reproduces the get-vanilla case of AWS's SigV4 test suite", () => {
  const empty = createHash("sha256").update("").digest("hex");
  const auth = authorization({
    method: "GET", path: "/", payloadHash: empty, region: "us-east-1", service: "service",
    accessKeyId: "AKIDEXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    headers: { host: "example.amazonaws.com", "x-amz-date": "20150830T123600Z" },
  });
  assert.equal(auth, "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, "
    + "SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31");
});

// Runs the script against a local server that records the request and answers `status`.
async function run(log, status = 200, args = []) {
  const requests = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => { requests.push({ method: req.method, url: req.url, headers: req.headers, body }); res.writeHead(status).end(status === 200 ? "" : "<Error>denied</Error>"); });
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", () => resolve(undefined)); });
  const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());
  const dir = mkdtempSync(path.join(tmpdir(), "deploy-marker-test-"));
  writeFileSync(path.join(dir, "deploy.log"), log);
  const env = {
    ...process.env, GITHUB_RUN_ID: "42", TT_BUILD_COMMIT: "c".repeat(40), TT_SNAPSHOT_ID: "", R2_PUBLIC_BUCKET: "pub",
    R2_ENDPOINT: `http://127.0.0.1:${port}`, AWS_ACCESS_KEY_ID: "AKIDTEST", AWS_SECRET_ACCESS_KEY: "secret", AWS_DEFAULT_REGION: "auto",
  };
  const started = Date.now();
  const child = spawn(process.execPath, [SCRIPT, ...args, path.join(dir, "deploy.log")], { env });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  const code = await new Promise((resolve) => child.on("close", resolve));
  server.close();
  return { status: code, stderr, started, requests };
}

test("a deploy log with a version id PUTs deploys/<reverse ms>-<run id>.json, signed, with no-store", async () => {
  const { status, started, requests } = await run(`Uploaded truong-thinh-staging\nCurrent Version ID: ${VERSION}\n`);
  assert.equal(status, 0);
  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.method, "PUT");
  const key = /^\/pub\/deploys\/(\d{13})-42\.json$/.exec(request.url);
  assert.ok(key, request.url);
  assert.ok(9999999999999 - Number(key[1]) >= started);
  assert.equal(request.headers["cache-control"], "no-store");
  assert.equal(request.headers["x-amz-content-sha256"], createHash("sha256").update(request.body).digest("hex"));
  assert.match(request.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDTEST\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
  const marker = JSON.parse(request.body);
  assert.deepEqual({ ...marker, at: undefined }, { versionId: VERSION, commit: "c".repeat(40), snapshotId: null, snapshotAt: null, runId: "42", at: undefined });
  assert.equal(9999999999999 - Number(key[1]), Date.parse(marker.at));
});

test("a release PUTs the same marker under releases/", async () => {
  const { status, requests } = await run(`Current Version ID: ${VERSION}\n`, 200, ["releases"]);
  assert.equal(status, 0);
  assert.match(requests[0].url, /^\/pub\/releases\/\d{13}-42\.json$/);
  assert.equal(JSON.parse(requests[0].body).versionId, VERSION);
});

test("a refused upload fails with the status", async () => {
  const { status, stderr } = await run(`Current Version ID: ${VERSION}\n`, 403);
  assert.equal(status, 1);
  assert.match(stderr, /HTTP 403/);
});

test("a deploy log without a version id fails before any upload", async () => {
  const { status, stderr, requests } = await run("Error: deploy failed\n");
  assert.equal(status, 1);
  assert.match(stderr, /no Current Version ID/);
  assert.equal(requests.length, 0);
});
