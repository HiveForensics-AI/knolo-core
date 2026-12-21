# pack-rfc9309

An original, redistributable Knolo V5 Knowledge Image about `robots.txt`
rule semantics from RFC 9309, built from two short CC0 source notes. It
shows the full pack workflow the challenge asks for: build the image, mount
it with the read-only MCP server, run one query, export the portable
receipt, and verify and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/matching.md` — how the longest matching rule wins, `*`, `$`, and
  an empty `Disallow`.
- `sources/status.md` — how to handle a successful fetch, an unavailable
  file, a server or network failure, and a cached copy.

Both notes are offered under CC0-1.0 and cite [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html).

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-rfc9309/run.mjs
```

`run.mjs` builds the image into a temporary directory, checks both its byte
digest and state root against [pin.json](pin.json), then starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. The receipt must verify with `decision: allow` for the pinned state
root, and the citation must identify the same image bytes and root.

A run prints one line, for example:

```json
{"sha256":"285c48d3c0180456d408b6a7ac085ff5b74ca0bd611ecc6b8c9e6d1daef6c6a3","stateRoot":"sha256-4030ebd07a31dc74df4859b9182924cfa5be2a7c1def139948fd85b2fb1eea05","receiptId":"qr_d0608a49a4444f37970e46a4","integrity":"record-and-replay","decision":"allow"}
```

LF and CRLF checkouts produce identical image bytes and state roots.
Each query creates its own receipt ID.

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
