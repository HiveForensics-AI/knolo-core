# Read a Knolo query receipt in an MCP App

An agent cited a test failure. Which part of the source did the search actually
return? This [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview)
example opens the returned excerpts in the conversation. Page through the
byte ranges and check their object IDs before choosing what to show the model.

## Try it offline

Use Node 22.14 or newer. From the repository root, install dependencies and
build the two local packages. After installation the tests need no network,
account, API key or model.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
cd examples/mcp-app-receipt-reader
npm ci
npm test
```

The default test connects an MCP client to the local server over stdio.
It reads the HTML resource and checks the excerpts against the
[Windows CI pack](../windows-node-ci-pack/README.md). It also checks an
empty result, a changed receipt and a mismatched image.

For a browser test, install Chromium once and run the optional check from
this directory. In PowerShell, set `$env:KNOLO_BROWSER_TEST = '1'` before
`npm test`.

```sh
npx playwright install chromium
KNOLO_BROWSER_TEST=1 npm test
```

The test loads the server's HTML into a sandboxed iframe, completes the
SDK's `AppBridge` handshake and navigates to the second excerpt. A local
test handler records the context update. It sends nothing to an AI service.

## Open the example in a host

For a stdio client using `mcpServers`, replace `/path/to/knolo-core` in all
three paths. Use the absolute path to Node if it is outside the host's PATH.

```json
{
  "mcpServers": {
    "knolo-receipt-reader": {
      "command": "node",
      "args": [
        "/path/to/knolo-core/examples/mcp-app-receipt-reader/server.mjs",
        "/path/to/knolo-core/examples/windows-node-ci-pack/verification/search.receipt.json",
        "/path/to/knolo-core/examples/windows-node-ci-pack/verification/skills.v5",
        "sha256-73206a322884277fd4cb74470ff1014d965c1f78f2165e14f7823710065569b7"
      ]
    }
  }
}
```

Call `review_knolo_receipt` with `{}`. The public example returns three
excerpts. The second shows lines 6–11 of the Windows line endings guide.
Open **Receipt and source IDs** to compare the pins with the
[committed citation](../windows-node-ci-pack/verification/search.cite.json).

## What is checked and shared

- Choose a [portable query receipt](../../docs/guides/receipt-bundle.md),
  its V5 image and the `bundleSha256` from a
  [trusted citation](../../docs/guides/verified-answer.md). Obtain the
  citation independently of the files under review. Even reformatting the
  receipt changes its digest. This matters for redacted receipts where
  the original record digest was removed.
- The server uses `citeReceiptBundle` to verify the image and replay the
  query and policy. It reads only the recorded `returned` ranges for
  display. A range starts at the first included byte and ends just past
  the last. The example accepts at most 40 UTF-8 ranges totaling 64 KiB.
  Replay establishes integrity. A reader still needs to assess the claim.
- The host receives the excerpts and pins in tool-result `_meta`. Use
  a host you trust with that data. Regular text content contains only
  the receipt ID, policy outcome, count and a reminder about integrity.
  A client without Apps support can display that summary.
- Hosts that support text context updates show **Use excerpt in next
  prompt**. Selecting it calls `updateModelContext` with the current excerpt,
  byte range, object ID and verification details. The latest choice replaces
  the prior one. Browsing alone never updates the model context.
