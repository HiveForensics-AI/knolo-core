# Xcode

Xcode 26.3 and later include coding agents. Xcode's Claude Agent and Codex
agents can launch the published Knolo MCP server over stdio. The samples are
in [`examples/xcode`](../../examples/xcode/README.md). Knolo does not call a
model and does not read an API key. The host owns the model.

Xcode reads agent configuration from folders under
`~/Library/Developer/Xcode/CodingAssistant`, not from `~/.claude.json` or
`~/.codex/config.toml`. Add the server to one of these files:

| Xcode agent                | File                                                                       | Sample                                                                       |
| -------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Claude Agent, one project  | `.mcp.json` in the project root                                            | [`examples/xcode/.mcp.json`](../../examples/xcode/.mcp.json)                 |
| Claude Agent, all projects | `~/Library/Developer/Xcode/CodingAssistant/ClaudeAgentConfig/.claude.json` | [`examples/xcode/claude-agent.json`](../../examples/xcode/claude-agent.json) |
| Codex                      | `~/Library/Developer/Xcode/CodingAssistant/codex/config.toml`              | [`examples/xcode/codex-config.toml`](../../examples/xcode/codex-config.toml) |

The Claude Agent and project entries use this shape:

```json
{
  "mcpServers": {
    "knolo": {
      "type": "stdio",
      "command": "/opt/homebrew/bin/npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "env": {
        "PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
      }
    }
  }
}
```

The Codex entry uses the same command, arguments, and `PATH`:

```toml
[mcp_servers.knolo]
command = "/opt/homebrew/bin/npx"
args = ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
env = { PATH = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" }
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. Xcode runs agents with a minimal `PATH` and does not read
your shell startup files, so `command` must be a full path to `npx` (run
`which npx`; Intel Homebrew uses `/usr/local/bin/npx`). Keep Node's bin folder
in `env.PATH`, or wrap the command in `/bin/zsh -lc`. `@knolo/mcp@0.2.7` is
the npm release. The server does not listen on a port and has no remote URL.

Some Xcode 26.3 builds gate custom servers in the shared Claude Agent folder;
the project `.mcp.json` bypasses that gate. If the Codex agent ignores the
isolated Codex folder, put the same `[mcp_servers.knolo]` block in
`.codex/config.toml` at the workspace root. If an Xcode plug-in already
provides a server named `knolo`, edit it from the Plug-ins row under Agents in
Xcode's Intelligence settings. Restart Xcode after editing a file. In the
Claude Agent panel, type `/context` to confirm that the server and its tools
are listed.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/xcode/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
