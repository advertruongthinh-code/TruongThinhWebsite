// The skill bump decision (scripts/ci/skill-bump.mjs): candidate recording, 7-day adoption and the force-push refusal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, needsCompare } from "../../scripts/ci/skill-bump.mjs";

const entry = { adopted: "a", candidate: "b", candidate_seen: "2026-11-01" };
const forward = { adoptedToCandidate: "ahead", candidateToHead: "identical" };

test("a new HEAD becomes the candidate with today's date and nothing is adopted early", () => {
  const today = "2026-11-03";
  assert.equal(needsCompare(entry, today), false);
  assert.deepEqual(decide(entry, { head: "c", today, status: null }), { adopted: "a", candidate: "c", candidate_seen: today });
});

test("a candidate seen 7 days ago that fast-forwards adopted is adopted, and a newer HEAD becomes the next candidate", () => {
  const today = "2026-11-08";
  assert.equal(needsCompare(entry, today), true);
  assert.deepEqual(decide(entry, { head: "b", today, status: forward }), { adopted: "b", candidate: "b", candidate_seen: "2026-11-01" });
  assert.deepEqual(decide(entry, { head: "c", today, status: { ...forward, candidateToHead: "ahead" } }),
    { adopted: "b", candidate: "c", candidate_seen: today });
});

test("a diverged or rewritten candidate is refused", () => {
  const today = "2026-11-20";
  for (const status of [{ ...forward, adoptedToCandidate: "diverged" }, { ...forward, adoptedToCandidate: "behind" },
    { ...forward, candidateToHead: "diverged" }, null]) {
    assert.equal(decide(entry, { head: "b", today, status }).adopted, "a");
  }
});

test("nothing changes when HEAD is the adopted candidate", () => {
  const settled = { adopted: "a", candidate: "a", candidate_seen: "2026-11-01" };
  assert.equal(needsCompare(settled, "2026-12-30"), false);
  assert.deepEqual(decide(settled, { head: "a", today: "2026-12-30", status: null }), settled);
});
