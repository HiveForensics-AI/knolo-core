# pack-semver

An original, redistributable Knolo V5 Knowledge Image about npm semantic
versioning ranges and precedence, built from two short CC0 source notes. It
shows the full pack workflow: build the image, mount it with the read-only
MCP server, run one query, export the portable receipt, and verify and cite
it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/ranges.md` — `^` (caret), `~` (tilde), exact pins, and the
  zero-major cases.
- `sources/precedence.md` — pre-release ordering, numeric vs alphanumeric
  identifiers, and build metadata.

Both notes are offered under CC0-1.0 and cite the npm semver documentation.

The [published pin](./pin.json) records the SHA-256 of the image bytes and
the state root of the bundled notes. The build checks both before writing
the image or mount configuration.

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-semver/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"stateRoot":"sha256-8f1f2524be682f7d1972bfd6b0b6076ed1fbe92f597486a2030714cb64bd5a60","receiptId":"qr_a1f8215811ff4110aee4bc79","integrity":"record-and-replay","decision":"allow"}
```

To keep the image and mount configuration, run
`node examples/pack-semver/build.mjs ./semver-output` from the repository
root. A deliberate change to the pack requires reviewing the new digests
and updating the published pin.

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
