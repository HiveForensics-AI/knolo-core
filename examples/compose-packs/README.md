# Two-pack compose and attest demo

This example builds two independent, Apache-2.0-licensed sample knowledge
images, then builds a third derived image and composes it with citations to
both source images. It demonstrates that composing does not mutate either
source image: each original file hash and `stateRoot` is checked before and
after the operation.

The sample policies are synthetic fixtures, not merchant policies or legal
advice. Both source files identify their license with SPDX metadata; the
repository's root `LICENSE` grants Apache-2.0 terms. No private material or
credentials are used.

## Run locally

From the repository root, install dependencies and build the local packages:

```bash
npm ci
npm run build --workspace @knolo/box
```

Then run the end-to-end example smoke:

```bash
node --test examples/compose-packs/smoke.mjs
```

The smoke executes the same commands documented in
[`docs/guides/compose-packs.md`](../../docs/guides/compose-packs.md), verifies
the composed member digests and both source `stateRoot` values, creates and
verifies the attestation, and proves that a tampered copied member fails
verification. All generated images and composition files live in a temporary
directory that is removed after the test. It does not access the network or
publish anything.
