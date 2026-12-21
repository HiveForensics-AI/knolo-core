# Qwen Code

MCP server config for [Qwen Code](https://github.com/QwenLM/qwen-code), the
open-source terminal coding agent. The server runs over stdio and does not need
an API key. Qwen Code owns the model; Knolo only answers with pinned, local
Knowledge Image hits.

## Configuration

Qwen Code reads stdio MCP servers from `mcpServers` in its `settings.json`
(user scope: `~/.qwen/settings.json`). The sample is
[`settings.json`](settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

The same entry can be written by the CLI, which is what we checked against
`qwen-code` 0.30.0:

```bash
qwen mcp add knolo npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json --scope user
```

`qwen mcp add` writes the `mcpServers.knolo` block above into
`~/.qwen/settings.json`. `--scope project` writes to `.qwen/settings.json` in the
current workspace instead.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
that points at a pinned local Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` Qwen Code uses. The server does
not listen on a port and there is no remote URL.

## Install as an extension

Qwen Code also accepts Gemini CLI extensions, so the repository can be
installed as a one-command extension instead of editing `settings.json`.

```bash
qwen extensions install https://github.com/HiveForensics-AI/knolo-core
```

This was verified on `qwen-code` 0.30.0 (Linux, Node 22): the CLI reports
`You are installing an extension from Gemini. Some features may not work
perfectly with Qwen Code.`, shows the bundled `knolo` MCP server, and asks for
the extension setting **Knolo MCP config** — the absolute path described above.
After that, `qwen extensions list` shows:

```
✓ knolo (0.2.4)
 Source: https://github.com/HiveForensics-AI/knolo-core (Type: git)
 Origin: Gemini
 MCP servers:
  knolo
```

The extension bundles [`gemini-extension.json`](../../gemini-extension.json)
with the same `@knolo/mcp@0.2.4` pin. The settings prompt needs a terminal, so
an unattended install has to answer it or pre-seed the setting; the
`settings.json` route above needs no prompt.

The Claude Code marketplace route
(`qwen extensions install <marketplace-url>:knolo`) was not tested here. Treat
it as unverified until someone runs it against a named Qwen Code version.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Tool
arguments cannot set the caller, the image, or the policy.

`knolo_search` writes a query receipt before it returns hits, and each hit
carries an object id and the image state root. A receipt is an integrity check.
It does not mean a claim is proven.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qwen-code/smoke.mjs
```

`smoke.mjs` runs offline. It checks that `settings.json` defines
`mcpServers.knolo` with the pinned server and an absolute `--config` path, that
this README documents the same command and the tested CLI version, then mounts
the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary
`knolo-mcp.json` and drives `initialize`, `tools/list`, `knolo_status`, and
`knolo_search`. It also checks that a missing config exits before serving and
that the search wrote a `qr_` receipt. It does not install the Qwen Code app.

## Related

- [Qwen Code integration](../../docs/integrations/qwen-code.md)
- [Gemini CLI](../gemini/README.md) and [`gemini-extension.json`](../../gemini-extension.json)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
