# Zencoder MCP example

Connect Zencoder's VS Code or JetBrains agent to an explicitly pinned local Knolo Knowledge Image. The [host's MCP configuration guide](https://docs.zencoder.ai/features/mcp-deep-dive) documents these stdio `command` and `args` fields. No new transport, hosted proxy, model call or API key is needed by Knolo.

Start with an existing read-only `knolo-mcp.json` and absolute image and policy paths and an explicit absolute `auditDir` (see [pack share and mount](../../docs/guides/pack-share-mount.md)). Generate a reviewable VS Code settings fragment:

```sh
node examples/zencoder/prepare-settings.mjs /absolute/knolo-mcp.json
```

The generator streams the image byte pin locally (no full-image buffering), checks that each mount refers to an absolute policy file, refuses `autoRebuild`, preserves spaces in arguments, and prints JSON only. It does not sign a state root or replace the runtime's verification. You can optionally pass a **strict JSON** existing-settings copy to merge without replacing a preexisting `knolo` server; it refuses malformed input. Do not redirect the output into the file being read, and do not share settings containing credentials. VS Code JSONC with comments is not accepted by this optional merge; copy the generated server entry manually instead.

- VS Code: merge the `zencoder.mcpServers.knolo` property from [settings.example.json](settings.example.json) or generator output into your workspace/user settings. Never overwrite unrelated configured MCP servers.
- JetBrains: in Settings → Tools → Zencoder → MCP Servers use the contents of the `zencoder.mcpServers` object as the server map (without the VS Code wrapper).

Allow the four Knolo tools through the IDE's normal tool approval mechanism; the example does not disable prompts or add trusted tools. First call `knolo_verify`, then `knolo_search` using `enterprise refunds` against the Glama demonstration fixture, `knolo_get` for one returned object at its state root, and keep the receipt id. See [receipt bundles](../../docs/guides/receipt-bundle.md). Receipts establish integrity of a query against a pin, not truth of the answer.

## Smoke (published server, no IDE/model)

Requires Node.js 20+ and npm/npx. The smoke was executed on macOS arm64 with Node 26.9.0 and npm 11.19.1; no Windows smoke or live IDE verification is claimed. The first invocation needs npm packages cached (or network access to fetch the pinned package). For repeatable offline execution, point `npm_config_cache` at a dedicated cache, run once to populate it, then run again with `npm_config_offline=true`. Run:

```sh
node examples/zencoder/smoke.mjs
```

The smoke executes the actual generated Zencoder `command`/`args` against the repository's pinned Glama fixture from a temporary working directory containing spaces, tests config merging without overwriting, initializes MCP, verifies status/pin, searches and gets evidence, checks the persisted audit receipt and confirms both config generator and runtime reject a mismatched image pin. It also confirms missing config fails before serving. No Zencoder IDE is installed or logged in by the smoke; its documented settings contract and published server execution are exercised, not the live UI.

Apache-2.0, AI-assisted integration example; reviewed by executing the local smoke, no claim of independent human review.
