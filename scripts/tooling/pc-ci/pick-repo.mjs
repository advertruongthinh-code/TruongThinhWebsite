// Which repository gets the next JIT runner of a PC slot (docs/operations/pc-ci.md "Runner trên PC"): the one whose oldest
// queued job asks only for labels that repo's runner has. runner-slot.ps1 pipes { "<owner/repo>": [jobs] } as JSON on stdin
// (jobs of queued and in_progress runs, from GET /actions/runs/{id}/jobs) and reads one line: the repo and, after a tab, the
// labels to ask the JIT config for as JSON (GitHub adds self-hosted itself); the website when no job waits.
// Pinned with the PC scripts, so node: only.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const WEBSITE = 'advertruongthinh-code/TruongThinhWebsite';
export const LABELS = {
  'advertruongthinh-code/TruongThinhWebsite': ['self-hosted', 'tt-pc'],
  'advertruongthinh-code/PrintWork': ['self-hosted', 'tt-pc', 'printwork'],
};

const fits = (job, labels) => job.labels?.length > 0 && job.labels.every((label) => labels.includes(label.toLowerCase()));

export function pickRepo(jobsByRepo, labelsByRepo = LABELS) {
  let best = null;
  for (const [repo, jobs] of Object.entries(jobsByRepo)) {
    const labels = labelsByRepo[repo] ?? LABELS[WEBSITE];
    for (const job of jobs ?? []) {
      if (job.status !== 'queued' || !fits(job, labels)) continue;
      if (!best || Date.parse(job.created_at) < best.at) best = { repo, at: Date.parse(job.created_at) };
    }
  }
  return best?.repo ?? null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = pickRepo(JSON.parse(readFileSync(0, 'utf8') || '{}')) ?? WEBSITE;
  console.log(`${repo}\t${JSON.stringify(LABELS[repo].filter((label) => label !== 'self-hosted'))}`);
}
