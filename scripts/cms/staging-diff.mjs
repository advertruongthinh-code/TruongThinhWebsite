// What the staging build has that the live site does not (docs/designs/cms/cms-staging-hud.md R4): writes staging-diff.json into
// .site-output and adds the baseline it used to build-info.json there. Runs after prepare:site, for the staging target only.
// The CMS lists the content changes, git the merged code. A failed step gives the baseline state "unknown"; it never stops the build.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pageHref } from "../site/block-pages.mjs";
import { contentDirOf } from "../site/content-files.mjs";
import { cardHref } from "../site/lib-pure.mjs";
import { siteRoot } from "../site/lib.mjs";
import { standardPageHref } from "../site/page-source.mjs";
import { liveBaseline } from "./live-baseline.mjs";

const { env } = process;
const BUILD_INFO = ".site-output/build-info.json";
const buildInfo = JSON.parse(readFileSync(BUILD_INFO, "utf8"));

// Records with a page of their own: the content file of this build that has them, and their page.
const OWN_PAGE = {
  news: ["news.json", (locale, post) => pageHref("news", locale, post)],
  project: ["projects.json", (locale, project) => pageHref("projects", locale, project)],
  "advertising-card": ["advertising-cards.json", cardHref],
};

// GitHub writes the PR title as the body of its merge commit. merge-base fails when the live commit is not in the history of this
// build: unknown to the checkout, on another branch, or newer.
function codeSince(commit) {
  execFileSync("git", ["merge-base", "--is-ancestor", commit, "HEAD"], { stdio: "ignore" });
  const log = execFileSync("git", ["log", "--first-parent", "-z", "--format=%s%n%b", `${commit}..HEAD`], { encoding: "utf8" });
  return log.split("\0").filter(Boolean).map((message) => {
    const [subject, ...body] = message.split("\n").map((line) => line.trim()).filter(Boolean);
    const pr = /^Merge pull request #(\d+) from /.exec(subject)?.[1];
    return pr ? { title: body[0] ?? subject, pr: Number(pr) } : { title: subject, pr: null };
  });
}

// The content changes from the CMS, each with the page of this build that shows it. A deleted record has no page any more.
async function contentSince(since) {
  // redirect "error": a redirect target would receive the CF-Access-Client-Secret header.
  const response = await fetch(`${env.CMS_SNAPSHOT_URL}?${new URLSearchParams({ part: "changes", since, until: buildInfo.snapshotAt })}`, {
    headers: { "CF-Access-Client-Id": env.CMS_ACCESS_CLIENT_ID ?? "", "CF-Access-Client-Secret": env.CMS_ACCESS_CLIENT_SECRET ?? "", "User-Agent": "tt-cms-ci" },
    redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 200) throw new Error(`snapshot changes: HTTP ${response.status}`);
  const { items, truncated } = await response.json();
  const rows = Object.fromEntries(Object.entries(OWN_PAGE).map(([type, [file]]) => [type, JSON.parse(readFileSync(path.join(contentDirOf(siteRoot), file), "utf8"))]));
  const pages = [];
  const unplaced = [];
  for (const item of items) {
    const { type, id, name, kind } = item;
    const row = rows[type]?.find((candidate) => candidate.id === id);
    const href = kind === "delete" ? null : type === "page-copy" ? (locale) => standardPageHref(id, locale) : row && ((locale) => OWN_PAGE[type][1](locale, row));
    if (href) pages.push({ url: href("vi"), urlEn: href("en"), name, items: [item] });
    // Missing from the content files: published after this snapshot was taken.
    else if (kind === "delete" || !rows[type]) unplaced.push(item);
  }
  return { truncated, pages, unplaced };
}

let baseline;
let content = { truncated: false, pages: [], unplaced: [] };
let code;
try {
  baseline = await liveBaseline();
  code = codeSince(baseline.commit);
  if (baseline.state === "ok") content = await contentSince(baseline.snapshotAt);
} catch (error) {
  console.error(`staging-diff: ${error.message}`);
  baseline = { state: "unknown" };
  code = [];
}
const diff = { version: buildInfo.version, baseline, builtAt: new Date().toISOString(), ...content, code };
writeFileSync(".site-output/staging-diff.json", `${JSON.stringify(diff)}\n`);
writeFileSync(BUILD_INFO, `${JSON.stringify({ ...buildInfo, diffBaseline: baseline })}\n`);
console.log(`staging-diff: baseline ${baseline.state}, ${content.pages.length + content.unplaced.length} content changes, ${code.length} code changes`);
