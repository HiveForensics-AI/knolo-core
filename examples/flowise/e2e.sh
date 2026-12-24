#!/usr/bin/env bash
set -euo pipefail
modules=$(realpath "${FLOWISE_MODULES:?Set FLOWISE_MODULES to the Flowise 3.1.4 node_modules directory}")
node_bin=$(node -p 'process.execPath')
node -e 'for (const name of ["flowise","flowise-components","flowise-ui"]) {
  if (require(process.argv[1]+"/"+name+"/package.json").version !== "3.1.4") throw Error(name+" must be 3.1.4");
}' "$modules"
extra=()
# Only needed for a sqlite3 binding linked to a system SQLite library.
if [[ -n "${SQLITE_LIBRARY:-}" ]]; then
  extra=(-v "$SQLITE_LIBRARY:/usr/local/lib/libsqlite3.so.0:ro" -e LD_LIBRARY_PATH=/usr/local/lib)
fi
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
container=
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
npm install --prefix "$work/server" --ignore-scripts --no-audit --no-fund --save-exact @knolo/mcp@0.2.6
node examples/google_adk_python/prepare-fixture.mjs "$work/fixture"
cp examples/flowise/{chatflow.json,e2e.mjs} "$work/"
# Only this disposable container can reach its loopback test model.
container=$(docker run -d --network none --tmpfs /absolute:mode=1777 \
  -e DISABLE_FLOWISE_TELEMETRY=true -e HTTP_SECURITY_CHECK=false \
  -e CUSTOM_MCP_PROTOCOL=stdio -e CUSTOM_MCP_ALLOWED_COMMANDS=node \
  -e CUSTOM_MCP_ALLOWED_ABSOLUTE_SCRIPT_PATHS=/opt/knolo/node_modules/@knolo/mcp/bin/knolo-mcp.mjs \
  -v "$work/server:/opt/knolo:ro" -v "$work/fixture:/test/fixture:ro" -v "$work/chatflow.json:/test/chatflow.json:ro" -v "$work/e2e.mjs:/test/e2e.mjs:ro" \
  -v "$modules:/app/node_modules:ro" -v "$node_bin:/usr/local/bin/node:ro" \
  "${extra[@]}" -e LOG_PATH=/tmp/logs -w /app ubuntu:26.04 node node_modules/flowise/bin/run start)
timeout 240 docker exec -e KNOLO_FLOWISE_E2E=isolated "$container" node /test/e2e.mjs
