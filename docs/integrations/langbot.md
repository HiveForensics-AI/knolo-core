# LangBot

[LangBot](https://github.com/RockChinQ/LangBot) connects local stdio MCP servers through **Box Runtime** (`Plugin Management` → `MCP Management`, Local stdio mode). The Python example is [`examples/langbot`](../../examples/langbot/README.md). Knolo's server speaks stdio and does not call a model or read an API key. A bot reply belongs to LangBot and its configured model.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

Because LangBot runs stdio servers inside Box (default `workdir` and mount path `/workspace`), three Box details matter for Knolo:

- Put `knolo-mcp.json`, the `.v5` image, `policy.json`, and a writable `audit/` directory inside `box.host_path`, and use **`/workspace/...` paths inside `knolo-mcp.json`** — LangBot rewrites `--config` host args to `/workspace`, but does not rewrite paths inside `knolo-mcp.json`.
- Set `box.host_path_mode: "rw"` (LangBot defaults to `"ro"`, which makes a mounted `auditDir` read-only and causes Knolo to return `AUDIT_UNAVAILABLE`).
- Use a Node image (`image: "node:22-slim"`), `network: "on"` for the initial `npx` fetch, and `memory_mb: 1536` (LangBot's documented floor to avoid Node/V8/WASM OOM kills).

LangBot's instance policy `mcp.stdio.enabled` (or `MCP__STDIO__ENABLED=false`) disables stdio MCP when set false. `box.host_path` must be within `box.local.allowed_mount_roots`. In pipelines, enable MCP extensions and use the built-in Agent with a tool-use model.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke validates `server.json` against the published pin, starts `@knolo/mcp` over stdio (without starting LangBot Box), lists the four tools, and runs one search for `enterprise refunds` against a fixture image. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root mismatch stops the server before it accepts the MCP connection.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Python 3.10 or newer. Offline config unit tests use only the standard library:

```bash
python examples/langbot/test_config.py
```

For the stdio smoke, install `mcp` 2.3.0 and build a fixture from this repository:

```bash
python -m pip install -r examples/langbot/requirements.txt
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/langbot/smoke.py
```

Continuous integration runs `test_config.py` and starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to run the published `npx -y @knolo/mcp@0.2.6` package instead.
