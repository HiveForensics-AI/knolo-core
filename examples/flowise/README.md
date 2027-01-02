# flowise

One [Flowise](https://docs.flowiseai.com/integrations/langchain/tools/custom-mcp)
Custom MCP tool reads a pinned Knolo V5 Knowledge Image through
`@knolo/mcp@0.2.7`. The server is stdio only. The host owns the model. This
example does not call one, and it does not read an API key.

`custom-mcp.json` is the MCP Server Config JSON that the Custom MCP node
starts. It is `command` `npx` with arguments `-y`, `@knolo/mcp@0.2.7`,
`--config`, and `/absolute/knolo-mcp.json`. It carries no URL, no port, and no
credentials. The fixture has no pinned graph, so the server exposes
`knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

This repository does not publish a Flowise custom tool or a Flowise chatflow
export. The example ships the server config that the node reads, plus an
offline smoke. Flowise is not installed in this repository's continuous
integration, so the smoke starts the same pinned command the node starts. It
does not open the Flowise canvas.

Verification checks the image pin and the policy. It does not decide that a
claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were
met. A receipt is an integrity check. It does not mean a claim is proven. A
policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns
`AUDIT_UNAVAILABLE` and no hits.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms
shorter than 3 characters are dropped.

## Add the tool in Flowise

1. Build or reuse a `knolo-mcp.json` whose image, policy, and audit paths are
   absolute. The fixture command is in the next section.
2. Add a Custom MCP tool to the chatflow and paste
   `examples/flowise/custom-mcp.json` into its MCP Server Config field.
3. Replace `/absolute/knolo-mcp.json` with that config path.
4. Leave the tool or action selection empty so every tool is listed, or select
   `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.
5. Leave the chat model and API key alone until the host chooses a model. This
   repository does not run that step.

`npx` needs Node on the host. A Flowise container needs Node inside the image,
and the config path must be readable there. This example does not add a
container. For a checkout, set the command to `node` and put
`/absolute/path/to/packages/mcp/bin/knolo-mcp.mjs` first in the argument list,
then `--config` and the absolute config path. The config path stays on the
argument list. It is not an environment variable.

The integration page is [docs/integrations/flowise.md](../../docs/integrations/flowise.md).
Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

## Run the offline smoke

From the repository root, with `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/flowise/smoke.mjs
```

With no `KNOLO_MCP_CONFIG`, the smoke mounts the two-chunk demo image and its
deny-default policy under `examples/glama` in a temporary directory. It starts
the command from `custom-mcp.json` with that config path. To start a local
checkout or an image you already pinned:

```bash
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
node examples/flowise/smoke.mjs
```

On Windows, `npx` is `npx.cmd`, which a stdio spawn without a shell does not
find. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` there.

Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server
instead:

```bash
npx -y @knolo/mcp@0.2.7 --config "$KNOLO_MCP_CONFIG"
```

The smoke checks the published pin in `custom-mcp.json`, starts the server, and
checks that it lists exactly the four tools and no graph tool. It then searches
for `enterprise refunds`. It expects the refunds excerpt, an object id, a
`sha256-` state root, a `qr_` receipt id, and an `openclaw-knolo-query-v1`
receipt under the audit directory. It does not construct a Flowise model and it
does not call one.

---

## License

Apache-2.0
