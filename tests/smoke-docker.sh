#!/bin/sh
set -eu
image="${FORGE_IMAGE:-forge:verification}"
suffix="$$"
container="forge-smoke-$suffix"
volume="forge-smoke-data-$suffix"
cleanup(){
  docker rm -f "$container" >/dev/null 2>&1 || true
  docker volume rm "$volume" >/dev/null 2>&1 || true
}
trap cleanup EXIT
start(){
  docker run -d --name "$container" -v "$volume:/app/data" -e FORGE_SETUP_CODE=docker-test-only "$image" >/dev/null
  for attempt in $(seq 1 50); do
    if docker exec "$container" python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:3000/api/health')" >/dev/null 2>&1; then return; fi
    sleep .2
  done
  docker logs "$container"
  return 1
}
start
docker exec "$container" python -c "import urllib.request; request=urllib.request.Request('http://127.0.0.1:3000/api/setup',b'{\"username\":\"docker-test\",\"password\":\"docker-test-password-only\",\"code\":\"docker-test-only\"}',{'X-Forge-Request':'1','Content-Type':'application/json'}); assert urllib.request.urlopen(request).status==200"
docker rm -f "$container" >/dev/null
start
docker exec "$container" python -c "import urllib.request,json; base='http://127.0.0.1:3000'; assert json.load(urllib.request.urlopen(base+'/api/account'))['configured']; assert len(json.load(urllib.request.urlopen(base+'/api/catalog')))==186; assert b'FORGE' in urllib.request.urlopen(base).read(); print('Salud, frontend, catálogo y cuenta persistentes tras recrear el contenedor.')"
