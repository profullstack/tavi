#!/bin/sh
# Builds the GNOME app. Needs a C11 compiler, pkg-config and libadwaita 1.4 or newer.
set -eu
cd "$(dirname "$0")"
if ! pkg-config --atleast-version=1.4 libadwaita-1 2>/dev/null; then
  echo 'Install a C compiler, pkg-config and the libadwaita 1.4+ development files, then retry.' >&2
  echo '  Debian, Ubuntu 24.04+: sudo apt install gcc pkg-config libadwaita-1-dev' >&2
  echo '  Fedora: sudo dnf install gcc pkgconf-pkg-config libadwaita-devel' >&2
  echo '  Arch: sudo pacman -S gcc pkgconf libadwaita' >&2
  exit 1
fi
cc -std=gnu11 -O3 -ffp-contract=off -DTAVI_APP_ID='"__ID__"' $(pkg-config --cflags libadwaita-1) app.c kernel.c -o __ID__ $(pkg-config --libs libadwaita-1) -lm -ldl
