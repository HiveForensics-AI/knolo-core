# Continue with a local Knolo image

Give Continue in VS Code or JetBrains a read-only search tool and a receipt
for every query. This [workspace block](knolo.yaml) passes the config path
through `KNOLO_MCP_CONFIG`. The [integration guide](../../docs/integrations/continue.md)
uses the equivalent `--config` flag. Choose one registration.

## Connect the extension

1. Open your project in VS Code or a JetBrains IDE with Continue installed.
   Check that the IDE can find Node.js 20+ and `npx` on its PATH. The first
   `npx` launch may download the pinned package. Knolo uses stdio and needs
   no port or API key.
2. Prepare a local `knolo-mcp.json`. To try the
   [demo image](../glama/README.md), copy the following JSON and replace
   `/work/knolo-core` with your checkout path and `/work/knolo-audit` with
   an existing writable directory outside your repository. For another
   image, use its own policy, principal and both publisher pins.

   ```json
   {
     "agentId": "continue",
     "auditDir": "/work/knolo-audit",
     "mounts": [
       {
         "id": "demo",
         "path": "/work/knolo-core/examples/glama/demo.v5",
         "sha256": "69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558",
         "stateRoot": "sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e",
         "policyPath": "/work/knolo-core/examples/glama/policy.json",
         "agents": ["continue"],
         "principal": "mcp:reader"
       }
     ]
   }
   ```

3. Save the following as `.continue/mcpServers/knolo.yaml` in the open
   workspace. Replace the placeholder with the absolute path to the JSON.
   Use forward slashes on Windows, for example `'C:/Dev Tools/knolo-mcp.json'`.
   On macOS or Linux use a full path such as `/opt/knolo/knolo-mcp.json`.
   Keep paths with spaces quoted and avoid `~`. See Continue's
   [MCP setup](https://docs.continue.dev/customize/deep-dives/mcp) and
   [configuration reference](https://docs.continue.dev/reference).

   ```yaml
   name: Knolo
   version: 0.0.1
   schema: v1
   mcpServers:
     - name: Knolo
       type: stdio
       command: npx
       args: ['-y', '@knolo/mcp@0.2.4']
       env:
         KNOLO_MCP_CONFIG: /absolute/knolo-mcp.json
   ```

4. Reload Continue and select **Agent** mode with a tool-capable model.
   Ask it to run `knolo_status`, check the state root, then use
   `knolo_search` for `policy`. Ask for the object ID and receipt ID.
   Use `knolo_get` with the hit's image ID, object ID and state root, then
   `knolo_verify` on that image. Look for `qr_*.json` in the audit directory.

If the server fails to start, check the absolute path and compare both
pins with [pins.json](../glama/pins.json). See the
[server configuration](../../packages/mcp/README.md) for mount settings.
An unwritable audit directory prevents search from returning hits.

## Reproduce offline

From a checkout with workspace dependencies installed, build once and run
the test from the repository root on Windows, macOS or Linux.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/continue/smoke.mjs
```

[The smoke test](smoke.mjs) reads the exact YAML layout above, including
the placeholder. Edit the copy in your workspace. It substitutes the built
workspace executable for `npx -y @knolo/mcp@0.2.4` and a temporary config for
the placeholder. It runs a real stdio handshake without opening the IDE,
installing packages or contacting a model or registry. Set `KNOLO_REPO_ROOT`
to the built checkout if running from an external copy.

The test creates its own two-note V5 image, deny-by-default policy and audit
directory. It gets the matching note and exports the recorded search with
`knolo receipt export --redact`. It verifies and cites the bundle, changes the
query plan, and checks that both CLI commands refuse it. Temporary files are
removed on success or failure.

```text
Continue | @knolo/mcp@0.2.4 | stdio | KNOLO_MCP_CONFIG
PASS read-only tools: knolo_get, knolo_search, knolo_status, knolo_verify
PASS startup rejected relative, missing and invalid configs and both wrong pins
PASS live image change rejected, original image restored
PASS redacted receipt verified and cited, edited query rejected by both
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0
