// Layout history (cms-layout R11): snapshots go in as values, the caller loads the one that comes out. No timers: a change close to
// the one before it joins that step.
const DEPTH = 25;
const MERGE_MS = 400;
// Choosing a tab or a group, folding a page's tab group and its colour, maximizing a group, a new tab title and another record in a tab are
// not steps. Dockview's own tab groups follow from the tabs, and their ids are new each time.
const NOT_A_STEP = new Set(["activeGroup", "activeView", "tabGroups", "color", "folded", "maximizedNode", "title", "record", "kept"]);
const keyOf = (snapshot: unknown): string => JSON.stringify(snapshot, (key, value) => (NOT_A_STEP.has(key) ? undefined : value));

export function createHistory<T>(first: T, now: () => number = () => performance.now()) {
  // Copies both ways: Dockview keeps and changes the `params` it is given.
  const entry = (snapshot: T) => ({ snapshot: structuredClone(snapshot), key: keyOf(snapshot) });
  let current = entry(first);
  let undos: (typeof current)[] = [];
  let redos: (typeof current)[] = [];
  let last = -Infinity;

  function step(from: typeof undos, to: typeof undos): T | undefined {
    const next = from.pop();
    if (!next) return undefined;
    to.push(current);
    current = next;
    last = -Infinity; // the next change is a step of its own
    return structuredClone(next.snapshot);
  }

  return {
    /** The layout after a change of the user. */
    record(snapshot: T): void {
      const next = entry(snapshot);
      if (next.key !== current.key) {
        const at = now();
        redos = [];
        if (at - last >= MERGE_MS) undos = [...undos, current].slice(-DEPTH);
        last = at;
        if (undos.at(-1)?.key === next.key) { // moved and moved back: nothing to undo
          undos.pop();
          last = -Infinity;
        }
      }
      current = next;
    },
    /** The layout after something that is no step: the window's size, a panel's own window, the load of an undo. */
    replace(snapshot: T): void { current = entry(snapshot); },
    /** The snapshot to load, or undefined when there is none. */
    undo: () => step(undos, redos),
    redo: () => step(redos, undos),
    canUndo: () => undos.length > 0,
    canRedo: () => redos.length > 0,
  };
}
