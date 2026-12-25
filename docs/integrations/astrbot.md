# AstrBot

[AstrBot](https://github.com/AstrBotDevs/AstrBot) supports stdio MCP servers natively in WebUI under `Extensions → MCP Servers`. The Python example is [`examples/astrbot`](../../examples/astrbot/README.md). Knolo's server speaks stdio and does not call a model or read an API key. A live agent reply belongs to AstrBot and its configured model.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

AstrBot validates stdio entries against a command allowlist before launching `StdioServerParameters`. `npx` is allowed by default, `npx.cmd` normalizes to `npx` on Windows, and shell wrappers such as `cmd` or `bash` are denied. Setting `ASTRBOT_MCP_STDIO_ALLOWED_COMMANDS` replaces AstrBot's default command set, so include `npx` in that variable if you customize it. Keep a stdio entry to `command` and `args` (and optional string `env`); AstrBot passes the dictionary to `mcp.StdioServerParameters(**cfg)`.

In AstrBot's JSON import, an `mcpServers` object is unwrapped by taking only its first key. [`examples/astrbot/mcp.json`](../../examples/astrbot/mcp.json) contains only `knolo`, so importing it unchanged selects this server.

In Docker, install and mount paths apply inside AstrBot's container. The official AstrBot image ships `node` and `npx`, and `--config` plus the mounted image and `auditDir` must use container paths.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke checks the published pin, validates the stdio entry against AstrBot's rules, lists the four tools, and runs one search for `enterprise refunds` against a fixture image. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model and does not start AstrBot.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root mismatch stops the server before it accepts the MCP connection.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Python 3.10 or newer. Offline config unit tests use only the standard library:

```bash
python examples/astrbot/test_config.py
```

For the stdio smoke, install `mcp` 2.3.0 and build a fixture from this repository (or point `KNOLO_MCP_CONFIG` at an image you already pinned):

```bash
python -m pip install -r examples/astrbot/requirements.txt
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/astrbot/smoke.py
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to run the published `npx -y @knolo/mcp@0.2.6` package instead.
