#!/usr/bin/env bash
# Fail if the CLI-bundled ICP canister sources drift from packages/.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PKG_CANISTER="$ROOT/packages/icp-canister/src/lib.rs"
TPL_CANISTER="$ROOT/packages/cli/templates/icp-knowledge-canister/canisters/knolo-icp-canister/src/lib.rs"
PKG_V4_FIXTURE="$ROOT/packages/icp-canister/tests/fixtures/v4.knolo"
TPL_V4_FIXTURE="$ROOT/packages/cli/templates/icp-knowledge-canister/canisters/knolo-icp-canister/tests/fixtures/v4.knolo"
PKG_DID="$ROOT/packages/icp-canister/knolo_icp.did"
TPL_DID="$ROOT/packages/cli/templates/icp-knowledge-canister/canisters/knolo-icp-canister/knolo_icp.did"
PKG_CORE="$ROOT/packages/core-rust/src/lib.rs"
TPL_CORE="$ROOT/packages/cli/templates/icp-knowledge-canister/canisters/knolo-core-rust/src/lib.rs"
PKG_CLAIMS="$ROOT/packages/core-rust/src/claim_graph.rs"
TPL_CLAIMS="$ROOT/packages/cli/templates/icp-knowledge-canister/canisters/knolo-core-rust/src/claim_graph.rs"
PKG_PACK_JSON="$ROOT/packages/core-rust/src/pack_json.rs"
TPL_PACK_JSON="$ROOT/packages/cli/templates/icp-knowledge-canister/canisters/knolo-core-rust/src/pack_json.rs"
PKG_PACK_V4="$ROOT/packages/core-rust/src/pack_v4.rs"
TPL_PACK_V4="$ROOT/packages/cli/templates/icp-knowledge-canister/canisters/knolo-core-rust/src/pack_v4.rs"

fail=0

check_pair() {
  local left="$1"
  local right="$2"
  if ! diff -u "$left" "$right" >/dev/null; then
    echo "Drift detected:" >&2
    echo "  $left" >&2
    echo "  $right" >&2
    diff -u "$left" "$right" | head -n 80 >&2 || true
    fail=1
  fi
}

check_pair "$PKG_CANISTER" "$TPL_CANISTER"
check_pair "$PKG_V4_FIXTURE" "$TPL_V4_FIXTURE"
check_pair "$PKG_DID" "$TPL_DID"
check_pair "$PKG_CORE" "$TPL_CORE"
check_pair "$PKG_CLAIMS" "$TPL_CLAIMS"
check_pair "$PKG_PACK_JSON" "$TPL_PACK_JSON"
check_pair "$PKG_PACK_V4" "$TPL_PACK_V4"

if [ "$fail" -ne 0 ]; then
  echo "ICP template is out of sync with packages/. Copy package sources into the CLI template." >&2
  exit 1
fi

echo "ICP template sources match packages/icp-canister and packages/core-rust."
