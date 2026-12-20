#!/bin/sh
# Installs the __SESSION__ app for the current user: binary, launcher and icon.
# Run with --remove to take them out again. Nothing here needs root.
set -eu
cd "$(dirname "$0")"
id=__ID__
bin="${XDG_BIN_HOME:-$HOME/.local/bin}"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
if [ "${1:-}" = --remove ]; then
  rm -f "$bin/$id" "$data/applications/$id.desktop" "$data/icons/hicolor/scalable/apps/$id.svg"
  echo "Removed $id"
  exit 0
fi
[ -x "$id" ] || sh build.sh
mkdir -p "$bin" "$data/applications" "$data/icons/hicolor/scalable/apps"
install -m 755 "$id" "$bin/$id"
# The menu starts the app by full path, so it works when ~/.local/bin is not on PATH.
sed "s|^Exec=.*|Exec=$bin/$id|" "$id.desktop" > "$data/applications/$id.desktop"
install -m 644 icon.svg "$data/icons/hicolor/scalable/apps/$id.svg"
if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database "$data/applications" || true; fi
case ":${XDG_CURRENT_DESKTOP:-}:" in
  *__SESSION__*) ;;
  *) echo "Note: this launcher shows in __SESSION__ sessions only. This session is ${XDG_CURRENT_DESKTOP:-unknown}." ;;
esac
echo "Installed $id. Look for __NAME__ in the __SESSION__ application menu."
