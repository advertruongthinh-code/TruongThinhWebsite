#!/usr/bin/env bash
# Mode C cleanup between two jobs (docs/operations/pc-ci.md "Slot"): runner-slot.ps1 runs it as root after
# `wsl --terminate`. Removes everything the runner user could write, restores the template home, then checks no file of
# the runner user is left outside the places writable.txt allows. Any error: the slot reloads the image instead.
set -euo pipefail
pkill -KILL -u runner 2>/dev/null || true
rm -rf /home/runner /tmp/* /tmp/.[!.]* /var/tmp/* /var/tmp/.[!.]* /dev/shm/* /var/crash/* 2>/dev/null || true
cp -a /opt/tt-ci/runner-home /home/runner
chown -R runner:runner /home/runner
left=$(find / -xdev -user runner -not -path '/home/runner*' 2>/dev/null || true)
if [ -n "$left" ]; then echo "reset: runner files left outside its home:" >&2; echo "$left" >&2; exit 1; fi
echo "reset: clean"
