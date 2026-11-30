// ci-evidence-shots.md R3 (ops#9 PR3h): the tier decides whether CI reviews, and the reviewer's structured verdict decides
// the ai-review status; anything unreadable is "cần sửa".
import assert from "node:assert/strict";
import { test } from "node:test";
import { commentBody, parseVerdict, prTier, signature, signedPass } from "../../scripts/ci/ai-review.mjs";

test("only a success status signed for this commit with the key passes", () => {
  const key = "k".repeat(64);
  const sha = "abc123";
  const good = { state: "success", description: `đạt sig ${signature(key, sha)}` };
  assert.equal(signedPass(good, key, sha), true);
  // A status forged by another workflow has no key, so no valid signature.
  assert.equal(signedPass({ state: "success", description: "đạt" }, key, sha), false);
  assert.equal(signedPass({ state: "success", description: `đạt sig ${signature("other", sha)}` }, key, sha), false);
  assert.equal(signedPass(good, key, "def456"), false, "a signature does not carry over to another commit");
  assert.equal(signedPass({ ...good, state: "failure" }, key, sha), false);
  assert.equal(signedPass(good, "", sha), false, "no key, no pass");
  assert.equal(signedPass(undefined, key, sha), false);
});

test("the review tier is the higher of the declared line and the diff floor", () => {
  const docs = [{ file: "docs/a.md", added: 1, deleted: 0 }];
  assert.equal(prTier("Kiểm độc lập: tầng 2, vai 1", docs), 2);
  assert.equal(prTier("", docs), 0);
  // CMS code means tầng 3 even when the body says less or nothing (a body edit cannot dodge the review).
  assert.equal(prTier("Kiểm độc lập: tầng 1, vai 1", [{ file: "src/worker/a.mjs", added: 3, deleted: 0 }]), 3);
  assert.equal(prTier(undefined, [{ file: "src/admin/b.js", added: 1, deleted: 1 }]), 3);
});

test("a clean verdict passes, a blocking one and anything unreadable do not", () => {
  assert.equal(parseVerdict(JSON.stringify({ verdict: "đạt", findings: [] })).verdict, "đạt");
  assert.equal(parseVerdict({ verdict: "đạt", findings: [] }).verdict, "đạt");
  assert.equal(parseVerdict(JSON.stringify({ verdict: "cần sửa", findings: [{ severity: "chặn merge" }] })).verdict, "cần sửa");
  assert.equal(parseVerdict("not json").verdict, "cần sửa");
  assert.equal(parseVerdict(JSON.stringify({ verdict: "ok" })).verdict, "cần sửa", "an unknown verdict is not a pass");
  assert.match(parseVerdict(JSON.stringify({})).error, /missing or unknown/);
});

test("a verdict that quotes something secret-shaped is withheld and fails", () => {
  // Built at run time so the test file itself holds no token-shaped text.
  const token = ["sk", "ant", "x".repeat(40)].join("-");
  const leaked = parseVerdict({ verdict: "đạt", findings: [{ severity: "nhỏ", file: "a", problem: `env: ${token}` }] });
  assert.equal(leaked.verdict, "cần sửa");
  assert.deepEqual(leaked.findings, []);
  assert.match(leaked.error, /secret/);
  const random = "aB3" .repeat(25);
  assert.equal(parseVerdict({ verdict: "đạt", findings: [{ severity: "nhỏ", file: "a", problem: random }] }).verdict, "cần sửa", "a long random-looking run is withheld");
  const halves = [random.slice(0, 40), random.slice(40)];
  assert.equal(parseVerdict({ verdict: "đạt", findings: halves.map((h) => ({ severity: "nhỏ", file: "a", problem: h })) }).verdict, "cần sửa", "split across findings");
  assert.equal(parseVerdict({ verdict: "đạt", findings: [{ severity: "nhỏ", file: "a", problem: random.split("").join(" ") }] }).verdict, "cần sửa", "spaced out");
  const prose = "Ham render tra ve sai khi danh sach rong va nguoi dung bam nut tai lai trang nhieu lan lien tiep";
  assert.equal(parseVerdict({ verdict: "đạt", findings: [{ severity: "nhỏ", file: "src/site/a.js", problem: prose, fix: prose }] }).verdict, "đạt", "prose is not a secret");
  const normal = parseVerdict({ verdict: "đạt", findings: [{ severity: "nhỏ", file: "src/a.js", line: 3, problem: "Tên biến chưa rõ.", fix: "Đổi tên." }] });
  assert.equal(normal.verdict, "đạt");
  assert.equal(parseVerdict({ verdict: "đạt", findings: [{ severity: "nhỏ", file: "a", problem: "x ".repeat(500) }] }).findings[0].problem.length, 600);
});

test("the comment carries the reviewed commit and one line per finding", () => {
  const body = commentBody({ verdict: "cần sửa", findings: [{ severity: "chặn merge", file: "a.js", line: 3, problem: "Sai.", fix: "Sửa." }], error: null }, "abc123");
  assert.match(body, /^<!-- ai-review sha=abc123 verdict=cần sửa -->/);
  assert.match(body, /\*\*chặn merge\*\* `a.js:3`: Sai\. Sửa: Sửa\./);
  assert.match(commentBody({ verdict: "đạt", findings: [], error: null }, "x"), /Không có finding\./);
});
