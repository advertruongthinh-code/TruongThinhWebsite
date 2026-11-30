// Daily skill bump (docs/operations/TOOLING.md, ops#5). A skill repository's default-branch HEAD becomes the candidate
// with the date this job first saw it; after 7 days the candidate is adopted only when the GitHub compare API shows it
// fast-forwards the adopted commit and is still in HEAD's history (no force-push rewrite). The dates come from this
// job, not from commit metadata the pusher controls. The state file tooling-skills.json lives on the orphan branch
// skills-state, which skill-bump.yml checks out, passes as the first argument and pushes; it is not on main.
//   node scripts/ci/skill-bump.mjs <path to tooling-skills.json>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const MIN_AGE_DAYS = 7;
// First run only (no state file yet): the commits main pinned before the self-updating tooling (ops#5).
export const SEED = {
  "ayghri/i-have-adhd": "1ecea1993b7fce257ffbd686c070948b5e07eda6",
  "addyosmani/agent-skills": "aeac41d4d005999432bb7312f7ff06383a91d59d",
  "juliusbrussee/caveman": "f5837c46f8a38915ebc8dd1e6250598fb7482863",
  "pbakaus/impeccable": "414603bf14c7a344edb466bb1f85690c77ce8b7d",
  "dietrichgebert/ponytail": "16352ac229eb08a9598dcae48fe9f2b342567d86",
  "vercel-labs/skills": "92a9a34ac3bf88e695e468b90c7bf32f163d32c8",
  "google/elephant-goldfish-model": "7d1b721e51448518cc9b0336465041230200dd10",
};
const FORWARD = new Set(["ahead", "identical"]);
const aged = (entry, today) => Date.parse(today) - Date.parse(entry.candidate_seen) >= MIN_AGE_DAYS * 86400e3;

// The compare calls are needed only when a pending candidate is old enough.
export const needsCompare = (entry, today) => entry.candidate !== entry.adopted && aged(entry, today);

// Pure decision for one repository. status = { adoptedToCandidate, candidateToHead }: compare API statuses for
// adopted...candidate and candidate...head, or null when needsCompare is false. Adoption runs before the candidate
// is replaced, so a busy repository still adopts the commit that has waited 7 days.
export function decide(entry, { head, today, status }) {
  const next = { ...entry };
  if (needsCompare(entry, today) && FORWARD.has(status?.adoptedToCandidate) && FORWARD.has(status?.candidateToHead)) {
    next.adopted = entry.candidate;
  }
  if (head !== entry.candidate) Object.assign(next, { candidate: head, candidate_seen: today });
  return next;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_API_URL = "https://api.github.com", GH_TOKEN } = process.env;
  const api = async (path) => {
    const res = await fetch(`${GITHUB_API_URL}${path}`, { headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json" } });
    if (!res.ok) throw new Error(`skill-bump: ${path} HTTP ${res.status}`);
    return res.json();
  };
  const file = process.argv[2];
  if (!file) throw new Error("skill-bump: pass the path of tooling-skills.json");
  const skills = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const urls = JSON.parse(readFileSync(new URL("../../tooling-versions.json", import.meta.url), "utf8")).repository_urls;
  const today = new Date().toISOString().slice(0, 10);
  for (const repo of Object.keys(urls)) {
    const seed = SEED[repo];
    const entry = skills[repo] ?? (seed && { adopted: seed, candidate: seed, candidate_seen: today });
    if (!entry) throw new Error(`skill-bump: no state or seed for ${repo}; add it to SEED`);
    const { default_branch: branch } = await api(`/repos/${repo}`);
    const head = (await api(`/repos/${repo}/branches/${encodeURIComponent(branch)}`)).commit.sha;
    const compare = async (base, tip) => (await api(`/repos/${repo}/compare/${base}...${tip}?per_page=1`)).status;
    const status = needsCompare(entry, today)
      ? { adoptedToCandidate: await compare(entry.adopted, entry.candidate), candidateToHead: await compare(entry.candidate, head) }
      : null;
    skills[repo] = decide(entry, { head, today, status });
    console.log(`${repo}: adopted ${skills[repo].adopted}, candidate ${skills[repo].candidate} (${skills[repo].candidate_seen})${status ? ` compare ${JSON.stringify(status)}` : ""}`);
  }
  writeFileSync(file, JSON.stringify(skills, null, 2) + "\n");
}
