#!/bin/sh
set -eu
# Build the site and release from the committed source tree on Linux x86-64.
test "$(uname -sm)" = "Linux x86_64"
git diff --quiet HEAD --
mkdir -p out
stage=$(mktemp -d "$PWD/out/stage.XXXXXX")
trap 'rm -rf "$stage"' EXIT
git archive --prefix=tavi/ HEAD | tar -x -C "$stage"
dest="$PWD/out/site"
mkdir -p "$dest"
git archive --format=tar.gz --prefix=tavi/ -o "$dest/tavi-cli.tar.gz" HEAD \
  package.json README.md LICENSE tavi src templates modules examples scripts bench test.mjs
digest=$(sha256sum "$dest/tavi-cli.tar.gz" | cut -d' ' -f1)
origin=${TAVI_RELEASE_ORIGIN:-https://tavi.pit.world}
printf '%s\n' "$origin" | grep -Eq '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$' || exit 1
sed -e "s/__TAVI_SHA256__/$digest/" -e "s|https://tavi.pit.world|$origin|g" scripts/install.sh > "$dest/install.sh"
git bundle create "$dest/tavi.bundle" HEAD main
git bundle verify "$dest/tavi.bundle"
# A read-only mirror for git clone over plain HTTP. Its main is the released commit.
rm -rf "$dest/tavi.git"
git init -q --bare "$dest/tavi.git"
git push -q "$dest/tavi.git" HEAD:refs/heads/main
git -C "$dest/tavi.git" symbolic-ref HEAD refs/heads/main
git -C "$dest/tavi.git" repack -q -a -d
git -C "$dest/tavi.git" pack-refs --all
git -C "$dest/tavi.git" update-server-info
rm -rf "$dest/tavi.git/hooks" "$dest/tavi.git/description" "$dest/tavi.git/info/exclude" "$dest/tavi.git/config"
(
 cd "$stage/tavi"
 node test.mjs
 node scripts/docs.mjs "$dest"
 cp AGENTS.md scripts/claude.sh scripts/handoff.sh scripts/agent-release.sh "$dest/"
 mkdir -p "$dest/examples"
 cp modules/stl/example.tavi "$dest/examples/stl.tavi"
 cp modules/ui/example.tavi "$dest/examples/ui.tavi"
 cp modules/charts/example.tavi "$dest/examples/charts.tavi"
 cp examples/chart-input.tavi "$dest/examples/"
 cp examples/form.tavi "$dest/examples/"
 cp examples/machine.tavi "$dest/examples/"
 sh scripts/kits.sh "$dest"
 ./tavi export examples/text-stats.tavi --out generated --static
 generated/desktop/build.sh
 mkdir bin
 mv generated/app bin/text-stats
 mv generated/desktop/tavi-desktop bin/text-stats-desktop
 strip bin/*
 printf 'one two\n' | bin/text-stats | grep 'Words: 2'
 cp -r generated/web "$dest/app-copy"
 if [ -d "$dest/app" ]; then mv "$dest/app" "$stage/old-app"; fi
 mv "$dest/app-copy" "$dest/app"
 cp -r site/* src/stl.mjs src/wasm.mjs src/compiler.mjs src/modules.mjs src/footer.mjs src/promo.mjs bench/results.json bench/cli-results.json bench/http-results.json "$dest/"
 # The showcase is a Tavi program that writes its page.
 ./tavi run site/showcase/main.tavi > "$dest/showcase/index.html"
 grep -q '<h1>Built with Tavi</h1>' "$dest/showcase/index.html"
 mkdir -p "$dest/modules"
 for package in modules/*; do cp "$package/index.tavi" "$dest/modules/$(basename "$package").tavi"; done
 # Site pages name the release as {{version}}. Stamp it from package.json so no page falls behind.
 node -e 'const fs=require("node:fs"),v=require("./package.json").version;for(const f of process.argv.slice(1))fs.writeFileSync(f,fs.readFileSync(f,"utf8").replaceAll("{{version}}",v))' \
   "$dest/index.html" "$dest/playground/index.html" "$dest/lib/index.html"
 if grep -q '{{version}}' "$dest/index.html" "$dest/playground/index.html" "$dest/lib/index.html"; then exit 1; fi
 grep -q "<b>Tavi · $(node -p 'require("./package.json").version')</b>" "$dest/index.html"
 node --input-type=module -e 'import {modules} from "./src/modules.mjs"; console.log(JSON.stringify(modules,null,2))' > "$dest/modules.json"
)
(cd "$stage" && python3 - <<'PYZIP'
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
with ZipFile('tavi.zip','w',compression=ZIP_DEFLATED,compresslevel=6) as out:
 for p in sorted(Path('tavi').rglob('*')):
  if p.is_file() and p.parts[1]!='out':out.write(p)
PYZIP
)
mv "$stage/tavi.zip" "$dest/"
(cd "$dest" && sha256sum tavi.bundle tavi.zip tavi-cli.tar.gz install.sh > SHA256SUMS)
node scripts/library.mjs
node scripts/stamp.mjs "$dest"
grep -q 'src="/playground.js?v=' "$dest/playground/index.html"
