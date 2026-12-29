# pack-rfc3339

An original, redistributable Knolo V5 Knowledge Image about RFC 3339
timestamps, built from two short CC0 source notes. It shows the full pack
workflow: build the image, mount it with the read-only MCP server, run one
query, export the portable receipt, and verify and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/format.md` — the full-date T full-time shape, the fraction, and
  that an offset (`Z` or `+HH:MM`) is required to name an instant.
- `sources/ordering.md` — ordering by instant not text, converting to UTC
  to compare, when lexical order equals instant order, and the leap-second
  rule.

Both notes are offered under CC0-1.0 and cite RFC 3339.

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-rfc3339/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"stateRoot":"sha256-83fbb5752d32731efc2fb6318fb36bd0f8c2fcc8aec2fca2dddff2442c35bd19","receiptId":"qr_1e611321ca794df7b46bcbc8","integrity":"record-and-replay","decision":"allow"}
```

The state root identifies the pack contents. Each search produces its own
receipt ID, so a fresh run can show a different ID for the same state root.

## What a receipt means

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. `knolo receipt verify` checks the bundle against the image bytes, the
state root, and the policy root, and replays the query plan. `decision:
allow` means the policy allowed the query; it does not mean the note is
correct. A receipt is an integrity check. It does not mean a claim is
proven.

`knolo receipt cite` prints a `knolo-verified-answer-v1` object that names
the bundle hash and the pack pin. It does not cover an answer sentence.

## License

The source notes are CC0-1.0. The example code is Apache-2.0, the license of
this repository.
