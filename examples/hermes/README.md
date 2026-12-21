# Hermes Agent

MCP server config for [Hermes Agent](https://github.com/NousResearch/hermes-agent),
the open-source agent framework by Nous Research. The server runs over stdio
and does not need an API key.

## Configuration

Hermes Agent reads MCP servers from `~/.hermes/config.yaml` under the
`mcp_servers` key. Merge the block from
[hermes-config.yaml](hermes-config.yaml) into that file:

```yaml
mcp_servers:
  knolo:
    command: "npx"
    args: ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    timeout: 120
    connect_timeout: 60
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an absolute
path. `npx` and Node 20+ must be on the PATH. A ready-made demo config and
pinned image live in `examples/glama`.

Restart Hermes Agent after editing. On startup it connects to the server,
discovers its tools, and registers them with the `mcp_` prefix:

`mcp_knolo_knolo_search`
`mcp_knolo_knolo_get`
`mcp_knolo_knolo_verify`
`mcp_knolo_knolo_status`

The tools are then available in every Hermes conversation with no further
setup.

## Smoke test

```
node examples/hermes/smoke.mjs
```

The smoke test validates the `hermes-config.yaml` shape, then drives the
workspace `@knolo/mcp` stdio server against the pinned `examples/glama`
image: `initialize`, `tools/list`, `knolo_status`, and a `knolo_search`
that must produce a `qr_` receipt in the audit directory. It also confirms
a missing config fails closed. Requires Node 20+; run from the repository
root.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

`@knolo/mcp`

## License

Apache-2.0
