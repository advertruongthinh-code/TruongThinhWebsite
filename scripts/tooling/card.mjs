// Card board tool (issue-tracking.md "Board"): one command changes a card's labels and its column on the project board.
// Labels go first through REST because the gates read them. The column needs GraphQL, which a cloud thread cannot call:
// there the labels change and the tool says the board did not.
//   node scripts/tooling/card.mjs move <number> <up-next|in-progress|needs-owner|blocked|done>
//   node scripts/tooling/card.mjs sync <number>...
//   node scripts/tooling/card.mjs create --type <plan|task|bug|qa|adr> --title <title> --body-file <file> [--label <name>]...
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { OPS_REPO, openSteps } from "../docs/agents-rules.mjs";
import { STATES, isStateLabel, stateOf } from "../ci/card-states.mjs";

export const BOARD_ID = "PVT_kwHOECx7Fc4Buxzb";
export const TYPES = ["plan", "task", "bug", "qa", "adr"];
const REPO = `repos/${OPS_REPO}`;
const USAGE = "usage: card.mjs move <number> <state> | sync <number>... | create --type <type> --title <title> --body-file <file> [--label <name>]...";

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
  if (issue.pull_request) throw new Error(`card: ops#${number} is a pull request, not a card`);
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
    log(`ops#${issue.number}: column ${name}`);
  } catch (error) {
    log(`WARN ops#${issue.number}: board not updated (${String(error.stderr || error.message).trim().split("\n")[0]}); expected on a cloud thread, run "card.mjs sync ${issue.number}" on the PC`);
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
  if (left) log(`WARN ops#${number}: closed with ${left} unticked steps; tick what is done or move it back`);
  log(`ops#${number}: labels set for ${state}`);
  column(api, issue, state, log);
}

function sync(api, numbers, log) {
  if (!numbers.length) throw new Error(`card: sync needs a card number; ${USAGE}`);
  for (const number of numbers.map(cardNumber)) {
    const issue = readCard(api, number);
    const state = stateOf(issue);
    if (state) column(api, issue, state, log);
    else log(`ops#${number}: open with no status label, left off the board`);
  }
}

function create(api, args, log) {
  const { values } = parseArgs({ args, options: { type: { type: "string" }, title: { type: "string" }, "body-file": { type: "string" }, label: { type: "string", multiple: true } } });
  const { type, title, label: extra = [] } = values;
  if (!TYPES.includes(type)) throw new Error(`card: create needs --type ${TYPES.join("|")}`);
  if (!title || !values["body-file"]) throw new Error(`card: create needs --title and --body-file; ${USAGE}`);
  if (extra.some((name) => name.startsWith("type:") || isStateLabel(name))) throw new Error("card: --label takes no type or state label; use --type, then move");
  // An issue template can be passed as is: its frontmatter is for the web form only.
  const body = readFileSync(values["body-file"], "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n\s*/, "");
  const issue = api.rest("POST", `${REPO}/issues`, { title, body, labels: [`type:${type}`, ...STATES["up-next"].labels, ...extra] });
  log(`ops#${issue.number}: created ${issue.html_url}`);
  column(api, issue, "up-next", log);
}

/** @param {string[]} argv */
export function main(argv, { gh = runGh, log = console.log } = {}) {
  const [command, ...args] = argv;
  const run = { move, sync, create }[command];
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
