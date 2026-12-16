# Goose

MCP extension config for [Goose](https://block.github.io/goose/). Knolo runs as a
stdio MCP extension and does not need an API key.

## Configuration

Goose reads extensions from `~/.config/goose/config.yaml` (on Windows:
`%USERPROFILE%\.config\goose\config.yaml`). Copy the `extensions:` block from
[`config.yaml`](config.yaml):

```yaml
extensions:
  knolo:
    type: stdio
    name: knolo
    enabled: true
    cmd: npx
    args:
      - -y
      - "@knolo/mcp@0.2.5"
      - --config
      - /absolute/knolo-mcp.json
    timeout: 300
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config (pointing at a pinned local Knowledge Image). A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` that Goose uses.

## Smoke test

The offline smoke test validates the YAML block, runs the workspace
`@knolo/mcp` server over stdio against the pinned `examples/glama` image, and
checks `initialize`, `tools/list`, `knolo_status`, `knolo_search` + receipt
creation, and that a missing config fails closed:

```sh
node examples/goose/smoke.mjs
```

## What the host sees

The extension is the same stdio server other host docs run:

```sh
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file; tool arguments cannot
set the caller.
