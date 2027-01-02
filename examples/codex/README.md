# Codex CLI

MCP server config for the [OpenAI Codex CLI](https://github.com/openai/codex).
The server runs over stdio and does not need an API key. Codex owns the model.

## Prerequisites

- Node 20+ with `npx` on the `PATH` Codex uses.
- A Knolo MCP config (`knolo-mcp.json`) that points at a pinned local
  Knowledge Image. The [`@knolo/mcp` README](../../packages/mcp/README.md)
  documents the file. Each mount pins the image `sha256`, its `stateRoot`, and
  a policy file.
- Optional: `npm install -g @knolo/cli@6.2.13` for `knolo verify` and the
  `knolo receipt` commands.

## Configuration

Codex reads MCP servers from `~/.codex/config.toml` (on Windows:
`%USERPROFILE%\.codex\config.toml`). A project Codex trusts can also use
`.codex/config.toml`. The sample is [`config.toml`](config.toml):

```toml
[mcp_servers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6"]
startup_timeout_sec = 60
tool_timeout_sec = 60

[mcp_servers.knolo.env]
KNOLO_MCP_CONFIG = "/absolute/knolo-mcp.json"
```

Replace `/absolute/knolo-mcp.json` with the absolute path of your
`knolo-mcp.json`. An empty, relative, or missing path fails closed. So does an
image whose bytes or state root do not match its pin.

The same entry from the command line:

```bash
codex mcp add knolo --env KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json -- npx -y @knolo/mcp@0.2.6
```

`startup_timeout_sec = 60` covers the first `npx` download. The Codex default
is 10 seconds. Run `npx -y @knolo/mcp@0.2.6 --help` once to warm the cache. Run
it as the user, and with the npm cache, that Codex uses. With a cold cache and no
network, `codex mcp list` still shows the entry but no tools load.

### Windows

Write Windows paths as TOML literal strings so backslashes stay as typed:

```toml
[mcp_servers.knolo.env]
KNOLO_MCP_CONFIG = 'C:\Users\you\knolo\knolo-mcp.json'
```

If Codex reports that it cannot start `npx`, launch it through `cmd`:

```toml
[mcp_servers.knolo]
command = "cmd"
args = ["/c", "npx", "-y", "@knolo/mcp@0.2.6"]
```

### macOS and Linux

The sample works as is. If Codex cannot find `npx` (for example under `nvm`),
set `command` to the absolute path that `command -v npx` prints.

## Skill

The Codex plugin in [`plugins/codex-knolo`](../../plugins/codex-knolo) ships the
[`knolo` skill](../../plugins/codex-knolo/skills/knolo/SKILL.md). It tells
Codex to use the four read-only tools, to cite the `imageId`, `objectId`, and
`stateRoot`, and to run `knolo receipt verify` before `knolo receipt cite`. It
reads the same `KNOLO_MCP_CONFIG` variable. Install it from the repository
marketplace:

```bash
codex plugin marketplace add HiveForensics-AI/knolo-core
```

The plugin starts the same pinned server from its own `.mcp.json`. Use the
plugin or the `config.toml` entry, not both, so Codex starts one `knolo`
server.

## Check the connection

```bash
codex mcp list
```

`knolo` should be in the list. Inside a Codex session, `/mcp` lists the
server and its tools. Ask Codex to call `knolo_status`. It returns each mount
with its `stateRoot`.

## Smoke test

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/codex/smoke.mjs
```

`smoke.mjs` parses `config.toml` and checks the `[mcp_servers.knolo]` keys, the
`@knolo/mcp@0.2.6` pin, and the `KNOLO_MCP_CONFIG` placeholder. It runs
`knolo skill check` on a copy of the Codex skill. It builds a temporary
Knowledge Image, pins its `sha256` and `stateRoot`, and starts the workspace
`@knolo/mcp` server with the same args and env Codex passes. Over stdio it runs
`initialize`, `tools/list`, `knolo_status`, `knolo_search`, `knolo_get`, and
`knolo_verify`. It checks that a bad path, a wrong pin, or changed image bytes
fail closed, at startup and while the server runs. It then exports the search
receipt with `knolo receipt export`, checks it with `knolo receipt verify` and
`knolo receipt cite`, and confirms that a changed bundle is refused. It does
not call `npx`, does not install Codex, and does not contact the network. It
removes its temporary directory.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

The tools are read-only. The server does not download images, write knowledge,
or call a model. It does not use a vector database. `knolo_search` writes a
receipt to `auditDir` before it returns hits.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Codex CLI integration](../../docs/integrations/codex.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [Verified answers](../../docs/guides/verified-answer.md) for
  `knolo receipt cite`

---

## License

Apache-2.0
