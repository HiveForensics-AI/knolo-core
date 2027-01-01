# Pass a Knolo search hit between tRPC-Agent-Go workers

The dispatch desk moved a pickup from the east gate to the west gate.
A worker with yesterday's search result must ask for a fresh reference
before it prints the new instruction.

Run these commands from the repository root with Node.js 24 and Go 1.23 or
later. The first setup downloads npm packages and Go modules.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
go -C examples/trpc-agent-go mod download
node examples/trpc-agent-go/smoke.mjs
```

The last command runs locally without a model or API key. It prints
`Verified both search receipts. Read east, refused the old reference, then read west.`

[main.go](main.go) starts the local Knolo MCP server over stdio through
[tRPC-Agent-Go's MCP tool set](https://pkg.go.dev/trpc.group/trpc-go/trpc-agent-go/tool/mcp).
Each process exposes one tool. The search worker calls `knolo_search` and exits.
[smoke.mjs](smoke.mjs) verifies the search receipt against the mounted image
and checks that it names the same object. It passes only `imageId`, `objectId`
and `stateRoot` to the reader.

The 16-byte excerpt limit cuts through a parcel emoji, so the receipt covers
only the 14 bytes of `Dispatch PX7: `. The reader calls `knolo_get` with the
same reference on every page. It checks the byte offsets and prints only the
first newline-terminated instruction, with a limit of 32 pages. The smoke
test compares that line with the original text. The search receipt alone
cannot vouch for the later pages.

The test replaces the pack and its pins under the same mount name. The
reader must return `STATE_ROOT_MISMATCH` with empty stdout for the old
reference. A new search and read must return the west gate.
