#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
container="forge-postgres-test-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$container" -e POSTGRES_PASSWORD=forge-test-only postgres:16-alpine >/dev/null
for attempt in $(seq 1 50); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep .2
done
docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null
docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < supabase/tests/local-platform.sql
for migration in supabase/migrations/*.sql; do
  echo "Aplica $migration"
  docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < "$migration"
done
docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < supabase/tests/permissions.sql
docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < supabase/tests/olympus.sql
docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < supabase/tests/beyond.sql
docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < supabase/tests/ascension.sql
docker exec -i "$container" psql -U postgres -q -v ON_ERROR_STOP=1 < supabase/tests/steps.sql
echo 'PostgreSQL: migraciones y comprobaciones de aislamiento aprobadas'
