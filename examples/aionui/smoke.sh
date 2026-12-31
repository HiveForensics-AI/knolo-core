#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
ui=e108b6b56b1a6eb99a00904878d0582f657b2908
curl -fsSL "https://raw.githubusercontent.com/iOfficeAI/AionUi/$ui/packages/desktop/src/renderer/pages/settings/ToolsSettings/mcpJsonImport.ts" -o "$work/parser.ts"
curl -fsSL 'https://github.com/iOfficeAI/AionCore/releases/download/v0.2.2/aioncore-v0.2.2-x86_64-unknown-linux-gnu.tar.gz' -o "$work/core.tar.gz"
echo "1c3f241c7deff8e9d6da189c1017e6b12df7b538a1f557276c79b3c33d257335  $work/core.tar.gz" | sha256sum -c -
tar -xzf "$work/core.tar.gz" -C "$work"
node smoke.mjs "$work/parser.ts" "$work/aioncore"
