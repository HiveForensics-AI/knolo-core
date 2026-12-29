# pack-git-objects

An original, redistributable Knolo V5 Knowledge Image about Git's object
model, built from two short CC0 source notes. It shows the full pack
workflow: build the image, mount it with the read-only MCP server, run one
query, export the portable receipt, and verify and cite it.

The image is local-first and deterministic. It does not call a model, and
it does not download anything.

## What it contains

- `sources/objects.md` — the four object types (blob, tree, commit,
  annotated tag) and what each holds.
- `sources/identity.md` — content addressing: the hash of header plus body,
  how a commit fixes its tree, and how identical bytes share one blob.

Both notes are offered under CC0-1.0.

To compare the notes with Git's documentation, see
[Git Objects](https://git-scm.com/book/en/v2/Git-Internals-Git-Objects) and
[Hash Function Transition](https://git-scm.com/docs/hash-function-transition).

## Run it

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/pack-git-objects/run.mjs
```

`run.mjs` builds the image into a temporary directory, starts
`packages/mcp/bin/knolo-mcp.mjs` over stdio, runs one `knolo_search`, then
runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt
cite`. It fails if the receipt does not verify with `decision: allow`, or if
the cite object does not match the verified state root. It writes nothing
outside its temporary directory.

A run prints one line, for example:

```json
{"byteSha256":"3bd712a9bb59cb467b1d919bdbf0eefcaba75ead0e00e74c97aae53e6159d866","stateRoot":"sha256-49ffeb94bc38133f24b8dd83d82e9eec8a2c88489b2a55fea59fef8a57001e7e","receiptId":"qr_2fa66fca1f4f4319897e91c9","integrity":"record-and-replay","decision":"allow"}
```

The build normalizes CRLF to LF in the two Markdown sources. Both checkout
styles reproduce the image digest and state root above. Each query run
produces its own receipt, so the receipt ID can vary.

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
