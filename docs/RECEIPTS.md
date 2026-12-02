# Portable receipt formats

Knolo has two distinct query-receipt generations and one portable envelope.

## Receipt formats

| Format                          | Scope                                       | Status                                                                        |
| ------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------- |
| `receipt-v1`                    | Legacy V4 pack retrieval                    | Retained for V4 compatibility                                                 |
| `openclaw-knolo-query-v1`       | V5 query receipts emitted by `knolo_search` | First portable receipt type                                                   |
| `knolo-mcp-evidence-receipt-v1` | KAR, Cortex, and KITE MCP evidence tools    | Schema published; portable export/verification is a later implementation step |

The V4 `receipt-v1` contract is not reinterpreted as a V5 receipt. Existing `knolo explain` behavior for V4 receipts remains unchanged.

Schemas: [query receipt](../schemas/receipts/openclaw-knolo-query-v1.schema.json), [portable bundle envelope](../schemas/receipts/knolo-receipt-bundle-v1.schema.json), and [MCP evidence receipt](../schemas/receipts/knolo-mcp-evidence-receipt-v1.schema.json).

## Portable bundle v1

The first bundle type is `openclaw-knolo-query-v1`, wrapped by the versioned `knolo-receipt-bundle-v1` envelope.

A bundle contains:

- The original query receipt record, unchanged for a full export.
- The image byte SHA-256 and V5 `stateRoot`; an optional human-readable publisher reference may also be included. The reference is descriptive metadata, not a registry lookup or trust anchor.
- The policy principal used by the MCP mount.
- The exact policy document used for authorization replay.

The policy document is necessary. A V5 image commits to `policyRoot`, not to the policy document itself. A verifier can check the document against that committed root and recompute the authorization decision. The bundle therefore carries the policy instead of assuming the verifier has the sender's local policy file. Review the policy before sharing if its rules disclose operational details.

Verification needs only the bundle and the pinned V5 image bytes. It does not need the sender's `auditDir`, local `imageId`, or `receiptId` lookup. The local identifiers remain inside the original receipt record for audit provenance; portable verification keys image identity on `byteSha256` plus `stateRoot`.

## Redaction boundary

A full export preserves every receipt field and value without normalization and recomputes its existing `recordDigest`. This digest is an integrity checksum, not a digital signature: it does not authenticate the sender or prove who created the receipt.

`--redact-caller` removes the `caller` block from the bundle and adds:

```json
{ "redaction": { "caller": "omitted" } }
```

That operation necessarily prevents recomputation of the original `recordDigest`, because the digest commits to the caller fields. The verifier reports `recordDigestVerified: false` for a redacted bundle, while it still verifies:

- the image byte digest and V5 state root;
- the query-result plan and result roots;
- the pinned policy root;
- the principal-specific authorization result; and
- every returned object/range against authorized hits.

A redacted bundle is therefore valid for query and authorization integrity, but it does not prove the integrity of the receipt record as a whole. Because the original record digest cannot be recomputed, record-level metadata such as `createdAt`, the original query string, `imageId`, and `receiptId` is not authenticated by that digest in a redacted bundle. The query plan, image pins, and authorization are independently verified. The original digest value is retained as historical metadata, not represented as independently verified.

The query text is not redacted. Search terms are committed in `queryResult.plan`; removing them would prevent query-plan verification. Do not share a receipt if the query itself is private.

## Commands

Export from an MCP audit directory using the configuration that created the receipt:

```sh
knolo receipt export qr_<24-hex-characters> \
  --config ./knolo-mcp.json \
  --out ./receipt.bundle.json
```

Optional export flags (`knolo-mcp.json` in the current directory is the default config):

- `--config ./knolo-mcp.json` selects another MCP config.
- `--reference publisher/slug@version` records a registry reference without fetching it.
- `--redact-caller` omits caller metadata as described above.

Verify offline against the pinned image:

```sh
knolo receipt verify ./receipt.bundle.json --pack ./knowledge.v5
```

The CLI does not fetch an image from a registry during verification. `--pack publisher/slug@version` resolves through the local `knolo.lock.json` and SHA-256 cache; `--pack sha256:<hex>` resolves directly from that cache. Both references must already be pinned and cached. A local image path is also accepted.

## Browser verification

The same verifier is exported from the browser-safe root entry of `@knolo/core`:

```ts
verifyKnowledgeQueryReceiptBundleV1(bundle, imageBytes);
```

It uses the existing runtime-neutral SHA-256 and V5 verification code. It does not import Node APIs, read files, or make network requests. See [the local browser example](../examples/receipt-verify/README.md).

## Stability policy

- **Minor releases may add new versioned receipt types, verifiers, and CLI capabilities.** They must not change the serialized contract of an existing receipt or bundle version.
- **V1 is frozen.** Do not add, remove, or reinterpret fields within the v1 receipt or bundle contracts. A new field or semantic change that needs interoperable support requires a new versioned format.
- **Field types, required fields, digest domains, root algorithms, and verification semantics are stable within a version.** Existing v1 artifacts must remain verifiable by v1 implementations.
- **Unknown top-level fields are rejected by the v1 schemas.** Verifiers must reject unknown bundle versions and unsupported receipt types rather than guessing.
- **Receipt records are immutable audit records.** Export does not rewrite or normalize a stored record. Redaction is an explicit wrapper-level operation and weakens only the caller-record digest check.
- **Evidence receipts use the same envelope family in a later phase.** The evidence receipt schema is published, but this implementation does not yet add evidence receipt export or standalone verification.
- **V4 `receipt-v1` remains a separate compatibility format.** Its semantics and existing verifier are not changed by the V5 portable bundle.

A verified receipt is an integrity check over the recorded image, query plan, result, and authorization. Neither `recordDigest` nor the bundle authenticates the sender without a separate trusted signature. Verification does not establish that a natural-language claim is true, that an agent read the returned evidence, or that a later answer or action relied on it.
