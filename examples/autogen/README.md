# autogen

One [AutoGen / AG2](https://microsoft.github.io/autogen/stable/reference/python/autogen_ext.tools.mcp.html)
Python process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4`
using `autogen_ext.tools.mcp` (`StdioServerParams` and `mcp_server_tools`).
The server is stdio only. The host owns the model. This example does not call
one, and it does not read an API key.

The fixture has no pinned graph, so the server exposes `knolo_search`,
`knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is
true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A
receipt is an integrity check. It does not mean a claim is proven. A policy
denial returns `ACCESS_DENIED`. An unwritable audit directory returns
`AUDIT_UNAVAILABLE` and no hits.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms
shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built.
Python 3.11 or newer:

```bash
python -m pip install -r examples/autogen/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/autogen/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and
`knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and
`KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, verifies the pinned image via `knolo_verify`,
searches for `enterprise refunds` (`knolo_search`), reads the cited chunk with
`knolo_get`, asserts a `qr_` receipt id and `sha256-` state root, and confirms
that an unwritable audit directory returns `AUDIT_UNAVAILABLE`. It does not
call a model.

A host that does call a model passes the loaded `tools` list to
`AssistantAgent(..., tools=tools)`. That call stays outside this repository.

The integration page is
[docs/integrations/autogen.md](../../docs/integrations/autogen.md). Server
config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
