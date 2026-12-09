# pack-http-caching

An original, redistributable Knolo V5 Knowledge Image about HTTP caching
freshness and revalidation from RFC 9111, built from two short CC0 source
notes. It shows the full pack workflow: build the image, mount it with the
read-only MCP server, run one query, export the portable receipt, and verify
and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/freshness.md` — shared and private cache lifetimes, `Expires`,
  and when heuristic freshness applies.
- `sources/revalidation.md` — `ETag`/`If-None-Match`,
  `Last-Modified`/`If-Modified-Since`, `304`, `must-revalidate`, `no-cache`,
  and `no-store`, including stale reuse when the origin is unavailable.

Both notes are offered under CC0-1.0 and cite RFC 9111.

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-http-caching/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"stateRoot":"sha256-1701d6adb9bca8f345e65c806c9d48e68d46da47a3a6fe90fbed44f3e03110c9","receiptId":"qr_88d2b9ae103c4e1a89aa3b10","integrity":"record-and-replay","decision":"allow"}
```

The smoke test checks the image SHA-256 and state root against [pin.json](pin.json).
The builder normalizes the source notes to LF so Windows and Unix checkouts
produce the same image. Each query run produces its own receipt ID.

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
