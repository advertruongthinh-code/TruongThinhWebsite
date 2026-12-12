// Dependency audit of the fast suite (ci-test-suites R16): `pnpm audit --prod` reports advisories of the dependencies the
// build ships with; only a critical one fails, so a new moderate advisory never turns every PR red. Without network (no JSON
// from pnpm) the step warns and passes: the next run audits again.
// node scripts/ci/audit.mjs
import { execSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const BLOCKING = ["critical"];

// One row per advisory: severity, package, path, link; counts per severity from pnpm's metadata.
export function summarize(report) {
  const advisories = Object.values(report?.advisories ?? {});
  const rows = advisories.map((advisory) => ({
    severity: advisory.severity,
    module: advisory.module_name,
    path: advisory.findings?.[0]?.paths?.[0] ?? "",
    url: advisory.url,
  }));
  const counts = report?.metadata?.vulnerabilities ?? {};
  const blocking = rows.filter((row) => BLOCKING.includes(row.severity));
  return { rows, counts, blocking };
}

export const table = ({ rows, counts }) => [
  `Dependency audit: ${["critical", "high", "moderate", "low"].map((level) => `${counts[level] ?? 0} ${level}`).join(", ")}`,
  ...(rows.length ? ["", "| Severity | Package | Path | Advisory |", "| --- | --- | --- | --- |",
    ...rows.map((row) => `| ${row.severity} | ${row.module} | \`${row.path}\` | ${row.url} |`)] : []),
].join("\n");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let output = "";
  try {
    output = execSync("pnpm audit --prod --json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    // pnpm exits non-zero whenever it finds an advisory; the JSON is still on stdout.
    output = error.stdout ?? "";
  }
  let report;
  try {
    report = JSON.parse(output);
  } catch {
    console.warn("audit: pnpm returned no JSON (offline or registry error); skipped this run");
    process.exit(0);
  }
  const summary = summarize(report);
  const text = table(summary);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  if (summary.blocking.length) {
    console.error(`audit: ${summary.blocking.length} critical advisory(ies) in shipped dependencies; update or replace the package`);
    process.exit(1);
  }
}
