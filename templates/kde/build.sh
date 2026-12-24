#!/bin/sh
# Builds the KDE app. Needs C and C++17 compilers, pkg-config and Qt 6 Widgets.
set -eu
cd "$(dirname "$0")"
if ! pkg-config --exists Qt6Widgets 2>/dev/null; then
  echo 'Install a C++ compiler, pkg-config and the Qt 6 base development files, then retry.' >&2
  echo '  Debian, Ubuntu: sudo apt install g++ pkg-config qt6-base-dev' >&2
  echo '  Fedora: sudo dnf install gcc-c++ pkgconf-pkg-config qt6-qtbase-devel' >&2
  echo '  Arch: sudo pacman -S gcc pkgconf qt6-base' >&2
  exit 1
fi
libs=Qt6Widgets
web=
# Only an HTML screen needs a browser view, so other apps do not link Qt WebEngine.
if ! grep -qF 'tavi_html(void) { return ""; }' kernel.c; then
  if ! pkg-config --exists Qt6WebEngineWidgets; then
    echo 'This app is an HTML screen. Install Qt WebEngine too: qt6-webengine-dev (Debian, Ubuntu), qt6-qtwebengine-devel (Fedora) or qt6-webengine (Arch).' >&2
    exit 1
  fi
  libs='Qt6Widgets Qt6WebEngineWidgets'
  web=-DTAVI_WEBENGINE
fi
mkdir -p build
cc -std=c11 -O3 -ffp-contract=off -c kernel.c -o build/kernel.o
c++ -std=c++17 -O2 -fPIC -DTAVI_APP_ID='"__ID__"' $web $(pkg-config --cflags $libs) app.cpp build/kernel.o -o __ID__ $(pkg-config --libs $libs) -lm
