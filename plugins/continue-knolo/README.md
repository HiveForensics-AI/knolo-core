# Knolo Continue plugin

Continue reads MCP servers from `~/.continue/config.yaml` (a list under
`mcpServers`) or from one file per server in `.continue/mcpServers/`. It reads
rules from markdown files in `.continue/rules/`. This plugin carries both halves
for the published read-only Knolo MCP server, which the repository previously
shipped only as a draft listing under `packages/mcp/listings/continue/`.

`@knolo/mcp@0.2.4` is the npm release. The server is stdio. It does not listen
on a port.

## Install

1. Build and pin the Knowledge Image with `@knolo/cli@6.2.11`. The CLI writes
   `stateRoot`. Pins, the policy file, and the audit directory live in
   `knolo-mcp.json`, not in a prompt.
2. Append the `mcpServers` entry from [`config.yaml`](./config.yaml) to
   `~/.continue/config.yaml`, or drop the single-server form into
   `.continue/mcpServers/knolo.yaml` in the project. Replace
   `/absolute/path/to/knolo-mcp.json` with the absolute path of your config.
3. Copy [`./.continue/rules/knolo.md`](./.continue/rules/knolo.md) into the
   project's `.continue/rules/` directory.
4. Reload the Continue extension. The tools panel lists `Knolo` with the four
   tools below.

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

Publishing to hub.continue.dev is a separate account step and is not done here.
