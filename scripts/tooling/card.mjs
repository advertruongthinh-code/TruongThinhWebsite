// Card board tool (AGENTS.md "Card, label, board"): one command changes a card's labels and its column on the project board.
// Labels go first through REST because the gates read them. The column needs GraphQL, which a cloud thread cannot call:
// there the labels change and the tool says the board did not.
//   node scripts/tooling/card.mjs move <number> <up-next|in-progress|needs-owner|blocked|done>
//   node scripts/tooling/card.mjs sync <number>...
//   node scripts/tooling/card.mjs create --type <plan|task|bug|qa|adr> (--title <title> --body-file <file> | --from-plan <file>) [--label <name>]...
//   node scripts/tooling/card.mjs tick <number> "<text of the box>" [--undo] [--quote "<owner sentence>"]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { CARD_REPO, openSteps } from "../docs/agents-rules.mjs";
import { STATES, isStateLabel, stateOf } from "../ci/card-states.mjs";

export const BOARD_ID = "PVT_kwHOECx7Fc4Buxzb";
export const TYPES = ["plan", "task", "bug", "qa", "adr"];
const REPO = `repos/${CARD_REPO}`;
const USAGE = "usage: card.mjs move <number> <state> | sync <number>... | create --type <type> (--title <title> --body-file <file> | --from-plan <file>) [--label <name>]... | tick <number> <box text> [--undo] [--quote <owner sentence>]";

const runGh = (args, input) => execFileSync("gh", args, { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });

function client(gh) {
  const send = (args, body) => JSON.parse(gh(body ? [...args, "--input", "-"] : args, body && JSON.stringify(body)) || "null");
  const rest = (method, path, body) => send(["api", ...(method === "GET" ? [] : ["-X", method]), path], body);
  const graphql = (query, variables) => send(["api", "graphql"], { query, variables }).data;
  return { rest, graphql };
}

const cardNumber = (value) => {
  if (!/^\d+$/.test(value ?? "")) throw new Error(`card: "${value ?? ""}" is not a card number; ${USAGE}`);
  return value;
};

function readCard({ rest }, number) {
  const issue = rest("GET", `${REPO}/issues/${number}`);
  if (issue.pull_request) throw new Error(`card: #${number} is a pull request, not a card`);
  return issue;
}

// Adding an item that is already on the board returns the existing item, so this also covers new and missed cards.
function setColumn({ graphql }, issue, column) {
  const { node } = graphql('query($project:ID!){node(id:$project){... on ProjectV2{field(name:"Status"){... on ProjectV2SingleSelectField{id options{id name}}}}}}', { project: BOARD_ID });
  const option = node.field.options.find((o) => o.name === column);
  if (!option) throw new Error(`the board has no column "${column}"`);
  const { addProjectV2ItemById } = graphql("mutation($project:ID!,$content:ID!){addProjectV2ItemById(input:{projectId:$project,contentId:$content}){item{id}}}", { project: BOARD_ID, content: issue.node_id });
  graphql("mutation($project:ID!,$item:ID!,$field:ID!,$option:String!){updateProjectV2ItemFieldValue(input:{projectId:$project,itemId:$item,fieldId:$field,value:{singleSelectOptionId:$option}}){projectV2Item{id}}}",
    { project: BOARD_ID, item: addProjectV2ItemById.item.id, field: node.field.id, option: option.id });
}

function column(api, issue, state, log) {
  const name = STATES[state].column;
  try {
    setColumn(api, issue, name);
    log(`#${issue.number}: column ${name}`);
  } catch (error) {
    log(`WARN #${issue.number}: board not updated (${String(error.stderr || error.message).trim().split("\n")[0]}); expected on a cloud thread, run "card.mjs sync ${issue.number}" on the PC`);
  }
}

