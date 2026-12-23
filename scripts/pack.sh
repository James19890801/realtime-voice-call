#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SERVER="$ROOT/server"
OUT="${1:-/tmp/voice-call-release}"
mkdir -p "$OUT"
cd "$SERVER"
INCLUDE=(src prompts test tools package.json package-lock.json node_modules)
SHA=$(find "${INCLUDE[@]}" -type f ! -name '._*' ! -name '.DS_Store' -print0 | LC_ALL=C sort -z | xargs -0 shasum -a 256 | shasum -a 256 | awk '{print $1}')
TAR="$OUT/voice-call-$SHA.tar.gz"
COPYFILE_DISABLE=1 tar --no-xattrs --exclude='._*' --exclude='.DS_Store' -czf "$TAR" "${INCLUDE[@]}"
HASH=$(shasum -a 256 "$TAR" | awk '{print $1}')
echo "$SHA" > "$OUT/voice-call-$SHA.release"
echo "$HASH" > "$OUT/voice-call-$SHA.tar.sha256"
echo "RELEASE_ID=$SHA"
echo "TAR=$TAR"
echo "TAR_SHA256=$HASH"
