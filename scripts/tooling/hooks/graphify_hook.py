"""Repo glue around Graphify's own watcher (scripts/tooling/README.md#graphify).

Run with the Python of the pinned graphifyy install, from the checkout root:
  graphify_hook.py watch                              graphify update, then graphify watch, Markdown included
  graphify_hook.py selftest                           exit 1 when an upstream name this file relies on is gone

Upstream's watcher only flags a Markdown change (graphify-out/needs_update, "needs an LLM") although the graph extracts
Markdown structurally with no LLM, so a Markdown change here rebuilds the graph like code does and the flag is never
written.
"""

import sys
from pathlib import Path

# Upstream names this file patches or calls; setup.mjs --check runs selftest after an install.
NAMES = {
    "graphify.watch": ("_batch_triggers_rebuild", "_notify_only", "_rebuild_code", "watch"),
    "graphify.extract": ("_get_extractor",),
}


def watch() -> None:
    import graphify.watch as w
    from graphify.extract import _get_extractor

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
