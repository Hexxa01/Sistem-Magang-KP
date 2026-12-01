#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -e .env ]]; then exit 0; fi
umask 077
db_password=$(openssl rand -hex 24)
object_password=$(openssl rand -hex 24)
mfa_key=$(openssl rand -hex 32)
sed -e "s|:REPLACE_ME@|:${db_password}@|" \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${db_password}|" \
  -e "s|^S3_SECRET_KEY=.*|S3_SECRET_KEY=${object_password}|" \
  -e "s|^MFA_KEY=.*|MFA_KEY=${mfa_key}|" .env.example > .env
