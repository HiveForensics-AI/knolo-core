# Microsoft.Extensions.AI with Knolo over stdio

[Knolo.cs](Knolo.cs) is a .NET 10 file-based app. It exposes four local MCP
tools through `ChatOptions.Tools` and calls them through the same `AIFunction`
interface a chat host uses. It needs no model, API key or Hub account.

## Run the smoke test

Install the .NET 10 SDK and Node.js 24.16 or newer. Run these commands from
the repository root in PowerShell or a POSIX shell.

```sh
npm ci
npm run build --workspace @knolo/core --workspace @knolo/mcp
node examples/dotnet-ai/smoke.mjs
```

The first run restores `ModelContextProtocol.Core` 2.4.1 from NuGet. The
sample itself communicates with the local Node process over stdio. The smoke
test prepares the [two-chunk support fixture](../google_adk_python/prepare-fixture.mjs)
under a temporary path containing spaces and removes it on exit.

A successful run prints a JSON object containing `imageId` set to
`support-policy`, a `qr_` receipt ID, the four tool names and `modelCalled`
set to `false`. The receipt ID varies between runs.

## What the host checks

1. Discover the tools and expose only `knolo_status`, `knolo_verify`,
   `knolo_search` and `knolo_get`. Keep the MCP client alive while using them.
2. Check that the support mount is ready and that its image verifies.
3. Search for `enterprise refunds` and match the returned hit to its receipt.
   Pass the original state root into `knolo_get` so a changed mount cannot
   silently supply a different revision. Compare the retrieved text with the
   fixture and exercise a second search with zero hits.
4. Read the query receipt from the audit directory and compare its ID, state
   root and hit count with the response and fixture. This checks the audit
   output. It does not verify the truth of the document.

To use the tools in your own .NET host, reuse the transport and discovery
code in [Knolo.cs](Knolo.cs). Supply absolute paths to the built server and
your [pinned MCP config](../../packages/mcp/README.md). Pass the resulting
`ChatOptions` to your `IChatClient` while the MCP client is in scope. The
support-policy assertions belong to the smoke test. Replace them with your
own application logic and handle tool errors before reading structured data.
