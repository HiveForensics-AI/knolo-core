#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KNOLO_BIN="${KNOLO_BIN:-knolo}"
CANISTER_NAME="${CANISTER_NAME:-knolo_knowledge}"
QUERY_TEXT="${1:-alpha beta}"
TOP_K="${TOP_K:-5}"

if ! [[ "$TOP_K" =~ ^[1-9][0-9]*$ ]]; then
  echo "TOP_K must be a positive integer. Received: $TOP_K" >&2
  exit 1
fi
if [ -z "$CANISTER_NAME" ] || [ -z "$QUERY_TEXT" ]; then
  echo "QUERY_TEXT and CANISTER_NAME must be non-empty." >&2
  exit 1
fi

cd "$ROOT"
"$KNOLO_BIN" icp query "$QUERY_TEXT" --canister "$CANISTER_NAME" --k "$TOP_K"
