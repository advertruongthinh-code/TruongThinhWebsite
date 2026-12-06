// Card states (issue-tracking.md "Board"): the labels of each state and its column on the project board, defined once.
// Lives under scripts/ci because card-sweep runs it with the write token, so a change waits for the owner (Owner gate).
export const STATES = {
  "up-next": { column: "Up next", labels: ["status:up-next"] },
  "in-progress": { column: "In progress", labels: ["status:in-progress"] },
  // The card stays in progress while it waits: the card claim gate wants exactly that status label.
  "needs-owner": { column: "Needs owner", labels: ["status:in-progress", "needs:owner"] },
  blocked: { column: "Blocked", labels: ["status:blocked"] },
  // A closed issue is done; it carries no state label.
  done: { column: "Done", labels: [] },
};

export const STATE_LABELS = [...new Set(Object.values(STATES).flatMap((state) => state.labels))];

// A label that belongs to a state, including a stray one such as an old status name.
export const isStateLabel = (name) => /^(status|needs):/.test(name);

// The state an issue is in, from what it says now; null for an open issue without a state label (not a card on the board).
export function stateOf(issue) {
  if (issue.state === "closed") return "done";
  const names = issue.labels.map((label) => label.name);
  return ["needs-owner", "blocked", "in-progress", "up-next"].find((id) => names.includes(STATES[id].labels.at(-1))) ?? null;
}
