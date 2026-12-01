#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
set -a
source .env
set +a
case "${1:-}" in
  api) exec npm run dev -w @rancak/api ;;
  web) exec npm run dev -w @rancak/web ;;
  worker|seed|migrate|admin) exec npm run "$1" -w @rancak/api ;;
  *) printf 'Gunakan api, web, worker, seed, migrate, atau admin.\n' >&2; exit 2 ;;
esac
