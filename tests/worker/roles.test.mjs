// Who may run which command (docs/designs/cms/cms.md R2): every command of the API, for staff and for the owner.
import assert from "node:assert/strict";
import test from "node:test";
import worker from "../../src/worker/index.ts";
import { COMMANDS } from "../../src/worker/router.ts";
import { createR2 } from "./r2-fake.mjs";
import { seededEnv } from "./worker-env.mjs";

const OWNER = ["account-add", "account-delete", "account-list", "account-update", "purge", "resume-publish", "rollback", "viewport-profiles-set"];
const SERVICE = ["media-original", "snapshot"];
const STAFF = [
  "account-signout", "audit-log", "build-status", "claim", "context", "create", "draft-delete", "draft-list", "draft-put", "get", "list",
  "media-file", "media-list", "media-search", "prefs-set", "presence", "rebuild", "release", "release-changes", "reorder", "restore", "retry-variant", "save",
  "taxonomy",
  "trash", "update-media", "upload-media", "whoami",
];
const [TEAM, ORIGIN] = ["https://team.cloudflareaccess.com", "https://admin.example.test"];
const b64 = (value) => Buffer.from(value).toString("base64url");
const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
globalThis.fetch = async (url) => {
  assert.equal(String(url), `${TEAM}/cdn-cgi/access/certs`, "a refused or empty call reaches no other service");
  return Response.json({ keys: [jwk] });
};

// The local login is always the owner, so both people come in with an Access JWT.
async function as(role) {
  const cms = seededEnv();
  cms.DB.sqlite.exec("INSERT INTO accounts VALUES ('staff@example.com', 'staff', 'active', 'x', 'x', 'x', 'x')");
  const env = { ...cms.env, CMS_LOCAL_ADMIN_EMAIL: "", ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: "user-aud", MEDIA_PUBLIC: createR2(), MEDIA_ORIGINALS: createR2() };
  const now = Math.floor(Date.now() / 1000);
  const text = [{ alg: "RS256", kid: "k1", typ: "JWT" }, { iss: TEAM, aud: ["user-aud"], iat: now, exp: now + 300, email: `${role}@example.com` }].map((part) => b64(JSON.stringify(part))).join(".");
  const jwt = `${text}.${b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(text))))}`;
  const run = async (command, body = {}) => {
    const { method } = COMMANDS[command];
    const response = await worker.fetch(new Request(`${ORIGIN}/api/admin/${command}`, {
      method, headers: { "Cf-Access-Jwt-Assertion": jwt, Origin: ORIGIN, "Content-Type": "application/json" }, ...(method === "POST" && { body: JSON.stringify(body) }),
    }), env, { waitUntil() {} });
    return { status: response.status, body: await response.json() };
  };
  return { ...cms, run };
}
// Every row but the log, which has a line for the refusal.
const rows = (cms) => cms.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'audit_log'").map(({ name }) => [name, cms.all(`SELECT * FROM "${name}"`)]);

test("each command has its place in the table: a new one must say who may run it", () => {
  assert.deepEqual(Object.keys(COMMANDS).toSorted(), [...OWNER, ...SERVICE, ...STAFF].toSorted());
});

test("staff are refused every owner command, which changes nothing and writes one line in the log", async () => {
  for (const command of OWNER) {
    const cms = await as("staff");
    const before = rows(cms);
    // A body that the owner's call would take: the role stops it, not the shape.
    const [{ id, name }] = cms.all("SELECT id, name FROM records WHERE type = 'news' LIMIT 1");
    const body = { type: "news", id, confirm: name, email: command === "account-add" ? "new@example.com" : "staff@example.com", role: "staff", status: "active", versionId: "00000001-aaaa-4bbb-8ccc-000000000001", target: "staging" };
    assert.deepEqual(await cms.run(command, body), { status: 403, body: { error: "403 role" } }, command);
    assert.deepEqual(rows(cms), before, command);
    assert.deepEqual(cms.audits(), COMMANDS[command].method === "GET" ? [] : [`${command} 403 role`], command);
  }
});

test("staff may run every other command, and the owner all of them; nobody runs a command of the build", async () => {
  for (const [role, allowed] of [["staff", STAFF], ["owner", [...STAFF, ...OWNER]]]) {
    const cms = await as(role);
    for (const command of allowed) assert.notEqual((await cms.run(command)).status, 403, `${role} ${command}`);
    for (const command of SERVICE) assert.equal((await cms.run(command)).status, 403, command);
  }
});

test("inside a shared command: staff release no code and kick nobody else", async () => {
  const cms = await as("staff");
  const refused = { status: 403, body: { error: "role" } };
  assert.deepEqual(await cms.run("release", { scope: "all", commit: "a".repeat(40), snapshotId: "1".repeat(64) }), refused);
  assert.deepEqual(await cms.run("account-signout", { email: "owner@example.com" }), refused);
  assert.deepEqual(cms.audits(), ["release 403 role", "account-signout 403 role"]);
});