function move(api, [number, state], log) {
  cardNumber(number);
  if (!Object.hasOwn(STATES, state ?? "")) throw new Error(`card: unknown state "${state ?? ""}" (${Object.keys(STATES).join(", ")})`);
  const issue = readCard(api, number);
  const path = `${REPO}/issues/${number}`;
  const has = issue.labels.map((l) => l.name);
  const want = STATES[state].labels;
  if (state === "done" && issue.state !== "closed") api.rest("PATCH", path, { state: "closed", state_reason: "completed" });
  if (state !== "done" && issue.state === "closed") api.rest("PATCH", path, { state: "open" });
  const add = want.filter((name) => !has.includes(name));
  if (add.length) api.rest("POST", `${path}/labels`, { labels: add });
  for (const name of has.filter((n) => isStateLabel(n) && !want.includes(n))) api.rest("DELETE", `${path}/labels/${encodeURIComponent(name)}`);
  const left = state === "done" ? openSteps(issue.body) : 0;
  if (left) log(`WARN #${number}: closed with ${left} unticked steps; tick what is done or move it back`);
  log(`#${number}: labels set for ${state}`);
  column(api, issue, state, log);
}

function sync(api, numbers, log) {
  if (!numbers.length) throw new Error(`card: sync needs a card number; ${USAGE}`);
  for (const number of numbers.map(cardNumber)) {
    const issue = readCard(api, number);
    const state = stateOf(issue);
    if (state) column(api, issue, state, log);
    else log(`#${number}: open with no status label, left off the board`);
  }
}

