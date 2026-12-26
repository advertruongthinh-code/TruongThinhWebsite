#!/usr/bin/env bash
# Linux/cloud version of invoke-graphify.ps1: installs the pinned Graphify on first use,
# refreshes the AST graph when the working tree changes, then runs the query.
#   scripts/tooling/invoke-graphify.sh query "a specific question"
set -euo pipefail

case "${1:-}" in
  query|path|explain|affected|def|callers|callees|importers|tests|outline) ;;
  *) echo "Usage: $0 query|path|explain|affected|def|callers|callees|importers|tests|outline <arguments>" >&2; exit 2 ;;
esac

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

# The release pinned in pins/requirements.txt, its dependencies under the age rule of setup.mjs.
version="$(sed -n 's/^graphifyy==\([0-9.]*\).*/\1/p' scripts/tooling/pins/requirements.txt)"
[ -n "$version" ] || { echo "$0: no graphifyy pin in scripts/tooling/pins/requirements.txt" >&2; exit 1; }
if ! uv tool list 2>/dev/null | grep -qxF "graphifyy v$version"; then
  newest="$(node -e 'import("./scripts/tooling/setup/mcp.mjs").then((m) => console.log(m.cutoff(m.loadVersions(".").releases_until)))')"
  uv tool install --quiet --exclude-newer "$newest" "graphifyy[all]==$version" >&2
fi
export PATH="$(uv tool dir --bin):$PATH"

# Rebuild only when HEAD, the dirty file set, or their content changed since the last refresh.
stamp="graphify-out/.cloud-fingerprint"
fingerprint="$( { git rev-parse HEAD; git status --porcelain --untracked-files=all; git diff HEAD; git ls-files -o --exclude-standard -z | xargs -0 -r sha256sum; } | sha256sum | cut -d' ' -f1)"
if [ ! -f graphify-out/graph.json ] || [ "$(cat "$stamp" 2>/dev/null)" != "$fingerprint" ]; then
  graphify update . >&2
  echo "$fingerprint" > "$stamp"
fi

exec graphify "$@"
