# pack-http-status

An original, redistributable Knolo V5 Knowledge Image about HTTP status
codes (RFC 9110), built from two short CC0 source notes. It shows the full
pack workflow: build the image, mount it with the read-only MCP server, run
one query, export the portable receipt, and verify and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/classes.md` — the 1xx to 5xx classes and that an unrecognised
  code is treated by its class.
- `sources/retries.md` — idempotent methods and safe retries, plus the
  common codes (200, 204, 301/308, 302/307, 401, 403, 404, 409, 429, 500,
  503).

Both notes are offered under CC0-1.0. The five classes, methods and status
codes are described in [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html).
The rate-limit response comes from [RFC 6585, section 4](https://www.rfc-editor.org/rfc/rfc6585.html#section-4).
The build converts CRLF line endings to LF before hashing the source text.

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-http-status/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"stateRoot":"sha256-008420cba259f3b59810e261e20a0476164c899eb08fc58ce93f028849d1349a","receiptId":"qr_4c191b83facd4c8c8c65d329","integrity":"record-and-replay","decision":"allow"}
```

`stateRoot` and `receiptId` change with the content, so re-run to reproduce
them from your own checkout.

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
