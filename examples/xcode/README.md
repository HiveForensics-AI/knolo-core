# Xcode

MCP server config for the coding agents in Xcode 26.3 and later. The server
runs over stdio and does not need an API key. Knolo does not call a model.
Xcode's Claude Agent and Codex agents own the model.

## Configuration

Xcode runs its agents with their own configuration folders under
`~/Library/Developer/Xcode/CodingAssistant`. It does not read the standalone
`~/.claude.json` or `~/.codex/config.toml`. Pick the file that matches the
agent and scope you use:

| Xcode agent                | Where it goes                                                              | Sample                                   |
| -------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| Claude Agent, one project  | `.mcp.json` in the project root, next to `.xcodeproj`                      | [`.mcp.json`](.mcp.json)                 |
| Claude Agent, all projects | `~/Library/Developer/Xcode/CodingAssistant/ClaudeAgentConfig/.claude.json` | [`claude-agent.json`](claude-agent.json) |
| Codex                      | `~/Library/Developer/Xcode/CodingAssistant/codex/config.toml`              | [`codex-config.toml`](codex-config.toml) |

For the Claude Agent user file, merge the `mcpServers.knolo` entry into the
existing `.claude.json`. If that file does not exist yet, copy
[`claude-agent.json`](claude-agent.json) there as the starting file.

For Codex, append the `[mcp_servers.knolo]` block to `config.toml`. If the
Codex agent in your Xcode build ignores that folder, put the same block in
`.codex/config.toml` at the workspace root.

Some Xcode 26.3 builds gate custom servers in the shared Claude Agent folder.
The project `.mcp.json` is not gated, so use it when the user file does not
show up. If an installed Xcode plug-in already supplies a server named
`knolo`, edit that server from the Plug-ins row under Agents in Xcode's
Intelligence settings instead of these files.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed.

Xcode starts agents with a minimal `PATH` and does not read `.zshrc` or
`.bashrc`. Run `which npx` in Terminal and use its full path as `command`.
The sample uses the Apple Silicon Homebrew path `/opt/homebrew/bin/npx`;
Intel Homebrew uses `/usr/local/bin/npx`. Keep Node's bin folder in
`env.PATH` so `npx` can start `node`, or wrap the command in `/bin/zsh -lc`.
`npx` and Node 20+ must be reachable. The server does not listen on a port.

Xcode reads MCP configuration at launch, so restart Xcode after editing the
files. In the Claude Agent panel, type `/context` to confirm that `knolo` and
its tools are listed.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/xcode/smoke.mjs
```

`smoke.mjs` validates the three Xcode config samples against each other,
mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a
temporary `knolo-mcp.json`, and runs `initialize`, `tools/list`,
`knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify` over stdio. It
checks the `qr_` audit receipt against the pin and confirms that a missing or
relative config fails closed. It does not call `npx` and does not contact the
network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Xcode integration](../../docs/integrations/xcode.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
