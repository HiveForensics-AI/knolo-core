# LangChainGo with Knolo over stdio

Refs #294 · Lane 2 · Apache-2.0

Call Tools(ctx, session) and expose the returned tools through Agent.GetTools. The adapter accepts JSON objects and returns structured results encoded as JSON. A deterministic one-step planner exercises agents.NewExecutor without a model. The test also rejects arrays and checks cancellation before dispatch.

From the repository root on Linux with Node 24 and Go 1.26:

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
cd examples/langchaingo
go test -v -count=1
```

Dependencies require downloads. The smoke needs no model credentials or network.
It exports a synthetic skills-only image into a temporary home, checks
`knolo_status` and `knolo_verify`, searches DX619 with `knolo_search`,
then retrieves the exact chunk through `knolo_get`. It checks the object ID,
receipt ID and state root, accepts the original cobalt tag quote and rejects
the silver variant. This checks text and provenance only.

Passed with workspace and npm @knolo/mcp 0.2.7 on Linux. Both sessions
succeeded around an intentional SHA-256 mismatch (expect IMAGE_INVALID).
All three server processes exited. Set MCP_BIN to an absolute path to a
trusted knolo-mcp.mjs to repeat with a separate installation.

TestPeer supplements the stdio test with an in-memory MCP SDK server.
It blocks an active search until cancellation and checks both client and
server observation. It also tests an isError response, a missing required
method and filtering an unrelated method.
