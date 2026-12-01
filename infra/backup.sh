#!/usr/bin/env bash
# Run against an idle local environment with API writes and worker paused.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
target=${1:?provide a new backup directory}
mkdir -- "$target"
target=$(realpath "$target")
compose=(docker compose --env-file .env -f infra/compose.yaml)
storage=$("${compose[@]}" ps -q storage)
[[ -n "$storage" ]]
"${compose[@]}" exec -T db pg_dump -U rancak -Fc rancak > "$target/database.dump"
"${compose[@]}" stop storage
trap '"${compose[@]}" start storage >/dev/null' EXIT
image=$(docker inspect --format '{{.Image}}' "$storage")
docker run --rm --volumes-from "$storage":ro --entrypoint tar "$image" -czf - -C /data . > "$target/objects.tar.gz"
(cd "$target" && sha256sum database.dump objects.tar.gz > SHA256SUMS)
printf 'Backup lokal tersedia pada %s\n' "$target"
