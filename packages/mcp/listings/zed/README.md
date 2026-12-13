# Zed

Live listing:

not submitted

Submission copy:

- Name: Knolo
- Description: Read-only Knolo search over a pinned local Knowledge Image
- License: Apache-2.0
- Repository: https://github.com/HiveForensics-AI/knolo-core
- Plugin: `plugins/zed-knolo`
- Install: `npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json`
- Settings key: `context_servers` in Zed `settings.json`
- Config: the path is absolute; Zed does not expand shell variables there. A missing config fails closed.
- The server does not listen on a port.

Zed has no marketplace entry for a stdio MCP server, so the settings block plus
the project rule file are the whole integration. The rule file
`plugins/zed-knolo/.rules` keeps the citation contract: `imageId`, `objectId`,
and `stateRoot` travel together, and `SATISFIED` is an integrity result, not a
proof of a claim.

Merge the block; do not replace `settings.json`. Zed keeps the editor's own
settings in the same file.

This file does not publish anything.
