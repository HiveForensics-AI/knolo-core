# Verified answer

"Verified by Knolo" means `knolo receipt cite` checked a receipt bundle.
The check is an integrity check. It does not mean a claim is proven.
`SATISFIED` means evidence requirements were met when that record was
written. This object does not decide a claim.

The object is `knolo-verified-answer-v1`. It is separate from
`knolo-receipt-bundle-v1`. A host may paste it under a sentence. The object
covers the bundle file and the pack pin. It does not cover the sentence.

`bundleSha256` is `sha256-` plus the SHA-256 hex of the bundle file bytes.
`pack.byteSha256` and `pack.stateRoot` come from that bundle. `reference` is
present only when the bundle already has `pack.reference`.

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "pack": {
    "byteSha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "stateRoot": "sha256-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "reference": "hiveforensicsai/refund-notes@1.0.0"
  }
}
```

The schema is
[`knolo-verified-answer-v1.schema.json`](../../schemas/receipts/knolo-verified-answer-v1.schema.json).
The bundle itself is described in [Portable receipt bundle](receipt-bundle.md).

## Cite a checked bundle

`cite` runs the same check as `knolo receipt verify`, then prints the object.
`--pack` is an image file, or `publisher/slug@version` from `knolo.lock.json`
and the local cache. Cite does not contact a registry. A failed check exits
non-zero, prints no object, and writes nothing. `--out` is optional, and it
refuses to overwrite an existing file.

```bash
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json --pack ./skills.v5
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json \
  --pack hiveforensicsai/refund-notes@1.0.0 \
  --out verified-answer.json
```

These commands need a bundle and an image that already exist. The receipt
tests build that fixture. `knolo receipt cite` is in the published
`@knolo/cli@6.2.14` tarball. This page does not call the public registry, and
it does not add an MCP tool.

## Check a citation you received

Two valid exports can have the same image and receipt ID. For example,
redacting the caller changes the file bytes. Only the cited export should
match the pointer you approved.

In this source tree, `verifyKnoloCitationV1` runs in the Core runtime.
Use the parsed `knolo receipt cite` output or the `answer` field from
`citeReceiptBundle`. Get that pointer from a trusted source independent
of the files you are checking. Keep the original UTF-8 bundle bytes.
Apply your host's file size limits before reading either file. Verification
is synchronous. For large images, run it in a worker.

```js
import { verifyKnoloCitationV1 } from '@knolo/core';

async function checkFiles(pointer, bundleFile, imageFile) {
  return verifyKnoloCitationV1(
    pointer,
    await bundleFile.arrayBuffer(),
    await imageFile.arrayBuffer()
  );
}
```

Try the [Windows CI example](../../examples/windows-node-ci-pack/verification/)
with `search.cite.json`, `search.receipt.json` and `skills.v5`. The pointer
can be reformatted. Even a newline added to the **bundle** changes its
digest. The optional publisher reference must match on both sides.

A mismatch throws. Success returns the [bundle report](receipt-bundle.md).
Query verification replays the search plan. Evidence verification checks
the record and pins without rerunning the tool. Neither establishes that
the accompanying claim is true.
