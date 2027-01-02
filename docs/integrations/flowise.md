# Flowise

Flowise can call the published Knolo MCP server over stdio through the
[Custom MCP](https://docs.flowiseai.com/integrations/langchain/tools/custom-mcp)
tool. The example is [`examples/flowise`](../../examples/flowise/README.md).
Knolo does not call a model and does not read an API key. An Agent run belongs
to the host.

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

npm `latest` is `@knolo/mcp@0.2.7`, which is the same pin the Langflow example
uses. The official MCP Registry still serves `0.2.4` as its latest version for
`io.github.HiveForensics-AI/knolo`. A mount without a `kar` block exposes
`knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a
`kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config
file. Tool arguments cannot set the caller.

`examples/flowise/custom-mcp.json` is the MCP Server Config JSON that the
Custom MCP tool starts. It is `command` `npx` with arguments `-y`,
`@knolo/mcp@0.2.7`, `--config`, and `/absolute/knolo-mcp.json`. It carries no
URL, no port, and no credentials, so Flowise starts one stdio process. Paste
that JSON into the node and replace the placeholder with the absolute config
path. Leave the tool or action selection empty so every tool is listed, or
select `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. The chat
model and API key are the host's. This example does not set them.

This repository does not publish a Flowise custom tool and does not ship a
Flowise chatflow export. The node starts any stdio command, so the server
config is the whole integration. A Flowise container needs Node in the image,
and the config path and the pinned image must be readable inside that
container. This repository does not ship that container. A checkout uses
command `node` with `/absolute/path/to/packages/mcp/bin/knolo-mcp.mjs` first in
the argument list, then `--config` and the absolute config path.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. The offline smoke
starts the pinned command from `custom-mcp.json`, lists the tools, and runs one
search for `enterprise refunds` against a fixture image. Each kept term is a
whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.
The smoke does not start Flowise and does not call a model.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. A
policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns
`AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root mismatch
stops the server before it accepts the MCP connection.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the
plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Node

Node 20 or newer, `@knolo/core` and `@knolo/mcp` built, and no Flowise install:

```bash
node examples/flowise/smoke.mjs
```

With no `KNOLO_MCP_CONFIG`, the smoke mounts the demo image and policy under
`examples/glama` in a temporary directory. Set `KNOLO_MCP_CONFIG` to mount an
image you already pinned, for example the fixture from
`examples/google_adk_python/prepare-fixture.mjs`.

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the
job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and
`KNOLO_MCP_ARGS` for that path. The default command is `npx` with
`@knolo/mcp@0.2.7`, taken from `custom-mcp.json`.

The smoke checks the published pin, checks that the four read-only tools are
listed and the graph tools are absent, and runs `knolo_search`. It expects the
refunds excerpt, an object id, a `sha256-` state root, a `qr_` receipt id, and
a receipt of version `openclaw-knolo-query-v1` under the audit directory. It
does not construct a Flowise model and it does not call one.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
