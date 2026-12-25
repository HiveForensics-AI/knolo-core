# open-webui

[Open WebUI](https://docs.openwebui.com/features/extensibility/mcp/) talks to MCP servers over Streamable HTTP. `@knolo/mcp@0.2.6` is stdio only, so this example puts [mcpo](https://github.com/open-webui/mcpo) 0.0.22 in front of it. mcpo is the process that listens. Knolo does not listen on a port. The host owns the model. This example does not call one, and it does not read a model API key.

Bind mcpo to `127.0.0.1` and set an API key. Open WebUI then adds `http://127.0.0.1:8000` as an OpenAPI tool server, not as an MCP Streamable HTTP server.

```bash
python -m pip install -r examples/open-webui/requirements.txt
export MCPO_API_KEY=set-a-private-api-key
mcpo --host 127.0.0.1 --port 8000 --api-key "$MCPO_API_KEY" --strict-auth -- \
  npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config that points at a pinned local Knowledge Image. A missing or relative path fails closed. In Open WebUI, open Settings, then Integrations, then External Tool Servers. Add a connection with type OpenAPI, URL `http://127.0.0.1:8000`, and bearer auth using the same API key.

When Open WebUI runs in another container, that container cannot use the host's `127.0.0.1`. Run mcpo with `--host 0.0.0.0` inside its own container, keep the API key, and do not publish the port on a public interface. Point Open WebUI at the container address, such as `http://mcpo:8000`. Mount the image and `knolo-mcp.json` and use in-container absolute paths.

A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the bridge exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.11 or newer:

```bash
python -m pip install -r examples/open-webui/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="$(node -p 'JSON.stringify([path.resolve("packages/mcp/bin/knolo-mcp.mjs")])')"
python examples/open-webui/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead. The smoke binds mcpo to `127.0.0.1` on a free port, calls `knolo_status` and `knolo_search`, and checks that the query receipt file is `openclaw-knolo-query-v1`. A call without the API key gets HTTP 401. The smoke does not call a model.

The integration page is [docs/integrations/open-webui.md](../../docs/integrations/open-webui.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
