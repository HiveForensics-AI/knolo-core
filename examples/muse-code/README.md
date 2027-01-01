# Muse Code

Give Meta's Muse Code a pinned local Knowledge Image over stdio. See the
[setup guide](../../docs/integrations/muse-code.md) for the published
server. The sample [mcp.json](mcp.json) is inert: it is **not** a project
`.mcp.json` and is not picked up just by opening this checkout.

## Try the local server

From the repository root, with Node.js 20+:

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/muse-code/smoke.mjs
```

After installation and build, the default smoke needs no network, model,
API key, Git or Muse installation. It substitutes the built entry point and
a temporary absolute config for the published command, then launches the
exact command and argument array from the generated project file.

The MCP SDK client checks the four read-only tools, the pinned
[Glama fixture](../glama/README.md), and the answer to `enterprise refunds`.
It fetches the full matching object, checks its ID against the query receipt
on disk and verifies that a wrong image pin prevents startup. A receipt
records retrieval, not the truth of a refund policy.

## Test Muse itself (optional)

With Git on PATH, pass the absolute path to the native Muse Code executable
to check discovery in a new, temporary Git project.

```sh
node examples/muse-code/smoke.mjs --muse "/absolute/path/to/muse"
```

On Windows, use the full path to the native `muse-bin-<version>.exe`, not
a `.cmd` or PowerShell launcher. Tested with Muse Code 1.5.5.

An echo response alone does not prove that an optional server loaded.
[host.mjs](host.mjs) requires the four fully qualified Knolo tools via
`run.toolset`. With the project file hidden, the host must reject the
missing names. With it restored, the same command must succeed. This uses
the echo provider, not a model. **Muse checks discovery; the SDK client
performs the query.** The host gets a temporary home, no inherited provider
keys and run-scoped trust for the generated project only.

Add `--keep` to either invocation to inspect the generated files. This
requires Git. Review `.mcp.json` in the printed `project` directory and
`knolo-mcp.json` one level above it. No files are added to your existing
project or Muse settings. Delete only the printed `removeAfterUse` directory
when finished; it includes the demo's local audit trail. Without `--keep`,
the smoke cleans up even on failure.
