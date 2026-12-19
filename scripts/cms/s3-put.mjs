// One S3 PutObject with AWS Signature Version 4, for R2's S3 API: no AWS CLI and no SDK, so it runs on the PC runner too
// (scripts/tooling/pc-ci/README.md). Path-style URL <endpoint>/<bucket>/<key>, unsigned headers kept to the ones S3 needs.
// node: modules only.
import { createHash, createHmac } from "node:crypto";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();
// RFC 3986 encoding of one path segment, as S3 canonical URIs need (encodeURIComponent leaves !'()* alone).
const encodeSegment = (segment) => encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// The Authorization header of a request: `headers` are lower-case names (host and x-amz-date included), all of them signed.
export function authorization({ method, path, query = "", headers, payloadHash, accessKeyId, secretAccessKey, region, service = "s3" }) {
  const names = Object.keys(headers).sort();
  const canonical = [method, path, query, ...names.map((name) => `${name}:${String(headers[name]).trim()}`), "", names.join(";"), payloadHash].join("\n");
  const date = headers["x-amz-date"].slice(0, 8);
  const scope = `${date}/${region}/${service}/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", headers["x-amz-date"], scope, sha256(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), service), "aws4_request");
  const signature = createHmac("sha256", key).update(toSign).digest("hex");
  return `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`;
}

// PUT `body` at s3://<bucket>/<key>; throws with the status and the response text when S3 refuses it.
export async function putObject({ endpoint, bucket, key, body, contentType = "application/json", cacheControl, env = process.env, now = new Date() }) {
  const url = new URL(endpoint);
  const path = `${url.pathname.replace(/\/$/, "")}/${[bucket, ...key.split("/")].map(encodeSegment).join("/")}`;
  const payloadHash = sha256(body);
  const headers = {
    host: url.host,
    "x-amz-date": now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""),
    "x-amz-content-sha256": payloadHash,
    "content-type": contentType,
    ...(cacheControl ? { "cache-control": cacheControl } : {}),
  };
  const auth = authorization({
    method: "PUT", path, headers, payloadHash,
    accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, region: env.AWS_DEFAULT_REGION || "auto",
  });
  // fetch sets Host from the URL itself; the signed value above is the same.
  const sent = { ...headers };
  delete sent.host;
  const response = await fetch(`${url.origin}${path}`, { method: "PUT", headers: { ...sent, authorization: auth }, body });
  if (!response.ok) throw new Error(`PUT ${bucket}/${key}: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
}
