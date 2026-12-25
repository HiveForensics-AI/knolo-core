# GitHub Copilot CLI

MCP server config for [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli).
The Knolo server runs over stdio and does not need an API key. With a local
model the whole setup also works without a network.

## Configuration

Copilot CLI reads MCP servers from `~/.copilot/mcp-config.json`. On Windows the
path is `%USERPROFILE%\.copilot\mcp-config.json`. The sample is
[`mcp-config.json`](mcp-config.json):

```json
{
  "mcpServers": {
    "knolo": {
      "type": "local",
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "tools": ["knolo_search", "knolo_get", "knolo_verify", "knolo_status"]
    }
  }
}
```

This command writes the same entry:

```bash
copilot mcp add knolo \
  --tools knolo_search,knolo_get,knolo_verify,knolo_status \
  -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of your Knolo MCP
config, which points at a pinned local Knowledge Image. `npx` and Node 20+ must
be on the `PATH` Copilot uses. The server does not listen on a port.

## Ask a question

```bash
copilot -p "Search Knolo: when are enterprise refunds available? Name the receipt id." \
  --allow-tool knolo
```

An interactive session asks before the first call. A run with `-p` cannot ask,
so without `--allow-tool knolo` the call is denied and Copilot answers without
the image. To allow the search only, use `--allow-tool 'knolo(knolo_search)'`.

## When the server does not start

A missing config, a relative path, or a wrong pin stops the Knolo server.
Copilot does not stop. It prints `MCP servers: 1 failed (knolo)` and answers
without the image. Run `/mcp` to see the state. The reason, for example
`Image glama-demo does not match its SHA-256 pin.`, is in `~/.copilot/logs`.

With `-s` Copilot does not print that line either. A script should therefore
check that the answer names a `qr_` receipt and that this receipt is in the
`auditDir` of the Knolo config.

## Without a network

Copilot CLI can use a local model, and `COPILOT_OFFLINE` stops its own network
access. For Ollama:

```bash
export COPILOT_OFFLINE=true
export COPILOT_PROVIDER_BASE_URL=http://127.0.0.1:11434/v1
export COPILOT_MODEL=<a local model that can call tools>
copilot
```

The question, the model, the Knowledge Image, and the receipts then stay on one
computer. Run the `npx` command of the config once while the network is up, so
that npm has the package.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/copilot-cli/smoke.mjs
```

`smoke.mjs` mounts the pinned demo image in [`examples/glama`](../glama/README.md).
It checks that the sample names exactly the tools that the server has, that a
search returns the right text and writes its receipt, and that a missing config
and a wrong pin stop the server.

With `COPILOT_CLI` it also runs the real Copilot CLI:

```bash
npm install --global @github/copilot
COPILOT_CLI=copilot node --test examples/copilot-cli/smoke.mjs
```

The CLI runs offline with a scripted model on `127.0.0.1` and with its own
temporary home. The test needs no GitHub account. It checks the answer and the
receipt, a run without `--allow-tool`, and a run with a wrong pin. It passed
with Copilot CLI 1.0.129 on Windows 11 and on Linux, there with the network
turned off.

## Tools

Without a `kar` block the server exposes the four tools in the sample. A mount
with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. Add their names to `tools` to use them.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [GitHub Copilot CLI integration](../../docs/integrations/copilot-cli.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
