#!/usr/bin/env bash
# Prints the commit staging runs, from its build-info.json behind Cloudflare Access (the CMS service token passes its Service
# Auth policy); prints nothing when staging has no build-info.json yet (404). Fails on any other status, a malformed commit
# or a commit that is not on main. Used by deploy-demo.yml: content runs rebuild that commit, batched runs diff against it.
set -euo pipefail
out="${RUNNER_TEMP:-/tmp}/build-info.json"
code=$(curl -sS -A "tt-cms-ci" -H "CF-Access-Client-Id: $CMS_ACCESS_CLIENT_ID" -H "CF-Access-Client-Secret: $CMS_ACCESS_CLIENT_SECRET" -o "$out" -w "%{http_code}" "$STAGING_ORIGIN/build-info.json")
if [ "$code" = 404 ]; then exit 0; fi
[ "$code" = 200 ] || { echo "build-info.json: HTTP $code" >&2; exit 1; }
commit=$(jq -r '.commit // ""' "$out")
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "build-info.json: bad commit" >&2; exit 1; }
git merge-base --is-ancestor "$commit" origin/main || { echo "build-info.json: commit is not on main" >&2; exit 1; }
echo "$commit"
