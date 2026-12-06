#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
temp="$(mktemp -d)"
python="${FORGE_PYTHON:-.venv/bin/python}"
export FORGE_DATA="$temp"
export FORGE_SETUP_CODE=e2e-setup
export FORGE_TEST_URL=http://127.0.0.1:3100
export VITE_FORGE_BACKEND=legacy
(cd frontend && npm run build)
"$python" -m uvicorn backend.main:app --host 127.0.0.1 --port 3100 >"$temp/server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true; rm -rf "$temp"' EXIT
for attempt in $(seq 1 50); do
  if curl -fsS "$FORGE_TEST_URL/api/health" >/dev/null 2>&1; then break; fi
  sleep .2
done
curl -fsS "$FORGE_TEST_URL/api/health" >/dev/null
cd frontend
npm test
