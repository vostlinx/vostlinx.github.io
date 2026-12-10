#!/usr/bin/env bash
set -euo pipefail
site_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
for dependency in python3 node lsof; do
  if ! command -v "$dependency" >/dev/null 2>&1; then
    printf '本地预览需要 Python 3、Node.js 和 lsof。\n' >&2
    exit 1
  fi
done
# Replace the shell so Ctrl+C reaches the process that owns every child.
exec python3 "$site_dir/scripts/preview-site.py"
