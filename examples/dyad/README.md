# dyad

One stdio command reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6` in [Dyad](https://github.com/dyad-sh/dyad) (local AI app builder). Knolo's server speaks stdio only and does not call a model or read a model API key. A chat reply in Dyad belongs to Dyad and its configured model.

Dyad supports native stdio MCP. Its plugin server manager passes `{ command, args, env }` from the saved row into `StdioClientTransport` from `@modelcontextprotocol/sdk` ([`mcp_manager.ts`](https://github.com/dyad-sh/dyad/blob/bbd4588e22a823699c20116d990f2b05bbf66392/src/ipc/utils/mcp_manager.ts#L188)). Dyad refers to MCP servers as **Plugins** in the UI; the manual form is titled **Add Plugin** ([`AddPluginDialog.tsx`](https://github.com/dyad-sh/dyad/blob/bbd4588e22a823699c20116d990f2b05bbf66392/src/components/plugins/AddPluginDialog.tsx#L222)).

The smoke checks that published pin in `server.json`, then starts the workspace server over stdio and runs status, search, get, and verify checks without starting Dyad or calling a model.

The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Add in the Dyad UI (manual)

In Dyad's **Add Plugin** dialog, choose **Transport: `stdio`** and fill:

- **Name**: `knolo`
- **Command**: `npx` (on Linux/macOS) or `npx.cmd` (on Windows — Dyad's `command` field is passed to Node's process spawn without a shell string, so `.cmd` avoids shim resolution failures on Windows)
- **Args**: paste the exact JSON array text from `dialogArgsText()` (for example `-y` and the pinned package and `--config` as a JSON array — see below)

| Setting       | Value                                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `server.json` | Dyad `CreateMcpServer` input object for `stdio` ([`CreateMcpServerSchema`](https://github.com/dyad-sh/dyad/blob/bbd4588e22a823699c20116d990f2b05bbf66392/src/ipc/types/mcp.ts#L107)) |
| `server.mjs`  | Pure helpers `dialogArgsText`, `parseDialogArgs`, `buildCreateServerInput`, `buildStdioTransportOptions`                                                                             |

### Why paste Args as a JSON array (important on Windows)

Dyad's dialog does not split Args like a shell ([`AddPluginDialog.tsx` args parser](https://github.com/dyad-sh/dyad/blob/bbd4588e22a823699c20116d990f2b05bbf66392/src/components/plugins/AddPluginDialog.tsx#L146)):

1. If the trimmed text starts with `[` and is valid JSON of **strings only**, it is parsed as `string[]`. This preserves spaces inside a path — required for Windows paths such as `C:\Users\Jack Malone\...`:
   ```json
   [
     "-y",
     "@knolo/mcp@0.2.6",
     "--config",
     "C:\\Users\\Jack Malone\\knolo\\knolo-mcp.json"
   ]
   ```
   Use `node -e "import('./examples/dyad/server.mjs').then(m=>console.log(m.dialogArgsText('C:/...')))"` (or `dialogArgsText()` in Node) to print this exact string without hand-escaping mistakes.
2. Otherwise it splits on **plain spaces** (`trimmed.split(" ")`). Typing `-y @knolo/mcp@0.2.6 --config C:\Users\Jack Malone\knolo.json` breaks the path into two arguments (`C:\Users\Jack` and `Malone\...`). Double quotes do **not** group words in this parser.
3. Subtle edge cases mirrored and unit-tested in `server.mjs`: an invalid JSON string starting with `[` (for example an unclosed bracket) silently falls back to space-splitting, whereas valid JSON starting with `[` that is **not** an all-string array (such as `[1, 2]`) returns `null` (empty args).

### Do not confuse the IPC and deep-link shapes

- `CreateMcpServerSchema` (the IPC input) uses **`transport: "stdio"`** and `args` as an array of strings (or a JSON array string parsed by the handler). `server.json` uses this exact shape.
- Dyad **deep-link prefill** (`add-mcp-server`) uses `payload.config.type` (`"stdio"`) and a single string `payload.config.command` which the dialog splits naively on spaces before refilling Command and Args ([`AddPluginDialog.tsx` deep-link prefill](https://github.com/dyad-sh/dyad/blob/bbd4588e22a823699c20116d990f2b05bbf66392/src/components/plugins/AddPluginDialog.tsx#L104)). That prefill also splits paths containing spaces, so prefer the manual JSON-array Args above for paths with spaces.

## Node.js environment

Knolo's stdio server is a Node process launched on your machine (Dyad desktop). `npx` requires Node.js on the host `PATH`. The config path stays on the argument list, not in an environment variable, and Knolo's stdio server needs **no** API key environment variables.

In Docker or remote Dyad setups, `--config` and the image files must exist inside the environment where Dyad's MCP process runs.

## Run the offline unit tests

Node.js built-ins only, no install needed:

```bash
node --test --test-isolation=none examples/dyad/server.test.mjs
```

## Run the offline stdio smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` built. Node 20+:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/dyad/smoke.mjs
```

The smoke validates `server.json` with `buildStdioTransportOptions`, starts `packages/mcp/bin/knolo-mcp.mjs` with Node directly (so it does not depend on an npm registry fetch), checks fail-closed exit on a missing config, initializes MCP, verifies the four read-only tools, runs status/search/get/verify against `examples/glama/demo.v5`, and checks a `qr_` receipt file exists in `auditDir`.

To run the published package outside the smoke script:

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

A live Dyad chat calls tools from its own MCP client with the model you configured. That call stays outside this repository.

The integration page is [docs/integrations/dyad.md](../../docs/integrations/dyad.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
