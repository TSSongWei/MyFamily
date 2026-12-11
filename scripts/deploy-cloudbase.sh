#!/usr/bin/env bash
# 构建纯静态 dist/ 并部署到腾讯云 CloudBase 静态托管。
# 首次使用前需执行一次：npx -p @cloudbase/cli tcb login
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_ID="${1:-anonymous-grouse-d7exbat4c6a3c08}"

rm -rf dist
mkdir -p dist/supabase/client
cp index.html dist/
cp reminders.html dist/
cp -r assets dist/
cp supabase/client/vault-core.js dist/supabase/client/

npx -y -p @cloudbase/cli@latest tcb hosting deploy ./dist -e "$ENV_ID" --verify
echo "Deployed to CloudBase environment: $ENV_ID"
