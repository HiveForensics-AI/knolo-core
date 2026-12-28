# Resuming a Knowledge Image download

An agent has the first 300 bytes of `skills.v5`. The connection dropped.
Should it append the next response, start over, or check the file it already
has? This Apache-2.0 pack teaches those decisions and uses its **own image**
as the interrupted download.

| Simulated HTTP response   | Decision the example checks                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 206 Partial Content       | Append the exact suffix. Reject a different ETag, a repeated byte or a short body.                          |
| 200 OK                    | Replace the partial file with the full body before verification.                                            |
| 416 Range Not Satisfiable | Ignore the error page. Check a complete local file against the pin, including a case with one damaged byte. |

The fixtures assume one identity-coded byte range, a known length and a
strong ETag. An MCP client searches all three notes. The recorded query
`truncated suffix` retrieves the 206 example. Its receipt checks that the
assembled bytes match the pinned image and the query result replays. The
HTTP decisions are tested separately. See [RFC 9110 on range requests](https://www.rfc-editor.org/rfc/rfc9110.html#section-14)
and [If-Range](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.5).

## Run offline after installation

From the repository root, use Node 22 or newer. Skip the install and builds
if the workspace is already built.

```sh
npm ci
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/resume-pack/verify.mjs
```

The script uses a temporary publisher home, builds the three original notes
with `knolo-box`, exports the image, and replays the checked-in receipt. It
then mounts the image with `@knolo/mcp` in memory and runs `receipt export
--redact`, `verify` and `cite` for a fresh search. No HTTP server or account
is needed. Redaction removes caller details. The query remains public.

To keep the image and fresh receipt, pass a **new** directory. A second
reader can replay the recorded query using just the CLI, the image and
[the receipt](search.receipt.json).

```sh
node examples/resume-pack/verify.mjs resume-output
node packages/cli/bin/knolo.mjs receipt verify examples/resume-pack/search.receipt.json --pack resume-output/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/resume-pack/search.receipt.json --pack resume-output/skills.v5
```

## Recorded output

The 8,622-byte image rebuilds from the LF sources in `skills/`. The
recorded `receipt verify` output includes these fields.

```json
{
  "ok": true,
  "receiptId": "qr_0714b07393884e2bb02bce1d",
  "byteSha256": "25657aaa268a81f8565d8f3207f03583cdfb6384099612dcf456399c67c7b9b1",
  "stateRoot": "sha256-3dc23ae5b0d7135e8a0fcd765731a27b2cc184029a6973102b9f4d1aa92c9a4a",
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`receipt cite` gives this pointer for the recorded bundle. A fresh search
gets a new receipt ID and bundle digest while the image pin stays the same.

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-1253b5672b8314aac00c44de300b0c3fa5f1e454461039fccf6256e1a59c81cb",
  "pack": {
    "byteSha256": "25657aaa268a81f8565d8f3207f03583cdfb6384099612dcf456399c67c7b9b1",
    "stateRoot": "sha256-3dc23ae5b0d7135e8a0fcd765731a27b2cc184029a6973102b9f4d1aa92c9a4a"
  }
}
```
