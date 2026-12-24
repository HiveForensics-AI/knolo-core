# Flowise

Connect Flowise's **Custom MCP** tool to a pinned Knolo V5 Knowledge Image using stdio and `@knolo/mcp@0.2.6`. No custom tool code or HTTP bridge is needed.

## Configure Flowise

Use a trusted self-hosted Flowise 3.1.4 instance with Node 24 on PATH. Install the server into an operator-controlled directory on the host or inside the worker image. Keep its lockfile for repeat installations.

```bash
npm install --prefix /opt/knolo --save-exact @knolo/mcp@0.2.6
```

Set these variables on the Flowise process that runs the node and restart it. Merge the values into existing comma-separated allowlists if needed.

```dotenv
CUSTOM_MCP_PROTOCOL=stdio
CUSTOM_MCP_ALLOWED_COMMANDS=node
CUSTOM_MCP_ALLOWED_ABSOLUTE_SCRIPT_PATHS=/opt/knolo/node_modules/@knolo/mcp/bin/knolo-mcp.mjs
```

Keep MCP security checks enabled. The validator in `flowise-components@3.1.4` requires the first argument to match an allowed script path exactly and rejects `npx -y`. The allowlist covers the script, not the config argument. Restrict flow editing to trusted users and give the worker access only to the intended files. A remote-only host cannot run this example.

1. Prepare a [Knolo config](../../packages/mcp/README.md) with absolute paths. In containers, mount the pinned image, policy and config read-only and make the audit directory writable. Use paths visible to the worker.
2. In a new chatflow, choose **Load Chatflow** and open [chatflow.json](chatflow.json). It connects Custom MCP, Buffer Memory and ChatOllama to a Tool Agent. No credentials are included.
3. In **Custom MCP → MCP Server Config**, replace `/absolute/knolo-mcp.json` with the config path. If the install directory differs, update both the first argument and the script allowlist. For an existing flow, paste [mcp-server.json](mcp-server.json) into a Custom MCP node instead.
4. Refresh **Available Actions** and confirm the four selected tools – `knolo_search`, `knolo_get`, `knolo_verify` and `knolo_status`.
5. Set the Ollama URL to a service reachable and permitted by the worker, and choose a tool-calling model available there. The file defaults to `qwen3.5:9b` on the worker’s loopback interface. In a container it points back to the container and may be blocked by the host's HTTP policy. Save the flow and ask it to search for `enterprise refunds`. The fixture should return the 30-day annual refund policy and a receipt ID.

## Browser check with a live model

