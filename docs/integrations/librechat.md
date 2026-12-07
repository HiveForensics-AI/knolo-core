# LibreChat

LibreChat can launch the published Knolo MCP server over stdio. The sample
block is [`examples/librechat/librechat.yaml`](../../examples/librechat/librechat.yaml).
Knolo does not call a model. The host owns the model.

Paste the block into `librechat.yaml` under `mcpServers`. LibreChat treats a
block with `command` as stdio. Restart LibreChat after the file changes.

```yaml
mcpServers:
  knolo:
    type: stdio
    command: npx
    args:
      - -y
      - '@knolo/mcp@0.2.4'
    env:
      KNOLO_MCP_CONFIG: /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `@knolo/mcp@0.2.4` is the npm release. The server does
not listen on a port.

That process is the same command the other host docs run, with the config
path in the environment:

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json npx -y @knolo/mcp@0.2.4
```

A LibreChat stdio server starts once and is shared by every chat. `agentId`
in the config is the caller for every user. This page does not add a
per-user identity.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Pins, policy, and the audit directory
stay in the config file. Tool arguments cannot set the caller, the image, or
the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. A receipt is
an integrity check. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Docker

The API container needs `npx` on its PATH. Mount the Knowledge Image and
`knolo-mcp.json` into the container. `KNOLO_MCP_CONFIG` and every path inside
the config must be those in-container absolute paths. A host path fails
closed.
