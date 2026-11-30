# Knolo Cursor plugin

This plugin loads the Knolo skill and registers the published Knolo MCP
server. `@knolo/mcp@0.2.4` is the npm release. The server is stdio. It does
not listen on a port.

Set `KNOLO_MCP_CONFIG` to an absolute `knolo-mcp.json` before Cursor starts
the server. The file must pin each Knowledge Image, name a policy file, and
name an audit directory. A missing config fails closed. Tool arguments cannot
set the caller.

Build and pin the image with `@knolo/cli` before you set that path. The host
owns the model.

The skill text is `plugins/knolo/skills/knolo/SKILL.md`. This plugin links
that directory from `skills/knolo` and does not keep a second copy. Its
`name` is `knolo`.

The agent answers through `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`. Cite `imageId`, `objectId`, and `stateRoot`. A receipt is an
integrity check. `SATISFIED` means evidence requirements were met. It does
not mean a claim is proven.

Marketplace submission at `cursor.com/marketplace/publish` is a separate
maintainer step. This repository does not submit the plugin.
