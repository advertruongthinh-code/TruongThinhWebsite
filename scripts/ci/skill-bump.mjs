// Daily skill bump (docs/operations/TOOLING.md, ops#5). A skill repository's default-branch HEAD becomes the candidate
// with the date this job first saw it; after 7 days the candidate is adopted only when the GitHub compare API shows it
// fast-forwards the adopted commit and is still in HEAD's history (no force-push rewrite). The dates come from this
// job, not from commit metadata the pusher controls. Writes tooling-skills.json; skill-bump.yml opens the PR.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const MIN_AGE_DAYS = 7;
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
  const file = new URL("../../tooling-skills.json", import.meta.url);
  const skills = JSON.parse(readFileSync(file, "utf8"));
  const urls = JSON.parse(readFileSync(new URL("../../tooling-versions.json", import.meta.url), "utf8")).repository_urls;
  const today = new Date().toISOString().slice(0, 10);
  for (const repo of Object.keys(urls)) {
    const entry = skills[repo];
    if (!entry) throw new Error(`skill-bump: tooling-skills.json has no ${repo}`);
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
