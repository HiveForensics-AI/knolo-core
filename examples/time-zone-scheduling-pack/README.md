# Time-zone scheduling knowledge pack

An Apache-2.0 example for agents answering questions about local-time bookings,
daylight-saving transitions and delivery retries. The source notes are original
and contain no customer data. The example was produced and tested with AI
assistance.

## Inspect the pinned example

From the repository root after building the core workspace:

```bash
npm run build --workspace @knolo/core
node examples/time-zone-scheduling-pack/check-timezones.mjs
node packages/cli/bin/knolo.mjs receipt verify examples/time-zone-scheduling-pack/artifacts/receipt.json --pack examples/time-zone-scheduling-pack/artifacts/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/time-zone-scheduling-pack/artifacts/receipt.json --pack examples/time-zone-scheduling-pack/artifacts/files.v5
```

The checked-in pin is in `artifacts/pins.json`. The example receipt omits
caller information. The query remains visible. A valid receipt establishes
integrity and replay of this query against the pinned image. It does not
establish the truth of every statement in the image.

## Rebuild and verify

Build the local workspaces first, then run the example.

```bash
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/time-zone-scheduling-pack/build-and-verify.mjs
```

The script indexes only the three files in `knowledge/`, mounts the image
through the read-only MCP server, searches for an ambiguous local time, exports
a redacted receipt, and verifies and cites it. It writes fresh files to
`artifacts/`. The receipt and timestamps can change between runs. No external
service, API key or personal directory is needed.

The boundary checks use the Node.js time-zone database. Results depend on the
installed time-zone data. The 2026 examples are specific to America/New_York.
Applications should record the selected instant and handle gaps and repeated
times explicitly.

License for the example, notes and generated artifacts is Apache-2.0, as in
the repository's LICENSE.
