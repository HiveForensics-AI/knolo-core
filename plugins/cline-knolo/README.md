# Knolo Cline plugin

Cline is a VS Code agent host. It starts MCP servers from
`cline_mcp_settings.json` and passes the plan to the model, not to the server.
This plugin registers the published read-only Knolo MCP server with Cline and
adds a Cline rule file so the agent cites what it used.

`@knolo/mcp@0.2.4` is the npm release. The server is stdio. It does not listen
on a port.

## Install

1. Build and pin the Knowledge Image with `@knolo/cli@6.2.11`. The CLI writes
   `stateRoot`. Pins, the policy file, and the audit directory live in
   `knolo-mcp.json`, not in a prompt.
2. Open the Cline MCP panel, choose **Installed → Configure MCP Servers**, and
   merge the `mcpServers` block from
   [`cline_mcp_settings.json`](./cline_mcp_settings.json) into the file Cline
   writes. Replace `/absolute/path/to/knolo-mcp.json` with the absolute path of
   your config.
3. Copy [`./.clinerules/knolo.md`](./.clinerules/knolo.md) into your workspace
   `.clinerules/` directory, or paste it into **Cline → Rules**.
4. Start a new Cline task. The panel shows `knolo` connected.

A missing config fails closed: the server answers no tools instead of searching
an unpinned image. Tool arguments cannot set the caller.

## Tools

The agent answers through `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`. Cite `imageId`, `objectId`, and `stateRoot`.

A receipt is an integrity check. `SATISFIED` means evidence requirements were
met. It does not mean a claim is proven.

## Skill text

The skill text is `plugins/knolo/skills/knolo/SKILL.md`. This plugin links that
directory from `skills/knolo` and does not keep a second copy. Its `name` is
`knolo`.

Marketplace submission at the Cline MCP marketplace is a separate maintainer
step. The tracking issue is `cline/mcp-marketplace#3696`. This repository does
not submit the plugin.
