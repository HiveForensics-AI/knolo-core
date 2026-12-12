# Codex CLI

The OpenAI Codex CLI can launch the published Knolo MCP server over stdio. The
example is [`examples/codex/config.toml`](../../examples/codex/config.toml).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `[mcp_servers.knolo]` table to `~/.codex/config.toml` (on Windows:
`%USERPROFILE%\.codex\config.toml`). A project Codex trusts can use
`.codex/config.toml` instead.

```toml
[mcp_servers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.4"]
startup_timeout_sec = 60
tool_timeout_sec = 60

[mcp_servers.knolo.env]
KNOLO_MCP_CONFIG = "/absolute/knolo-mcp.json"
```

The same entry from the command line:

```bash
codex mcp add knolo --env KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json -- npx -y @knolo/mcp@0.2.4
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. An empty, relative, or
missing path fails closed. `npx` and Node 20+ must be on the `PATH` Codex
uses. `@knolo/mcp@0.2.4` is the npm release. The server does not listen on a
port. There is no remote URL.

`startup_timeout_sec = 60` covers the first `npx` download. The Codex default
is 10 seconds. On Windows, write the path as a TOML literal string
(`'C:\Users\you\knolo\knolo-mcp.json'`). If Codex cannot start `npx` on
Windows, set `command = "cmd"` and put `"/c", "npx"` in front of the `args`.

`codex mcp list` shows `knolo`. Inside a session, `/mcp` lists the server and
its tools.

The Codex plugin in [`plugins/codex-knolo`](../../plugins/codex-knolo) carries
the [`knolo` skill](../../plugins/codex-knolo/skills/knolo/SKILL.md). The skill
reads the same `KNOLO_MCP_CONFIG` variable and tells Codex to cite the
`imageId`, `objectId`, and `stateRoot`. The plugin starts the same pinned
server, so use the plugin or the `config.toml` entry, not both.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.
`knolo receipt export`, `knolo receipt verify`, and `knolo receipt cite` turn
that receipt into a portable bundle and a `knolo-verified-answer-v1` object.
See [Verified answers](../guides/verified-answer.md).

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. It
does not use a vector database. An unwritable audit directory returns
`AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/codex/smoke.mjs
```

The smoke test parses `config.toml`, runs `knolo skill check` on a copy of the
Codex skill, and drives the workspace server with the same args and env. It
checks that a bad path, a wrong pin, or changed image bytes fail closed, and
that a changed receipt bundle is refused. It does not call `npx`, install
Codex, or contact the network.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
