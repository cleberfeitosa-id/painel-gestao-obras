#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
pasta=$(mktemp -d)
trap 'if [[ -n ${container:-} ]]; then docker stop "$container" >/dev/null; fi; rm -f "$pasta/registro.sql"; rmdir "$pasta"' EXIT
git show 21733b2:tests/bim/sql/0053_registro.sql > "$pasta/registro.sql"
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
container=$(docker run --rm -d -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:17)
export BIM_TEST_PASSWORD="$POSTGRES_PASSWORD"
porta=$(docker port "$container" 5432/tcp)
export BIM_TEST_PORT="${porta##*:}"
for i in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
python3 -B services/ifc-worker/test_derivado.py "$pasta/registro.sql"
