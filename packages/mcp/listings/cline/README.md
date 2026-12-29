# Cline

Live listing:

not submitted

Submission copy:

- Name: Knolo
- Description: Read-only Knolo search over a pinned local Knowledge Image
- License: Apache-2.0
- Repository: https://github.com/HiveForensics-AI/knolo-core
- Plugin: `plugins/cline-knolo`
- Install: `npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json`
- Settings file: `cline_mcp_settings.json` (Cline → MCP Servers → Installed)
- Config: the path is absolute. A missing config fails closed.
- The server does not listen on a port.
- Tracking issue: https://github.com/cline/mcp-marketplace/issues/3696

Merge the `mcpServers.knolo` block; do not replace the file. Cline keeps the
host's own servers under the same key.

The rule file `plugins/cline-knolo/.clinerules/knolo.md` keeps the citation
contract: `imageId`, `objectId`, and `stateRoot` travel together, and
`SATISFIED` is an integrity result, not a proof of a claim.

Submit at the Cline MCP marketplace only after a maintainer review. This file
does not submit the plugin.
