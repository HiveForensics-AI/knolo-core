# Knolo Pi Coding Agent Plugin

This plugin connects the **Pi coding agent** (`pi`) to the published Knolo
stdio MCP server (`@knolo/mcp@0.2.6`) and reuses the canonical Knolo
skill without duplicating skill text.

## Fail-Closed Configuration

Set `KNOLO_MCP_CONFIG` to an absolute `knolo-mcp.json` path before starting
Pi. The config must pin each Knowledge Image (`imageId`, `stateRoot`), name
a policy file, and name an audit directory.

- The MCP server is **stdio-only** (it does not open a listening port).
- A missing or invalid `KNOLO_MCP_CONFIG` fails closed.
- Tool arguments cannot override the caller identity or policy file.

## Quick Setup for Pi

1. Build and pin a Knowledge Image with `@knolo/cli`:
   ```bash
   npx -y @knolo/cli build ...
   ```
2. Export your pinned config path:
   ```bash
   export KNOLO_MCP_CONFIG="/abs/path/to/knolo-mcp.json"
   ```
3. Load `plugins/pi-knolo/mcp.json` and `plugins/pi-knolo/skills/knolo/SKILL.md`
   in your Pi workspace or agent configuration.

## Skill & Verification Rules

- Skill symlink: `plugins/pi-knolo/skills/knolo -> ../../knolo/skills/knolo`.
- Always query via `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.
- Cite `imageId`, `objectId`, and `stateRoot` in answers.
- A receipt verifies artifact integrity; `SATISFIED` means evidence checks passed.

## Local Test

```bash
node --test plugins/pi-knolo/test/plugin.test.mjs
```
