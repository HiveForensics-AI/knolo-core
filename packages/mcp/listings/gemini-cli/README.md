# Gemini CLI

Live listing:

not submitted

Submission copy:

- Name: Knolo
- Description: Read-only Knolo search over a pinned local Knowledge Image
- License: Apache-2.0
- Repository: https://github.com/HiveForensics-AI/knolo-core
- Plugin: `plugins/gemini-cli-knolo`
- Install: `npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json`
- Config file: `~/.gemini/settings.json`, keys `mcp.allowed` and `mcpServers`
- Config: the path is absolute. A missing config fails closed.
- The server does not listen on a port.
- Context file: `plugins/gemini-cli-knolo/GEMINI.md`

Gemini CLI refuses MCP servers that are not named in `mcp.allowed`, so the
plugin sets that list as well as the server entry. Keep `trust: false` and the
narrow `includeTools` list; a mount with a `kar` block exposes three more tools
that have to be added there deliberately.

Verification in the client: `gemini mcp list`, then `/mcp` inside a session.

The extension gallery takes extensions, not stdio servers. This file does not
publish anything.