// A Claude Code plan (~/.claude/plans/*.md) as a card: the first `# ` heading is the title, the paragraph after it the goal,
// each top-level numbered step (a list item or a heading) one box of `## Tiến độ`. The rest of the plan stays local:
// a card links, it does not copy (AGENTS.md "Card, label, board").
export function planCard(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const head = lines.findIndex((line) => /^# /.test(line));
  const goal = [];
  for (const line of lines.slice(head + 1)) {
    if (/^(#|\d+[.)] |\s*[-*] )/.test(line) || (!line.trim() && goal.length)) break;
    if (line.trim()) goal.push(line.trim());
  }
  const steps = lines.filter((line) => /^(#{2,4} )?\d+[.)] /.test(line)).map((line) => line.replace(/^(#{2,4} )?\d+[.)] /, "").replace(/\*\*/g, "").trim());
  if (!steps.length) throw new Error("card: the plan has no top-level numbered step to make a box of");
  const body = `${goal.length ? `Mục tiêu: ${goal.join(" ")}\n\n` : ""}## Tiến độ\n${steps.map((step) => `- [ ] ${step}\n`).join("")}`;
  return { title: head < 0 ? "" : lines[head].slice(2).trim(), body };
}

function create(api, args, log) {
  const { values } = parseArgs({ args, options: { type: { type: "string" }, title: { type: "string" }, "body-file": { type: "string" }, "from-plan": { type: "string" }, label: { type: "string", multiple: true } } });
  const { type, label: extra = [] } = values;
  if (!TYPES.includes(type)) throw new Error(`card: create needs --type ${TYPES.join("|")}`);
  if (!values["body-file"] === !values["from-plan"]) throw new Error(`card: create needs one of --body-file and --from-plan; ${USAGE}`);
  if (extra.some((name) => name.startsWith("type:") || isStateLabel(name))) throw new Error("card: --label takes no type or state label; use --type, then move");
  const plan = values["from-plan"] ? planCard(readFileSync(values["from-plan"], "utf8")) : null;
  const title = values.title || plan?.title;
  if (!title) throw new Error(`card: create needs --title; ${USAGE}`);
  // An issue template can be passed as is: its frontmatter is for the web form only.
  const body = plan ? plan.body : readFileSync(values["body-file"], "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n\s*/, "");
  const issue = api.rest("POST", `${REPO}/issues`, { title, body, labels: [`type:${type}`, ...STATES["up-next"].labels, ...extra] });
  log(`#${issue.number}: created ${issue.html_url}`);
  column(api, issue, "up-next", log);
}

// Box text compared loosely, so a Done: line typed by hand still names its box (#1668): NFC (a box typed with combining
// marks still matches), punctuation and backticks dropped, spacing and case ignored, whole words only ("tick" does not
// name "Sticky header").
const boxKey = (text) => text.normalize("NFC").replace(/[\p{P}`]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();

// The body with the one matching box ticked (or unticked). Throws unless exactly one box matches.
export function tickBody(body, item, undo = false) {
  const lines = body.normalize("NFC").split("\n");
  const from = undo ? /^\s*[-*] \[[xX]\] / : /^\s*[-*] \[ \] /;
  const key = boxKey(item);
  const hits = lines.map((line, i) => (key && from.test(line) && ` ${boxKey(line.replace(from, ""))} `.includes(` ${key} `) ? i : -1)).filter((i) => i >= 0);
  if (hits.length !== 1) throw new Error(`card: expected one ${undo ? "ticked" : "unticked"} box containing "${item}", found ${hits.length}`);
  lines[hits[0]] = lines[hits[0]].replace(undo ? /\[[xX]\]/ : /\[ \]/, undo ? "[ ]" : "[x]");
  return { body: lines.join("\n"), line: lines[hits[0]].trim() };
}

// The items of a Done: line (doneItems) ticked one after another. `failed` lists each item that names no single unticked
// box, or whose box names the owner (an owner box is ticked with `card.mjs tick --quote`, which records his words);
// `errors` says the same as text. `again` (the merge step) also accepts an item whose one box is ticked already, so a
// re-run after a merge changes nothing.
export function tickDone(body, items, { again = false } = {}) {
  const failed = [];
  for (const item of items) {
    try {
      const result = tickBody(body, item);
      if (/owner/i.test(result.line)) failed.push({ item, reason: "its box names the owner: tick it with card.mjs tick --quote" });
      else body = result.body;
    } catch (error) {
      let ticked = false;
      try { ticked = again && /found 0$/.test(error.message) && Boolean(tickBody(body, item, true)); } catch { /* not ticked either */ }
      if (!ticked) failed.push({ item, reason: `matches ${error.message.match(/found (\d+)$/)[1]} unticked boxes` });
    }
  }
  return { body, failed, errors: failed.map(({ item, reason }) => `"${item}" ${reason}`) };
}

// tickBody plus the optional owner quote: the result carries the dated comment to post, or null.
export function tickPlan(body, item, { undo = false, quote = "", date = new Date().toISOString().slice(0, 10) } = {}) {
  const result = tickBody(body, item, undo);
  return { ...result, comment: quote.trim() && !undo ? `${result.line}: owner ngày ${date}.\n\n${quote.trim().split(/\r?\n/).map((l) => `> ${l}`).join("\n")}` : null };
}

// One box of `## Tiến độ` ticked as the step is done, so the owner follows progress (owner 2026-12-10, #1369).
function tick(api, args, log) {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { undo: { type: "boolean" }, quote: { type: "string" } } });
  const [number, item] = positionals;
  cardNumber(number);
  if (!item) throw new Error(`card: tick needs the text of a box; ${USAGE}`);
  const before = readCard(api, number);
  const result = tickPlan((before.body ?? "").replace(/\r\n/g, "\n"), item, values);
  // Narrows the window for a lost update, does not close it: GitHub has no conditional write for an issue body.
  if (readCard(api, number).updated_at !== before.updated_at) throw new Error(`card: #${number} changed while ticking; run again`);
  api.rest("PATCH", `${REPO}/issues/${number}`, { body: result.body });
  if (result.comment) api.rest("POST", `${REPO}/issues/${number}/comments`, { body: result.comment });
  log(`#${number}: ${result.line}`);
}

/** @param {string[]} argv */
export function main(argv, { gh = runGh, log = console.log } = {}) {
  const [command, ...args] = argv;
  const run = { move, sync, create, tick }[command];
  if (!run) throw new Error(USAGE);
  run(client(gh), args, log);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(String(error.stderr || error.message).trim());
    process.exitCode = 1;
  }
}
