# `@knolo/evidence-gate`

`@knolo/evidence-gate` evaluates structured answer claims against a verified
Knolo V5 Knowledge Image. It returns a deterministic decision for every claim,
preserves conflicts, and emits a certificate root that can be checked offline.

The gate verifies provenance and policy. It does not use a model to decide
whether prose is semantically true. The host application is responsible for
extracting claims and declaring the evidence relations it wants checked.

```ts
import {
  evaluateEvidenceGateV1,
  findEvidenceReferencesV1,
  verifyEvidenceGateV1,
} from '@knolo/evidence-gate';

const result = evaluateEvidenceGateV1({
  image,
  principal: 'support-agent',
  policy: {
    knowledge: {
      version: 1,
      default: 'allow',
    },
    onConflict: 'contested',
    requireEvidenceFor: ['fact', 'instruction', 'calculation'],
  },
  claims: [
    {
      id: 'refund-window',
      text: 'Refunds are available within 30 days.',
      modality: 'fact',
      evidence: findEvidenceReferencesV1(
        image,
        'Refunds are available within 30 days.'
      ),
    },
  ],
});

verifyEvidenceGateV1(result, {/* the same request */});
```

An evidence reference has an `objectId`, a `sourceDigest`, a `start` and `end` in
UTF-8 bytes, and a `relation`: `supports`, `contradicts`, or `qualifies`.
`findEvidenceReferencesV1` returns one for each place in the image that holds
the quote. Case and punctuation must match. Any whitespace matches any other,
so a quote is also found where the source breaks the line. Pass
`{ objectId, relation }` to search one object or to set another relation. When
you already know the range, `evidenceSourceDigestV1(image, objectId)` returns
the `sourceDigest`. It is not the object id or the SHA-256 of the text.

For a file-based workflow, the package also includes `evidence-gate cite`,
`evidence-gate check`, and `evidence-gate explain`. `cite` prints the `evidence`
array for a claim, and fails when the quote is not in the image. The request
JSON contains `principal`, `policy`, and `claims`; the V5 image is passed
separately so the CLI can verify its bytes.

```bash
evidence-gate cite --image knowledge.v5 --quote "Refunds are available within 30 days."
evidence-gate check --image knowledge.v5 --request request.json --out result.json
evidence-gate explain --image knowledge.v5 --request request.json --result result.json
```

This package stays `0.1.0` and depends on `@knolo/core` `^6.0.0`. It does not
implement composition, and it does not change `@knolo/core` V5 container bytes,
roots, or receipt contracts.
