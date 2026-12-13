# Knolo Gemini CLI plugin

Gemini CLI starts MCP servers from `settings.json` under `mcpServers`, and it
only connects to servers named in the `mcp.allowed` list. This plugin registers
the published read-only Knolo MCP server in both places and adds a `GEMINI.md`
so the agent cites what it used.

`@knolo/mcp@0.2.4` is the npm release. The server is stdio. It does not listen
on a port.

## Install

1. Build and pin the Knowledge Image with `@knolo/cli@6.2.11`. The CLI writes
   `stateRoot`. Pins, the policy file, and the audit directory live in
   `knolo-mcp.json`, not in a prompt.
2. Merge [`settings.json`](./settings.json) into `~/.gemini/settings.json`, or
   into `.gemini/settings.json` in a project. Replace
   `/absolute/path/to/knolo-mcp.json` with the absolute path of your config.
   Keep the existing `mcp.allowed` entries: `knolo` is appended, not substituted.
3. Copy [`./GEMINI.md`](./GEMINI.md) to the project root you open with the CLI,
   or merge it into the `GEMINI.md` you already keep there.
4. Run `gemini mcp list` and then `/mcp` inside a session. `knolo` shows as
   connected.

A missing config fails closed: the server answers no tools instead of searching
an unpinned image. Tool arguments cannot set the caller.

## What the block sets

- `mcp.allowed: ["knolo"]` — Gemini CLI refuses servers that are not allowed.
- `trust: false` — every tool call is confirmed, so a search cannot silently
  widen into a fetch of a second object.
- `includeTools` — the four read-only tools only. A mount with a `kar` block
  exposes three more tools; add them here if you turn that on.
- `timeout: 30000` — a cold `npx` start on a slow disk.

## Tools

The agent answers through `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`. Cite `imageId`, `objectId`, and `stateRoot`.

A receipt is an integrity check. `SATISFIED` means evidence requirements were
met. It does not mean a claim is proven.

## Skill text

The skill text is `plugins/knolo/skills/knolo/SKILL.md`. This plugin links that
directory from `skills/knolo` and does not keep a second copy. Its `name` is
`knolo`.

The Gemini CLI extension gallery takes extensions, not stdio servers, so the
settings block and the `GEMINI.md` rules are the whole integration. Nothing here
publishes anything.
