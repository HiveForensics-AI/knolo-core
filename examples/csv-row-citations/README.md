# Cite a CSV record across revisions

Which shelf holds ticket `0042`? In [loans.csv](loans.csv), the answer is
`青松-07`. A numeric lookup can confuse it with ticket `42` on shelf
`青松-70`. A text editor's line 3 is still inside the previous record.

The [RFC 7111 row fragment](https://www.rfc-editor.org/rfc/rfc7111.html#section-2.1)
`loans.csv#row=3` counts the header as row 1. This record spans physical
lines 4–5. Each short record becomes one UTF-8 text document containing the
fragment, line span, SHA-256 of the original CSV bytes and string fields.
The image and sample data are original and licensed under Apache-2.0.

## Replay the shipped example

From the repository root with the workspace dependencies installed, build
the local packages. Python 3.10+ uses only the standard library.

```sh
npm run build --workspace @knolo/core --workspace @knolo/exchange --workspace @knolo/box --workspace @knolo/mcp
python examples/csv-row-citations/demo.py -v
```

The demo builds a files-only image with `@knolo/box` in an isolated
temporary directory. It checks the export and compares the image byte for
byte with [files.v5](verification/files.v5). A local MCP client searches
for `0042` and reads the single matched object at the returned state root.
The demo exports a caller-redacted receipt, verifies and cites both the
fresh bundle and the [shipped bundle](verification/query.receipt.json),
and checks the returned object ID, source digest and field values.

Then it changes the shelf to `青松-09` at the same row and line numbers.
The new receipt verifies. Replaying the old receipt against the new image
fails with `Receipt bundle pack byte digest mismatch.` The pack pin
identifies the snapshot. A [citation](../../docs/guides/verified-answer.md)
covers the bundle and pack. Checking the shelf still requires the source row.

## Check the portable pair separately

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/csv-row-citations/verification/query.receipt.json --pack examples/csv-row-citations/verification/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/csv-row-citations/verification/query.receipt.json --pack examples/csv-row-citations/verification/files.v5
```

Selected output for the shipped pair, with CLI 6.2.11

| Field          | Value                                                                     |
| -------------- | ------------------------------------------------------------------------- |
| Image SHA-256  | `7975b95be5aa56140a2eda257fa934774b87a45a73c432fd7fcfac7c5dea1c30`        |
| State root     | `sha256-19f83f68922e53f4a808f2c991cc078c1e1892342238fc5d41eee089f1f637a7` |
| Verify         | `ok=true`, `record-and-replay`, `allow`, `redactedCaller=true`            |
| Cite           | `knolo-verified-answer-v1`                                                |
| Bundle SHA-256 | `sha256-52079c36a584aa45443e9766ee2c32515e9310f6f8d3816b620c428c99f25555` |

New receipts include timing data, so their bundle digests can differ.
Keep the fixture's LF line endings to reproduce the image pin. The demo
also tests CRLF input, a UTF-8 BOM, multiline quoting and malformed rows.
For other tables, adapt the filename, query and field checks in the example.
Use only data you can share. Redacting the caller leaves the query and
all packed fields readable.
