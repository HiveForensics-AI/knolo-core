# Strands Agents with Knolo

This example connects the Strands TypeScript SDK to the read-only Knolo MCP
server over stdio. It searches a pinned V5 image and checks the returned image
root. The smoke test calls tools directly and does not invoke an LLM or need
a provider key. The separate agent example requires a configured model and
may incur provider charges.

## Run the local smoke test

Use Node.js 22 or newer. From the repository root:

```bash
npm ci --prefix examples/strands_agents_js
config="$(node examples/strands_agents_js/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config" KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="$(node -p 'JSON.stringify([process.cwd()+"/examples/strands_agents_js/node_modules/@knolo/mcp/bin/knolo-mcp.mjs"])')"
node --experimental-strip-types examples/strands_agents_js/smoke.ts
```

The fixture is created in a temporary directory. The config contains the
image path, SHA-256 pin, state root, deny-default policy path, and writable
audit directory. Inspect it with `cat "$KNOLO_MCP_CONFIG"`. The smoke checks
tool discovery, a real search, a query receipt ID, and `knolo_verify`.
The fixture grants only chunk reads and queries to `mcp:reader`.

For an existing config, set `KNOLO_MCP_CONFIG` to its absolute path. If
`KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` are unset, the client launches
`npx -y @knolo/mcp@0.2.6 --config <path>`. The latter variable is a JSON
array of arguments, not a shell command. Run `node --experimental-strip-types examples/strands_agents_js/agent.ts`
only after configuring a model provider.

## Verify a receipt

Use the `receiptId` printed by the smoke test. Read `auditDir` and the mount's
`policyPath` and `path` from the config, then export and verify the receipt:

```bash
audit="$(node -p 'JSON.parse(require("fs").readFileSync(process.env.KNOLO_MCP_CONFIG)).auditDir')"
policy="$(node -p 'JSON.parse(require("fs").readFileSync(process.env.KNOLO_MCP_CONFIG)).mounts[0].policyPath')"
image="$(node -p 'JSON.parse(require("fs").readFileSync(process.env.KNOLO_MCP_CONFIG)).mounts[0].path')"
# Set RECEIPT_ID to the qr_ value printed above.
npx -y @knolo/cli@6.2.13 receipt export "$RECEIPT_ID" --audit-dir "$audit" --policy "$policy" --out "$audit/bundle.json"
npx -y @knolo/cli@6.2.13 receipt verify "$audit/bundle.json" --pack "$image"
npx -y @knolo/cli@6.2.13 receipt cite "$audit/bundle.json" --pack "$image"
```

A verified receipt checks integrity and policy evidence. It does not establish
that the retrieved claim is true. See the
[receipt guide](../../docs/guides/receipt-bundle.md).

## License

Apache-2.0
# Configuration checks

Run `npm test` in this directory to verify that invalid paths and argument
lists are rejected before the MCP server starts. The Python example includes
equivalent checks, and the Strands CI workflow runs both suites.
