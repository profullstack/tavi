#!/bin/sh
# Release this checkout on c0mpute. The static site goes to c0mpute hosting.
# With --api the cookbook download service is redeployed on c0mpute apps too.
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
api_domain=${TAVI_API_DOMAIN:-tavi-api.pit.world}
root=$(git rev-parse --show-toplevel)
cd "$root"
work=$root/out/c0mpute-deploy
rm -rf "$work"
mkdir -p "$work/server"
sh scripts/agent-release.sh --output "$work/release"
tar xzf "$work/release/tavi-server.tar.gz" -C "$work/server"
cp -r "$work/server/out/site" "$work/site"
# A static host cannot store emails. Downloads post to the app instead.
grep -q "'./api/cookbook'" "$work/site/book.js"
sed -i "s|'./api/cookbook'|'https://$api_domain/api/cookbook'|" "$work/site/book.js"
sed -i "s|action=\"./api/cookbook\"|action=\"https://$api_domain/api/cookbook\"|" "$work/site/index.html"
if [ "$api" = yes ]; then
  c0mpute apps deploy "$work/server" --name tavi --port 8080 --state /data --health /healthz \
    --memory-mb 256 --cpus 0.5 --replicas 3 --domain "$api_domain" \
    --env "TAVI_STATIC_ORIGIN=https://$site_domain" \
    --env "TAVI_ORIGIN=https://$api_domain" --env TAVI_MCP_PUBLIC=1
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
echo "Released $(cat "$work/release/COMMIT") to https://$site_domain"
