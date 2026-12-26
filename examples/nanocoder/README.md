# Reopen a pinned passage in Nanocoder

Keep a reference to a source across sessions without saving the chat.
The [integration guide](../../docs/integrations/nanocoder.md) explains how to
connect Nanocoder using the [project entry](./mcp.json).

## Run the offline example

From the repository root with workspace dependencies installed, use Node 20
or newer. To use the Nanocoder CLI itself, use Node 22 or newer.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/nanocoder/smoke.mjs
```

The smoke test runs the workspace MCP server over stdio. It does not launch
Nanocoder, call a model, download packages or read your project's MCP settings.

1. Check the project entry and confirm the server rejects an empty config path.
2. Mount the [Glama demo](../glama/README.md) in a temporary directory. Check
   tool visibility in plan mode using the read-only annotations. Search for
   `enterprise refunds` and match the 30-day passage to its local query receipt.
3. Start a fresh server, verify the image and try a bookmark with a different
   state root. Expect `STATE_ROOT_MISMATCH`. Reopen the original bookmark and
   compare its text with the first search result.
4. Mount a temporary image with a 14-day refund window under the same image ID.
   Restart the server. The original, unedited bookmark must now fail with
   `STATE_ROOT_MISMATCH`. Search again and reopen the new 14-day passage.

The test reads the text blocks Nanocoder uses and checks them against the
structured results. It removes the temporary image, config and receipts on exit.
