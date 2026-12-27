// The owner's screen profiles (docs/designs/cms/cms-viewports.md R8), on the seeded fake D1 with the dev login.
import assert from "node:assert/strict";
import test from "node:test";
import { MAX_PROFILES, PROFILES } from "../../src/cms/viewport-profiles.ts";
import { COMMANDS } from "../../src/worker/router.ts";
import { seededEnv } from "./worker-env.mjs";

const fold = { id: "fold", name: " Máy gập ", group: "tablet", width: 717, height: 512, open: false };
const send = (t, profiles) => t.call("viewport-profiles-set", { profiles });

test("the owner replaces the list, and everyone reads it in whoami", async () => {
  const t = seededEnv();
  assert.equal((await t.call("whoami")).body.profiles, null);
  const saved = [...PROFILES, { ...fold, name: "Máy gập" }];
  assert.deepEqual(await send(t, [...PROFILES, { ...fold, extra: 1 }]), { status: 200, body: { profiles: saved } });
  assert.deepEqual((await t.call("whoami")).body.profiles, saved);
  assert.deepEqual(t.audits(), ["viewport-profiles-set ok"]);
});

// route() refuses staff with 403 for owner commands (tests/worker/auth.test.mjs).
test("only the owner changes the list", () => assert.equal(COMMANDS["viewport-profiles-set"].owner, true));

test("a list that the canvas could not use is refused with its reason", async () => {
  const t = seededEnv();
  const refused = async (profiles, error) => assert.deepEqual(await send(t, profiles), { status: 400, body: { error } }, JSON.stringify(profiles));
  const many = (count, more) => Array.from({ length: count }, (_, index) => ({ ...fold, id: `p${index}`, ...more }));
  for (const bad of [undefined, {}, [null], [{ ...fold, id: 3 }], [{ ...fold, id: "a b" }], [{ ...fold, group: "toString" }], [{ ...fold, open: 1 }], [fold, fold], many(MAX_PROFILES + 1)]) await refused(bad, "profiles");
  for (const name of ["  ", "x".repeat(41)]) await refused([{ ...fold, name }], "name");
  for (const side of [239, 3841, 390.5, "390", null]) for (const key of ["width", "height"]) await refused([{ ...fold, [key]: side }], "side");
  await refused(many(5, { open: true }), "open");
  await refused(many(2), "none-open");
  assert.equal((await t.call("whoami")).body.profiles, null);
  for (const side of [240, 3840]) assert.equal((await send(t, many(4, { open: true, width: side, height: side }))).status, 200);
});
