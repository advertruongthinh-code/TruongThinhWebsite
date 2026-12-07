#!/usr/bin/env bash
# Builds the CI image inside the temporary distro tt-ci-build (docs/operations/pc-ci.md "Ảnh gốc"). build-image.ps1 pipes
# this file on stdin as root, with the Playwright version as $1: no Windows drive is mounted. The PrintWork extras
# (Rust, PowerShell, Docker CLI) come with design step 8b.
set -euo pipefail
PLAYWRIGHT_VERSION="${1:?playwright version}"
[[ "$PLAYWRIGHT_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "bad playwright version" >&2; exit 1; }
NODE_MAJOR=22
export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y --no-install-recommends git curl jq ca-certificates xz-utils unzip

# Node LTS from nodejs.org, checked against SHASUMS256.txt.
work=$(mktemp -d)
node_file=$(curl -fsSL "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/SHASUMS256.txt" | awk '/linux-x64\.tar\.xz$/ { print $2 }')
curl -fsSL -o "$work/$node_file" "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/$node_file"
curl -fsSL -o "$work/SHASUMS256.txt" "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/SHASUMS256.txt"
(cd "$work" && grep " $node_file\$" SHASUMS256.txt | sha256sum -c -)
mkdir -p /opt/node
tar -xJf "$work/$node_file" -C /opt/node --strip-components=1
for bin in node npm npx corepack; do ln -sf "/opt/node/bin/$bin" "/usr/local/bin/$bin"; done
corepack enable --install-directory /usr/local/bin

# The job user: no sudo group, no password.
id runner >/dev/null 2>&1 || useradd --uid 1001 --create-home --shell /bin/bash runner

# Browsers in a root-owned folder the runner user only reads; system deps from the same Playwright version.
npx -y "playwright@$PLAYWRIGHT_VERSION" install-deps chromium webkit
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright npx -y "playwright@$PLAYWRIGHT_VERSION" install chromium webkit
chmod -R a+rX /opt/ms-playwright

# actions/runner, latest release, checked against the SHA-256 the release notes publish.
home=/opt/tt-ci/runner-home
mkdir -p "$home/actions-runner" "$home/.cache"
release=$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest)
version=$(jq -r '.tag_name | ltrimstr("v")' <<<"$release")
runner_file="actions-runner-linux-x64-$version.tar.gz"
want=$(jq -r '.body' <<<"$release" | grep -oP "(?<=<!-- BEGIN SHA linux-x64 -->)[0-9a-f]{64}(?=<!-- END SHA linux-x64 -->)")
curl -fsSL -o "$work/$runner_file" "https://github.com/actions/runner/releases/download/v$version/$runner_file"
echo "$want  $work/$runner_file" | sha256sum -c -
tar -xzf "$work/$runner_file" -C "$home/actions-runner"
"$home/actions-runner/bin/installdependencies.sh"
ln -sfn /opt/ms-playwright "$home/.cache/ms-playwright"
rm -rf "$work"

# Template home, copied to /home/runner now and by reset.sh after each job in mode C.
rm -rf /home/runner
cp -a "$home" /home/runner
chown -R runner:runner /home/runner


# Everything the runner user can write: only its home, the temp folders and the kernel file systems.
# find exits 1 after permission errors; that is expected here. Symlinks (masked units to /dev/null) are not places.
su runner -s /bin/bash -c 'find / -xdev -writable ! -type l 2>/dev/null; true' | sort >/opt/tt-ci/writable.txt
unexpected=$(grep -Ev '^(/home/runner(/.*)?|/tmp(/.*)?|/var/tmp(/.*)?|/proc(/.*)?|/sys(/.*)?|/dev(/.*)?|/run/user/1001(/.*)?|/run/lock|/dev/shm(/.*)?|/var/crash)$' /opt/tt-ci/writable.txt || true)
if [ -n "$unexpected" ]; then echo "runner can write outside its home:" >&2; echo "$unexpected" >&2; exit 1; fi

cat >/etc/wsl.conf <<'CONF'
[automount]
enabled=false
mountFsTab=false
[interop]
enabled=false
appendWindowsPath=false
[user]
default=runner
[boot]
systemd=false
CONF

passwd -l root
apt-get clean
rm -rf /var/lib/apt/lists/*
printf '%s\n%s\n' "$(node --version)" "$version" >/opt/tt-ci/versions.txt
echo "provision: node $(node --version), playwright $PLAYWRIGHT_VERSION, runner $version"
