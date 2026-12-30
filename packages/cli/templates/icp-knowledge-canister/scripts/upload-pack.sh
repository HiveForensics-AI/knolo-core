#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -gt 0 ]; then
  echo "Usage: $0" >&2
  exit 1
fi

ORIG_PWD="$(pwd)"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KNOLO_BIN="${KNOLO_BIN:-knolo}"
CANISTER_NAME="${CANISTER_NAME:-knolo_knowledge}"
PACK_LABEL="${PACK_LABEL:-sample-knowledge-pack}"
PACK_PATH="${PACK_PATH:-$ROOT/dist/knowledge.knolo}"

if [[ -z "$CANISTER_NAME" || "$CANISTER_NAME" =~ [[:space:][:cntrl:]] || "$CANISTER_NAME" == -* ]]; then
  echo "CANISTER_NAME must be a non-empty identifier without whitespace or a leading '-'." >&2
  exit 1
fi

if [[ ! "$PACK_LABEL" =~ [^[:space:]] || "$PACK_LABEL" =~ [[:cntrl:]] || "$PACK_LABEL" == -* ]]; then
  echo "PACK_LABEL must be non-empty, control-free, and must not start with '-'." >&2
  exit 1
fi

if [[ -z "$PACK_PATH" || "$PACK_PATH" =~ [[:cntrl:]] || "$PACK_PATH" == -* ]]; then
  echo "PACK_PATH must be a non-empty path not starting with '-'." >&2
  exit 1
fi

if [[ "$PACK_PATH" != /* && ! "$PACK_PATH" =~ ^[A-Za-z]:/ ]]; then
  PACK_PATH="$ORIG_PWD/$PACK_PATH"
fi

if [ -L "$PACK_PATH" ]; then
  echo "Pack file at $PACK_PATH must not be a symlink." >&2
  exit 1
fi

if [ ! -f "$PACK_PATH" ]; then
  echo "Pack file not found at $PACK_PATH. Run node scripts/build-sample-pack.mjs first." >&2
  exit 1
fi

if [ ! -r "$PACK_PATH" ]; then
  echo "Pack file at $PACK_PATH is not readable." >&2
  exit 1
fi

if [ ! -s "$PACK_PATH" ]; then
  echo "Pack file at $PACK_PATH is empty." >&2
  exit 1
fi

if [[ -z "$KNOLO_BIN" || "$KNOLO_BIN" =~ [[:cntrl:]] || "$KNOLO_BIN" == -* ]]; then
  echo "KNOLO_BIN must be a valid command or path." >&2
  exit 1
fi

if [[ "$KNOLO_BIN" == */* && "$KNOLO_BIN" != /* && ! "$KNOLO_BIN" =~ ^[A-Za-z]:/ ]]; then
  KNOLO_BIN="$ORIG_PWD/$KNOLO_BIN"
fi

if [[ "$KNOLO_BIN" == */* ]]; then
  if [ ! -f "$KNOLO_BIN" ] || [ ! -x "$KNOLO_BIN" ]; then
    echo "KNOLO_BIN is not an executable file: $KNOLO_BIN" >&2
    exit 1
  fi
elif ! command -v "$KNOLO_BIN" >/dev/null 2>&1; then
  echo "KNOLO_BIN command not found on PATH: $KNOLO_BIN" >&2
  exit 1
fi

cd "$ROOT"
"$KNOLO_BIN" icp upload "$PACK_PATH" --canister "$CANISTER_NAME" --label "$PACK_LABEL"