The chatflow was imported in Chrome on Flowise 3.1.4 with Ollama `qwen3.5:9b` (Q4_K_M), streaming off and temperature zero. Use the [manual fixture](#manual-fixture) below and confirm the model is available with `ollama show qwen3.5:9b`. The test used a disposable Flowise process bound to loopback with the local model reachable. Keep the HTTP policy of a shared deployment intact and use a permitted model URL.

After importing, refresh the actions **after** editing the paths. Flowise may show an empty selector while the placeholder paths are still present. Check all three incoming connections on Tool Agent, save, open **Chat**, and try:

> Use knolo_search exactly once with query "enterprise refunds". What is the refund window for annual enterprise plans? Give the answer and the exact full receiptId from the result.

Check for 30 days and compare the full `qr_` identifier with the new JSON file in the configured audit directory. Its query should be `enterprise refunds`, its image ID `support-policy`, and its state root should equal the mount's. The chat response's `usedTools` field should contain the matching `knolo_search` call. A plausible answer alone does not demonstrate retrieval. In a fresh chat, try a question without naming the tool:

> According to the support policy, how many days do annual enterprise customers have to request refunds? Cite the exact receipt ID.

See the [imported canvas](screenshots/chatflow.png) and [live response](screenshots/ollama.png). In the Chrome 158 check, both prompts produced one search each, the 30-day answer and the matching receipt ID. The second search returned two hits, including the monthly policy. Verify the answer against the annual excerpt. Model wording and tool choices may vary between runs.

## Offline smoke

From the repository root, install dependencies once with `npm ci`, then:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/flowise/smoke.mjs
```

The smoke checks the graph wiring, selected actions, node command and argument layout, creates a temporary pinned two-chunk image using the shared fixture builder, and substitutes the built local MCP script and temporary config paths. It initializes stdio, discovers exactly four tools, searches `enterprise refunds`, and checks the excerpt, object id, state root and persisted query receipt. Separate fixtures exercise a wrong image hash, a denied principal and an invalid audit directory. The latter two checks require explicit errors with no hits or new receipts. Each test cleans up its server and fixture. No Flowise installation, model, API key, registry fetch or network service is used during the smoke. It tests the MCP boundary, not Flowise's node loader.

## End-to-end test with Flowise 3.1.4

Run the build above first. The test uses Linux, Docker, GNU timeout and a standalone Node 24 binary compatible with Ubuntu 26.04. Use a dedicated Linux installation of Flowise with working SQLite bindings. The harness mounts its node_modules and the Node binary read-only. For example, from the repository root:

```bash
prefix=$(mktemp -d)
npm install --prefix "$prefix" --legacy-peer-deps --save-exact flowise@3.1.4 flowise-components@3.1.4 flowise-ui@3.1.4 connect-sqlite3@0.9.18
export FLOWISE_MODULES="$prefix/node_modules"
bash examples/flowise/e2e.sh
```

If SQLite was compiled against a shared system library, set `SQLITE_LIBRARY` to its absolute libsqlite3.so.0 path. The verified run used Node 24.24.0 and a locally built sqlite3 5.1.7 binding. The script checks the server, UI and component packages and the running version endpoint. It installs Knolo 0.2.6 in a temporary directory and needs registry access and the Ubuntu image before the isolated run.

The script starts a disposable instance with no external network or published ports. Only this container relaxes Flowise's HTTP address check so the Ollama test endpoint can listen on loopback. MCP validation stays enabled. The script creates a temporary owner, refreshes Available Actions, saves the unmodified graph through the chatflow API, reads it back and calls the prediction API. It removes the container and temporary fixture on exit.

The deterministic Ollama endpoint requests knolo_search on the first turn and echoes the actual tool output on the second. The test checks the model's four available tools, the returned excerpt, the pinned state root and the matching on-disk receipt. A wrong image hash must prevent action discovery. A denied principal and an invalid audit path must return the corresponding errors without leaking the excerpt or adding receipts. This exercises the real Tool Agent and MCP node. It does not automate the browser or assess a live model's tool choice.

## Optional Flowise toolkit check

With `flowise-components@3.1.4` and its dependencies installed, use the actual path to its compiled MCP module. Export the allowlists above in the test shell first.

```bash
export FLOWISE_MCP_CORE=/absolute/node_modules/flowise-components/dist/nodes/tools/MCP/core.js
export KNOLO_FLOWISE_BIN=/opt/knolo/node_modules/@knolo/mcp/bin/knolo-mcp.mjs
node --test examples/flowise/smoke.mjs
```

This also runs Flowise's config validator and MCPToolkit, lists tools and invokes search on a new connection. It checks the serialized content that Flowise returns for the excerpt, pinned state root and receipt id. This path was exercised with the 3.1.4 toolkit and published Knolo 0.2.6. It does not exercise the UI, node loader, action selection or a model. The module path is internal and may change across versions.

## Manual fixture

To prepare the same fixture for a manual Flowise run:

```bash
node examples/google_adk_python/prepare-fixture.mjs
```

Use the printed config path in the node. Queries write audit receipts before returning hits. A policy denial returns `ACCESS_DENIED`; an unwritable audit directory returns `AUDIT_UNAVAILABLE` with no hits. A pin mismatch prevents startup. Receipts check integrity; they do not prove claims true. A fixture without a KAR block exposes no KAR tools.

See the [integration guide](../../docs/integrations/flowise.md).

## License

Apache-2.0
