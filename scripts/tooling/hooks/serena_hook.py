"""Repo glue around Serena's own hook commands (serena-hooks, docs/operations/hooks.md HK18).

Run inside the pinned serena-agent environment (uvx --from serena-agent==<pin> python serena_hook.py ...):
  serena_hook.py remind|cleanup   the serena-hooks command of that name for Claude Code, payload on stdin
  serena_hook.py selftest         exit 1 when an upstream name this file relies on is gone

Serena's list of code files leaves out .mjs/.cjs/.mts/.cts, and .mjs is most of this repository, so reads of them
would never count toward the reminder.
"""

import sys

JS_MODULES = {".mjs", ".cjs", ".mts", ".cts"}


def main(argv: list[str]) -> int:
    from serena.hooks import PreToolUseRemindAboutSymbolicToolsHook as Remind, hook_commands

    if argv == ["selftest"]:
        return 0 if isinstance(getattr(Remind, "_CODE_FILE_EXTENSIONS", None), frozenset) else 1
    if argv not in (["remind"], ["cleanup"]):
        print(__doc__, file=sys.stderr)
        return 2
    Remind._CODE_FILE_EXTENSIONS = frozenset(Remind._CODE_FILE_EXTENSIONS) | JS_MODULES
    hook_commands.main(args=[argv[0], "--client=claude-code"], standalone_mode=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
