# Portable receipt bundle

A receipt is an integrity check. It does not mean a claim is proven.
`SATISFIED` means evidence requirements were met when that record was
written. This bundle does not decide a claim.

`knolo receipt` exports a record written by `knolo_search` or by an evidence
tool, then checks that bundle on another machine. The check uses the bundle
and the pinned image. It does not use a local receipt id. It does not contact
a registry, rebuild the image, or add an MCP tool. A pasteable pointer to
that bundle is in [Verified answer](verified-answer.md).

## What travels in the bundle

The envelope version is `knolo-receipt-bundle-v1`. The `type` field is
`openclaw-knolo-query-v1` or `knolo-mcp-evidence-receipt-v1`.

The image commits `policyRoot` and does not store the policy JSON. The bundle
carries the policy, the principal used for that check, and the pack pin
(`byteSha256`, `stateRoot`, and `publisher/slug@version` when you pass
`--pack-ref`). Verify recomputes `knowledgePolicyRootV5` and compares it with
the image. For a query receipt it also replays the query result and the
authorization decision.

## Export

```bash
knolo receipt export qr_0123456789abcdef01234567 \
  --config knolo-mcp.json \
  --pack-ref hiveforensicsai/refund-notes@1.0.0 \
  --out refund.receipt.json
```

`--audit-dir` names the directory of `<receipt-id>.json` when you do not pass
`--config`. `--policy` names the policy file when the config mount does not.
A query receipt uses `authorization.principal`. An evidence receipt has no
authorization principal, so export requires `--principal`. A failed export
writes nothing. `--out` refuses to overwrite an existing file, like the other
`knolo` commands; choose a new path or remove the old bundle first.

Output files are published without replacement from complete temporary files.
The output filesystem must support hard links; publication fails if it does
not. A concurrent export's file is preserved, including when a batch rolls
back its own outputs after a conflict.

To batch-export every qualifying `openclaw-knolo-query-v1` receipt from an
`auditDir` into portable bundles plus a `manifest.json` index before retention
removes them:

```bash
knolo receipt export --all \
  --config knolo-mcp.json \
  --out ./exported-receipts \
  --redact
```

Batch export skips non-query records (such as evidence receipts, non-JSON files,
and subdirectories) and lists them under `skipped` in `manifest.json`. If any
qualifying query receipt fails validation or replay verification, the batch
fails closed and writes nothing.

## Verify

```bash
knolo receipt verify refund.receipt.json --pack ./skills.v5
knolo receipt verify refund.receipt.json --pack hiveforensicsai/refund-notes@1.0.0
```

`--pack` is an image file, or `publisher/slug@version` resolved through
`knolo.lock.json` and the local cache. A missing cache entry stops. Verify
does not call the registry. The image bytes must match `pack.byteSha256`, and
the mounted `stateRoot` must match the pin.

## Sign and verify with a trusted issuer

The signer creates a detached Ed25519 signature for the final exported file.
Use an Ed25519 private key in PEM format and an identifier agreed with the
verifier. Keep the private key on the signing machine.

```bash
knolo receipt sign refund.receipt.json \
  --sign-key issuer-private.pem --key-id release-2026 \
  --out refund.receipt.sig.json
```

The verifier provisions the corresponding trusted public key independently
of the receipt, its signature, and the workflow producing them.
`--trusted-key` accepts a JSON object with `keyId` and `publicKey`. The
public key is the raw 32-byte Ed25519 key as 64 lowercase hex characters.
To prepare that JSON from the issuer's public PEM:

```bash
node --input-type=module - issuer-public.pem release-2026 > trusted-receipt-key.json <<'JS'
import { createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
const [file, keyId] = process.argv.slice(2);
const { x } = createPublicKey(readFileSync(file)).export({ format: 'jwk' });
console.log(JSON.stringify({ keyId, publicKey: Buffer.from(x, 'base64url').toString('hex') }));
JS
```

```bash
knolo receipt verify refund.receipt.json --pack ./skills.v5 \
  --signature refund.receipt.sig.json --trusted-key trusted-receipt-key.json \
  --require-signature
```

Ordinary `receipt verify` still verifies unsigned v1 receipts. Supplying
`--signature`, a trust file, or `--require-signature` activates signature
verification and requires a detached signature and exactly one trust file.
An invalid or missing signature, an unknown signer, and a revoked key each
produce a nonzero exit. For example, the signed command above also rejects
these inputs:

- A copy of the bundle with trailing whitespace added, even if it parses to
  the same JSON.
- A trusted key file whose `keyId` differs from `release-2026`.
- A trusted key file with `"revokedAt": 0` added.

Signed reports include `signature`, `replay`, and `authorization`.
`signature.status: "verified"` identifies the trusted key that signed the
bytes. For a query receipt, `replay.status: "verified"` confirms that the
query result replayed. `authorization.status: "verified"` confirms that the
recorded decision matches the evaluated policy, including a possible
`deny`. The command can report a verified signature alongside a failed
replay or authorization check and exit nonzero. For an evidence receipt,
the replay status is `not-replayed` and authorization is `not-applicable`.
A signature establishes issuer authenticity for the signed statement.
Execution of an evidence tool requires separate evidence.

