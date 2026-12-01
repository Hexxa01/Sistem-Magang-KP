#!/usr/bin/env bash
# Use an isolated database and a disposable Compose storage project.
set -euo pipefail
cd "$(dirname "$0")/.."
source_dir=$(realpath "${1:?provide the backup directory}")
tag=$(openssl rand -hex 4)
project=rancak-drill-$tag
restored_db=rancak_restored_$tag
export S3_HOST_PORT=${DRILL_STORAGE_PORT:-9001}
source_compose=(docker compose --env-file .env -f infra/compose.yaml)
drill_compose=("${source_compose[@]}" -p "$project")
sql() { "${source_compose[@]}" exec -T db "$@"; }
cleanup() {
  "${drill_compose[@]}" down -v >/dev/null
  sql dropdb -U rancak --if-exists "$restored_db"
}
(cd "$source_dir" && sha256sum -c SHA256SUMS)
sql createdb -U rancak -T template0 "$restored_db"
trap cleanup EXIT
sql pg_restore -U rancak -d "$restored_db" --exit-on-error --no-owner < "$source_dir/database.dump"
dumped=$(sql psql -X -U rancak -d "$restored_db" -Atc "SELECT count(*) FROM destinations WHERE published_version_id IS NOT NULL")
[[ "$dumped" -ge 6 ]]
RESTORED_OBJECT_KEY=$(sql psql -X -U rancak -d "$restored_db" -Atc "SELECT object_key FROM destination_media WHERE state='approved' AND object_key IS NOT NULL ORDER BY id LIMIT 1")
export RESTORED_OBJECT_KEY
[[ -n "$RESTORED_OBJECT_KEY" ]]
"${drill_compose[@]}" create storage
storage=$("${drill_compose[@]}" ps -aq storage)
image=$(docker inspect --format '{{.Image}}' "$storage")
docker run --rm -i --volumes-from "$storage":rw --entrypoint tar "$image" -xzf - -C /data < "$source_dir/objects.tar.gz"
"${drill_compose[@]}" up -d --wait storage
set -a
source .env
set +a
S3_ENDPOINT="http://127.0.0.1:$S3_HOST_PORT" node --input-type=module - <<'JS'
import {S3Client, GetObjectCommand} from '@aws-sdk/client-s3';
const s3=new S3Client({endpoint:process.env.S3_ENDPOINT,region:'us-east-1',forcePathStyle:true,
  credentials:{accessKeyId:process.env.S3_ACCESS_KEY,secretAccessKey:process.env.S3_SECRET_KEY}});
const command=new GetObjectCommand({Bucket:process.env.S3_BUCKET,Key:process.env.RESTORED_OBJECT_KEY});
for (let attempt=1; attempt<=15; attempt++){
  try {
    const object=await s3.send(command);
    if(!(await object.Body.transformToByteArray()).length)throw Error('Restored object is empty');
    break;
  } catch (error) {
    if(attempt===15)throw error;
    await new Promise(resolve=>setTimeout(resolve,1500));
  }
}
console.log('Berkas terproses yang dirujuk database hasil restore dapat dibaca.');
JS
printf 'Data dipulihkan ke database terisolasi. Destinasi dengan versi terbit: %s\n' "$dumped"
