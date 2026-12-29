# pack-cors

An original, redistributable Knolo V5 Knowledge Image about CORS (Fetch
Standard), built from two short CC0 source notes. It shows the full pack
workflow: build the image, mount it with the read-only MCP server, run one
query, export the portable receipt, and verify and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/origin.md` — origin (scheme + host + port), simple requests, the
  safelisted headers, and `Access-Control-Allow-Origin`.
- `sources/preflight.md` — preflight OPTIONS, allowed methods/headers,
  credentialed requests, `Access-Control-Max-Age`, and that CORS is not
  authentication.

Both notes are offered under CC0-1.0.

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-cors/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"stateRoot":"sha256-fbd798c647fea325a15fb8659b49955d1fe501b448545bd180685b65d4e86a19","receiptId":"qr_65fb47e3d0bf42a8ba6cbfa7","integrity":"record-and-replay","decision":"allow"}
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
