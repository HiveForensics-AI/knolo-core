# Knolo in T3 Code

Search a pinned image in one agent session and open the same result in the
next. The setup command prints a server definition for T3 Code. It leaves
your editor and provider settings alone.

## Try the local demo

Use Node.js 20 or newer. From the repository root, install once and build
the workspace server on the machine that runs your agent.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/t3-code/prepare.mjs --demo "../knolo-t3-demo"
```

Choose a **new** directory with an existing parent outside the checkout.
The example writes `knolo-mcp.json` and creates an `audit` directory there.
The mount uses the [Glama demo](../glama/README.md), its pins and its
read-only policy. Keep this checkout in place while using the server.

Already have a [Knolo MCP config](../../packages/mcp/README.md)? Use this
instead of the last command, replacing the path with your file.

```sh
node examples/t3-code/prepare.mjs --config "../my-project/knolo-mcp.json"
```

This checks the config format and prints the launch command without writing
files. The server checks the image pins on startup. Follow the
[T3 Code setup guide](../../docs/integrations/t3-code.md) to use the result.

## Check the example offline

After the build, run the same tests that the MCP package suite runs.

```sh
node --test packages/mcp/test/t3-code.test.mjs
```

The [test](../../packages/mcp/test/t3-code.test.mjs) starts the generated
command over stdio, checks all four tools, retrieves the full refund policy
from a second process and verifies the first process's search receipt. It
also checks a stale pin, an existing directory, configuration reuse and
paths that T3 Code would expand. It needs no T3 Code installation, model
or API key.
