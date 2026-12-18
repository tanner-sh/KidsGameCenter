#!/usr/bin/env bash
# One-time bridge. Run after building the new forest image while the pre-updater
# container is still serving the old release. Copy only its public Vite files.
set -euo pipefail
docker compose exec -T forest sh -ec '
  cd /app/dist
  test ! -f release.json
  test -d assets
  tar cf - assets workbox-*.js
' | docker compose run --rm -T --no-deps --entrypoint sh forest -ec '
  cd /app/releases
  tmp=$(mktemp -d .legacy-XXXXXX)
  trap "rm -rf $tmp" EXIT
  tar xf - -C "$tmp"
  test -d "$tmp/assets"
  if test -d legacy; then
    diff -qr "$tmp" legacy
  else
    mv "$tmp" legacy
  fi
  echo "Verified legacy asset archive"
'
