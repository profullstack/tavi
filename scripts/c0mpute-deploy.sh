#!/bin/sh
# Release this checkout on c0mpute. The static site goes to c0mpute hosting.
# With --api the cookbook download service is redeployed on c0mpute apps too.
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
    --env "TAVI_STATIC_ORIGIN=https://$site_domain"
  # Each deploy leaves a 370 MB image here. Keep only the newest.
  docker images --format '{{.Repository}}:{{.Tag}}' c0mpute-app/tavi | sort | sed '$d' | xargs -r docker rmi >/dev/null
fi
c0mpute hosting publish --name tavi --domain "$site_domain" "$work/site"
echo "Released $(cat "$work/release/COMMIT") to https://$site_domain"
