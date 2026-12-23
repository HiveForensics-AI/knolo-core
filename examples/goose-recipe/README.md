# Test a Knolo lookup through Goose

This example checks the handoff from a Goose recipe to a running Knolo stdio extension. It complements the [direct MCP smoke](../mcp-stdio-client/README.md) by running the Goose CLI itself. Use it when the server works on its own but a recipe cannot find a Knolo tool.

## Run

Install Node.js 22.13+ and the [Goose CLI](https://github.com/aaif-goose/goose/releases). Tested on macOS arm64 with Goose 1.64.0 and Node.js 22.24.0 and 26.5.0. From the repository root, run

```sh
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/goose-recipe/smoke.mjs
```

Expected output

```text
Search recipe: Goose returned the excerpt and matching receipt ID.
Status-only recipe: mount ready, search not advertised, no query receipts.
```

## What it checks

The smoke uses the existing [support policy fixture](../google_adk_python/prepare-fixture.mjs) and builds a fresh recipe and mount in a temporary directory for each case. Goose validates the recipe and launches the workspace server. Its `available_tools` list names tools as the server declares them. The provider sees names prefixed by the extension name.

| Recipe allows  | Tool advertised by Goose | Expected result                                                                                                           |
| -------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `knolo_search` | `knolo__knolo_search`    | One query for `enterprise refunds`, one 30-day excerpt, and a receipt matching the query, object ID and pinned state root |
| `knolo_status` | `knolo__knolo_status`    | Ready mount with the expected state root, no search tool advertised and no query receipt                                  |

The only HTTP listener is a temporary scripted provider bound to `127.0.0.1` on an ephemeral port. It requests the one Knolo tool advertised by each recipe, then checks the tool response. This tests tool discovery and routing, not access control. Knolo runs over stdio. The test passes an isolated Goose configuration, a placeholder API key and the local provider URL to the child. No model, user profile or real API key is required. For a search, the smoke compares the returned identifiers with the audit record. For independent receipt verification see the [receipt guide](../../docs/guides/receipt-bundle.md).

A successful `goose recipe validate` checks the file format. To confirm discovery, also inspect the tools Goose advertises during a run. On Goose 1.64.0, adding `--no-profile` to the recipe invocation omitted the recipe's extension. The smoke uses `GOOSE_PATH_ROOT` for isolation and keeps recipe extension loading enabled.

For normal usage with the published package, see [Goose configuration](../../docs/integrations/goose.md).
