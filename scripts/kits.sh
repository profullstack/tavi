#!/bin/sh
set -eu
dest=$1
mkdir -p "$dest/starters"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for kit in $(./tavi new --list); do
  ./tavi new "$kit" "$tmp/tavi-$kit" >/dev/null
  if [ "$kit" = mcp ]; then
    (cd "$tmp/tavi-mcp" && node -e '
      const fs=require("fs"), config=require("./mcp.json")
      config.mcpServers["tavi-mcp"].args=["mcp","main.tavi"]
      fs.writeFileSync("mcp.json",JSON.stringify(config,null,2)+"\n")
      fs.appendFileSync("README.md","\nFor this ZIP, replace main.tavi in mcp.json with its absolute path before connecting a client.\n")
    ')
  fi
  (cd "$tmp" && zip -qr "$kit.zip" "tavi-$kit")
  mv "$tmp/$kit.zip" "$dest/starters/"
done
(cd "$dest/starters" && sha256sum ./*.zip > SHA256SUMS)
mkdir -p "$dest/charts"
cp -r "$tmp/tavi-charts/apps/pwa/." "$dest/charts/"
mkdir -p "$dest/forms"
cp -r "$tmp/tavi-form/apps/pwa/." "$dest/forms/"
mkdir -p "$dest/starter"
cp -r "$tmp/tavi-app/apps/pwa/." "$dest/starter/"
