# astrbot

One stdio command reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6` in [AstrBot](https://github.com/AstrBotDevs/AstrBot). Knolo's server speaks stdio only. The AstrBot host owns the model; this example does not call a model and does not read a model API key.

Unlike URL-only MCP clients, AstrBot has a native stdio transport. In AstrBot's MCP client (`astrbot/core/agent/mcp_client.py` at commit [`3619592`](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/astrbot/core/agent/mcp_client.py)), a stdio entry passes `validate_mcp_stdio_config` and is then handed to `mcp.StdioServerParameters(**cfg)` ([source](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/astrbot/core/agent/mcp_client.py#L737)). This example therefore keeps only `command` and `args` in each server object.

The smoke checks that published pin, validates the entry against AstrBot's stdio rules, then starts the server with the MCP Python SDK `Client` and runs one search. It does not start AstrBot and it does not call a model.

The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Register in AstrBot WebUI

Per AstrBot's [MCP documentation](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/docs/en/use/mcp.md), open `Extensions → MCP Servers` in WebUI and add a `stdio` server (or click **Import JSON**).

Two JSON shapes work in AstrBot's import box, and AstrBot treats them differently:

- A **single server object** (`{"command": "npx", "args": [...]}`) is used as-is.
- An **`mcpServers` wrapper** is unwrapped by taking **only the first key** (`next(iter(config["mcpServers"]))` in `_prepare_config`, [source](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/astrbot/core/agent/mcp_client.py#L164)).

[`mcp.json`](./mcp.json) has only the `knolo` key, so importing it unchanged selects Knolo. Do not paste a multi-server `mcpServers` bundle expecting AstrBot to add every server from one paste — entries after the first are ignored. The pure helper `server.single_server_config()` returns the single-server object form if you want that shape.

AstrBot's WebUI form also has an `active` toggle. `_prepare_config` strips the `active` key before validation, and this example does not include it in `mcp.json`.

## `npx` allowlist and Windows `.cmd` details (read before editing)

AstrBot validates the stdio command before spawning ([`validate_mcp_stdio_config`](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/astrbot/core/agent/mcp_client.py#L255), [allowlist constants](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/astrbot/core/agent/mcp_client.py#L32)):

1. **`npx` is in AstrBot's default allowlist.** You do not need to set an environment variable for the default `npx` command.
2. **Custom `ASTRBOT_MCP_STDIO_ALLOWED_COMMANDS` replaces — not extends — the default set** ([`_get_stdio_command_allowlist`](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/astrbot/core/agent/mcp_client.py#L188)). If your deployment sets `ASTRBOT_MCP_STDIO_ALLOWED_COMMANDS=uv`, then `npx` is rejected until you change it to `uv,npx`. `server.validate_astrbot_stdio_config` reproduces this exact behavior so you can test your environment setting offline.
3. **Do not wrap `npx` in a shell.** Shells (`cmd`, `bash`, `sh`, `powershell`, `pwsh`, and similar) are in `_DENIED_STDIO_COMMANDS`, and shell metacharacters (`;`, `|`, `&`, `` ` ``, `$`, `<`, `>`) in `command` are rejected.
4. **On Windows, `"command": "npx.cmd"` works directly.** AstrBot's `_normalize_stdio_command_name` strips `.exe`, `.cmd`, and `.bat` case-insensitively, so `npx.cmd` normalizes to `npx` ([source](https://github.com/AstrBotDevs/AstrBot/blob/3619592fb12806555ca4d55ffe433c92b4f5a9c0/astrbot/core/agent/mcp_client.py#L175)). AstrBot also merges the host `PATH` into the child `env` on Windows (`_prepare_stdio_env`). On Linux and macOS keep `"command": "npx"`.

## Docker and runtime environment

Knolo's stdio server is launched inside **AstrBot's own runtime environment**. AstrBot's docs note that the official AstrBot image includes Node.js and `npx` (`docker exec astrbot npx --version`), while older or custom images may differ.

For Docker deployments:

- Mount `knolo-mcp.json` and the pinned `.v5` image into the container, and use **container paths** in `--config` (for example `/app/data/knolo/knolo-mcp.json`), not host paths.
- Keep the `auditDir` in `knolo-mcp.json` writable by the AstrBot process inside the container.

## Run the offline unit tests (standard library only)

No packages to install. From the repository root:

```bash
python examples/astrbot/test_config.py
```

These cover `mcp.json` pin parity, first-key `mcpServers` unwrapping, allowlist replacement, Windows `.cmd` normalization, shell-wrapper denial, control-character and `env` rejection, and `KNOLO_MCP_*` override handling.

## Run the offline stdio smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.10 or newer:

```bash
python -m pip install -r examples/astrbot/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/astrbot/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.6 --config "$KNOLO_MCP_CONFIG"
```

The smoke checks the published pin in `mcp.json`, validates the entry with `server.validate_astrbot_stdio_config`, lists the four tools, checks that graph tools are absent, and searches for `enterprise refunds`. It expects the refunds excerpt, an object id, a `sha256-` state root, and a `qr_` receipt id whose file on disk has version `openclaw-knolo-query-v1`.

A live AstrBot Agent run uses the same stdio config from AstrBot's MCP client. That model call belongs to your AstrBot deployment and stays outside this repository.

The integration page is [docs/integrations/astrbot.md](../../docs/integrations/astrbot.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