### Rotation and revocation

Use `--keyring` in place of `--trusted-key` for a JSON object with
`version: "knolo-receipt-bundle-keyring-v1"` and a `keys` array of trusted
key objects. Key identifiers and public keys must be unique. Add the new
key under a new identifier and keep the old key active for as long as
historical signatures should verify.

Each key can declare `notBefore`, `notAfter`, and `revokedAt` as
nonnegative Unix milliseconds. The verifier uses its current time.
`notBefore` is inclusive. At `notAfter` or `revokedAt`, all signatures from
that key fail, including historical signatures. Removing a key also
rejects all signatures from it. Receipt timestamps have no effect on
key validity.

### Signature format

See the [signature specification](../../spec/receipt-bundle-signature-v1.md)
for the byte contract and conformance vector.

The signature covers the canonical CBOR array
`["knolo-receipt-bundle-signature-v1", "Ed25519", keyId, bundleSha256]`.
The version string separates this signing purpose from other Knolo
signatures. `bundleSha256` is `sha256-` followed by the lowercase SHA-256
hex digest of the file bytes, including any UTF-8 BOM and line endings.
The detached JSON envelope contains those four values as `version`,
`algorithm`, `keyId`, and `bundleSha256`, plus the lowercase hex
`signature`. Complete export and redaction before signing.

## Redaction

`--redact` omits `caller` and `recordDigest`, and sets `redacted` to
`{ "caller": true }`. The query text stays. Search terms live in
`queryResult.plan`, and that plan is part of the proof. If the question
itself is private, do not share the receipt.

A redacted query bundle still replays `queryResult` and `authorization`. The
original `recordDigest` covered `caller`, so the redacted copy drops the
digest instead of inventing a new one.

## Evidence receipts

`knolo-mcp-evidence-receipt-v1` uses the same envelope. Verify checks
`recordDigest` and the image pins. `recordDigest` is the SHA-256 hex of the
sorted-key JSON record, without a `sha256-` prefix. Query receipts use a
different digest: `digestDomain('openclaw-query-receipt', canonicalCbor(...))`,
written as `sha256-` plus hex.

Evidence verify does not replay `knolo_kar_evaluate`, `knolo_kar_verify`,
`knolo_cortex_verify`, `knolo_kite_evaluate`, or `knolo_kite_verify`. A
matching digest means the record and the pins agree. It does not mean the
outcome is true.

## V4 receipts

`receipt-v1` is the V4 pack receipt. `knolo explain` and `verifyReceipt` check
it against a V4 pack. The replay hash is `sha256-` plus the SHA-256 of
`JSON.stringify` of the receipt without `replayHash` and `verified`. The
portable bundle does not wrap `receipt-v1`, and this work does not change that
replay hash. The schema is
[`receipt-v1.schema.json`](../../schemas/receipts/receipt-v1.schema.json).

## Schemas

| Record           | Schema                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Query receipt    | [`openclaw-knolo-query-v1.schema.json`](../../schemas/receipts/openclaw-knolo-query-v1.schema.json)                     |
| Evidence receipt | [`knolo-mcp-evidence-receipt-v1.schema.json`](../../schemas/receipts/knolo-mcp-evidence-receipt-v1.schema.json)         |
| Bundle           | [`knolo-receipt-bundle-v1.schema.json`](../../schemas/receipts/knolo-receipt-bundle-v1.schema.json)                     |
| Signature        | [`knolo-receipt-bundle-signature-v1.schema.json`](../../schemas/receipts/knolo-receipt-bundle-signature-v1.schema.json) |
| Trusted keyring  | [`knolo-receipt-bundle-keyring-v1.schema.json`](../../schemas/receipts/knolo-receipt-bundle-keyring-v1.schema.json)     |
| V4 receipt       | [`receipt-v1.schema.json`](../../schemas/receipts/receipt-v1.schema.json)                                               |

## Stability

These stay fixed for this bundle version:

- The version string `knolo-receipt-bundle-v1`.
- The unredacted query record and the unredacted evidence record that the
  digest covers.
- The query `recordDigest` algorithm above.
- The evidence `recordDigest` algorithm above.
- The V4 `receipt-v1` replay hash.

A later addition can put a new optional field on the bundle envelope. This
verifier rejects unknown envelope fields until it is updated to name that
field. Old bundles stay valid because they do not carry the new field.
Unredacted record bytes that the digest covers do not gain or lose fields in
a minor release.

## Browser

`verifyKnoloReceiptBundleV1` lives in the `@knolo/core` runtime entry, so a
page can check a bundle locally. The sample is
[`examples/receipt-bundle`](../../examples/receipt-bundle/README.md). The page
reads files you pick. It does not send them anywhere.
