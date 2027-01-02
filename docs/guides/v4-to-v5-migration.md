# Migrate a V4 pack to V5

This page is migration. It assumes you already have a V4 artifact. To pack
your own documents into a V5 image, start with
[First 5 minutes](first-five-minutes.md).

Existing V1–V4 artifacts remain readable. Verify a V4 pack first, then
migrate it into a V5 genesis image. The same source bytes produce the same
destination root. A migration receipt records the source digest, the
destination root, and the identity mappings. It is not a new semantic
judgment about the documents. It does not mean a claim is proven.

KAR, composition, and Cortex are not produced by this migration. Compile a
Committed Evidence Graph separately. Cite an image with a composition record
after the image exists.

## TypeScript

```ts
import {
  migrateV4ToV5,
  mountKnowledgeImageV5,
  verifyKnowledgeImageV5,
} from '@knolo/core';

const { image, receipt } = await migrateV4ToV5(v4Bytes);
const verification = verifyKnowledgeImageV5(image);
const mounted = mountKnowledgeImageV5(image);

console.log({
  verified: verification.valid,
  stateRoot: mounted.stateRoot,
  migratedFrom: receipt.sourceDigest,
});
```

`migrateV4ToV5` imports sources, chunks, claims, agents, and metadata, and
maps legacy block identifiers to stable evidence identities. Mount the
destination image before you query it, evaluate KAR, or open a Cortex
session.

## CLI

`knolo migrate` rewrites a legacy pack to V4. It does not emit a V5 image.

```bash
knolo inspect old.knolo
knolo verify old.knolo
knolo migrate old.knolo --to 4 --out new.knolo
knolo diff old.knolo new.knolo
```

After you have V5 bytes, inspect them with the existing V5 commands:

```bash
knolo v5 info ./dist/knowledge.v5
knolo v5 health ./dist/knowledge.v5
knolo v5 studio ./dist/knowledge.v5
```

`knolo v5 studio` prints the read-only KIP-0026 management snapshot. It does
not open a Studio UI and it does not mutate the image.

V5 `stateRoot` identifies the image. KAR's `knowledgeRoot` is a different
digest.
