# Knolo Windsurf plugin

Windsurf's Cascade agent starts MCP servers from
`~/.codeium/windsurf/mcp_config.json`. The file holds one `mcpServers` object,
and each entry is a stdio command. This plugin registers the published
read-only Knolo MCP server there and adds a Cascade rule file so the agent cites
what it used.

`@knolo/mcp@0.2.4` is the npm release. The server is stdio. It does not listen
on a port.

## Install

1. Build and pin the Knowledge Image with `@knolo/cli@6.2.11`. The CLI writes
   `stateRoot`. Pins, the policy file, and the audit directory live in
   `knolo-mcp.json`, not in a prompt.
2. Open the file at `~/.codeium/windsurf/mcp_config.json` — Windsurf's MCP panel
   has a **View raw config** action that opens it — and merge the `mcpServers`
   block from [`mcp_config.json`](./mcp_config.json). Replace
   `/absolute/path/to/knolo-mcp.json` with the absolute path of your config.
3. Copy [`./.windsurfrules`](./.windsurfrules) into the repository you work in,
   next to `.git`, or paste it into **Cascade → Rules**.
4. Press **Refresh** in the MCP panel. `knolo` shows as connected.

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

Windsurf has no plugin marketplace path for a stdio MCP server, so the config
block plus the rule file are the whole integration. Nothing here publishes
anything.
