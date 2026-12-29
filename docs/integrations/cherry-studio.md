# Cherry Studio

[Cherry Studio](https://www.cherry-ai.com) manages MCP servers under **Settings → MCP → MCP Servers**, with **Add → Import from JSON** for portable definitions and per-Agent binding (**Work → Agent menu → Edit → MCP**).

Import [`examples/cherry-studio/mcp-servers.json`](../../examples/cherry-studio/mcp-servers.json), pointing `--config` at an absolute path to a Knolo MCP config with a pinned local Knowledge Image, enable the server until it reports healthy, then bind it only to the Agents that need it.

The server is read-only over stdio, needs no API key, and opens no port. Cherry Studio's JSON export does not mask stored credentials; this entry contains none.

Smoke test: `node examples/cherry-studio/smoke.mjs` after building `@knolo/core` and `@knolo/mcp`. See the [example README](../../examples/cherry-studio/README.md).
