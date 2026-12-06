#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
umask 077
revision="${1:?Indica el commit aprobado de GitHub}"
case "$revision" in *[!0-9a-f]*|'') exit 2 ;; esac
[ "${#revision}" -eq 40 ]
previous="$(git rev-parse HEAD)"
git fetch origin
git merge --ff-only "$revision"
docker compose config -q
docker compose build forge
docker compose stop forge
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
if ! docker compose run --rm --no-deps forge sh -c 'mkdir -p /app/data/backups && python -m backend.instance_backup backup "/app/data/backups/$1.zip"' _ "$stamp"; then
  docker compose start forge
  exit 1
fi
printf 'Copia previa: backups/%s.zip. Versión anterior: %s\n' "$stamp" "$previous"
docker compose up -d --wait --wait-timeout 90
