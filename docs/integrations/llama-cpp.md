# llama.cpp and Llama Chat

A local `llama-server` can start [Knolo MCP](../../packages/mcp/README.md)
over stdio. Llama Chat sees `shelf_knolo_search`, `shelf_knolo_get`,
`shelf_knolo_status` and `shelf_knolo_verify`. Knolo owns the pinned
image and policy. The host owns the model.

This uses the [experimental server-side MCP support in b13368](https://github.com/ggml-org/llama.cpp/blob/7b923e60af99239b876f33c192b736623ab573cf/tools/server/README.md#mcp-servers).
Only use trusted local commands and configs. The host runs the child with
its own privileges. Keep this on a trusted machine and bind to loopback.
It needs no shell tools, filesystem tools or browser MCP proxy.

## Start with a sample mount

From a checkout with the workspace dependencies installed, run these builds.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/cli
```

There are two different config files. The first contains the Knolo pins,
policy and audit directory. The second tells llama.cpp how to start that
server. Keep both local. In Bash, run the following commands.

```sh
mount="$(node examples/google_adk_python/prepare-fixture.mjs)"
host="$(dirname "$mount")/llama-mcp.json"
node examples/llama-cpp/configure.mjs "$mount" "$host"
llama-server --host 127.0.0.1 --offline --no-ui-mcp-proxy -m /path/to/model.gguf --jinja --mcp-servers-config "$host"
```

PowerShell uses a different name for the host config.

```powershell
$mount = node examples/google_adk_python/prepare-fixture.mjs
$llama = Join-Path (Split-Path $mount) 'llama-mcp.json'
node examples/llama-cpp/configure.mjs $mount $llama
llama-server --host 127.0.0.1 --offline --no-ui-mcp-proxy -m C:/models/model.gguf --jinja --mcp-servers-config $llama
```

Replace the GGUF path with your local tool-calling model. The
[fixture](../../examples/google_adk_python/prepare-fixture.mjs) runs in
Node and writes two synthetic support policies to a temporary directory.
For your own mount, pass its absolute config path as the first argument
to [configure.mjs](../../examples/llama-cpp/configure.mjs). Use a new
output path. The generator records absolute paths to the current Node
executable, the workspace MCP entry point and the mount. It refuses to
overwrite an existing file. Regenerate it after moving any of these files.

## Check the tool call

1. In Llama Chat, enable **MCP and browser tools** in Settings if needed.
   In Bash you can also start the host with `--ui-config '{"enableMcp":true}'`.
   Open **Add files, prompts or tools**, then **Tools**. Expand **shelf**
   and turn off **Built-in** for this check. Leave **Always allow** off.
2. Ask the model to use `shelf_knolo_search` once with
   `{"query":"enterprise refunds","limit":1}`. Review the arguments before
   approving. Choose **Allow once**. Some models request the same search
   twice. Deny any duplicates. The annual enterprise policy says **30 days**.
   The monthly plan in the same fixture says 14 days.
3. Check the tool result for `receiptId`, `imageId`, `objectId` and
   `stateRoot`. For `shelf_knolo_get`, pass the last three values together.
   On `STATE_ROOT_MISMATCH`, search again. A model can print a plausible
   answer without using any tool. Look for the corresponding `qr_*.json`
   in the mount's `auditDir` and follow the [bundle guide](../guides/receipt-bundle.md).
   Redacting the caller leaves the query text in the bundle.

The server [lists tools and closes the child at startup](https://github.com/ggml-org/llama.cpp/blob/7b923e60af99239b876f33c192b736623ab573cf/tools/server/server-mcp.cpp#L749-L763).
A later call starts a fresh process. If tools appear but calls fail,
check the absolute paths, image pins and write access to the audit directory.
The MCP client name may be shared across chats. The Knolo config sets
the agent and principal.

## Reproduce the checks

```sh
node examples/llama-cpp/smoke.mjs
node examples/llama-cpp/smoke.mjs /absolute/path/to/llama-server
```

The [first check](../../examples/llama-cpp/smoke.mjs) uses the generated
command and the MCP SDK directly. It discovers the four tools, searches
in a fresh process, then starts another process to read the hit and reject
a stale root. It exports the query receipt, checks policy and replay
against the local image, and produces a citation. It needs no model,
network or external account.

The optional second check also launches your trusted `llama-server`
binary with an empty models directory, offline mode, a temporary key
and a temporary loopback port. It checks the b13368 discovery and
listening logs, stops the host and runs the same stdio checks.
The log format may change. These checks cover server discovery and direct
stdio calls. The chat check above exercises model selection separately.

A receipt is an integrity check. It does not mean a claim is proven.
