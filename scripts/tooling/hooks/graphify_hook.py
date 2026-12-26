"""Repo glue around Graphify's own watcher (scripts/tooling/README.md#graphify).

Run with the Python of the pinned graphifyy install, from the checkout root:
  graphify_hook.py watch                              graphify update, then graphify watch, Markdown included
  graphify_hook.py selftest                           exit 1 when an upstream name this file relies on is gone

Upstream's watcher only flags a Markdown change (graphify-out/needs_update, "needs an LLM") although the graph extracts
Markdown structurally with no LLM, so a Markdown change here rebuilds the graph like code does and the flag is never
written.
"""

import os
import sys
from pathlib import Path

# Upstream names this file patches or calls; setup.mjs --check runs selftest after an install.
NAMES = {
    "graphify.watch": ("_batch_triggers_rebuild", "_notify_only", "_rebuild_code", "watch"),
    "graphify.extract": ("_get_extractor",),
    "watchdog.events": ("FileSystemEventHandler",),
}
# Folders the graph never reads. Windows watches the whole tree, and upstream resolves each path before its ignore check:
# the node_modules of one new worktree kept a core busy for minutes and slowed the session hooks (2026-12-26).
SKIP = {".claude", ".git", ".site-output", ".tmp", ".tooling", ".wrangler", "graphify-out", "node_modules"}


def skipped(path: str, root: str) -> bool:
    """True for a path inside a SKIP folder below root; by its text alone, no file system call."""
    return bool(path) and not SKIP.isdisjoint(os.path.relpath(path, root).split(os.sep)[:-1])


def watch() -> None:
    import graphify.watch as w
    from graphify.extract import _get_extractor
    from watchdog.events import FileSystemEventHandler

    upstream = w._batch_triggers_rebuild

    def triggers(batch):
        return upstream(batch) or any(p.exists() and _get_extractor(p) is not None for p in batch)

    root = Path(".")
    flag = root / "graphify-out" / "needs_update"
    rebuild = w._rebuild_code

    def rebuild_and_clear(*args, **kwargs):
        # A hand-run upstream watch may have left the flag; any rebuild clears it.
        result = rebuild(*args, **kwargs)
        flag.unlink(missing_ok=True)
        return result

    base = str(root.resolve())
    dispatch = FileSystemEventHandler.dispatch

    def filtered(self, event):
        paths = [os.path.join(base, os.fsdecode(p)) for p in (event.src_path, getattr(event, "dest_path", "")) if p]
        if not all(skipped(p, base) for p in paths):
            dispatch(self, event)

    FileSystemEventHandler.dispatch = filtered
    w._batch_triggers_rebuild = triggers
    w._notify_only = lambda watch_path: None
    w._rebuild_code = rebuild_and_clear
    rebuild_and_clear(root)
    w.watch(root)


def selftest() -> int:
    import importlib

    missing = [f"{module}.{name}" for module, names in NAMES.items() for name in names
               if not hasattr(importlib.import_module(module), name)]
    if missing:
        print("graphify_hook.py: upstream no longer has " + ", ".join(missing))
        return 1
    return 0


def main(argv: list[str]) -> int:
    command = argv[0] if argv else ""
    if command == "watch":
        watch()
    elif command == "selftest":
        return selftest()
    else:
        print(__doc__, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
