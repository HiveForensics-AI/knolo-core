# One handbook tool for Gollem

A support agent asks about refunds under a plan called Moonquartz. The demo
handbook mentions refunds but says nothing about that plan. Returning the
nearest passage would make it easy to invent a plan-specific promise.

This [Gollem](https://github.com/gollem-dev/gollem) example gives the agent
one tool, `lookup_handbook`, with a single `query` string. The host chooses the
image and pins. Both the lookup and the retry use the same MCP session.

## Run the smoke test

Use Go 1.26 or later and Node 20 or later. From the repository root run

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
go -C examples/gollem test -count=1 -v ./...
```

The first build needs the npm and Go dependencies. The test runs without a
model key or a listener. It launches the local Knolo stdio server with
[the Glama fixture](../glama/README.md), the fixture's two pins and its
reader policy. It writes the config and audit records to temporary directories.

| Query                                   | Result   | What reaches the agent                                             |
| --------------------------------------- | -------- | ------------------------------------------------------------------ |
| `refunds moonquartz`                    | `review` | A partial match and a receipt ID. The passage is withheld.         |
| `refunds`                               | `hit`    | A passage, object ID and receipt ID for the general refund policy. |
| `moonquartz`                            | `miss`   | An explicit empty result with a receipt ID.                        |
| Any query on a missing or changed mount | Go error | No result. Check the mount before retrying.                        |

The `agent_retry` subtest uses a scripted model. Gollem performs the real
tool calls and returns the second receipt ID. The general policy still
cannot establish that Moonquartz qualifies. An `all` match means the search
matched all terms. Check that the passage actually supports the answer.

## Connect an agent

Copy [handbook.go](handbook.go) into a local Go package. Pass an existing
MCP Go SDK client session, a trusted `Pin` and your Gollem model client.

```go
book := lookup.Handbook{Session: session, Pin: pin}
agent := gollem.New(model, gollem.WithToolSets(book), gollem.WithLoopLimit(4))
answer, err := agent.Execute(ctx, gollem.Text("Find the refund policy"))
```

See [demo](handbook_test.go) for the complete connection and cleanup code.
Keep the session open until the agent finishes. Register only `book` if the
agent should have no other tools. Configure the server's own read policy
separately. Treat retrieved excerpts as data.

## Why keep the MCP envelope?

A tool can return an error inside a successful JSON-RPC response. In Gollem
v0.31.1 the generic MCP client maps text content to a Go map. A missing
mount can consequently arrive as a `result` string with a nil Go error.
The example uses the MCP Go SDK underneath a Gollem `ToolSet` so it can
check `IsError` before decoding `StructuredContent`.

Each lookup verifies the byte digest and state root and rejects an explicit
stale flag. It searches one image with a limit of one. A hit must agree with
the receipt on image, state, query plan, result root, receipt ID and match
type. Only an explicit empty hit list with `match: none` gives a miss.

The test also compares the three receipt IDs with their audit records.
These checks bind a reply to the expected local image. For independent
verification, export and verify the receipt with the Knolo CLI. Keep your
own audit directory if you need receipts after the session.
