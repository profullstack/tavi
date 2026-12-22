#!/bin/sh
# Package a trusted checkout in isolation. Never edit a caller's branch or remote.
set -eu
usage() {
  echo 'Usage: sh scripts/agent-release.sh [--ref REV] [--patches DIR_OR_MBOX] [--output NEW_DIR] [--bundle-only]' >&2
  exit 2
}
ref=HEAD
output=$PWD/out/agent-release
patches=
bundle_only=no
while [ "$#" -gt 0 ]; do
  case "$1" in
    --ref) ref=${2:?revision required}; shift 2 ;;
    --patches) patches=$(realpath "${2:?patch directory or mailbox required}"); shift 2 ;;
    --output) output=${2:?new directory required}; shift 2 ;;
    --bundle-only) bundle_only=yes; shift ;;
    *) usage ;;
  esac
done
root=$(git rev-parse --show-toplevel)
base=$(git -C "$root" rev-parse --verify --end-of-options "$ref^{commit}")
if [ "$(git -C "$root" rev-parse --is-shallow-repository)" != false ]; then
  echo 'Fetch full history first with git fetch --unshallow.' >&2; exit 1
fi
if [ "$ref" = HEAD ] && [ -n "$(git -C "$root" status --porcelain)" ]; then
  echo 'Commit your work first or explicitly name a committed --ref.' >&2; exit 1
fi
umask 077
mkdir -p "$(dirname "$output")"
mkdir "$output" || { echo 'Choose an unused output directory.' >&2; exit 1; }
output=$(realpath "$output")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone --quiet --no-local --no-checkout "$root" "$tmp/tavi"
cd "$tmp/tavi"
git checkout -q -B main "$base"
if [ -n "$patches" ]; then
  if [ -d "$patches" ]; then
    set -- "$patches"/0*.patch
    [ -f "$1" ] || { echo 'No 0*.patch files found. You can also pass a git format-patch mailbox.' >&2; exit 1; }
  else
    set -- "$patches"
  fi
  git -c user.name='Tavi release builder' -c user.email=builder@localhost am --3way -- "$@"
fi
git rev-parse HEAD > "$output/COMMIT"
if [ "$bundle_only" = yes ]; then
  git bundle create "$output/tavi.bundle" HEAD main
  git bundle verify "$output/tavi.bundle"
else
  ./release.sh
  (cd out/site && sha256sum -c SHA256SUMS)
  cp out/site/tavi.bundle "$output/"
  # Keep untracked credentials, the builder's .git and private data outside the package.
  tar czf "$output/tavi-server.tar.gz" Dockerfile .dockerignore server.mjs package.json src cookbook out/site
fi
cd "$output"
sha256sum COMMIT tavi* > SHA256SUMS
printf 'Ready in %s at %s\n' "$output" "$(cat COMMIT)"
