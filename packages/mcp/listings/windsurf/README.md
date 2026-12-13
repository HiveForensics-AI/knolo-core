# Windsurf

Live listing:

not submitted

Submission copy:

- Name: Knolo
- Description: Read-only Knolo search over a pinned local Knowledge Image
- License: Apache-2.0
- Repository: https://github.com/HiveForensics-AI/knolo-core
- Plugin: `plugins/windsurf-knolo`
- Install: `npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json`
- Config file: `~/.codeium/windsurf/mcp_config.json`, key `mcpServers`
- Config: the path is absolute. A missing config fails closed.
- The server does not listen on a port.
- Cascade workspace rule: `plugins/windsurf-knolo/.windsurfrules`

Merge the `mcpServers.knolo` entry; do not replace the file. Windsurf keeps the
user's other servers under the same key, and the list is read from the
user-level file, not from a workspace file.

Windsurf has no marketplace path for a stdio MCP server, so the config block and
the rule file are the whole integration. This file does not publish anything.
