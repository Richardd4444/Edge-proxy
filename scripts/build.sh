#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/admin
export CGO_ENABLED=0 GOOS=linux GOARCH=arm64
for name in proxy mockupstream; do
  go build -trimpath -ldflags='-s -w' -o "build/$name" "./services/$name"
done
go build -trimpath -ldflags='-s -w' -o build/admin/bootstrap ./services/admin
python3 - <<'PY'
from zipfile import ZipFile, ZIP_DEFLATED
with ZipFile('build/admin.zip','w',ZIP_DEFLATED) as z:
    z.write('build/admin/bootstrap','bootstrap')
PY
