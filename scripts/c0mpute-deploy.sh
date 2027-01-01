#!/bin/sh
# Release this checkout on c0mpute. The static site goes to c0mpute hosting.
# With --api the service behind /api and /mcp (cookbook downloads, MCP) is redeployed on c0mpute apps too.
# Set TAVI_PUBLISH_HOST to publish through a host that keeps the publisher running.
# An app answer is limited to 5 MiB, so the bundle and Git mirror stay static.
set -eu
api=no
for arg in "$@"; do
  case "$arg" in
    --api) api=yes ;;
    *) echo 'Usage: sh scripts/c0mpute-deploy.sh [--api]' >&2; exit 2 ;;
  esac
done
site_domain=${TAVI_DOMAIN:-tavi.pit.world}
root=$(git rev-parse --show-toplevel)
cd "$root"
work=$root/out/c0mpute-deploy
rm -rf "$work"
mkdir -p "$work/server"
sh scripts/agent-release.sh --output "$work/release"
tar xzf "$work/release/tavi-server.tar.gz" -C "$work/server"
cp -r "$work/server/out/site" "$work/site"
# Visits to our own site are counted by CrawlProof (project tavi.pit.world). The tag is added
# here, to the copy we publish, so the pages in the repository and a site somebody builds for
# their own domain carry no tracker. The app demos (/app/, /charts/, /forms/, /starter/) are
# left out: they say they run on the device. TAVI_CRAWLPROOF_SITE= (empty) publishes without it.
crawlproof=${TAVI_CRAWLPROOF_SITE-bf8057dd-3b0d-4ee9-ad1d-40588e0b1993}
if [ -n "$crawlproof" ]; then
  printf '%s\n' "$crawlproof" | grep -Eq '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' || { echo 'TAVI_CRAWLPROOF_SITE is not a project id' >&2; exit 2; }
  tag="<script data-site=\"$crawlproof\" src=\"https://crawlproof.com/stats.js\" async></script>"
  for page in index.html docs/index.html lib/index.html playground/index.html showcase/index.html; do
    sed -i "s|</body>|$tag</body>|" "$work/site/$page"
    test "$(grep -c "data-site=\"$crawlproof\"" "$work/site/$page")" = 1 || { echo "No CrawlProof tag in $page" >&2; exit 1; }
  done
  # Somebody who reached the end of the guide may see one offer there (CrawlProof decides; an empty
  # div otherwise). Like the tag, it is only in the copy we publish.
  sed -i 's|</main>|<div data-cp-slot="guide-end"></div></main>|' "$work/site/docs/index.html"
  test "$(grep -c 'data-cp-slot="guide-end"' "$work/site/docs/index.html")" = 1 || { echo 'No guide-end slot in docs' >&2; exit 1; }
fi
# The site and the service share one host. The edge sends /api/ and /mcp to the app
# (cli-tools dev2/edge/edge.json app_paths), so book.js posts to ./api/cookbook as written.
if [ "$api" = yes ]; then
  # Keep the service on the two Vienna nodes. Without --host any apps node may take it, and a node on a
  # slow link then becomes primary and serves the old build for as long as it takes to fetch the image.
  # TAVI_APP_HOSTS overrides the list with space-separated peer ids.
  hosts=""
  for peer in ${TAVI_APP_HOSTS:-12D3KooWK9tFibPXoRih5r66qatAQL59vj5SWD53PJTLAmaKBdpB 12D3KooWS4GCJ6c46n3yN6vKTAmQ2Faqx1Yufvkhob6bJxgFtvuX}; do
    hosts="$hosts --host $peer"
  done
  c0mpute apps deploy "$work/server" --name tavi --port 8080 --state /data --health /healthz \
    --memory-mb 256 --cpus 0.5 --replicas 2 $hosts \
    --env "TAVI_ORIGIN=https://$site_domain" --env TAVI_MCP_PUBLIC=1
  # Each deploy leaves a 370 MB image here. Keep only the newest.
  docker images --format '{{.Repository}}:{{.Tag}}' c0mpute-app/tavi | sort | sed '$d' | xargs -r docker rmi >/dev/null
fi
if [ -n "${TAVI_PUBLISH_HOST:-}" ]; then
  # The copies other nodes take come from the publisher, so it has to stay up
  # and be reachable until they hold the release. TAVI_PUBLISH_HOST is an SSH
  # host that runs the publish command as the user service tavi-publish.
  rsync -a --delete --exclude .c0mpute "$work/site/" "$TAVI_PUBLISH_HOST:${TAVI_PUBLISH_DIR:-scratch/tavi-site}/"
  ssh "$TAVI_PUBLISH_HOST" 'systemctl --user restart tavi-publish.service && sleep 15 && systemctl --user is-active tavi-publish.service'
else
  c0mpute hosting publish --name tavi --domain "$site_domain" "$work/site"
fi
# The edge in front of the site (cli-tools dev2/edge, static_cache) keeps each file for a minute.
# So that install.sh, SHA256SUMS and the Git mirror never come from two releases, wait until the
# gateway behind it serves this release, then have it fetch every file again. Only where that
# cache is on this machine. TAVI_EDGE_CACHE= (empty) skips it.
edge=${TAVI_EDGE_CACHE-http://127.0.0.1:7790}
refresh() { curl -sS -m 120 -o "${2:-/dev/null}" -H "Host: $site_domain" -H 'X-Edge-Refresh: 1' "$edge/$1"; }
if [ -n "$edge" ] && curl -fsS -m 5 -o /dev/null -H "Host: $site_domain" "$edge/SHA256SUMS" 2>/dev/null; then
  tries=0
  until refresh SHA256SUMS "$work/edge-sums" && cmp -s "$work/edge-sums" "$work/site/SHA256SUMS"; do
    tries=$((tries + 1))
    if [ "$tries" -ge 60 ]; then echo 'The edge still serves the previous release: its files turn over within a minute of the gateway' >&2; break; fi
    sleep 5
  done
  if [ "$tries" -lt 60 ]; then
    # What an install reads, first.
    for file in install.sh tavi-cli.tar.gz tavi.git/info/refs tavi.git/packed-refs; do refresh "$file" || true; done
    # Pages last: a page that names a new script must find it here.
    (cd "$work/site" && find . -type f ! -path './.c0mpute/*' ! -name '*.html' | sed 's|^\./||' | sort
     cd "$work/site" && find . -type f ! -path './.c0mpute/*' -name '*.html' | sed 's|^\./||' | sort) | while read -r file; do
      refresh "$file" || echo "Edge refresh failed: $file" >&2
      case "$file" in
        index.html) refresh '' || true ;;
        */index.html) refresh "${file%/index.html}" || true; refresh "${file%index.html}" || true ;;
      esac
    done
    echo "Edge cache refreshed"
  fi
fi
# The public mirror people browse and open issues on. Fast-forward only: a refused push means
# somebody committed there, and that needs a look, not a force. TAVI_GITHUB= (empty) skips it.
github=${TAVI_GITHUB-https://github.com/profullstack/tavi.git}
if [ -n "$github" ] && [ "$site_domain" = tavi.pit.world ]; then
  git push -q "$github" "$(cat "$work/release/COMMIT"):refs/heads/main" || echo "GitHub mirror not updated: $github" >&2
fi
echo "Released $(cat "$work/release/COMMIT") to https://$site_domain"
