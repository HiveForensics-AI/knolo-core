# Read a pinned Knolo image from Eino (Go)

[reader.go](reader.go) connects a [CloudWeGo Eino](https://github.com/cloudwego/eino)
application to the local Knolo MCP server over stdio. The application can verify
the mounted image through the Go MCP SDK. Only `knolo_search` and `knolo_get`
are passed to Eino's tool node. The mount policy determines what each tool can read.

## Run the smoke tests

Use Node 24.16 or newer, npm and Go 1.25 or newer on your PATH. From the
repository root, build the local server and run the example.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
go -C examples/eino test -count=1 -v ./...
```

The first run downloads dependencies. After building, repeat just the Go
command to run against the local server. Use `-count=1` so changes to the
Node server are exercised even if the Go files haven't changed.

The [tests](reader_test.go) supply Eino assistant messages directly. No model,
API key or hosted service is needed. Each test creates a [temporary V5 image](fixture.mjs)
with two fictional support policies, a read policy and a pinned mount.
Go cleans up the server and temporary files after the test.

- `TestPinnedReader` verifies both pins, checks that the tool node cannot call
  `knolo_verify`, then searches for the return window. It matches the search
  receipt on disk to the selected object. The first 16-byte page ends at
  byte 14, before a four-byte emoji. Advancing to the returned `end` preserves
  the emoji and Chinese text. Reading with a different state root must fail
  with `STATE_ROOT_MISMATCH`.
- `TestSearchRequiresAudit` puts a regular file where the audit directory
  should be. Eino must return a server tool error with `AUDIT_UNAVAILABLE`
  and no result messages.

## Use the reader in an Eino application

Use a trusted server entry point and [mount configuration](../../packages/mcp/README.md).
Keep the session open until the last tool call finishes. Inside this example
module the reader's import path is `example.com/knolo/eino` (package `knolo`).
For a single turn, an application can use:

```go
func read(ctx context.Context, entryPoint, configPath string, msg *schema.Message) ([]*schema.Message, error) {
    session, err := knolo.Connect(ctx, entryPoint, configPath)
    if err != nil {
        return nil, err
    }
    defer session.Close()
    tools, err := knolo.ReaderTools(ctx, session)
    if err != nil {
        return nil, err
    }
    node, err := compose.NewToolNode(ctx, &compose.ToolsNodeConfig{Tools: tools})
    if err != nil {
        return nil, err
    }
    return node.Invoke(ctx, msg)
}
```

For a successful call, decode `structuredContent` from the tool message's
`Content`. Carry the hit's `imageId`, `objectId` and `stateRoot` into reads.
The example requests a known byte range and checks that every page advances
within it. A verified pin and a matching receipt establish integrity and
provenance. They cannot tell you whether a policy is correct.
