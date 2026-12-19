# pack-utf8

An original, redistributable Knolo V5 Knowledge Image about UTF-8 (RFC
3629), built from two short CC0 source notes. It shows the full pack
workflow: build the image, mount it with the read-only MCP server, run one
query, export the portable receipt, and verify and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/encoding.md` — the 1- to 4-byte sequence layout and the bit
  prefixes of leading and continuation bytes.
- `sources/validity.md` — rejection of overlong encodings, surrogates, code
  points above U+10FFFF, and truncated sequences, plus ASCII being valid
  UTF-8.

Both notes are offered under CC0-1.0 and cite RFC 3629.

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-utf8/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"byteSha256":"d2abd18964a9f53744e9d9a8c9fa754a257ba438a667c71d2bcc2ee1af1616bf","stateRoot":"sha256-fc0e44fbca993582f108d76a6c9d6b90071fdf2085e840e5bad73dfb5029d892","receiptId":"qr_94c6c99fddf3401a95f9a805","integrity":"record-and-replay","decision":"allow"}
```

The build normalizes CRLF to LF in both source notes. These two checkout
styles produce the same image digest and state root. A fresh query can
produce a different receipt ID.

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
