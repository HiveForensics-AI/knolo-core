# pack-unicode-normalization

An original, redistributable Knolo V5 Knowledge Image about Unicode
normalization (UAX #15), built from two short CC0 source notes. It shows the
full pack workflow: build the image, mount it with the read-only MCP server,
run one query, export the portable receipt, and verify and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/forms.md` — the four forms (NFC, NFD, NFKC, NFKD) and the
  difference between canonical and compatibility normalization.
- `sources/comparison.md` — comparing canonically equivalent strings in the
  same form, the composed-vs-decomposed example, and idempotence.

Both notes are offered under CC0-1.0 and cite UAX #15.

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-unicode-normalization/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"byteSha256":"d3d8a5e7b3d0c0c04a355d62b3ef86079e8023b1db9d9a679fb1aae50f9968bc","stateRoot":"sha256-c5010c0dc85d3a633c9441022222fe5ef65415feea5fe73ac8cebdc227587af7","receiptId":"qr_09a0cf0ee1214307a8ba6cc2","integrity":"record-and-replay","decision":"allow"}
```

The build normalizes CRLF to LF in both source notes. Either checkout style
reproduces the image digest and state root. A fresh query can produce a
different receipt ID.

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
