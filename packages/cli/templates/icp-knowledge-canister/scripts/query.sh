#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -gt 1 ]; then
  echo "Usage: $0 [query]" >&2
  exit 1
fi

ORIG_PWD="$(pwd)"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KNOLO_BIN="${KNOLO_BIN:-knolo}"
CANISTER_NAME="${CANISTER_NAME:-knolo_knowledge}"
if [ "$#" -eq 1 ]; then
  QUERY_TEXT="$1"
else
  QUERY_TEXT="alpha beta"
fi
TOP_K="${TOP_K:-5}"

if [[ ! "$QUERY_TEXT" =~ [^[:space:]] ]]; then
  echo "Query text must not be empty or whitespace-only." >&2
  exit 1
fi

if [[ "$QUERY_TEXT" == -* ]]; then
  echo "Query text must not start with '-'." >&2
  exit 1
fi

if [[ -z "$CANISTER_NAME" || "$CANISTER_NAME" =~ [[:space:][:cntrl:]] || "$CANISTER_NAME" == -* ]]; then
  echo "CANISTER_NAME must be a non-empty identifier without whitespace or a leading '-'." >&2
  exit 1
fi

if [[ ! "$TOP_K" =~ ^[1-9][0-9]*$ ]]; then
  echo "TOP_K must be a positive integer." >&2
  exit 1
fi

if [ "${#TOP_K}" -gt 10 ] || [ "$TOP_K" -gt 4294967295 ]; then
  echo "TOP_K must be a positive 32-bit unsigned integer (1..4294967295)." >&2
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
"$KNOLO_BIN" icp query "$QUERY_TEXT" --canister "$CANISTER_NAME" --k "$TOP_K"
