# Knolo Zed plugin

Zed is an editor with a built-in agent that starts MCP servers from its
`settings.json`. Zed calls them **context servers** and they live under the
`context_servers` key. This plugin registers the published read-only Knolo MCP
server with Zed and adds a project rule file so the agent cites what it used.

`@knolo/mcp@0.2.4` is the npm release. The server is stdio. It does not listen
on a port.

## Install

1. Build and pin the Knowledge Image with `@knolo/cli@6.2.11`. The CLI writes
   `stateRoot`. Pins, the policy file, and the audit directory live in
   `knolo-mcp.json`, not in a prompt.
2. Merge the `context_servers` block from [`settings.json`](./settings.json)
   into your Zed `settings.json` (**Zed → Settings → Open Settings**). Replace
   `/absolute/path/to/knolo-mcp.json` with the absolute path of your config.
3. Copy [`./.rules`](./.rules) to the root of the project you open in Zed, or
   merge it into the rules file you already keep there.
4. Restart the agent panel. Zed lists `knolo` as a context server.

Zed does not expand shell variables inside `settings.json`, so the config path
must be written out in full. A missing config fails closed: the server answers
no tools instead of searching an unpinned image. Tool arguments cannot set the
caller.

## Tools

The agent answers through `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`. Cite `imageId`, `objectId`, and `stateRoot`.

A receipt is an integrity check. `SATISFIED` means evidence requirements were
met. It does not mean a claim is proven.

## Skill text

The skill text is `plugins/knolo/skills/knolo/SKILL.md`. This plugin links that
directory from `skills/knolo` and does not keep a second copy. Its `name` is
`knolo`.

There is no Zed extension marketplace entry for a stdio MCP server, so the
settings block and the rule file are the whole integration. Nothing here
submits or publishes anything.
